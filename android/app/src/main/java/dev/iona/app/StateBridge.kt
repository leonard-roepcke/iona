package dev.iona.app

import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

const val STATE_BRIDGE_NAME = "ionaAndroid"

const val INDICATOR_WATCH_SCRIPT = """
(function () {
  if (window.__ionaIndicatorWatch || !window.ionaAndroid) return;
  var indicator = document.getElementById("indicator");
  if (!indicator) return;
  window.__ionaIndicatorWatch = true;
  var send = function () { window.ionaAndroid.postMessage(indicator.dataset.state || ""); };
  new MutationObserver(send).observe(indicator, { attributes: true, attributeFilter: ["data-state"] });
  send();
})();
"""

fun attachStateBridgeInplace(webView: WebView, serverUrl: String, onState: (String) -> Unit) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
    val origin = originOf(serverUrl) ?: return
    WebViewCompat.removeWebMessageListener(webView, STATE_BRIDGE_NAME)
    WebViewCompat.addWebMessageListener(webView, STATE_BRIDGE_NAME, setOf(origin)) { _, message, _, isMainFrame, _ ->
        if (isMainFrame) onState(message.data.orEmpty())
    }
}
