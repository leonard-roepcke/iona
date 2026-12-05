package dev.iona.app

import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient

interface WebEvents {
    fun currentServerUrl(): String?
    fun onMainFrameStarted()
    fun onMainFrameFinished()
    fun onMainFrameFailed(kind: FailureKind, detail: String)
    fun onExternalLink(uri: Uri)
    fun onHistoryChanged(canGoBack: Boolean)
    fun onPermissionRequested(request: PermissionRequest)
    fun onPermissionCanceled(request: PermissionRequest)
    fun onRenderProcessGone()
}

class IonaWebViewClient(private val events: WebEvents) : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val serverUrl = events.currentServerUrl() ?: return true
        return when (classifyNavigation(request.url.toString(), serverUrl)) {
            NavigationTarget.APP -> false
            NavigationTarget.EXTERNAL -> true.also { events.onExternalLink(request.url) }
            NavigationTarget.BLOCKED -> true
        }
    }

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        events.onMainFrameStarted()
    }

    override fun onPageFinished(view: WebView, url: String?) {
        events.onMainFrameFinished()
    }

    override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
        events.onHistoryChanged(view.canGoBack())
    }

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (!request.isForMainFrame) return
        events.onMainFrameFailed(FailureKind.OTHER, error.description.toString())
    }

    override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
        if (!request.isForMainFrame) return
        events.onMainFrameFailed(FailureKind.NOT_IONA, "HTTP ${errorResponse.statusCode}")
    }

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        events.onRenderProcessGone()
        return true
    }

    override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
        handler.cancel()
        events.onMainFrameFailed(FailureKind.TLS, error.toString())
    }
}

class IonaChromeClient(private val events: WebEvents) : WebChromeClient() {
    override fun onPermissionRequest(request: PermissionRequest) {
        events.onPermissionRequested(request)
    }

    override fun onPermissionRequestCanceled(request: PermissionRequest) {
        events.onPermissionCanceled(request)
    }
}
