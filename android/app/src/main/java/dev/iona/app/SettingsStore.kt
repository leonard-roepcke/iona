package dev.iona.app

import android.content.Context
import androidx.core.content.edit

class SettingsStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun serverUrl(): String? = prefs.getString(KEY_SERVER_URL, null)

    fun saveServerUrl(url: String) {
        prefs.edit { putString(KEY_SERVER_URL, url) }
    }

    private companion object {
        const val PREFS_NAME = "iona"
        const val KEY_SERVER_URL = "server_url"
    }
}
