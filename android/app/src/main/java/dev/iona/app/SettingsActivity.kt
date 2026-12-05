package dev.iona.app

import android.os.Bundle
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.appbar.MaterialToolbar
import com.google.android.material.textfield.TextInputLayout

class SettingsActivity : AppCompatActivity() {
    private lateinit var store: SettingsStore
    private lateinit var urlLayout: TextInputLayout
    private lateinit var urlInput: EditText

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)
        store = SettingsStore(this)
        installSystemBarPaddingInplace(findViewById(R.id.root))
        urlLayout = findViewById(R.id.server_url_layout)
        urlInput = findViewById(R.id.server_url_input)
        bindToolbar(store.serverUrl() != null)
        if (savedInstanceState == null) urlInput.setText(store.serverUrl().orEmpty())
        urlInput.setOnEditorActionListener { _, actionId, _ ->
            (actionId == EditorInfo.IME_ACTION_GO).also { handled -> if (handled) save() }
        }
        findViewById<android.view.View>(R.id.save_button).setOnClickListener { save() }
    }

    private fun bindToolbar(canGoBack: Boolean) {
        val toolbar = findViewById<MaterialToolbar>(R.id.toolbar)
        if (!canGoBack) {
            toolbar.navigationIcon = null
            return
        }
        toolbar.setNavigationOnClickListener { onBackPressedDispatcher.onBackPressed() }
    }

    private fun save() {
        when (val result = normalizeServerUrl(urlInput.text.toString())) {
            is UrlResult.Invalid -> urlLayout.error = getString(urlProblemMessage(result.problem))
            is UrlResult.Valid -> finishWith(result.url)
        }
    }

    private fun finishWith(url: String) {
        urlLayout.error = null
        store.saveServerUrl(url)
        setResult(RESULT_OK)
        finish()
    }
}
