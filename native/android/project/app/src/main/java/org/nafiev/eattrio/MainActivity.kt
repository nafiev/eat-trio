package org.nafiev.eattrio

import android.app.AlertDialog
import android.Manifest
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.MediaRecorder
import android.util.Base64
import android.os.Build
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.widget.FrameLayout
import android.view.WindowManager
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.*
import org.eattrio.preflight.BridgeRequest
import org.eattrio.preflight.HealthConnectDayReader
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var updater: PublicAndroidUpdater
    private lateinit var nativeAi: NativeAiBridge
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var healthBusy = false
    private var consent: Pair<BridgeRequest.Request, JavaScriptReplyProxy>? = null
    private var files: ValueCallback<Array<Uri>>? = null
    private var cameraFile: File? = null
    private var cameraUri: Uri? = null
    private val deliveredCameraFiles = mutableSetOf<File>()
    private data class AudioPending(val id:String, val reply:JavaScriptReplyProxy)
    private var audioPending:AudioPending?=null
    private var recorder:MediaRecorder?=null
    private var recordingFile:File?=null
    private val audioRequest get()=audioPending
    private val audioRequester = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val pending = audioPending
        audioPending = null
        if (pending != null) {
            if (granted && trustedIndex() && !isFinishing && !isDestroyed) startAudio(pending.id,pending.reply)
            else audioReply(pending.id,"start","denied",pending.reply)
        }
    }
    private fun audioReply(id:String,method:String,status:String,reply:JavaScriptReplyProxy,bytes:ByteArray?=null){
        val result=JSONObject().put("version",1).put("id",id).put("method",method).put("status",status)
        if(bytes!=null) result.put("mime","audio/mp4").put("base64",Base64.encodeToString(bytes,Base64.NO_WRAP))
        safeReply(reply,result)
    }
    private fun discardAudio(){
        audioPending=null
        recorder?.let { runCatching { it.stop() }; runCatching { it.release() } }
        recorder=null
        recordingFile?.delete(); recordingFile=null
    }
    @Suppress("DEPRECATION")
    private fun startAudio(id:String,reply:JavaScriptReplyProxy){
        if(recorder!=null||!trustedIndex()||isFinishing||isDestroyed){audioReply(id,"start","error",reply);return}
        try{
            val file=File.createTempFile("eattrio-voice-",".m4a",cacheDir)
            recordingFile=file
            val r=if(Build.VERSION.SDK_INT>=31) MediaRecorder(this) else MediaRecorder()
            recorder=r
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            r.setAudioChannels(1);r.setAudioSamplingRate(16000);r.setAudioEncodingBitRate(64000)
            // JS stops at 45 seconds; native safety cap handles an abandoned bridge.
            r.setMaxDuration(46000);r.setMaxFileSize(2L*1024*1024)
            r.setOnErrorListener { _,_,_->discardAudio() }
            r.setOnInfoListener { _,what,_->if(what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED||what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED) discardAudio() }
            r.setOutputFile(file.absolutePath);r.prepare();r.start()
            audioReply(id,"start","ready",reply)
        }catch(_:Exception){discardAudio();audioReply(id,"start","error",reply)}
    }
    private fun finishAudio(id:String,reply:JavaScriptReplyProxy){
        val r=recorder;val f=recordingFile
        recorder=null;recordingFile=null
        try{
            require(r!=null&&f!=null)
            r.stop();r.release()
            require(f.length() in 1L..2097152L)
            val bytes=f.readBytes()
            try{audioReply(id,"stop","ready",reply,bytes)}finally{bytes.fill(0)}
        }catch(_:Exception){runCatching{r?.release()};audioReply(id,"stop","error",reply)}
        finally{f?.delete()}
    }
    private val cameraChooser = registerForActivityResult(object : ActivityResultContracts.TakePicture() {
        override fun createIntent(context: Context, input: Uri): Intent =
            super.createIntent(context, input).apply {
                clipData = ClipData.newRawUri("EatTrio camera", input)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
    }) { success ->
        val cb = files
        val uri = cameraUri
        val file = cameraFile
        files = null; cameraUri = null; cameraFile = null
        if (uri != null) revokeUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        val valid = success && cb != null && uri != null && file != null &&
            file.isFile && file.length() in 1L..MAX_CAMERA_BYTES && trustedIndex()
        if (valid) {
            val delivered = requireNotNull(file)
            deliveredCameraFiles.add(delivered)
            web.postDelayed({ delivered.delete(); deliveredCameraFiles.remove(delivered) }, CAMERA_CACHE_AGE)
            cb?.onReceiveValue(arrayOf(uri!!))
        }
        else { file?.delete(); cb?.onReceiveValue(null) }
    }
    private data class Backup(val id: String, val bytes: ByteArray, val reply: JavaScriptReplyProxy)
    private var backup: Backup? = null
    private val permissionRequester = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        val current = consent
        consent = null
        if (current != null) scope.launch {
            try { safeReply(current.second, statusResponse(current.first)) }
            finally { healthBusy = false }
        } else healthBusy = false
    }
    private val galleryChooser = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val cb = files
        files = null
        cb?.onReceiveValue(if (uri?.scheme == "content" && trustedIndex()) arrayOf(uri) else null)
    }
    private val fileChooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val cb = files
        files = null
        val uri = result.data?.data
        val accepted = if(result.resultCode == RESULT_OK && result.data?.clipData == null &&
            uri?.scheme == "content" && trustedIndex()) arrayOf(uri) else null
        cb?.onReceiveValue(accepted)
    }
    private val backupChooser = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val pending = backup
        if (pending != null) scope.launch {
            try {
                val state = if (uri == null) "cancelled" else if(uri.scheme != "content") "error"
                    else withContext(Dispatchers.IO) {
                        try {
                            val stream = contentResolver.openOutputStream(uri, "wt")
                            if (stream == null) "error" else { stream.use { it.write(pending.bytes); it.flush() }; "saved" }
                        } catch (_: Exception) { "error" }
                    }
                safeReply(pending.reply, backupResponse(pending.id, state))
            } finally { pending.bytes.fill(0); backup = null }
        }
    }
    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        nativeAi = NativeAiBridge(this)
        updater = PublicAndroidUpdater(this)
        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        // Remove only stale, prior-process camera outputs from the private cache subdirectory.
        File(cacheDir, "eattrio-camera").listFiles()?.filter { it.isFile && it.name.startsWith("capture-") && it.name.endsWith(".jpg") && System.currentTimeMillis()-it.lastModified()>CAMERA_CACHE_AGE }?.forEach { it.delete() }
        // A process can be killed mid-recording; remove only our own transient audio files on next launch.
        cacheDir.listFiles()?.filter { it.isFile && it.name.startsWith("eattrio-voice-") && it.name.endsWith(".m4a") }?.forEach { it.delete() }
        web = WebView(this)
        WebView.setWebContentsDebuggingEnabled(false)
        web.settings.apply {
            javaScriptEnabled = true
            // INTERNET for native updater/approved AI transport must never enable WebView network loads.
            blockNetworkLoads = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mediaPlaybackRequiresUserGesture = true
            setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptCookie(false)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                // Never navigate the trusted bridge frame elsewhere; only same immutable index/fragment.
                val uri = request.url
                return !request.isForMainFrame || !isLocal(uri) || uri.path != "/assets/index.html" || uri.query != null
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val u = request.url
                if(request.method != "GET" || !isLocal(u) || u.query != null ||
                    !u.path.orEmpty().startsWith("/assets/") || u.path.orEmpty().contains("..") ||
                    u.path.orEmpty().contains('\\') || u.encodedPath.orEmpty().contains("%", ignoreCase=true))
                    return denied()
                val asset = loader.shouldInterceptRequest(u) ?: return denied()
                if(asset.data == null) return denied()
                asset.responseHeaders = mapOf(
                    "Content-Security-Policy" to CSP,
                    "X-Content-Type-Options" to "nosniff",
                    "Referrer-Policy" to "no-referrer",
                    "Cache-Control" to "no-store"
                )
                // WebView's URI MIME guessing is platform dependent; ESM needs a JS MIME.
                when {
                    (u.path.orEmpty().endsWith(".js") || u.path.orEmpty().endsWith(".mjs")) -> { asset.mimeType = "application/javascript"; asset.encoding = "UTF-8" }
                    u.path.orEmpty().endsWith(".webmanifest") -> { asset.mimeType = "application/manifest+json"; asset.encoding = "UTF-8" }
                    u.path.orEmpty().endsWith(".css") -> { asset.mimeType = "text/css"; asset.encoding = "UTF-8" }
                    u.path.orEmpty().endsWith(".html") -> { asset.mimeType = "text/html"; asset.encoding = "UTF-8" }
                }
                return asset
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) { handler.cancel() }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if(files != null || backup != null || (audioRequest != null || recorder != null) || !trustedIndex() ||
                    params.mode != FileChooserParams.MODE_OPEN) {callback.onReceiveValue(null);return true}
                val accept = params.acceptTypes.flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
                val mime = when {
                    accept.isNotEmpty() && accept.all { it.startsWith("image/") || it in setOf(".png",".jpg",".jpeg",".webp",".heic") } -> "image/*"
                    accept.isNotEmpty() && accept.all { it == "application/json" || it == ".json" } -> "application/json"
                    else -> {callback.onReceiveValue(null);return true}
                }
                if (mime == "image/*" && params.isCaptureEnabled) {
                    // Launch the system camera only in response to the actual file input user gesture.
                    try {
                        val dir = File(cacheDir, "eattrio-camera")
                        check(dir.isDirectory || dir.mkdirs())
                        val cutoff = System.currentTimeMillis() - CAMERA_CACHE_AGE
                        dir.listFiles()?.filter { it.isFile && it.name.startsWith("capture-") && it.name.endsWith(".jpg") }
                            ?.filter { it.lastModified() < cutoff }?.forEach { it.delete() }
                        check((dir.listFiles()?.size ?: 0) < MAX_CAMERA_FILES)
                        val file = File.createTempFile("capture-", ".jpg", dir)
                        cameraFile = file
                        val uri = FileProvider.getUriForFile(this@MainActivity, packageName + ".camera", file)
                        cameraUri = uri; files = callback
                        cameraChooser.launch(uri)
                    } catch (_: Exception) {
                        cameraUri?.let { revokeUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) }
                        cameraFile?.delete(); cameraFile = null; cameraUri = null; files = null
                        callback.onReceiveValue(null)
                    }
                    return true
                }
                if (mime == "image/*") {
                    files = callback
                    try { galleryChooser.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                    catch (_: Exception) { files = null; callback.onReceiveValue(null) }
                    return true
                }
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = mime
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                files = callback
                try {fileChooser.launch(intent)} catch (_:Exception) {files=null;callback.onReceiveValue(null)}
                return true
            }
            // Local recording uses Android MediaRecorder, not WebRTC.
            override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "EatTrioNative", setOf(BridgeRequest.LOCAL_ORIGIN)) { _, message, origin, mainFrame, reply ->
                val raw = message.data ?: return@addWebMessageListener
                val req = try { BridgeRequest.parse(raw, origin.toString(), mainFrame, LocalDate.now()) }
                    catch (_: Exception) { return@addWebMessageListener }
                handleHealth(req, reply)
            }
            WebViewCompat.addWebMessageListener(web, "EatTrioVoice", setOf(BridgeRequest.LOCAL_ORIGIN)) { _, message, origin, mainFrame, reply ->
                val raw = message.data ?: return@addWebMessageListener
                if (!mainFrame || origin.toString() != BridgeRequest.LOCAL_ORIGIN || !trustedIndex() || raw.length > 1024) return@addWebMessageListener
                val obj = try { JSONObject(raw) } catch (_: Exception) { return@addWebMessageListener }
                val id = obj.opt("id") as? String ?: return@addWebMessageListener
                if (!Regex("[A-Za-z0-9_-]{1,80}").matches(id) || (obj.opt("version") as? Number)?.toDouble() != 1.0 ||
                    obj.keys().asSequence().toSet() != setOf("version","id","method")) return@addWebMessageListener
                when(obj.optString("method")){
                    "start" -> {
                        if(audioPending!=null||recorder!=null||files!=null||backup!=null||healthBusy||isFinishing||isDestroyed){audioReply(id,"start","error",reply);return@addWebMessageListener}
                        if(ContextCompat.checkSelfPermission(this,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED) startAudio(id,reply)
                        else{audioPending=AudioPending(id,reply);try{audioRequester.launch(Manifest.permission.RECORD_AUDIO)}catch(_:Exception){audioPending=null;audioReply(id,"start","error",reply)}}
                    }
                    "stop" -> finishAudio(id,reply)
                    "cancel" -> {discardAudio();audioReply(id,"cancel","ready",reply)}
                }
            }
            WebViewCompat.addWebMessageListener(web, "EatTrioAi", setOf(BridgeRequest.LOCAL_ORIGIN)) { _, message, origin, mainFrame, reply ->
                if (mainFrame && origin.toString()==BridgeRequest.LOCAL_ORIGIN && trustedIndex()) nativeAi.handle(message.data ?: return@addWebMessageListener,reply)
            }
            WebViewCompat.addWebMessageListener(web, "EatTrioUpdater", setOf(BridgeRequest.LOCAL_ORIGIN)) { _, message, origin, mainFrame, reply ->
                val action=message.data ?: return@addWebMessageListener
                if (mainFrame && origin.toString() == BridgeRequest.LOCAL_ORIGIN && trustedIndex() && action in setOf("status","check","update")) {
                    updater.handle(action,reply,files==null&&backup==null&&audioRequest==null&&recorder==null&&!healthBusy)
                }
            }
            WebViewCompat.addWebMessageListener(web, "EatTrioBackup", setOf(BridgeRequest.LOCAL_ORIGIN)) { _, message, origin, mainFrame, reply ->
                if (mainFrame && origin.toString() == BridgeRequest.LOCAL_ORIGIN) {
                    val raw = message.data ?: return@addWebMessageListener
                    handleBackup(raw, reply)
                }
            }
        }
        // Pad the containing root, not the WebView: Chromium then receives a real unobscured viewport.
        // API 29 and earlier use compat IME insets with adjustResize; API 30+ uses the same max union.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.rgb(248, 246, 239))
            addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        WindowCompat.getInsetsController(window, root).isAppearanceLightStatusBars = true
        WindowCompat.getInsetsController(window, root).isAppearanceLightNavigationBars = true
        ViewCompat.requestApplyInsets(root)
        // Route system/edge back to the same in-app controls as visible Back.
        // At Home it is intentionally a no-op; Android task switching is explicit.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!trustedIndex()) return
                web.evaluateJavascript("window.dispatchEvent(new Event('eattrio:native-back'))", null)
            }
        })
        web.loadUrl(LOCAL_INDEX)
    }
    private fun isLocal(uri: Uri): Boolean =
        uri.scheme == "https" && uri.host == "appassets.androidplatform.net" &&
            uri.port in listOf(-1,443) && uri.userInfo == null
    private fun trustedIndex(): Boolean = if (!::web.isInitialized) false else
        web.url?.let(Uri::parse)?.let { isLocal(it) && it.path == "/assets/index.html" && it.query == null } == true
    private fun denied() = WebResourceResponse("text/plain","UTF-8",403,"Forbidden",
        mapOf("Cache-Control" to "no-store"), ByteArrayInputStream("Not available".toByteArray()))
    private fun safeReply(proxy: JavaScriptReplyProxy, value: JSONObject) {
        try {proxy.postMessage(value.toString())} catch (_:Exception) { /* destroyed or navigated frame */ }
    }
    private fun sdkStatus(): String = when (HealthConnectClient.getSdkStatus(this)) {
        HealthConnectClient.SDK_AVAILABLE -> "available"
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update-required"
        else -> "unavailable"
    }
    private fun base(req: BridgeRequest.Request, status: String) = JSONObject()
        .put("version",1).put("id",req.id).put("method",req.method).put("status",status)
    private fun basicStatus(req: BridgeRequest.Request, status:String, total:Boolean=false, active:Boolean=false) = base(req,status)
        .put("grantedTotal",total).put("grantedActive",active).put("zoneId",ZoneId.systemDefault().id)
    private suspend fun statusResponse(req: BridgeRequest.Request): JSONObject = try {
        val status = sdkStatus()
        if(status!="available") basicStatus(req,status)
        else {
            val granted = withTimeout(15000) { withContext(Dispatchers.IO) { HealthConnectClient.getOrCreate(this@MainActivity).permissionController.getGrantedPermissions() } }
            basicStatus(req,status,HealthConnectDayReader.TOTAL_PERMISSION in granted,HealthConnectDayReader.ACTIVE_PERMISSION in granted)
        }
    } catch (e: CancellationException) {
        if(e is TimeoutCancellationException) basicStatus(req,"error") else throw e
    } catch (_:Exception) { basicStatus(req,"error") }
    private fun noRead(req:BridgeRequest.Request,state:String) = base(req,state)
        .put("date",req.date.toString()).put("zoneId",ZoneId.systemDefault().id).put("readAt",Instant.now().toString())
        .put("windowStart",JSONObject.NULL).put("windowEnd",JSONObject.NULL).put("wholeDay",false)
        .put("totalKcal",JSONObject.NULL).put("activeKcal",JSONObject.NULL)
        .put("totalOriginCount",0).put("coverageProof",false).put("through",JSONObject.NULL)
    private fun handleHealth(req:BridgeRequest.Request, reply:JavaScriptReplyProxy) {
        if(healthBusy) {
            safeReply(reply, if(req.method=="readSelectedDay") noRead(req,"error") else basicStatus(req,"error"))
            return
        }
        healthBusy = true
        if(req.method=="requestConsent") {
            scope.launch {
                val initial = statusResponse(req)
                if(initial.optString("status")!="available" ||
                   (initial.optBoolean("grantedTotal") && initial.optBoolean("grantedActive"))) {
                    safeReply(reply,initial);healthBusy=false;return@launch
                }
                val dialog=AlertDialog.Builder(this@MainActivity)
                    .setTitle("Optional Health Connect access")
                    .setMessage("Read total and active energy for selected days only. Data stays on this device. You can decline; manual entry remains available.")
                    .setNegativeButton("Not now") { _,_ -> safeReply(reply,initial);healthBusy=false }
                    .setPositiveButton("Continue") { _,_ ->
                        consent=req to reply
                        try {permissionRequester.launch(HealthConnectDayReader.READ_PERMISSIONS)}
                        catch (_:Exception) {consent=null;safeReply(reply,basicStatus(req,"error"));healthBusy=false}
                    }
                    .setOnCancelListener {safeReply(reply,initial);healthBusy=false}
                if(!isFinishing && !isDestroyed) dialog.show()
                else healthBusy=false
            }
            return
        }
        scope.launch {
            try {
                val response = if(req.method=="status") statusResponse(req) else {
                    try {
                        if(sdkStatus()!="available") noRead(req,"unavailable")
                        else withTimeout(45000) { withContext(Dispatchers.IO) {
                            val zone=ZoneId.systemDefault(); val now=Instant.now()
                            HealthConnectDayReader(HealthConnectClient.getOrCreate(this@MainActivity)).readSelectedDay(req.id,req.date.toString(),zone,now)
                        } }
                    } catch(e:CancellationException) {
                        if(e is TimeoutCancellationException) noRead(req,"error") else throw e
                    } catch(_:Exception) {noRead(req,"error")}
                }
                safeReply(reply,response)
            } finally {healthBusy=false}
        }
    }
    private fun backupResponse(id:String,state:String)=JSONObject().put("version",1).put("id",id).put("method","saveBackup").put("status",state)
    private fun handleBackup(raw:String, reply:JavaScriptReplyProxy) {
        // Explicit only; bounded JSON text from the immutable local UI. Never write arbitrary paths.
        if(raw.length > MAX_BACKUP * 2) return
        val obj=try {JSONObject(raw)} catch (_:Exception){return}
        val id=obj.opt("id") as? String ?: return
        if(!Regex("[A-Za-z0-9_-]{1,80}").matches(id) || obj.opt("method")!="saveBackup" ||
            (obj.opt("version") as? Number)?.toDouble()!=1.0 || obj.keys().asSequence().toSet()!=setOf("version","id","method","text")) return
        if(backup!=null || files!=null || audioRequest!=null || recorder!=null) {safeReply(reply,backupResponse(id,"error"));return}
        val text=obj.opt("text") as? String ?: return
        val bytes=text.toByteArray(Charsets.UTF_8)
        if(bytes.size !in 2..MAX_BACKUP) {safeReply(reply,backupResponse(id,"error"));return}
        if(try {JSONObject(text);false} catch (_:Exception) {true}) {safeReply(reply,backupResponse(id,"error"));return}
        backup=Backup(id,bytes,reply)
        try {backupChooser.launch("EatTrio-backup-"+LocalDate.now()+".json")}
        catch (_:Exception) {bytes.fill(0);backup=null;safeReply(reply,backupResponse(id,"error"))}
    }
    override fun onResume() {
        super.onResume()
        if (::updater.isInitialized) updater.foreground()
    }
    override fun onPause() {
        if (::updater.isInitialized) updater.background()
        super.onPause()
    }
    override fun onStop() {
        // A system permission prompt can pause the activity; only an actual recording is discarded on stop.
        if (recorder != null) discardAudio()
        super.onStop()
    }
    override fun onDestroy() {
        if (::updater.isInitialized) updater.destroy()
        if (::nativeAi.isInitialized) nativeAi.close()
        discardAudio()
        files?.onReceiveValue(null);files=null
        cameraUri?.let { revokeUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) }
        cameraFile?.delete(); cameraFile = null; cameraUri = null
        deliveredCameraFiles.forEach { it.delete() }; deliveredCameraFiles.clear()
        backup?.bytes?.fill(0);backup=null
        consent=null
        scope.cancel()
        if(::web.isInitialized){web.stopLoading();web.destroy()}
        super.onDestroy()
    }
    companion object {
        const val LOCAL_INDEX="https://appassets.androidplatform.net/assets/index.html"
        const val MAX_BACKUP=10*1024*1024
        const val MAX_CAMERA_BYTES=12L*1024*1024
        const val CAMERA_CACHE_AGE=10*60*1000L
        const val MAX_CAMERA_FILES=8
        const val CSP="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self'; connect-src 'none'; worker-src 'none'; manifest-src 'self'; object-src 'none'; frame-ancestors 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'"
    }
}
