package dev.iona.app

import java.net.URI
import java.net.URISyntaxException

enum class UrlProblem { EMPTY, MALFORMED, UNSUPPORTED_SCHEME, INSECURE }

sealed interface UrlResult {
    data class Valid(val url: String) : UrlResult
    data class Invalid(val problem: UrlProblem) : UrlResult
}

private val DEV_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")
private val DEFAULT_PORTS = mapOf("http" to 80, "https" to 443)

fun normalizeServerUrl(raw: String): UrlResult {
    val trimmed = raw.trim()
    if (trimmed.isEmpty()) return UrlResult.Invalid(UrlProblem.EMPTY)
    val uri = parseUri(withScheme(trimmed)) ?: return UrlResult.Invalid(UrlProblem.MALFORMED)
    val scheme = uri.scheme?.lowercase() ?: return UrlResult.Invalid(UrlProblem.MALFORMED)
    if (scheme !in DEFAULT_PORTS) return UrlResult.Invalid(UrlProblem.UNSUPPORTED_SCHEME)
    val host = uri.host?.lowercase()
    if (host.isNullOrEmpty() || uri.rawUserInfo != null) return UrlResult.Invalid(UrlProblem.MALFORMED)
    if (scheme == "http" && host !in DEV_HOSTS) return UrlResult.Invalid(UrlProblem.INSECURE)
    val path = (uri.rawPath ?: "").trimEnd('/')
    return UrlResult.Valid("$scheme://$host${portSuffix(scheme, uri.port)}$path")
}

fun healthUrl(serverUrl: String): String = "$serverUrl/api/health"

fun originOf(url: String): String? {
    val uri = parseUri(url.trim()) ?: return null
    val scheme = uri.scheme?.lowercase() ?: return null
    val host = uri.host?.lowercase() ?: return null
    if (scheme !in DEFAULT_PORTS) return null
    return "$scheme://$host${portSuffix(scheme, uri.port)}"
}

fun isSameOrigin(first: String, second: String): Boolean {
    val firstOrigin = originOf(first) ?: return false
    return firstOrigin == originOf(second)
}

private fun withScheme(text: String): String =
    if (text.contains("://")) text else "https://$text"

private fun portSuffix(scheme: String, port: Int): String =
    if (port == -1 || DEFAULT_PORTS[scheme] == port) "" else ":$port"

private fun parseUri(text: String): URI? =
    try {
        URI(text)
    } catch (error: URISyntaxException) {
        null
    }
