package org.nafiev.eattrio

import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.os.Build
import android.view.WindowInsets
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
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
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var healthBusy = false
    private var consent: Pair<BridgeRequest.Request, JavaScriptReplyProxy>? = null
    private var files: ValueCallback<Array<Uri>>? = null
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
    private val fileChooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val cb = files
        files = null
        val uri = result.data?.data
        val accepted = if(result.resultCode == RESULT_OK && result.data?.clipData == null &&
            uri?.scheme == "content") arrayOf(uri) else null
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
        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web = WebView(this)
        WebView.setWebContentsDebuggingEnabled(false)
        web.settings.apply {
            javaScriptEnabled = true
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
                val active = view.url?.let(Uri::parse)
                if(files != null || backup != null || active == null || !isLocal(active) || active.path != "/assets/index.html" ||
                    params.mode != FileChooserParams.MODE_OPEN) {callback.onReceiveValue(null);return true}
                val accept = params.acceptTypes.flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
                val mime = when {
                    accept.isNotEmpty() && accept.all { it.startsWith("image/") || it in setOf(".png",".jpg",".jpeg",".webp",".heic") } -> "image/*"
                    accept.isNotEmpty() && accept.all { it == "application/json" || it == ".json" } -> "application/json"
                    else -> {callback.onReceiveValue(null);return true}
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
            override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "EatTrioNative", setOf(BridgeRequest.LOCAL_ORIGIN)) { _, message, origin, mainFrame, reply ->
                val raw = message.data ?: return@addWebMessageListener
                val req = try { BridgeRequest.parse(raw, origin.toString(), mainFrame, LocalDate.now()) }
                    catch (_: Exception) { return@addWebMessageListener }
                handleHealth(req, reply)
            }
            WebViewCompat.addWebMessageListener(web, "EatTrioBackup", setOf(BridgeRequest.LOCAL_ORIGIN)) { _, message, origin, mainFrame, reply ->
                if (mainFrame && origin.toString() == BridgeRequest.LOCAL_ORIGIN) {
                    val raw = message.data ?: return@addWebMessageListener
                    handleBackup(raw, reply)
                }
            }
        }
        // targetSdk36 enforces edge-to-edge on recent Android; keep controls away from system bars.
        web.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val system = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                view.setPadding(system.left, system.top, system.right, system.bottom)
            } else {
                @Suppress("DEPRECATION")
                view.setPadding(insets.systemWindowInsetLeft,insets.systemWindowInsetTop,insets.systemWindowInsetRight,insets.systemWindowInsetBottom)
            }
            insets
        }
        setContentView(web)
        web.requestApplyInsets()
        web.loadUrl(LOCAL_INDEX)
    }
    private fun isLocal(uri: Uri): Boolean =
        uri.scheme == "https" && uri.host == "appassets.androidplatform.net" &&
            uri.port in listOf(-1,443) && uri.userInfo == null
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
        if(backup!=null || files!=null) {safeReply(reply,backupResponse(id,"error"));return}
        val text=obj.opt("text") as? String ?: return
        val bytes=text.toByteArray(Charsets.UTF_8)
        if(bytes.size !in 2..MAX_BACKUP) {safeReply(reply,backupResponse(id,"error"));return}
        if(try {JSONObject(text);false} catch (_:Exception) {true}) {safeReply(reply,backupResponse(id,"error"));return}
        backup=Backup(id,bytes,reply)
        try {backupChooser.launch("EatTrio-backup-"+LocalDate.now()+".json")}
        catch (_:Exception) {bytes.fill(0);backup=null;safeReply(reply,backupResponse(id,"error"))}
    }
    override fun onDestroy() {
        files?.onReceiveValue(null);files=null
        backup?.bytes?.fill(0);backup=null
        consent=null
        scope.cancel()
        if(::web.isInitialized){web.stopLoading();web.destroy()}
        super.onDestroy()
    }
    companion object {
        const val LOCAL_INDEX="https://appassets.androidplatform.net/assets/index.html"
        const val MAX_BACKUP=10*1024*1024
        const val CSP="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; worker-src 'none'; manifest-src 'self'; object-src 'none'; frame-ancestors 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'"
    }
}
