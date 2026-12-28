package org.nafiev.eattrio

import org.json.JSONObject
import org.json.JSONArray
import java.io.InputStream
import java.io.OutputStream
import java.io.ByteArrayOutputStream
import java.net.URI
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

internal object PublicUpdatePolicy {
    const val PACKAGE = "org.nafiev.eattrio"
    const val REPO = "nafiev/eat-trio"
    const val MAX_APK = 50L * 1024L * 1024L
    const val CHECK_INTERVAL_MS = 30L * 60L * 1000L
    private val digestPattern = Regex("[0-9a-f]{64}")
    private val sourcePattern = Regex("[0-9a-f]{40}")
    private val versionPattern = Regex("[0-9]+\\.[0-9]+\\.[0-9]+(?:-[A-Za-z0-9][A-Za-z0-9.-]{0,48})?")
    private val redirectHosts = setOf("release-assets.githubusercontent.com","objects.githubusercontent.com","github-releases.githubusercontent.com")
    fun canCheck(now:Long,lastAttempt:Long,notBefore:Long,explicit:Boolean=false)=now>=notBefore&&(lastAttempt==0L||now-lastAttempt>=(if(explicit)5_000L else 30_000L))
    fun releaseTag(tag:String)=tag.startsWith("android-v") && versionPattern.matches(tag.removePrefix("android-v"))
    fun allowed(uri:URI, redirect:Boolean=false):Boolean =
        uri.scheme=="https" && uri.userInfo==null && uri.fragment==null && uri.port in listOf(-1,443) &&
        (if(redirect) uri.host in redirectHosts else uri.host=="api.github.com")
    fun hex(bytes:ByteArray)=bytes.joinToString("") { "%02x".format(it) }
    fun hash(bytes:ByteArray)=hex(MessageDigest.getInstance("SHA-256").digest(bytes))
    fun copyBounded(src:InputStream,dst:OutputStream,max:Long):Long {
        val started=System.nanoTime();val b=ByteArray(32768);var n=0L
        while(true){require(System.nanoTime()-started<120_000_000_000L);val c=src.read(b);if(c<0)break;n+=c;require(n<=max);dst.write(b,0,c)}
        return n
    }
    data class Manifest(val version:Long,val name:String,val asset:String,val digest:String,val signer:String)
    fun manifest(v:JSONObject,tag:String,signer:String):Manifest {
        require(v.keys().asSequence().toSet()==setOf("package","versionCode","versionName","file","sha256","certificateSha256","source"))
        require(v.getString("package")==PACKAGE)
        val code=v.get("versionCode");require(code is Int||code is Long)
        val version=v.getLong("versionCode");val name=v.getString("versionName");val asset=v.getString("file");val hash=v.getString("sha256");val cert=v.getString("certificateSha256")
        require(version in 1..Int.MAX_VALUE.toLong() && versionPattern.matches(name) && tag=="android-v"+name && asset=="eattrio-android-"+name+".apk")
        require(digestPattern.matches(hash) && digestPattern.matches(cert) && cert==signer)
        require(sourcePattern.matches(v.getString("source")))
        return Manifest(version,name,asset,hash,cert)
    }
}
internal class PublicUpdateHttpError(val status:Int,val retryAfter:Long):Exception("Update endpoint unavailable")
internal interface PublicUpdateTransport {
    fun releases():JSONArray
    fun asset(id:Long,max:Long,dst:OutputStream):Long
}
internal class PublicUpdateHttp:PublicUpdateTransport {
    private fun open(uri:URI,redirect:Boolean,accept:String):HttpsURLConnection {
        require(PublicUpdatePolicy.allowed(uri,redirect))
        return (uri.toURL().openConnection() as HttpsURLConnection).apply {
            instanceFollowRedirects=false;connectTimeout=12000;readTimeout=20000
            requestMethod="GET";setRequestProperty("Accept",accept)
            setRequestProperty("User-Agent","EatTrio Android updater");useCaches=false
            if(!redirect)setRequestProperty("X-GitHub-Api-Version","2022-11-28")
        }
    }
    private fun error(c:HttpsURLConnection):Nothing {
        val reset=c.getHeaderField("X-RateLimit-Reset")?.toLongOrNull()?.minus(System.currentTimeMillis()/1000)
        val retry=(c.getHeaderField("Retry-After")?.toLongOrNull()?:reset?:60L).coerceIn(1L,3600L)
        throw PublicUpdateHttpError(c.responseCode,retry)
    }
    override fun releases():JSONArray {
        val uri=URI("https://api.github.com/repos/${PublicUpdatePolicy.REPO}/releases?per_page=10")
        val c=open(uri,false,"application/vnd.github+json")
        try {
            if(c.responseCode!=200)error(c)
            val out=ByteArrayOutputStream();c.inputStream.use{PublicUpdatePolicy.copyBounded(it,out,1_048_576)}
            return JSONArray(out.toString("UTF-8"))
        }finally{c.disconnect()}
    }
    override fun asset(id:Long,max:Long,dst:OutputStream):Long {
        require(id>0 && max in 1L..PublicUpdatePolicy.MAX_APK)
        var u=URI("https://api.github.com/repos/${PublicUpdatePolicy.REPO}/releases/assets/$id")
        var redirect=false
        repeat(3){
            val c=open(u,redirect,"application/octet-stream")
            try {
                when(c.responseCode){
                    200->{if(c.contentLengthLong>max)throw IllegalArgumentException();return c.inputStream.use{PublicUpdatePolicy.copyBounded(it,dst,max)}}
                    301,302,303,307,308->{val next=u.resolve(c.getHeaderField("Location")?:throw IllegalArgumentException());require(PublicUpdatePolicy.allowed(next,true));u=next;redirect=true}
                    else->error(c)
                }
            }finally{c.disconnect()}
        }
        throw IllegalArgumentException("Too many redirects")
    }
}
internal class PublicReleaseReader(private val http:PublicUpdateTransport) {
    data class Candidate(val manifest:PublicUpdatePolicy.Manifest,val assetId:Long,val size:Long)
    fun latest(current:Long,signer:String):Candidate? {
        val list=http.releases();require(list.length()<=10)
        var best:Candidate?=null
        val seen=mutableMapOf<Long,Candidate>()
        for(i in 0 until list.length()) {
            val release=list.getJSONObject(i)
            val tag=release.optString("tag_name")
            if(!PublicUpdatePolicy.releaseTag(tag)||release.opt("draft")!=false||release.opt("immutable")!=true) continue
            val assets=release.getJSONArray("assets");require(assets.length()<=20)
            val arr=(0 until assets.length()).map{assets.getJSONObject(it)}
            val manifests=arr.filter{it.getString("name")=="update.json"}
            require(manifests.size==1)
            val m=manifests.single();val ms=m.getLong("size");require(ms in 1L..16384L && m.getString("state")=="uploaded" && m.getLong("id")>0)
            val out=ByteArrayOutputStream();require(http.asset(m.getLong("id"),16384,out)==ms)
            val bytes=out.toByteArray();require(m.getString("digest")=="sha256:"+PublicUpdatePolicy.hash(bytes))
            val manifest=PublicUpdatePolicy.manifest(JSONObject(bytes.toString(Charsets.UTF_8)),tag,signer)
            if(manifest.version<=current) continue
            val a=arr.singleOrNull{it.getString("name")==manifest.asset}?:throw IllegalArgumentException()
            val asize=a.getLong("size");require(asize in 1L..PublicUpdatePolicy.MAX_APK && a.getString("state")=="uploaded" && a.getString("digest")=="sha256:"+manifest.digest)
            val candidate=Candidate(manifest,a.getLong("id").also{require(it>0)},asize)
            seen[manifest.version]?.let{require(it==candidate)};seen[manifest.version]=candidate
            if(best==null||manifest.version>best.manifest.version)best=candidate
        }
        return best
    }
}
