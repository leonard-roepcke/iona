package dev.iona.app

import androidx.annotation.StringRes

@StringRes
fun urlProblemMessage(problem: UrlProblem): Int =
    when (problem) {
        UrlProblem.EMPTY -> R.string.url_error_empty
        UrlProblem.MALFORMED -> R.string.url_error_malformed
        UrlProblem.UNSUPPORTED_SCHEME -> R.string.url_error_scheme
        UrlProblem.INSECURE -> R.string.url_error_insecure
    }

@StringRes
fun failureHint(kind: FailureKind): Int =
    when (kind) {
        FailureKind.UNKNOWN_HOST -> R.string.failure_unknown_host
        FailureKind.TIMEOUT -> R.string.failure_timeout
        FailureKind.REFUSED -> R.string.failure_refused
        FailureKind.TLS -> R.string.failure_tls
        FailureKind.NOT_IONA -> R.string.failure_not_iona
        FailureKind.OTHER -> R.string.failure_other
    }
