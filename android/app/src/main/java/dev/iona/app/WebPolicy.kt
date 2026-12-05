package dev.iona.app

const val AUDIO_CAPTURE_RESOURCE = "android.webkit.resource.AUDIO_CAPTURE"

enum class NavigationTarget { APP, EXTERNAL, BLOCKED }

fun grantableResources(requested: List<String>, requestOrigin: String, serverUrl: String): List<String> {
    if (!isSameOrigin(requestOrigin, serverUrl)) return emptyList()
    return requested.filter { it == AUDIO_CAPTURE_RESOURCE }.distinct()
}

fun classifyNavigation(target: String, serverUrl: String): NavigationTarget {
    if (isSameOrigin(target, serverUrl)) return NavigationTarget.APP
    if (originOf(target) != null) return NavigationTarget.EXTERNAL
    return NavigationTarget.BLOCKED
}

private val IDLE_STATES = setOf("", "idle", "ended", "error")

fun shouldKeepScreenOn(indicatorState: String): Boolean = indicatorState.trim() !in IDLE_STATES
