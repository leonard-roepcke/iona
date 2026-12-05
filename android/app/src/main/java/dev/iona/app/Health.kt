package dev.iona.app

import java.io.IOException
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import javax.net.ssl.SSLException

enum class FailureKind { UNKNOWN_HOST, TIMEOUT, REFUSED, TLS, NOT_IONA, OTHER }

sealed interface HealthOutcome {
    data object Healthy : HealthOutcome
    data class Unreachable(val kind: FailureKind, val detail: String) : HealthOutcome
}

const val HEALTH_TIMEOUT_MS = 5000

private val STATUS_OK = Regex("\"status\"\\s*:\\s*\"ok\"")

fun isHealthyResponse(statusCode: Int, body: String): Boolean =
    statusCode == HttpURLConnection.HTTP_OK && STATUS_OK.containsMatchIn(body)

fun classifyFailure(error: Throwable): FailureKind =
    when (error) {
        is UnknownHostException -> FailureKind.UNKNOWN_HOST
        is SocketTimeoutException -> FailureKind.TIMEOUT
        is ConnectException, is NoRouteToHostException -> FailureKind.REFUSED
        is SSLException -> FailureKind.TLS
        else -> FailureKind.OTHER
    }

fun probeHealth(serverUrl: String, timeoutMs: Int = HEALTH_TIMEOUT_MS): HealthOutcome =
    try {
        requestHealth(healthUrl(serverUrl), timeoutMs)
    } catch (error: IOException) {
        HealthOutcome.Unreachable(classifyFailure(error), error.message ?: error.javaClass.simpleName)
    } catch (error: IllegalArgumentException) {
        HealthOutcome.Unreachable(FailureKind.OTHER, error.message ?: error.javaClass.simpleName)
    }

private fun requestHealth(url: String, timeoutMs: Int): HealthOutcome {
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
        connection.connectTimeout = timeoutMs
        connection.readTimeout = timeoutMs
        connection.instanceFollowRedirects = false
        connection.setRequestProperty("Accept", "application/json")
        val statusCode = connection.responseCode
        val body = readBody(connection, statusCode)
        if (isHealthyResponse(statusCode, body)) return HealthOutcome.Healthy
        return HealthOutcome.Unreachable(FailureKind.NOT_IONA, "HTTP $statusCode")
    } finally {
        connection.disconnect()
    }
}

private fun readBody(connection: HttpURLConnection, statusCode: Int): String {
    if (statusCode != HttpURLConnection.HTTP_OK) return ""
    return connection.inputStream.bufferedReader().use { reader -> reader.readText().take(64 * 1024) }
}
