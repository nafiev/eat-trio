package org.nafiev.eattrio

import org.junit.Assert.*
import org.junit.Test

class VoicePermissionPolicyTest {
    private val audio = arrayOf("android.webkit.resource.AUDIO_CAPTURE")
    @Test fun onlyExplicitAudioOnLocalTopFrame() {
        assertTrue(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net", true, audio, 10000, 1))
        assertTrue(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net/", true, audio, 10000, 1))
        assertFalse(VoicePermissionPolicy.allowed("https://evil.example", true, audio, 10000, 1))
        assertFalse(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net", false, audio, 10000, 1))
        assertFalse(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net", true, audio, 1, 1))
        assertFalse(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net", true, audio, 0, 1))
        assertFalse(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net", true, audio, 20000, 1))
        assertFalse(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net", true, arrayOf("android.webkit.resource.VIDEO_CAPTURE"), 10000, 1))
        assertFalse(VoicePermissionPolicy.allowed("https://appassets.androidplatform.net", true, audio + "android.webkit.resource.VIDEO_CAPTURE", 10000, 1))
    }
}
