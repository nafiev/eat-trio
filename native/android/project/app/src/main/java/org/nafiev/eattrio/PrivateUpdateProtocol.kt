package org.nafiev.eattrio

import org.json.JSONObject
import org.json.JSONArray
import java.io.InputStream
import java.io.OutputStream
import java.io.ByteArrayOutputStream
import java.net.URI
import java.net.URLEncoder
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

internal object PrivateUpdatePolicy {
    const val PACKAGE = "org.nafiev.eattrio"
    const val MAX_APK = 50L * 1024 * 1024
    val digestPattern = Regex("[0-9a-f]{64}")
    val clientPattern = Regex("[A-Za-z0-9_.-]{8,100}")
    data class Config(val repo:String,val ownerId:Long) {
        val valid:Boolean get() = ownerId>0 && repo.matches(Regex("[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?/[A-Za-z0-9][A-Za-z0-9._-]{0,99}")) && !repo.contains("..")
        val owner:String get() = repo.substringBefore("/")
    }
    fun allowed(uri:URI, assetRedirect:Boolean=false):Boolean = uri.scheme=="https" && uri.userInfo==null && uri.fragment==null && uri.port in listOf(-1,443) && (if(assetRedirect) uri.host in setOf("release-assets.githubusercontent.com","objects.githubusercontent.com","github-releases.githubusercontent.com") else uri.host in setOf("api.github.com","github.com"))
    fun safeName(v:String)=v.matches(Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,120}\\.apk"))&&!v.contains("..")
    fun hex(bytes:ByteArray)=bytes.joinToString("") { "%02x".format(it) }
    fun hash(bytes:ByteArray)=hex(MessageDigest.getInstance("SHA-256").digest(bytes))
    fun copyBounded(src:InputStream,dst:OutputStream,max:Long):Long {val b=ByteArray(32768);var n=0L;while(true){val c=src.read(b);if(c<0)break;n+=c;require(n<=max);dst.write(b,0,c)};return n}
    data class Manifest(val version:Long,val name:String,val asset:String,val digest:String,val signer:String)
    fun manifest(v:JSONObject,current:Long,signer:String):Manifest {
        require(v.keys().asSequence().toSet()==setOf("package","versionCode","versionName","file","sha256","certificateSha256","source"))
        require(v.getString("package")==PACKAGE)
        val code=v.get("versionCode");require(code is Int||code is Long)
        val version=v.getLong("versionCode");val name=v.getString("versionName");val asset=v.getString("file");val hash=v.getString("sha256");val cert=v.getString("certificateSha256")
        require(version in 1..Int.MAX_VALUE.toLong() && name.length in 1..80 && safeName(asset) && digestPattern.matches(hash) && digestPattern.matches(cert) && cert==signer)
        val source=v.get("source");require(source is String && source.length in 1..200)
        return Manifest(version,name,asset,hash,cert)
    }
    data class Token(val access:String,val refresh:String,val expires:Long,val refreshExpires:Long) {
        fun json()=JSONObject().put("a",access).put("r",refresh).put("e",expires).put("re",refreshExpires).toString()
        companion object {
            fun parse(v:JSONObject,now:Long):Token {
                require(v.getString("token_type").equals("bearer",true) && v.optString("scope","").isEmpty())
                val a=v.getString("access_token");val r=v.getString("refresh_token")
                val e=v.getLong("expires_in");val re=v.getLong("refresh_token_expires_in")
                require(a.startsWith("ghu_") && r.startsWith("ghr_") && a.length in 12..1024 && r.length in 12..1024 && e in 1..28800 && re in 1..15897600)
                return Token(a,r,now+e*1000,now+re*1000)
            }
            fun stored(v:JSONObject)=Token(v.getString("a"),v.getString("r"),v.getLong("e"),v.getLong("re")).also {require(it.access.startsWith("ghu_")&&it.refresh.startsWith("ghr_"))}
        }
    }
}
internal class UpdateHttpError(val status:Int,val retryAfter:Long):Exception("Update endpoint unavailable")
internal interface UpdateHttp {
    fun objectGet(path:String,token:String):JSONObject
    fun arrayGet(path:String,token:String):JSONArray
    fun post(path:String,params:Map<String,String>):JSONObject
    fun asset(id:Long,token:String,max:Long,dst:OutputStream):Long
}
internal class PrivateUpdateHttp(private val config:PrivateUpdatePolicy.Config):UpdateHttp {
    private fun open(uri:URI,token:String?,method:String,accept:String):HttpsURLConnection {
        require(PrivateUpdatePolicy.allowed(uri,token==null&&uri.host !in setOf("api.github.com","github.com")))
        return (uri.toURL().openConnection() as HttpsURLConnection).apply {instanceFollowRedirects=false;connectTimeout=12000;readTimeout=20000;requestMethod=method;setRequestProperty("Accept",accept);setRequestProperty("User-Agent","EatTrio Android updater");useCaches=false;if(uri.host=="api.github.com")setRequestProperty("X-GitHub-Api-Version","2022-11-28");if(token!=null){require(uri.host=="api.github.com");setRequestProperty("Authorization","Bearer $token")}}
    }
    private fun error(c:HttpsURLConnection):Nothing {
        val retry=(c.getHeaderField("Retry-After")?.toLongOrNull()?:60).coerceIn(1,3600)
        throw UpdateHttpError(c.responseCode,retry)
    }
    private fun get(path:String,token:String):String {require(path.startsWith("/")&&!path.startsWith("//"));val u=URI("https://api.github.com$path");require(u.host=="api.github.com");val c=open(u,token,"GET","application/vnd.github+json");try{if(c.responseCode!=200)error(c);val out=ByteArrayOutputStream();c.inputStream.use{PrivateUpdatePolicy.copyBounded(it,out,1_048_576)};return out.toString("UTF-8")}finally{c.disconnect()}}
    override fun objectGet(path:String,token:String)=JSONObject(get(path,token))
    override fun arrayGet(path:String,token:String)=JSONArray(get(path,token))
    override fun post(path:String,params:Map<String,String>):JSONObject {
        require(path in setOf("/login/device/code","/login/oauth/access_token"))
        val c=open(URI("https://github.com$path"),null,"POST","application/json")
        try{c.doOutput=true;c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");val body=params.entries.joinToString("&"){(k,v)->URLEncoder.encode(k,"UTF-8")+"="+URLEncoder.encode(v,"UTF-8")}.toByteArray();c.setFixedLengthStreamingMode(body.size);c.outputStream.use{it.write(body)};if(c.responseCode!=200)error(c);val out=ByteArrayOutputStream();c.inputStream.use{PrivateUpdatePolicy.copyBounded(it,out,16384)};return JSONObject(out.toString("UTF-8"))}finally{c.disconnect()}
    }
    override fun asset(id:Long,token:String,max:Long,dst:OutputStream):Long {
        require(config.valid&&id>0);var u=URI("https://api.github.com/repos/${config.repo}/releases/assets/$id");var auth:String?=token
        repeat(3){val c=open(u,auth,"GET","application/octet-stream");try{when(c.responseCode){200->{if(c.contentLengthLong>max)throw IllegalArgumentException();return c.inputStream.use{PrivateUpdatePolicy.copyBounded(it,dst,max)}};301,302,303,307,308->{val next=u.resolve(c.getHeaderField("Location")?:throw IllegalArgumentException());require(PrivateUpdatePolicy.allowed(next,true));u=next;auth=null};else->error(c)}}finally{c.disconnect()}}
        throw IllegalArgumentException("Too many redirects")
    }
}
internal class PrivateReleaseReader(private val http:UpdateHttp,private val config:PrivateUpdatePolicy.Config) {
    data class Candidate(val manifest:PrivateUpdatePolicy.Manifest,val assetId:Long,val size:Long)
    fun verifyAcl(token:String) {
        require(config.valid)
        val user=http.objectGet("/user",token)
        require(user.getLong("id")==config.ownerId && user.getString("login").equals(config.owner,true))
        val installs=http.objectGet("/user/installations?per_page=100",token)
        require(installs.getInt("total_count")==1)
        val list=installs.getJSONArray("installations");require(list.length()==1)
        val ins=list.getJSONObject(0);require(ins.getString("repository_selection")=="selected")
        val permissions=ins.getJSONObject("permissions")
        require(permissions.getString("contents")=="read" && permissions.getString("metadata")=="read" && permissions.keys().asSequence().toSet()==setOf("contents","metadata"))
        val repositories=http.objectGet("/user/installations/${ins.getLong("id")}/repositories?per_page=100",token)
        require(repositories.getInt("total_count")==1)
        val rs=repositories.getJSONArray("repositories");require(rs.length()==1)
        val repo=rs.getJSONObject(0)
        require(repo.getString("full_name")==config.repo && repo.getBoolean("private") && repo.getJSONObject("owner").getLong("id")==config.ownerId)
    }
    fun latest(token:String,current:Long,signer:String):Candidate? {
        verifyAcl(token)
        val list=http.arrayGet("/repos/${config.repo}/releases?per_page=10",token);require(list.length()<=10)
        var best:Candidate?=null
        for(i in 0 until list.length()) {
            val release=list.getJSONObject(i)
            if(release.optBoolean("draft",true)||!release.optBoolean("prerelease",false)||!release.optBoolean("immutable",false))continue
            val assets=release.getJSONArray("assets");require(assets.length()<=20)
            val arr=(0 until assets.length()).map{assets.getJSONObject(it)}
            val m=arr.singleOrNull{it.getString("name")=="update.json"}?:continue
            val ms=m.getLong("size");require(ms in 1..16384)
            val out=ByteArrayOutputStream();require(http.asset(m.getLong("id"),token,16384,out)==ms)
            val bytes=out.toByteArray();require(m.getString("digest")=="sha256:"+PrivateUpdatePolicy.hash(bytes))
            val manifest=PrivateUpdatePolicy.manifest(JSONObject(bytes.toString(Charsets.UTF_8)),current,signer)
            if(manifest.version<=current)continue
            val a=arr.singleOrNull{it.getString("name")==manifest.asset}?:throw IllegalArgumentException()
            val asize=a.getLong("size");require(asize in 1..PrivateUpdatePolicy.MAX_APK && a.getString("digest")=="sha256:"+manifest.digest)
            val candidate=Candidate(manifest,a.getLong("id"),asize)
            if(best?.manifest?.version==manifest.version)require(best==candidate)
            if(best==null||manifest.version>best.manifest.version)best=candidate
        }
        return best
    }
}

