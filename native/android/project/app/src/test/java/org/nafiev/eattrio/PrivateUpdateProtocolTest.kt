package org.nafiev.eattrio
import org.junit.Assert.*
import org.junit.Test
import org.json.JSONObject
import org.json.JSONArray
import java.io.OutputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.URI

class PrivateUpdateProtocolTest {
    companion object { private val config=PrivateUpdatePolicy.Config("sample-owner/private-test-releases",123456L) }
    private val signer="a".repeat(64)
    private val digest="b".repeat(64)
    private fun manifest(v:Int=3,cert:String=signer)=JSONObject().put("package",PrivateUpdatePolicy.PACKAGE).put("versionName","0.2.3-pilot").put("versionCode",v).put("file","eattrio-android-0.2.3-pilot.apk").put("sha256",digest).put("certificateSha256",cert).put("source","3f55ffd787c6db475f7476cc766a25dc14547887")
    @Test fun allowlistRejectsImpostors() {
        assertTrue(PrivateUpdatePolicy.allowed(URI("https://api.github.com/repos/sample-owner/x")))
        assertFalse(PrivateUpdatePolicy.allowed(URI("https://api.github.com.evil.example/")))
        assertFalse(PrivateUpdatePolicy.allowed(URI("https://api.github.com@evil.example")))
        assertFalse(PrivateUpdatePolicy.allowed(URI("https://api.github.com:444/")))
        assertFalse(PrivateUpdatePolicy.allowed(URI("http://api.github.com/")))
        assertTrue(PrivateUpdatePolicy.allowed(URI("https://release-assets.githubusercontent.com/a?sig=abc"),true))
        assertFalse(PrivateUpdatePolicy.allowed(URI("https://api.github.com/"),true))
    }
    @Test fun repositoryConfigRejectsUnconfiguredAndInjectedPaths() {
        assertTrue(config.valid)
        for(path in listOf("", "owner/repo/other", "owner/../repo", "owner/repo?x=1", "owner/repo%2fother", "https://github.com/repo")) assertFalse(PrivateUpdatePolicy.Config(path,1L).valid)
        assertFalse(PrivateUpdatePolicy.Config("sample-owner/repo",0L).valid)
    }
    @Test fun manifestAndSignerStrict() {
        assertEquals(3L,PrivateUpdatePolicy.manifest(manifest(),2,signer).version)
        assertFails{PrivateUpdatePolicy.manifest(manifest(cert=digest),2,signer)}
        assertFails{PrivateUpdatePolicy.manifest(manifest().put("file","../bad.apk"),2,signer)}
        assertFails{PrivateUpdatePolicy.manifest(manifest().put("versionCode",3.5),2,signer)}
        assertFails{PrivateUpdatePolicy.manifest(manifest().put("extra",1),2,signer)}
    }
    @Test fun tokenExpiryAndBoundedTransfer(){
        val j=JSONObject().put("access_token","ghu_0123456789").put("refresh_token","ghr_0123456789").put("expires_in",28800).put("refresh_token_expires_in",15897600).put("token_type","bearer").put("scope","")
        val t=PrivateUpdatePolicy.Token.parse(j,1000)
        assertEquals(28801000L,t.expires);assertEquals(t,PrivateUpdatePolicy.Token.stored(JSONObject(t.json())))
        assertFails{PrivateUpdatePolicy.Token.parse(j.put("access_token","ghp_0123456789"),1000)}
        assertFails{PrivateUpdatePolicy.copyBounded(ByteArrayInputStream(ByteArray(5)),ByteArrayOutputStream(),4)}
    }
    private class Mock(private val versions:List<Int>,private val privateRepo:Boolean=true,private val immutable:Boolean=true,private val validDigest:Boolean=true,private val owner:Long=config.ownerId):UpdateHttp {
        val bytes=mutableMapOf<Long,ByteArray>()
        override fun objectGet(path:String,token:String):JSONObject {
            require(token=="ghu_mock")
            return when {
                path=="/user"->JSONObject().put("id",owner).put("login",config.owner)
                path.startsWith("/user/installations?")->JSONObject().put("total_count",1).put("installations",JSONArray().put(JSONObject().put("id",11).put("repository_selection","selected").put("permissions",JSONObject().put("contents","read").put("metadata","read"))))
                path.startsWith("/user/installations/11/repositories?")->JSONObject().put("total_count",1).put("repositories",JSONArray().put(JSONObject().put("full_name",config.repo).put("private",privateRepo).put("owner",JSONObject().put("id",config.ownerId))))
                else->error("unexpected")
            }
        }
        override fun arrayGet(path:String,token:String):JSONArray=JSONArray().also{out->
            for(v in versions){
                val hash="b".repeat(64)
                val b=JSONObject().put("package",PrivateUpdatePolicy.PACKAGE).put("versionName","v$v").put("versionCode",v).put("file","eattrio-$v.apk").put("sha256",hash).put("certificateSha256","a".repeat(64)).put("source","commit").toString().toByteArray()
                val mid=v.toLong()*10;bytes[mid]=b
                out.put(JSONObject().put("draft",false).put("prerelease",true).put("immutable",immutable).put("assets",JSONArray().put(JSONObject().put("name","update.json").put("id",mid).put("size",b.size).put("digest","sha256:"+if(validDigest)PrivateUpdatePolicy.hash(b) else hash)).put(JSONObject().put("name","eattrio-$v.apk").put("id",mid+1).put("size",100).put("digest","sha256:"+hash))))
            }
        }
        override fun post(path:String,params:Map<String,String>):JSONObject=error("mock no network")
        override fun asset(id:Long,token:String,max:Long,dst:OutputStream):Long{val b=bytes[id]!!;require(b.size<=max);dst.write(b);return b.size.toLong()}
    }
    @Test fun latestAcceptsOnlyVerifiedPrivateNewer() {
        val r=PrivateReleaseReader(Mock(listOf(2,4,3)),config)
        assertEquals(4L,r.latest("ghu_mock",2,signer)!!.manifest.version)
        assertNull(r.latest("ghu_mock",5,signer))
        assertNull(PrivateReleaseReader(Mock(listOf(3),immutable=false),config).latest("ghu_mock",2,signer))
        assertFails{PrivateReleaseReader(Mock(listOf(3),privateRepo=false),config).latest("ghu_mock",2,signer)}
        assertFails{PrivateReleaseReader(Mock(listOf(3),validDigest=false),config).latest("ghu_mock",2,signer)}
        assertFails{PrivateReleaseReader(Mock(listOf(3),owner=1),config).latest("ghu_mock",2,signer)}
    }
    private fun assertFails(block:()->Unit){try{block();fail("Expected rejection")}catch(_:IllegalArgumentException){}}
}

