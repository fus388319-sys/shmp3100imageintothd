package com.ziya.callassistant

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.telecom.Call
import android.telecom.CallScreeningService
import android.provider.ContactsContract
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class ZiyaCallScreeningService : CallScreeningService() {
    override fun onScreenCall(details: Call.Details) {
        val number = details.handle?.schemeSpecificPart
        val preferences = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val blockedNumbers = preferences.getStringSet(KEY_BLOCKED_NUMBERS, emptySet()).orEmpty()
        val blocked = preferences.getBoolean(KEY_BLOCKLIST_ENABLED, false) &&
            number != null &&
            normalize(number) in blockedNumbers

        val response = CallResponse.Builder()
            .setDisallowCall(blocked)
            .setRejectCall(blocked)
            .build()
        respondToCall(details, response)
        val knownContact = number != null && isKnownContact(number)
        postScreeningNotice(knownContact, blocked)
    }

    private fun isKnownContact(number: String): Boolean {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            return false
        }
        val lookup = Uri.withAppendedPath(
            ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
            Uri.encode(number),
        )
        return runCatching {
            contentResolver.query(
                lookup,
                arrayOf(ContactsContract.PhoneLookup._ID),
                null,
                null,
                null,
            )?.use { cursor -> cursor.moveToFirst() } ?: false
        }.getOrDefault(false)
    }

    private fun postScreeningNotice(knownContact: Boolean, blocked: Boolean) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        val manager = getSystemService(NotificationManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "Call screening",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply { description = "Private status notices for Ziya call screening." },
            )
        }
        val title = when {
            blocked -> "Ziya blocked a number on your list"
            knownContact -> "Saved contact call screened"
            else -> "Unknown caller screened"
        }
        val suggestion = when {
            blocked -> "The number was rejected because your blocklist is enabled."
            knownContact -> "A saved contact called. Decide whether to answer."
            else -> "Unknown caller. Decide whether to answer; no automatic reply was sent."
        }
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_call)
            .setContentTitle(title)
            .setContentText(suggestion)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setAutoCancel(true)
            .build()
        runCatching { manager.notify(NOTIFICATION_ID, notification) }
    }

    private fun normalize(value: String): String = value.filterIndexed { index, char ->
        char.isDigit() || char == '+' && index == 0
    }

    companion object {
        private const val PREFS = "ziya_preferences"
        private const val KEY_BLOCKLIST_ENABLED = "blocklist_enabled"
        private const val KEY_BLOCKED_NUMBERS = "blocked_numbers"
        private const val CHANNEL_ID = "ziya_call_screening"
        private const val NOTIFICATION_ID = 207
    }
}
