package dev.iona.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.WebView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.isInvisible
import androidx.core.view.isVisible
import androidx.lifecycle.lifecycleScope
import com.google.android.material.appbar.MaterialToolbar
import com.google.android.material.snackbar.Snackbar
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AppCompatActivity(), WebEvents {
    private enum class Screen { LOADING, WEB, ERROR }

    private data class PendingGrant(val request: PermissionRequest, val resources: List<String>)

    private lateinit var store: SettingsStore
    private lateinit var webView: WebView
    private lateinit var loadingView: View
    private lateinit var errorView: View
    private lateinit var errorHint: TextView
    private lateinit var errorDetail: TextView
    private var serverUrl: String? = null
    private var probeJob: Job? = null
    private var pendingGrant: PendingGrant? = null
    private var mainFrameFailed = false
    private var clearHistoryOnLoad = false

    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            webView.goBack()
        }
    }

    private val settingsLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            onSettingsClosed(result.resultCode == RESULT_OK)
        }

    private val micLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            onMicPermissionResult(granted)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        store = SettingsStore(this)
        bindViews()
        installSystemBarPaddingInplace(findViewById(R.id.root))
        configureWebView()
        onBackPressedDispatcher.addCallback(this, backCallback)
        val saved = store.serverUrl()
        if (saved == null) {
            if (savedInstanceState == null) openSettings()
            return
        }
        connect(saved)
    }

    override fun onDestroy() {
        probeJob?.cancel()
        pendingGrant?.request?.deny()
        webView.destroy()
        super.onDestroy()
    }

    private fun bindViews() {
        webView = findViewById(R.id.web_view)
        loadingView = findViewById(R.id.loading_view)
        errorView = findViewById(R.id.error_view)
        errorHint = findViewById(R.id.error_hint)
        errorDetail = findViewById(R.id.error_detail)
        findViewById<View>(R.id.retry_button).setOnClickListener { reconnect() }
        findViewById<View>(R.id.change_server_button).setOnClickListener { openSettings() }
        findViewById<MaterialToolbar>(R.id.toolbar).setOnMenuItemClickListener { item ->
            when (item.itemId) {
                R.id.action_reload -> true.also { reconnect() }
                R.id.action_settings -> true.also { openSettings() }
                else -> false
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        WebView.setWebContentsDebuggingEnabled(debuggable)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
        }
        webView.webViewClient = IonaWebViewClient(this)
        webView.webChromeClient = IonaChromeClient(this)
    }

    private fun connect(url: String) {
        val switchingServer = url != serverUrl
        serverUrl = url
        probeJob?.cancel()
        webView.stopLoading()
        showScreen(Screen.LOADING)
        probeJob = lifecycleScope.launch {
            val outcome = withContext(Dispatchers.IO) { probeHealth(url) }
            if (outcome is HealthOutcome.Unreachable) {
                showError(outcome.kind, outcome.detail)
                return@launch
            }
            loadWebUi(url, switchingServer)
        }
    }

    private fun loadWebUi(url: String, switchingServer: Boolean) {
        clearHistoryOnLoad = switchingServer
        attachStateBridgeInplace(webView, url) { state -> onIndicatorState(state) }
        webView.loadUrl(url)
    }

    private fun reconnect() {
        val url = serverUrl ?: store.serverUrl()
        if (url == null) {
            openSettings()
            return
        }
        connect(url)
    }

    private fun openSettings() {
        settingsLauncher.launch(Intent(this, SettingsActivity::class.java))
    }

    private fun onSettingsClosed(saved: Boolean) {
        val url = store.serverUrl()
        if (url == null) {
            finish()
            return
        }
        if (saved || serverUrl == null) connect(url)
    }

    private fun showScreen(screen: Screen) {
        webView.isInvisible = screen != Screen.WEB
        loadingView.isVisible = screen == Screen.LOADING
        errorView.isVisible = screen == Screen.ERROR
        if (screen != Screen.WEB) onIndicatorState("")
    }

    private fun showError(kind: FailureKind, detail: String) {
        errorHint.setText(failureHint(kind))
        errorDetail.text = getString(R.string.error_detail, serverUrl.orEmpty(), detail)
        showScreen(Screen.ERROR)
    }

    private fun onIndicatorState(state: String) {
        if (shouldKeepScreenOn(state)) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            return
        }
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun currentServerUrl(): String? = serverUrl

    override fun onMainFrameStarted() {
        mainFrameFailed = false
    }

    override fun onMainFrameFinished() {
        if (clearHistoryOnLoad) {
            webView.clearHistory()
            clearHistoryOnLoad = false
        }
        if (mainFrameFailed || errorView.isVisible) return
        webView.evaluateJavascript(INDICATOR_WATCH_SCRIPT, null)
        showScreen(Screen.WEB)
    }

    override fun onMainFrameFailed(kind: FailureKind, detail: String) {
        mainFrameFailed = true
        showError(kind, detail)
    }

    override fun onExternalLink(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (error: ActivityNotFoundException) {
            Snackbar.make(webView, R.string.no_browser, Snackbar.LENGTH_LONG).show()
        }
    }

    override fun onRenderProcessGone() {
        recreate()
    }

    override fun onHistoryChanged(canGoBack: Boolean) {
        backCallback.isEnabled = canGoBack
    }

    override fun onPermissionRequested(request: PermissionRequest) {
        val url = serverUrl
        val resources = if (url == null) emptyList() else grantableResources(request.resources.toList(), request.origin.toString(), url)
        if (resources.isEmpty()) {
            request.deny()
            return
        }
        if (hasMicPermission()) {
            request.grant(resources.toTypedArray())
            return
        }
        pendingGrant?.request?.deny()
        pendingGrant = PendingGrant(request, resources)
        micLauncher.launch(Manifest.permission.RECORD_AUDIO)
    }

    override fun onPermissionCanceled(request: PermissionRequest) {
        if (pendingGrant?.request == request) pendingGrant = null
    }

    private fun hasMicPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun onMicPermissionResult(granted: Boolean) {
        val grant = pendingGrant ?: return
        pendingGrant = null
        if (granted) {
            grant.request.grant(grant.resources.toTypedArray())
            return
        }
        grant.request.deny()
        Snackbar.make(webView, R.string.mic_denied, Snackbar.LENGTH_LONG)
            .setAction(R.string.open_app_settings) { openAppSettings() }
            .show()
    }

    private fun openAppSettings() {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))
        startActivity(intent)
    }
}
