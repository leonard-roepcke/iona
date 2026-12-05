package dev.iona.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerUrlTest {
    private fun valid(url: String) = UrlResult.Valid(url)

    private fun invalid(problem: UrlProblem) = UrlResult.Invalid(problem)

    @Test
    fun acceptsTailscaleHttpsUrl() {
        assertEquals(valid("https://laptop.tail1234.ts.net"), normalizeServerUrl("https://laptop.tail1234.ts.net"))
    }

    @Test
    fun trimsWhitespaceAndTrailingSlashes() {
        assertEquals(valid("https://laptop.ts.net"), normalizeServerUrl("  https://laptop.ts.net///  "))
    }

    @Test
    fun keepsPathWithoutTrailingSlash() {
        assertEquals(valid("https://host.ts.net/iona"), normalizeServerUrl("https://host.ts.net/iona/"))
    }

    @Test
    fun dropsQueryAndFragment() {
        assertEquals(valid("https://host.ts.net"), normalizeServerUrl("https://host.ts.net/?a=1#top"))
    }

    @Test
    fun lowercasesSchemeAndHost() {
        assertEquals(valid("https://laptop.ts.net"), normalizeServerUrl("HTTPS://Laptop.TS.net"))
    }

    @Test
    fun keepsCustomPortAndDropsDefaultPort() {
        assertEquals(valid("https://host.ts.net:8443"), normalizeServerUrl("https://host.ts.net:8443"))
        assertEquals(valid("https://host.ts.net"), normalizeServerUrl("https://host.ts.net:443"))
    }

    @Test
    fun addsHttpsWhenSchemeIsMissing() {
        assertEquals(valid("https://laptop.ts.net"), normalizeServerUrl("laptop.ts.net"))
    }

    @Test
    fun allowsHttpForDevelopmentHosts() {
        assertEquals(valid("http://localhost:7860"), normalizeServerUrl("http://localhost:7860/"))
        assertEquals(valid("http://10.0.2.2:7860"), normalizeServerUrl("http://10.0.2.2:7860"))
        assertEquals(valid("http://127.0.0.1:7860"), normalizeServerUrl("http://127.0.0.1:7860"))
    }

    @Test
    fun rejectsHttpForOtherHosts() {
        assertEquals(invalid(UrlProblem.INSECURE), normalizeServerUrl("http://laptop.ts.net"))
        assertEquals(invalid(UrlProblem.INSECURE), normalizeServerUrl("http://192.168.1.5:7860"))
    }

    @Test
    fun rejectsEmptyInput() {
        assertEquals(invalid(UrlProblem.EMPTY), normalizeServerUrl("   "))
    }

    @Test
    fun rejectsOtherSchemes() {
        assertEquals(invalid(UrlProblem.UNSUPPORTED_SCHEME), normalizeServerUrl("ftp://host"))
        assertEquals(invalid(UrlProblem.UNSUPPORTED_SCHEME), normalizeServerUrl("file:///etc/passwd"))
    }

    @Test
    fun rejectsMalformedInput() {
        assertEquals(invalid(UrlProblem.MALFORMED), normalizeServerUrl("https://exa mple.com"))
        assertEquals(invalid(UrlProblem.MALFORMED), normalizeServerUrl("https://"))
        assertEquals(invalid(UrlProblem.MALFORMED), normalizeServerUrl("https://user:pass@host.ts.net"))
    }

    @Test
    fun buildsHealthUrl() {
        assertEquals("https://host.ts.net/api/health", healthUrl("https://host.ts.net"))
    }

    @Test
    fun extractsOrigin() {
        assertEquals("https://host.ts.net", originOf("https://Host.ts.net:443/path?x=1"))
        assertEquals("http://10.0.2.2:7860", originOf("http://10.0.2.2:7860/"))
        assertNull(originOf("about:blank"))
        assertNull(originOf("not a url"))
    }

    @Test
    fun comparesOrigins() {
        assertTrue(isSameOrigin("https://host.ts.net/", "https://host.ts.net"))
        assertFalse(isSameOrigin("https://host.ts.net", "https://other.ts.net"))
        assertFalse(isSameOrigin("http://host.ts.net", "https://host.ts.net"))
        assertFalse(isSameOrigin("https://host.ts.net:8443", "https://host.ts.net"))
        assertFalse(isSameOrigin("about:blank", "about:blank"))
    }
}
