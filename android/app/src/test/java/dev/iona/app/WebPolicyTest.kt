package dev.iona.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WebPolicyTest {
    private val server = "https://laptop.ts.net"
    private val videoCapture = "android.webkit.resource.VIDEO_CAPTURE"

    @Test
    fun grantsAudioForConfiguredOrigin() {
        val granted = grantableResources(listOf(AUDIO_CAPTURE_RESOURCE), "https://laptop.ts.net/", server)
        assertEquals(listOf(AUDIO_CAPTURE_RESOURCE), granted)
    }

    @Test
    fun grantsOnlyAudioWhenMoreIsRequested() {
        val granted = grantableResources(listOf(videoCapture, AUDIO_CAPTURE_RESOURCE), server, server)
        assertEquals(listOf(AUDIO_CAPTURE_RESOURCE), granted)
    }

    @Test
    fun grantsNothingForOtherOrigins() {
        assertEquals(emptyList<String>(), grantableResources(listOf(AUDIO_CAPTURE_RESOURCE), "https://evil.example", server))
        assertEquals(emptyList<String>(), grantableResources(listOf(AUDIO_CAPTURE_RESOURCE), "http://laptop.ts.net", server))
    }

    @Test
    fun grantsNothingWithoutAudioRequest() {
        assertEquals(emptyList<String>(), grantableResources(listOf(videoCapture), server, server))
    }

    @Test
    fun classifiesNavigation() {
        assertEquals(NavigationTarget.APP, classifyNavigation("https://laptop.ts.net/settings", server))
        assertEquals(NavigationTarget.EXTERNAL, classifyNavigation("https://github.com/pipecat-ai", server))
        assertEquals(NavigationTarget.BLOCKED, classifyNavigation("intent://scan#Intent;end", server))
        assertEquals(NavigationTarget.BLOCKED, classifyNavigation("javascript:alert(1)", server))
    }

    @Test
    fun keepsScreenOnOnlyWhileConversationIsActive() {
        assertFalse(shouldKeepScreenOn(""))
        assertFalse(shouldKeepScreenOn("idle"))
        assertFalse(shouldKeepScreenOn("ended"))
        assertFalse(shouldKeepScreenOn("error"))
        assertTrue(shouldKeepScreenOn("connecting"))
        assertTrue(shouldKeepScreenOn("listening"))
        assertTrue(shouldKeepScreenOn("bot-speaking"))
    }
}
