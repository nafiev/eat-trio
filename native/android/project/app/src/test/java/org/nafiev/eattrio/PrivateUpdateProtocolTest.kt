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
    private val signer="a".repeat(64)
    private val digest="b".repeat(64)
    private fun manifest(v:Int=6,name:String="0.2.$v-pilot",cert:String=signer)=JSONObject()
        .put("package",PublicUpdatePolicy.PACKAGE).put("versionName",name).put("versionCode",v)
        .put("file","eattrio-android-"+name+".apk").put("sha256",digest).put("certificateSha256",cert).put("source","c".repeat(40))
    @Test fun exactAnonymousHostsAndTags(){
        assertEquals("nafiev/eat-trio",PublicUpdatePolicy.REPO)
        assertTrue(PublicUpdatePolicy.allowed(URI("https://api.github.com/repos/nafiev/eat-trio/releases")))
        for(u in listOf("https://api.github.com.evil.example/","https://api.github.com@evil.example","https://api.github.com:444/","http://api.github.com/","https://github.com/","https://api.github.com/#x")) assertFalse(PublicUpdatePolicy.allowed(URI(u)))
        assertTrue(PublicUpdatePolicy.allowed(URI("https://release-assets.githubusercontent.com/a?sig=abc"),true))
        assertFalse(PublicUpdatePolicy.allowed(URI("https://api.github.com/"),true))
        assertFalse(PublicUpdatePolicy.allowed(URI("https://release-assets.githubusercontent.com.evil.example/"),true))
        assertTrue(PublicUpdatePolicy.releaseTag("android-v0.2.5-pilot"));assertTrue(PublicUpdatePolicy.releaseTag("android-v0.2.5"))
        assertFalse(PublicUpdatePolicy.releaseTag("v0.2.5"));assertFalse(PublicUpdatePolicy.releaseTag("android-v../bad"))
    }
    @Test fun manifestStrict(){
        assertEquals(6L,PublicUpdatePolicy.manifest(manifest(),"android-v0.2.6-pilot",signer).version)
        for(m in listOf(manifest(cert=digest),manifest().put("file","../bad.apk"),manifest().put("versionCode",3.5),manifest().put("extra",1),manifest().put("source","bad"),manifest().put("package","other")))
            assertFails{PublicUpdatePolicy.manifest(m,"android-v0.2.6-pilot",signer)}
        assertFails{PublicUpdatePolicy.manifest(manifest(),"android-v0.2.8-pilot",signer)}
    }
    @Test fun boundedAndCadence(){
        assertFails{PublicUpdatePolicy.copyBounded(ByteArrayInputStream(ByteArray(5)),ByteArrayOutputStream(),4)}
        assertEquals(1_800_000L,PublicUpdatePolicy.CHECK_INTERVAL_MS)
        assertTrue(PublicUpdatePolicy.canCheck(100,0,0))
        assertFalse(PublicUpdatePolicy.canCheck(100,0,1000))
        assertFalse(PublicUpdatePolicy.canCheck(4999,1,0))
        assertFalse(PublicUpdatePolicy.canCheck(5001,1,0))
        assertTrue(PublicUpdatePolicy.canCheck(5001,1,0,true))
        assertTrue(PublicUpdatePolicy.canCheck(30001,1,0))
    }
    private inner class Mock:PublicUpdateTransport{
        val releases=JSONArray();val bytes=mutableMapOf<Long,ByteArray>();val fetched=mutableListOf<Long>()
        fun add(v:Int,tag:String="android-v0.2.$v-pilot",draft:Boolean=false,immutable:Boolean=true,validDigest:Boolean=true,validApk:Boolean=true,duplicateManifest:Boolean=false){
            val b=manifest(v).toString().toByteArray()
            val id=(releases.length()+1).toLong()*10
            bytes[id]=b
            val m=JSONObject().put("name","update.json").put("id",id).put("state","uploaded").put("size",b.size).put("digest","sha256:"+(if(validDigest)PublicUpdatePolicy.hash(b) else digest))
            val apk=JSONObject().put("name","eattrio-android-0.2.$v-pilot.apk").put("id",id+1).put("state","uploaded").put("size",100).put("digest","sha256:"+(if(validApk)digest else signer))
            val assets=JSONArray().put(m).put(apk);if(duplicateManifest)assets.put(m)
            releases.put(JSONObject().put("tag_name",tag).put("draft",draft).put("immutable",immutable).put("assets",assets))
        }
        override fun releases()=releases
        override fun asset(id:Long,max:Long,dst:OutputStream):Long{fetched.add(id);val b=bytes[id]!!;require(b.size<=max);dst.write(b);return b.size.toLong()}
    }
    @Test fun skipsNonAndroidDraftMutableAndDowngrade(){
        val m=Mock();m.add(10,tag="v10");m.add(11,draft=true);m.add(12,immutable=false);m.add(4);m.add(6);m.add(8)
        val latest=PublicReleaseReader(m).latest(5,signer)!!
        assertEquals(8L,latest.manifest.version);assertEquals(listOf(40L,50L,60L),m.fetched)
        assertNull(PublicReleaseReader(m).latest(8,signer))
    }
    @Test fun rejectsMetadataDigestAndDuplicates(){
        val bad=Mock();bad.add(6,validDigest=false);assertFails{PublicReleaseReader(bad).latest(5,signer)}
        val apk=Mock();apk.add(6,validApk=false);assertFails{PublicReleaseReader(apk).latest(5,signer)}
        val multi=Mock();multi.add(6,duplicateManifest=true);assertFails{PublicReleaseReader(multi).latest(5,signer)}
        val duplicate=Mock();duplicate.add(6);duplicate.add(6);assertFails{PublicReleaseReader(duplicate).latest(5,signer)}
    }
    private fun assertFails(block:()->Unit){try{block();fail("Expected rejection")}catch(_:IllegalArgumentException){}}
}
