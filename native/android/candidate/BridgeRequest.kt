package org.eattrio.preflight

// Uncompiled candidate for host Activity boundary; never registered in the PWA.
// Register WebViewCompat.addWebMessageListener only for LOCAL_ORIGIN before any navigation.
import org.json.JSONObject
import java.time.LocalDate

object BridgeRequest {
    const val LOCAL_ORIGIN = "https://appassets.androidplatform.net"
    data class Request(val id:String, val method:String, val date:LocalDate?)
    fun parse(raw:String, sourceOrigin:String, isMainFrame:Boolean, today:LocalDate):Request {
        require(isMainFrame && sourceOrigin == LOCAL_ORIGIN)
        require(raw.toByteArray(Charsets.UTF_8).size <= 1024)
        val obj = JSONObject(raw)
        require((obj.opt("version") as? Number)?.toDouble() == 1.0)
        val id = obj.opt("id") as? String ?: error("Missing id")
        require(Regex("[A-Za-z0-9_-]{1,80}").matches(id))
        val method = obj.opt("method") as? String ?: error("Missing method")
        require(method in setOf("status","requestConsent","readSelectedDay"))
        val expected = if(method=="readSelectedDay") setOf("version","id","method","date") else setOf("version","id","method")
        require(obj.keys().asSequence().toSet() == expected)
        val date = if(method=="readSelectedDay") {
            val s=obj.opt("date") as? String ?: error("Missing date")
            require(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(s))
            LocalDate.parse(s).also { require(it.year >= 1900 && !it.isAfter(today)) }
        } else null
        return Request(id,method,date)
    }
}
