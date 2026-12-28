package org.nafiev.eattrio

// Android PermissionRequest has origin but no frame bit. Only an exact, one-use
// main-frame web-message arm on our immutable shell authorizes audio capture.
object VoicePermissionPolicy {
    fun allowed(origin:String, trustedTop:Boolean, resources:Array<String>, expires:Long, now:Long):Boolean =
        trustedTop && origin in setOf("https://appassets.androidplatform.net", "https://appassets.androidplatform.net/") &&
            resources.size == 1 && resources[0] == "android.webkit.resource.AUDIO_CAPTURE" &&
            now >= 0L && expires > now && expires - now <= 10000L
}
