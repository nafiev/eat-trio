package org.nafiev.eattrio

import androidx.webkit.JavaScriptReplyProxy
import android.util.Base64
import kotlinx.coroutines.*
import org.json.JSONObject
import java.net.URI
import javax.net.ssl.HttpsURLConnection
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicReference

internal class NativeAiBridge(private val activity:MainActivity) {
    private data class Route(val consent:String?,val limit:Int,val voice:Boolean=false,val model:String?=null)
    private val routes=mapOf(
        "/api/capabilities" to Route(null,0),
        "/api/v2/capabilities" to Route(null,0),
        "/api/v2/analyze-text" to Route("text",13000),
        "/api/v2/analyze-photo" to Route("photo",2120000),
        "/api/analyze-text" to Route("text",13000),
        "/api/analyze-photo" to Route("photo",2120000),
        "/api/transcribe" to Route("voice",1440044,true),
        "/api/fallback-analyze-text" to Route("groq-text",13000,false,"openai/gpt-oss-120b"),
        "/api/fallback-transcribe" to Route("groq-voice",1440044,true,"whisper-large-v3")
    )
    private val endpoint="https://eat-trio.pages.dev"
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private var current:String?=null
    private var job:Job?=null
    private val connection=AtomicReference<HttpsURLConnection?>(null)
    fun close(){scope.cancel();connection.getAndSet(null)?.disconnect();current=null}
    fun handle(raw:String,reply:JavaScriptReplyProxy){
        if(raw.length>4_500_000)return
        val v=runCatching{JSONObject(raw)}.getOrNull()?:return
        val id=v.opt("id") as? String?:return
        if(!id.matches(Regex("[a-zA-Z0-9_-]{1,80}"))||v.optInt("version")!=1)return
        if(v.optString("method")=="cancel"&&v.keys().asSequence().toSet()==setOf("version","id","method")){
            if(current==id){job?.cancel();connection.getAndSet(null)?.disconnect()};return
        }
        fun send(status:Int,body:String){runCatching{reply.postMessage(JSONObject().put("version",1).put("id",id).put("method","response").put("status",status).put("body",body).toString())}}
        val error="{\"error\":\"Transport unavailable\"}"
        if(current!=null){send(503,error);return}
        if(v.keys().asSequence().toSet()!=setOf("version","id","method","path","consent","body"))return
        val path=v.opt("path") as? String?:return
        val route=routes[path]?:return
        val method=if(route.consent==null)"GET" else "POST"
        if(v.optString("method")!=method|| (if(route.consent==null)!v.isNull("consent") else v.optString("consent")!=route.consent))return
        val body=v.opt("body") as? String?:return
        val bytes=try{
            when{
                method=="GET" -> {require(body.isEmpty());ByteArray(0)}
                route.voice -> {require(body.length<=1_920_060);Base64.decode(body,Base64.NO_WRAP).also{require(it.size in 3244..route.limit)}}
                else -> {require(JSONObject(body).opt("consent")==true);body.toByteArray(Charsets.UTF_8).also{require(it.size in 1..route.limit)}}
            }
        }catch(_:Exception){send(400,"{\"code\":\"AI_REQUEST_INVALID\"}");return}
        current=id
        job=scope.launch{
            try{
                val result=withContext(Dispatchers.IO){
                    ensureActive()
                    val c=URI(endpoint+path).toURL().openConnection() as HttpsURLConnection
                    connection.set(c)
                    try{
                        ensureActive()
                        c.instanceFollowRedirects=false;c.connectTimeout=10000;c.readTimeout=60000
                        c.useCaches=false;c.requestMethod=method;c.setRequestProperty("Accept","application/json")
                        if(method=="POST"){
                            c.doOutput=true;c.setRequestProperty("Origin",endpoint)
                            c.setRequestProperty("X-EatTrio-Consent",route.consent!!)
                            c.setRequestProperty("Content-Type",if(route.voice)"audio/wav" else "application/json")
                            if(route.consent=="voice")c.setRequestProperty("X-EatTrio-Voice-Provider","cloudflare-whisper-v3-turbo")
                            route.model?.let{c.setRequestProperty("X-EatTrio-Fallback-Model",it)}
                            c.setFixedLengthStreamingMode(bytes.size);c.outputStream.use{it.write(bytes)}
                        }
                        val status=c.responseCode
                        require(status in 200..299||status in 400..599)
                        require(c.contentType?.lowercase()?.startsWith("application/json")==true)
                        val stream=if(status in 200..299)c.inputStream else c.errorStream
                        val out=ByteArrayOutputStream();requireNotNull(stream).use{input->val b=ByteArray(4096);while(true){val n=input.read(b);if(n<0)break;require(out.size()+n<=16000);out.write(b,0,n)}}
                        val result=out.toString("UTF-8");JSONObject(result);status to result
                    }finally{connection.compareAndSet(c,null);c.disconnect()}
                }
                send(result.first,result.second)
            }catch(e:CancellationException){throw e}catch(_:Exception){send(503,error)}
            finally{bytes.fill(0);current=null;job=null}
        }
    }
}
