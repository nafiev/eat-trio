package org.nafiev.eattrio

import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.FileProvider
import kotlinx.coroutines.*
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class UpdateTokenVault(private val activity:MainActivity) {
    private val prefs=activity.getSharedPreferences("eattrio_private_updates",0)
    private val alias="eattrio-updater-token-v1"
    private fun key():SecretKey {
        val ks=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
        (ks.getKey(alias,null) as? SecretKey)?.let{return it}
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply{
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build())
        }.generateKey()
    }
    fun read():PrivateUpdatePolicy.Token? {
        val raw=prefs.getString("enc",null)?:return null
        return try {
            val bytes=Base64.decode(raw,Base64.NO_WRAP);require(bytes.size in 29..8192)
            val cipher=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,bytes.copyOfRange(0,12)))}
            val clear=cipher.doFinal(bytes.copyOfRange(12,bytes.size))
            try{PrivateUpdatePolicy.Token.stored(JSONObject(clear.toString(Charsets.UTF_8)))}finally{clear.fill(0)}
        }catch(_:Exception){clear();null}
    }
    fun save(token:PrivateUpdatePolicy.Token) {
        val cipher=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.ENCRYPT_MODE,key())}
        require(cipher.iv.size==12)
        val clear=token.json().toByteArray()
        try{val bytes=cipher.iv+cipher.doFinal(clear);require(prefs.edit().putString("enc",Base64.encodeToString(bytes,Base64.NO_WRAP)).commit())}finally{clear.fill(0)}
    }
    fun clear(){prefs.edit().remove("enc").commit();runCatching{KeyStore.getInstance("AndroidKeyStore").apply{load(null)}.deleteEntry(alias)}}
    fun prompted()=prefs.getBoolean("connectPrompted",false)
    fun markPrompted(){prefs.edit().putBoolean("connectPrompted",true).apply()}
}

