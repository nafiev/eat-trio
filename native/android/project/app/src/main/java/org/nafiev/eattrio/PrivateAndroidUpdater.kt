package org.nafiev.eattrio

import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.webkit.JavaScriptReplyProxy
import kotlinx.coroutines.*
import org.json.JSONObject
import java.io.File
import java.net.UnknownHostException
import java.net.SocketTimeoutException
import java.security.KeyStore
import java.security.MessageDigest

/** Anonymous, read-only GitHub release updates. No account, token, or diary data. */
internal class PublicAndroidUpdater(private val activity:MainActivity,private val transport:PublicUpdateTransport=PublicUpdateHttp()) {
    private val reader=PublicReleaseReader(transport)
    private val prefs=activity.getSharedPreferences("eattrio_public_updates",0)
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private var foreground=false
    private var periodic:Job?=null
    private var busy=false
    private var notBefore=0L
    private var lastAttempt=0L
    private var candidate:PublicReleaseReader.Candidate?=null
    private var ready:Pair<File,PublicReleaseReader.Candidate>?=null
    private var awaitingPermission=false
    private var subscriber:JavaScriptReplyProxy?=null
    private var phase="idle"
    private var message=""
    private var lastCheck=prefs.getLong("lastCheck",0L)
    private var lastSuccess=prefs.getLong("lastSuccess",0L)
    private var lastReceived=prefs.getLong("lastReceived",0L)
    private var receivedName=prefs.getString("receivedName",null)
    private val installedInfo=installed()
    init {
        // Delete only the previous updater's local encrypted data and key.
        // No server authorization revocation or diary changes.
        activity.getSharedPreferences("eattrio_private_updates",0).edit().clear().commit()
        activity.deleteSharedPreferences("eattrio_private_updates")
        runCatching{KeyStore.getInstance("AndroidKeyStore").apply{load(null)}.deleteEntry("eattrio-updater-token-v1")}
        updateDir().listFiles()?.filter{it.isFile&&it.name.startsWith("update-")&&it.name.endsWith(".apk")}?.forEach{it.delete()}
    }
    private fun alive()=!activity.isFinishing&&!activity.isDestroyed
    private fun installed():PackageInfo=activity.packageManager.getPackageInfo(activity.packageName,PackageManager.GET_SIGNING_CERTIFICATES)
    private fun signer(p:PackageInfo):String {
        val sign=p.signingInfo?.apkContentsSigners?:throw IllegalArgumentException()
        require(sign.size==1)
        return PublicUpdatePolicy.hash(sign[0].toByteArray())
    }
    private fun updateDir()=File(activity.cacheDir,"eattrio-updates").apply{mkdirs()}
    private fun status()=JSONObject()
        .put("version",1).put("phase",phase).put("message",message)
        .put("installedName",installedInfo.versionName?:"Unknown").put("installedCode",installedInfo.longVersionCode)
        .put("installedAt",installedInfo.lastUpdateTime).put("lastCheckedAt",lastCheck).put("lastSuccessfulCheckAt",lastSuccess)
        .put("receivedName",receivedName?:JSONObject.NULL).put("receivedAt",lastReceived)
        .put("availableName",candidate?.manifest?.name?:JSONObject.NULL)
        .put("availableCode",candidate?.manifest?.version?:JSONObject.NULL)
    private fun publish(){runCatching{subscriber?.postMessage(status().toString())}}
    private fun setState(next:String,detail:String=""){phase=next;message=detail;publish()}
    fun handle(action:String,reply:JavaScriptReplyProxy,interactive:Boolean){
        subscriber=reply
        when(action){
            "status"->publish()
            "check"->check(true)
            "update"->if(interactive)update()else setState("error","Finish the current Android action, then tap Update again.")
        }
    }
    fun foreground(){
        if(!alive())return
        foreground=true
        periodic?.cancel()
        if(awaitingPermission){
            awaitingPermission=false
            val saved=ready
            if(saved!=null&&activity.packageManager.canRequestPackageInstalls())install(saved)
            else setState("permission-required","Android needs permission to install app updates. Tap Update to open Settings.")
        }else check(false)
        periodic=scope.launch{
            while(isActive&&foreground){
                delay(PublicUpdatePolicy.CHECK_INTERVAL_MS)
                if(foreground) check(false)
            }
        }
    }
    fun background(){foreground=false;periodic?.cancel();periodic=null}
    fun destroy(){background();subscriber=null;scope.cancel()}
    private fun check(explicit:Boolean){
        if(!foreground||!alive()||busy)return
        val now=SystemClock.elapsedRealtime()
        if(now<notBefore){if(explicit)setState("error","Update service is temporarily rate-limited. Retry later.");return}
        // Coalesce rapid activity switches and duplicate taps, not normal resume
        // checks or the 30-minute visible timer.
        if(!PublicUpdatePolicy.canCheck(now,lastAttempt,notBefore,explicit)){publish();return}
        lastAttempt=now;busy=true
        lastCheck=System.currentTimeMillis();prefs.edit().putLong("lastCheck",lastCheck).apply()
        setState("checking","Checking for updates…")
        scope.launch{
            try{
                val result=withContext(Dispatchers.IO){
                    val app=installed();require(app.packageName==PublicUpdatePolicy.PACKAGE)
                    reader.latest(app.longVersionCode,signer(app))
                }
                lastSuccess=System.currentTimeMillis();prefs.edit().putLong("lastSuccess",lastSuccess).apply()
                candidate=result
                if(ready?.second!=result){ready?.first?.delete();ready=null}
                if(result==null)setState("current","This is the latest available verified version.")
                else if(ready!=null)setState("ready","Verified update is downloaded. Tap Update to install.")
                else setState("available","A new verified version is available.")
            }catch(e:CancellationException){throw e}
            catch(e:PublicUpdateHttpError){
                notBefore=SystemClock.elapsedRealtime()+e.retryAfter*1000
                setState("error",if(e.status in setOf(403,429)) "Update service is rate-limited. Try again later." else "Update service is unavailable. Your installed app still works.")
            }catch(_:UnknownHostException){setState("offline","Offline. Connect to the internet to check for updates.")}
            catch(_:SocketTimeoutException){setState("offline","Update service timed out. Check your connection and try again.")}
            catch(_:java.io.IOException){setState("offline","Could not reach GitHub. Check your internet connection.")}
            catch(_:Exception){setState("error","Could not verify update metadata. Nothing was installed.")}
            finally{busy=false;publish()}
        }
    }
    private fun validate(file:File,c:PublicReleaseReader.Candidate){
        require(file.length()==c.size&&file.length() in 1L..PublicUpdatePolicy.MAX_APK)
        val md=MessageDigest.getInstance("SHA-256")
        file.inputStream().use{val b=ByteArray(32768);while(true){val n=it.read(b);if(n<0)break;md.update(b,0,n)}}
        require(PublicUpdatePolicy.hex(md.digest())==c.manifest.digest)
        val apk=activity.packageManager.getPackageArchiveInfo(file.absolutePath,PackageManager.GET_SIGNING_CERTIFICATES)?:throw IllegalArgumentException()
        val app=installed()
        require(apk.packageName==PublicUpdatePolicy.PACKAGE&&app.packageName==apk.packageName&&apk.longVersionCode==c.manifest.version&&apk.longVersionCode>app.longVersionCode&&apk.versionName==c.manifest.name&&signer(apk)==signer(app)&&signer(apk)==c.manifest.signer)
    }
    private fun update(){
        if(!foreground||!alive()||busy)return
        val c=candidate?:run{check(true);return}
        val saved=ready
        if(saved!=null&&saved.second==c&&saved.first.isFile){install(saved);return}
        if(SystemClock.elapsedRealtime()<notBefore){setState("error","Update service is temporarily rate-limited. Retry later.");return}
        busy=true;setState("downloading","Downloading and verifying the update…")
        scope.launch{
            var temp:File?=null
            var verified:Pair<File,PublicReleaseReader.Candidate>?=null
            try{
                verified=withContext(Dispatchers.IO){
                    val f=File.createTempFile("update-",".apk",updateDir());temp=f
                    f.outputStream().use{require(transport.asset(c.assetId,PublicUpdatePolicy.MAX_APK,it)==c.size)}
                    validate(f,c);f to c
                }
                ready?.first?.delete();ready=verified
                temp=null
                lastReceived=System.currentTimeMillis();receivedName=c.manifest.name
                prefs.edit().putLong("lastReceived",lastReceived).putString("receivedName",receivedName).apply()
                setState("ready","Verified update downloaded.")
            }catch(e:CancellationException){throw e}
            catch(e:PublicUpdateHttpError){notBefore=SystemClock.elapsedRealtime()+e.retryAfter*1000;setState("error","Update download is unavailable. Nothing installed.")}
            catch(_:UnknownHostException){setState("offline","Offline. Reconnect, then tap Update again.")}
            catch(_:java.io.IOException){setState("error","Could not download the update. Check the connection and free storage.")}
            catch(_:Exception){setState("error","Download or signature verification failed. Nothing installed.")}
            finally{temp?.delete();busy=false;publish()}
            verified?.let{if(foreground&&alive())install(it)}
        }
    }
    private fun install(saved:Pair<File,PublicReleaseReader.Candidate>){
        if(!foreground||!alive()||busy)return
        busy=true
        scope.launch{
            try{
                withContext(Dispatchers.IO){validate(saved.first,saved.second)}
                if(!foreground||!alive()){setState("ready","Verified update is ready to install.");return@launch}
                if(!activity.packageManager.canRequestPackageInstalls()){
                    setState("permission-required","Allow EatTrio to install app updates in Android Settings.")
                    awaitingPermission=true
                    activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.packageName)))
                    return@launch
                }
                val uri=FileProvider.getUriForFile(activity,activity.packageName+".updates",saved.first)
                activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                // The installer always requires Android's system confirmation.
                setState("installer-opened","Confirm the update in Android. If you cancelled, tap Update to retry.")
            }catch(e:CancellationException){throw e}
            catch(_:Exception){awaitingPermission=false;setState("error","Android could not open the verified update.")}
            finally{busy=false;publish()}
        }
    }
}
