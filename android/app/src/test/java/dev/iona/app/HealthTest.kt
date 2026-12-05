package dev.iona.app

import com.sun.net.httpserver.HttpServer
import java.net.ConnectException
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLHandshakeException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HealthTest {
    @Test
    fun acceptsOkStatus() {
        assertTrue(isHealthyResponse(200, """{"status": "ok", "name": "Iona"}"""))
        assertTrue(isHealthyResponse(200, """{"name":"Iona","status":"ok"}"""))
    }

    @Test
    fun rejectsOtherResponses() {
        assertFalse(isHealthyResponse(200, """{"status": "error"}"""))
        assertFalse(isHealthyResponse(200, "<html>ok</html>"))
        assertFalse(isHealthyResponse(503, """{"status": "ok"}"""))
    }

    @Test
    fun classifiesFailures() {
        assertEquals(FailureKind.UNKNOWN_HOST, classifyFailure(UnknownHostException("x")))
        assertEquals(FailureKind.TIMEOUT, classifyFailure(SocketTimeoutException()))
        assertEquals(FailureKind.REFUSED, classifyFailure(ConnectException()))
        assertEquals(FailureKind.TLS, classifyFailure(SSLHandshakeException("bad cert")))
        assertEquals(FailureKind.OTHER, classifyFailure(IllegalStateException()))
    }

    @Test
    fun probeReportsHealthyServer() {
        withServer(200, """{"status":"ok"}""") { url ->
            assertEquals(HealthOutcome.Healthy, probeHealth(url, 2000))
        }
    }

    @Test
    fun probeReportsWrongServer() {
        withServer(404, "not found") { url ->
            val outcome = probeHealth(url, 2000)
            assertEquals(HealthOutcome.Unreachable(FailureKind.NOT_IONA, "HTTP 404"), outcome)
        }
    }

    @Test
    fun probeReportsRefusedConnection() {
        val port = ServerSocket(0).use { socket -> socket.localPort }
        val outcome = probeHealth("http://127.0.0.1:$port", 2000)
        assertEquals(FailureKind.REFUSED, (outcome as HealthOutcome.Unreachable).kind)
    }

    private fun withServer(statusCode: Int, body: String, block: (String) -> Unit) {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/api/health") { exchange ->
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(statusCode, bytes.size.toLong())
            exchange.responseBody.use { stream -> stream.write(bytes) }
        }
        server.start()
        try {
            block("http://127.0.0.1:${server.address.port}")
        } finally {
            server.stop(0)
        }
    }
}