internal class PrivateAndroidUpdater(private val activity:MainActivity,private val clientId:String,repo:String,ownerId:Long,transport:UpdateHttp?=null) {
    private val config=PrivateUpdatePolicy.Config(repo,ownerId)
    private val http=transport?:PrivateUpdateHttp(config)
    private val vault=UpdateTokenVault(activity)
    private val reader=PrivateReleaseReader(http,config)
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private var busy=false
    private var foreground=false
    private var lastCheck=0L
    private var notBefore=0L
    private var promptedVersion=-1L
    private var currentCandidate:PrivateReleaseReader.Candidate?=null
    private var localReady:Pair<File,PrivateReleaseReader.Candidate>?=null
    private var dialog:AlertDialog?=null
    private val enabled get()=config.valid&&clientId.isNotBlank()&&PrivateUpdatePolicy.clientPattern.matches(clientId)
    private fun alive()=foreground&&!activity.isFinishing&&!activity.isDestroyed
    private fun show(title:String,message:String,positive:String="OK",action:()->Unit={}):Boolean {
        if(!alive()||dialog?.isShowing==true)return false
        val next=AlertDialog.Builder(activity).setTitle(title).setMessage(message)
            .setPositiveButton(positive){_,_->dialog=null;action()}.setNegativeButton("Not now",null).create()
        dialog=next;next.show();return true
    }
    fun foreground(){
        foreground=true
        if(!enabled)return
        val ready=localReady
        if(ready!=null&&activity.packageManager.canRequestPackageInstalls()){
            show("Update ready","The verified update is ready. Android will ask you to confirm installation.","Install"){launchInstaller(ready.first,ready.second)};return
        }
        if(!vault.prompted()){
            if(show("Private EatTrio updates","Connect your GitHub account once to receive private owner-only updates. No diary information is sent.","Connect"){login()}) vault.markPrompted()
            return
        }
        if(vault.read()!=null)check(false)
    }
    fun background(){foreground=false;dialog?.dismiss();dialog=null}
    fun destroy(){background();scope.cancel()}
    fun menu(){
        if(!enabled){show("Private updates","Updates are not configured in this build.");return}
        if(dialog?.isShowing==true||!alive())return
        val connected=vault.read()!=null
        val ready=localReady
        val choices=if(connected) (if(ready==null) arrayOf("Check now","Disconnect GitHub") else arrayOf("Install downloaded update","Check now","Disconnect GitHub")) else arrayOf("Connect GitHub")
        dialog=AlertDialog.Builder(activity).setTitle("Private updates").setItems(choices){_,which->
            dialog=null
            when(choices[which]){
                "Connect GitHub"->login()
                "Install downloaded update"->if(ready!=null)launchInstaller(ready.first,ready.second)
                "Check now"->check(true)
                else->{vault.clear();currentCandidate=null;localReady?.first?.delete();localReady=null;show("Disconnected","Saved credentials removed. To revoke server-side authorization, open GitHub settings.")}
            }
        }.setNegativeButton("Close",null).create().also{it.show()}
    }
    private fun refresh():PrivateUpdatePolicy.Token {
        val now=System.currentTimeMillis()
        val t=vault.read()?:throw IllegalArgumentException()
        if(t.expires>now+120000)return t
        if(t.refreshExpires<=now){vault.clear();throw IllegalArgumentException()}
        val v=http.post("/login/oauth/access_token",mapOf("client_id" to clientId,"grant_type" to "refresh_token","refresh_token" to t.refresh))
        if(v.has("error")){vault.clear();throw IllegalArgumentException()}
        val n=PrivateUpdatePolicy.Token.parse(v,now)
        vault.save(n);return n
    }
    fun login(){
        if(!enabled||busy||!alive())return
        busy=true
        scope.launch {
            var codeDialog:AlertDialog?=null
            try {
                val start=withContext(Dispatchers.IO){http.post("/login/device/code",mapOf("client_id" to clientId,"scope" to "offline_access"))}
                val code=start.getString("user_code");val device=start.getString("device_code");val uri=start.getString("verification_uri")
                require(code.matches(Regex("[A-Z0-9-]{4,16}")) && device.length in 16..1024 && uri=="https://github.com/login/device")
                val expires=start.getLong("expires_in").coerceIn(1,900);var interval=start.getLong("interval").coerceIn(5,60)
                val deadline=SystemClock.elapsedRealtime()+expires*1000;var cancelled=false
                if(!alive())return@launch
                codeDialog=AlertDialog.Builder(activity).setTitle("Connect GitHub").setMessage("Open GitHub and enter code $code. Only approve the EatTrio private updater.").setPositiveButton("Open GitHub",null).setNegativeButton("Cancel"){_,_->cancelled=true}.setOnCancelListener{cancelled=true}.create()
                codeDialog?.show()
                codeDialog?.getButton(AlertDialog.BUTTON_POSITIVE)?.setOnClickListener{
                    runCatching{activity.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/login/device")))}
                }
                while(!cancelled&&SystemClock.elapsedRealtime()<deadline){
                    delay(interval*1000)
                    if(cancelled)break
                    val v=withContext(Dispatchers.IO){http.post("/login/oauth/access_token",mapOf("client_id" to clientId,"device_code" to device,"grant_type" to "urn:ietf:params:oauth:grant-type:device_code"))}
                    when(v.optString("error")){
                        "authorization_pending"->continue
                        "slow_down"->{interval=(interval+5).coerceAtMost(60);continue}
                        ""->{val t=PrivateUpdatePolicy.Token.parse(v,System.currentTimeMillis());withContext(Dispatchers.IO){reader.verifyAcl(t.access);vault.save(t)};codeDialog?.dismiss();codeDialog=null;break}
                        else->throw IllegalArgumentException()
                    }
                }
                if(vault.read()==null&&!cancelled)show("Connection unavailable","Login expired or was not approved. Retry from Private updates.")
            }catch(e:CancellationException){throw e}catch(_:Exception){show("Connection unavailable","GitHub login or private repository access could not be verified.")}
            finally{codeDialog?.dismiss();busy=false}
            if(vault.read()!=null&&alive())check(true)
        }
    }
    private fun installed():PackageInfo = activity.packageManager.getPackageInfo(activity.packageName,PackageManager.GET_SIGNING_CERTIFICATES)
    private fun signer(p:PackageInfo):String {
        val sign=p.signingInfo?.apkContentsSigners?:throw IllegalArgumentException()
        require(sign.size==1)
        return PrivateUpdatePolicy.hash(sign[0].toByteArray())
    }
    fun check(explicit:Boolean){
        if(!enabled||busy||!alive())return
        val now=SystemClock.elapsedRealtime()
        if(now<notBefore||(lastCheck!=0L&&now-lastCheck<(if(explicit)30_000L else 15*60_000L))){
            if(explicit)show("Please wait","GitHub update checks are temporarily limited.")
            return
        }
        busy=true;lastCheck=now
        scope.launch {
            try{
                val result=withContext(Dispatchers.IO){
                    val t=refresh();val app=installed();require(app.packageName==PrivateUpdatePolicy.PACKAGE);reader.latest(t.access,app.longVersionCode,signer(app))
                }
                currentCandidate=result
                if(result==null){if(explicit)show("Up to date","No newer verified private release found.");return@launch}
                if(explicit||promptedVersion!=result.manifest.version){
                    if(show("EatTrio update available","Version ${result.manifest.name}. Download privately from GitHub, verify, and open Android's installer.","Download & install"){download(result)}) promptedVersion=result.manifest.version
                }
            }catch(e:CancellationException){throw e}catch(e:UpdateHttpError){
                if(e.status==401){vault.clear();show("Connect again","GitHub authorization expired or was revoked.","Connect"){login()}}
                else{notBefore=SystemClock.elapsedRealtime()+e.retryAfter*1000;if(explicit)show("Update unavailable","GitHub is temporarily unavailable. Retry later.")}
            }catch(_:Exception){if(vault.read()==null)show("Connect again","GitHub authorization is unavailable.","Connect"){login()} else if(explicit)show("Update unavailable","Could not verify private access or release metadata. No update was installed.")}
            finally{busy=false}
        }
    }
    private fun validate(file:File,c:PrivateReleaseReader.Candidate){
        require(file.length()==c.size && file.length() in 1..PrivateUpdatePolicy.MAX_APK)
        val md=MessageDigest.getInstance("SHA-256");file.inputStream().use{val b=ByteArray(32768);while(true){val n=it.read(b);if(n<0)break;md.update(b,0,n)}}
        require(PrivateUpdatePolicy.hex(md.digest())==c.manifest.digest)
        val pm=activity.packageManager
        val apk=pm.getPackageArchiveInfo(file.absolutePath,PackageManager.GET_SIGNING_CERTIFICATES)?:throw IllegalArgumentException()
        val app=installed()
        require(apk.packageName==PrivateUpdatePolicy.PACKAGE && app.packageName==apk.packageName && apk.longVersionCode==c.manifest.version && apk.longVersionCode>app.longVersionCode && apk.versionName==c.manifest.name && signer(apk)==signer(app) && signer(apk)==c.manifest.signer)
    }
    private fun download(candidate:PrivateReleaseReader.Candidate){
        if(busy||!alive())return
        busy=true
        var downloadJob:Job?=null
        val progress=AlertDialog.Builder(activity).setTitle("Downloading update")
            .setMessage("Downloading the private APK and verifying its checksum and signing identity. Keep EatTrio open.")
            .setNegativeButton("Cancel"){_,_->downloadJob?.cancel()}
            .setOnCancelListener{downloadJob?.cancel()}.create()
        dialog=progress;progress.show()
        downloadJob=scope.launch {
            var file:File?=null
            var ready:File?=null
            var failed=false
            try {
                ready=withContext(Dispatchers.IO){
                    val t=refresh();reader.verifyAcl(t.access)
                    val dir=File(activity.cacheDir,"eattrio-updates").apply{mkdirs()}
                    dir.listFiles()?.filter{it.isFile&&it.name.startsWith("update-")&&it.name.endsWith(".apk")&&System.currentTimeMillis()-it.lastModified()>86_400_000L}?.forEach{it.delete()}
                    val f=File.createTempFile("update-",".apk",dir);file=f
                    f.outputStream().use{require(http.asset(candidate.assetId,t.access,PrivateUpdatePolicy.MAX_APK,it)==candidate.size)}
                    validate(f,candidate);f
                }
                localReady?.first?.delete();localReady=requireNotNull(ready) to candidate
                file=null
            }catch(e:CancellationException){throw e}catch(_:Exception){failed=true}
            finally{progress.dismiss();if(dialog===progress)dialog=null;file?.delete();busy=false}
            if(failed)show("Update rejected","The download, package identity, version or signer could not be verified.")
            else ready?.let{if(alive())launchInstaller(it,candidate)}
        }
    }
    private fun launchInstaller(file:File,c:PrivateReleaseReader.Candidate){
        if(!alive())return
        try {
            validate(file,c)
            if(!activity.packageManager.canRequestPackageInstalls()){
                show("Allow installs","Android requires you to allow EatTrio to open the system installer. Return to EatTrio when done.","Open Settings"){activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.packageName)))}
                return
            }
            val uri=FileProvider.getUriForFile(activity,activity.packageName+".updates",file)
            val intent=Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            activity.startActivity(intent)
            // Do not immediately re-open Android's installer if the user cancels it.
            // The private cache file survives long enough for the installer to read.
            localReady=null
        }catch(_:Exception){show("Installation unavailable","Android could not open the verified update.")}
    }
}

