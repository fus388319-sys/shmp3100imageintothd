package com.ziya.callassistant

import android.Manifest
import android.app.Activity
import android.app.Application
import android.app.role.RoleManager
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.PhoneInTalk
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material.icons.outlined.Send
import androidx.compose.material.icons.outlined.SettingsVoice
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.PhoneAuthOptions
import com.google.firebase.auth.PhoneAuthProvider
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.SetOptions
import com.google.firebase.functions.FirebaseFunctions
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import java.io.File
import java.util.concurrent.TimeUnit

private val Teal = Color(0xFF167F75)
private val Ink = Color(0xFF172A2A)
private val Muted = Color(0xFF607575)
private val Canvas = Color(0xFFF4F8F7)
private val Line = Color(0xFFE0EAE7)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { ZiyaTheme { ZiyaApp() } }
    }
}

class ZiyaApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        if (FirebaseApp.initializeApp(this) != null) {
            AppCheckInstaller.install()
        }
    }
}

@Composable
private fun ZiyaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Teal,
            onPrimary = Color.White,
            background = Canvas,
            onBackground = Ink,
            surface = Color.White,
            onSurface = Ink,
            secondary = Color(0xFFE9F5F1),
            onSecondary = Teal,
            error = Color(0xFFB3261E),
        ),
        content = content,
    )
}

private enum class Destination(val title: String) {
    Home("Home"),
    Calls("Calls"),
    Chat("Chat"),
    Account("Account"),
}

@Composable
@OptIn(ExperimentalMaterial3Api::class)
private fun ZiyaApp() {
    val context = LocalContext.current
    val auth = remember {
        if (FirebaseApp.getApps(context).isNotEmpty()) FirebaseAuth.getInstance()
        else null
    }
    var signedIn by remember { mutableStateOf(auth?.currentUser != null) }
    var selectedDestination by rememberSaveable { mutableStateOf(Destination.Home.name) }
    var voiceName by rememberSaveable { mutableStateOf(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_VOICE, "en-US-Studio-O") ?: "en-US-Studio-O") }
    var speakReplies by rememberSaveable {
        mutableStateOf(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_SPEAK_REPLIES, true))
    }
    val updateVoice: (String) -> Unit = { selected ->
        voiceName = selected
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_VOICE, selected).apply()
    }
    val updateSpeakReplies: (Boolean) -> Unit = { enabled ->
        speakReplies = enabled
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_SPEAK_REPLIES, enabled).apply()
    }

    DisposableEffect(auth) {
        val listener = FirebaseAuth.AuthStateListener {
            if (it.currentUser == null) signedIn = false
        }
        auth?.addAuthStateListener(listener)
        onDispose { auth?.removeAuthStateListener(listener) }
    }

    Scaffold(
        containerColor = Canvas,
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("Ziya", fontWeight = FontWeight.Bold, color = Ink)
                        Text("Your call companion", style = MaterialTheme.typography.labelSmall, color = Muted)
                    }
                },
            )
        },
        bottomBar = {
            NavigationBar(containerColor = Color.White) {
                Destination.entries.forEach { destination ->
                    val icon = when (destination) {
                        Destination.Home -> Icons.Outlined.Security
                        Destination.Calls -> Icons.Outlined.Call
                        Destination.Chat -> Icons.Outlined.ChatBubbleOutline
                        Destination.Account -> Icons.Outlined.AccountCircle
                    }
                    NavigationBarItem(
                        selected = selectedDestination == destination.name,
                        onClick = { selectedDestination = destination.name },
                        icon = { Icon(icon, contentDescription = destination.title) },
                        label = { Text(destination.title) },
                    )
                }
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when (Destination.valueOf(selectedDestination)) {
                Destination.Home -> HomeScreen(
                    signedIn = signedIn,
                    onOpenAccount = { selectedDestination = Destination.Account.name },
                    onOpenCalls = { selectedDestination = Destination.Calls.name },
                    onOpenChat = { selectedDestination = Destination.Chat.name },
                    voiceName = voiceName,
                    onVoiceChanged = updateVoice,
                    speakReplies = speakReplies,
                    onSpeakRepliesChanged = updateSpeakReplies,
                )
                Destination.Calls -> CallsScreen()
                Destination.Chat -> {
                    if (auth?.currentUser == null) {
                        SignInRequired("Sign in to chat with Ziya about app questions and updates.") {
                            selectedDestination = Destination.Account.name
                        }
                    } else {
                        SupportChatScreen(auth, voiceName, speakReplies)
                    }
                }
                Destination.Account -> AccountScreen(
                    auth = auth,
                    signedIn = signedIn,
                    voiceName = voiceName,
                    onVoiceChanged = updateVoice,
                    speakReplies = speakReplies,
                    onSpeakRepliesChanged = updateSpeakReplies,
                    onAuthenticated = { signedIn = true },
                    onSignedOut = { auth?.signOut(); signedIn = false },
                )
            }
        }
    }
}

@Composable
private fun HomeScreen(
    signedIn: Boolean,
    onOpenAccount: () -> Unit,
    onOpenCalls: () -> Unit,
    onOpenChat: () -> Unit,
    voiceName: String,
    onVoiceChanged: (String) -> Unit,
    speakReplies: Boolean,
    onSpeakRepliesChanged: (Boolean) -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(4.dp))
        Text("A calmer way to handle calls.", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = Ink)
        Text("Ziya distinguishes saved contacts from unknown callers. You decide whether to answer, silence, or reject.", color = Muted)
        Card(
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = Teal),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(Icons.Outlined.VerifiedUser, contentDescription = null, tint = Color.White, modifier = Modifier.size(28.dp))
                    Text(if (signedIn) "Ziya is ready" else "Meet your assistant", color = Color.White, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                }
                Text(
                    if (signedIn) "Your settings can be backed up securely to your account."
                    else "Create an account to back up your preferences and use the support chat.",
                    color = Color.White.copy(alpha = 0.9f),
                )
                Button(
                    onClick = if (signedIn) onOpenCalls else onOpenAccount,
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Teal),
                ) { Text(if (signedIn) "Set up call screening" else "Set up your account") }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            FeatureCard(
                title = "Call screening",
                detail = "Know whether a caller is in your contacts.",
                icon = Icons.Outlined.PhoneInTalk,
                modifier = Modifier.weight(1f),
                onClick = onOpenCalls,
            )
            FeatureCard(
                title = "Ask Ziya",
                detail = "Get help and discuss app updates.",
                icon = Icons.Outlined.ChatBubbleOutline,
                modifier = Modifier.weight(1f),
                onClick = onOpenChat,
            )
        }
        VoicePickerCard(voiceName, speakReplies, onVoiceChanged, onSpeakRepliesChanged)
        Card(
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = Color.White),
        ) {
            Row(Modifier.padding(18.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                Icon(Icons.Outlined.Lock, contentDescription = null, tint = Teal)
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Privacy first", fontWeight = FontWeight.SemiBold)
                    Text("Contacts and call details stay on this device. Call recording is shown as unavailable unless a supported, consent-based system API exists.", color = Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

@Composable
private fun FeatureCard(
    title: String,
    detail: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Card(onClick = onClick, modifier = modifier, shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(icon, contentDescription = null, tint = Teal)
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(detail, color = Muted, style = MaterialTheme.typography.bodySmall, minLines = 2)
        }
    }
}

@Composable
private fun CallsScreen() {
    val context = LocalContext.current
    val preferences = remember { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE) }
    var roleHeld by remember { mutableStateOf(isScreeningRoleHeld(context)) }
    var contactsGranted by remember { mutableStateOf(hasPermission(context, Manifest.permission.READ_CONTACTS)) }
    var notificationsGranted by remember {
        mutableStateOf(Build.VERSION.SDK_INT < 33 || hasPermission(context, Manifest.permission.POST_NOTIFICATIONS))
    }
    var blocklistEnabled by remember { mutableStateOf(preferences.getBoolean(KEY_BLOCKLIST_ENABLED, false)) }
    var blockedNumbers by remember { mutableStateOf(preferences.getStringSet(KEY_BLOCKED_NUMBERS, emptySet()).orEmpty().toList()) }
    var numberInput by rememberSaveable { mutableStateOf("") }
    var recordingInfo by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        contactsGranted = it
    }
    val notificationLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        notificationsGranted = it
    }
    val roleLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        roleHeld = isScreeningRoleHeld(context)
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("Call protection", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text("Screening needs your approval as Android's call-screening app. Ziya never answers calls or sends messages automatically; it only rejects numbers on your own enabled blocklist.", color = Muted)
        StatusCard(
            title = if (roleHeld) "Call screening is enabled" else "Set Ziya as your screening app",
            detail = if (roleHeld) "Android has granted the call-screening role." else "Android will show a system confirmation before enabling screening.",
            icon = Icons.Outlined.Security,
        )
        Button(
            onClick = {
                val roleManager = context.getSystemService(RoleManager::class.java)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                    roleManager != null &&
                    roleManager.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING)
                ) {
                    roleLauncher.launch(roleManager.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING))
                }
            },
            modifier = Modifier.fillMaxWidth(),
            enabled = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q,
        ) { Text(if (roleHeld) "Check Android call role" else "Enable call screening") }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            Text("Android's call-screening role requires Android 10 or later.", color = Muted, style = MaterialTheme.typography.bodySmall)
        }

        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Contact recognition", fontWeight = FontWeight.SemiBold)
                Text(
                    if (contactsGranted) "Contact access is on. Names are checked locally and are not uploaded."
                    else "Optional: grant contact access to distinguish saved contacts from unknown numbers.",
                    color = Muted,
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedButton(
                    onClick = { permissionLauncher.launch(Manifest.permission.READ_CONTACTS) },
                    enabled = !contactsGranted,
                ) { Text(if (contactsGranted) "Contacts permission granted" else "Allow contact lookup") }
            }
        }

        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.weight(1f)) {
                        Text("My blocklist", fontWeight = FontWeight.SemiBold)
                        Text("Optional and off by default. Only numbers you add can be rejected.", color = Muted, style = MaterialTheme.typography.bodySmall)
                    }
                    Switch(
                        checked = blocklistEnabled,
                        onCheckedChange = {
                            blocklistEnabled = it
                            preferences.edit().putBoolean(KEY_BLOCKLIST_ENABLED, it).apply()
                        },
                    )
                }
                OutlinedTextField(
                    value = numberInput,
                    onValueChange = { numberInput = it },
                    label = { Text("Number in international format") },
                    placeholder = { Text("+14155550123") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                )
                OutlinedButton(
                    onClick = {
                        val cleaned = normalizeNumber(numberInput)
                        if (cleaned.startsWith("+") && cleaned.length >= 8) {
                            val updated = (blockedNumbers + cleaned).distinct()
                            blockedNumbers = updated
                            preferences.edit().putStringSet(KEY_BLOCKED_NUMBERS, updated.toSet()).apply()
                            numberInput = ""
                        }
                    },
                    enabled = normalizeNumber(numberInput).startsWith("+") && normalizeNumber(numberInput).length >= 8,
                ) { Text("Add number") }
                blockedNumbers.forEach { number ->
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        Text(number, modifier = Modifier.weight(1f), color = Ink)
                        TextButton(onClick = {
                            val updated = blockedNumbers - number
                            blockedNumbers = updated
                            preferences.edit().putStringSet(KEY_BLOCKED_NUMBERS, updated.toSet()).apply()
                        }) { Text("Remove") }
                    }
                }
            }
        }

        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Call recording", fontWeight = FontWeight.SemiBold)
                Text("Unavailable with Android's standard call-screening API. Ziya does not record or access call audio. No hidden recording or OS workarounds are used.", color = Muted, style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = { recordingInfo = true }) { Text("Why is it unavailable?") }
            }
        }

        if (Build.VERSION.SDK_INT >= 33 && !notificationsGranted) {
            OutlinedButton(
                onClick = { notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) },
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Allow screening notifications (optional)") }
        }
        if (!roleHeld) {
            Text("Call screening starts only after Android grants the role. If you decline, the rest of the app remains available.", color = Muted, style = MaterialTheme.typography.bodySmall)
        }
    }

    if (recordingInfo) {
        AlertDialog(
            onDismissRequest = { recordingInfo = false },
            title = { Text("Recording is not supported here") },
            text = { Text("Android's public call-screening API does not expose call audio. Ziya will not use hidden recording or bypass system protections. Recording could only be added for a supported public device API with all required consent and legal disclosures.") },
            confirmButton = { TextButton(onClick = { recordingInfo = false }) { Text("Got it") } },
        )
    }
}

@Composable
private fun StatusCard(title: String, detail: String, icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Row(Modifier.padding(18.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
            Icon(icon, contentDescription = null, tint = Teal)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(title, fontWeight = FontWeight.SemiBold)
                Text(detail, color = Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun VoicePickerCard(
    voiceName: String,
    speakReplies: Boolean,
    onVoiceChanged: (String) -> Unit,
    onSpeakRepliesChanged: (Boolean) -> Unit,
) {
    val context = LocalContext.current
    val configured = FirebaseApp.getApps(context).isNotEmpty()
    var voices by remember { mutableStateOf<List<VoiceOption>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var femaleOnly by rememberSaveable { mutableStateOf(true) }
    val scope = rememberCoroutineScope()

    Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.SettingsVoice, contentDescription = null, tint = Teal)
                Column {
                    Text("Ziya's voice", fontWeight = FontWeight.SemiBold)
                    Text("Choose and preview a cloud voice", color = Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
            Text("Selected: $voiceName", style = MaterialTheme.typography.bodySmall, color = Muted)
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Female voices only", fontWeight = FontWeight.Medium)
                    Text("On by default for Ziya's voice.", color = Muted, style = MaterialTheme.typography.labelSmall)
                }
                Switch(checked = femaleOnly, onCheckedChange = { femaleOnly = it })
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Speak chat replies aloud", fontWeight = FontWeight.Medium)
                    Text("Uses cloud voice only when enabled.", color = Muted, style = MaterialTheme.typography.labelSmall)
                }
                Switch(
                    checked = speakReplies,
                    onCheckedChange = onSpeakRepliesChanged,
                )
            }
            Button(
                onClick = {
                    if (!configured) {
                        message = "Add your Firebase Android configuration to load cloud voices."
                    } else {
                        loading = true
                        message = null
                        scope.launch {
                            try {
                                voices = loadVoices()
                                message = if (voices.size >= 100) "${voices.size} voices available."
                                else "${voices.size} voices available from the configured provider."
                            } catch (error: Exception) {
                                message = userFacingError(error)
                            } finally {
                                loading = false
                            }
                        }
                    }
                },
                enabled = !loading,
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                else Text("Load 100+ voice choices")
            }
            message?.let { Text(it, color = Muted, style = MaterialTheme.typography.bodySmall) }
            val visibleVoices = if (femaleOnly) voices.filter { it.gender == "FEMALE" } else voices
            if (voices.isNotEmpty()) {
                if (visibleVoices.isEmpty()) {
                    Text("No female voices were returned. Turn off the filter to browse all available voices.", color = Muted, style = MaterialTheme.typography.bodySmall)
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxWidth().heightIn(max = 280.dp),
                        contentPadding = PaddingValues(vertical = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        items(visibleVoices) { voice ->
                            Row(
                                modifier = Modifier.fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (voice.name == voiceName) Color(0xFFE9F5F1) else Color.Transparent)
                                    .clickable { onVoiceChanged(voice.name) }
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(voice.name, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
                                    Text("${voice.language} · ${voice.gender.lowercase()}", color = Muted, style = MaterialTheme.typography.labelSmall)
                                }
                                TextButton(onClick = {
                                    onVoiceChanged(voice.name)
                                    scope.launch {
                                        try {
                                            playPreview(context, voice.name)
                                            message = "Previewing ${voice.name}."
                                        } catch (error: Exception) {
                                            message = userFacingError(error)
                                        }
                                    }
                                }) { Text("Preview") }
                            }
                        }
                    }
                }
            }
        }
    }
}

private data class VoiceOption(val name: String, val language: String, val gender: String)

private suspend fun loadVoices(): List<VoiceOption> {
    val result = FirebaseFunctions.getInstance("us-central1").getHttpsCallable("listTtsVoices").call().await()
    val entries = (result.getData() as? Map<*, *>)?.get("voices") as? List<*> ?: return emptyList()
    return entries.mapNotNull { item ->
        val map = item as? Map<*, *> ?: return@mapNotNull null
        val name = map["name"] as? String ?: return@mapNotNull null
        val languages = map["languageCodes"] as? List<*>
        val gender = map["gender"] as? String ?: "Unknown"
        VoiceOption(name, languages?.firstOrNull() as? String ?: "—", gender)
    }.sortedWith(compareBy<VoiceOption> { it.gender != "FEMALE" }.thenBy { it.language }.thenBy { it.name })
}

private suspend fun playPreview(context: Context, voiceName: String) {
    synthesizeAndPlay(context, "Hello, I'm Ziya. How can I help you today?", voiceName)
}

private suspend fun synthesizeAndPlay(context: Context, text: String, voiceName: String) {
    val result = FirebaseFunctions.getInstance("us-central1")
        .getHttpsCallable("synthesizeSpeech")
        .call(mapOf("text" to text.take(1000), "voiceName" to voiceName))
        .await()
    val encoded = (result.getData() as? Map<*, *>)?.get("audioContent") as? String
        ?: throw IllegalStateException("The voice service returned no audio.")
    val audio = Base64.decode(encoded, Base64.DEFAULT)
    val file = File.createTempFile("ziya-voice-", ".mp3", context.cacheDir)
    file.writeBytes(audio)
    val player = MediaPlayer()
    player.setDataSource(file.absolutePath)
    player.setOnCompletionListener { it.release(); file.delete() }
    player.setOnErrorListener { mediaPlayer, _, _ -> mediaPlayer.release(); file.delete(); true }
    player.prepare()
    player.start()
}

@Composable
private fun SupportChatScreen(auth: FirebaseAuth, voiceName: String, speakReplies: Boolean) {
    val user = auth.currentUser ?: return
    val context = LocalContext.current
    val messages = remember(user.uid) { mutableStateListOf<ChatMessage>() }
    var text by rememberSaveable { mutableStateOf("") }
    var status by remember { mutableStateOf<String?>(null) }
    var sending by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val firestore = remember { FirebaseFirestore.getInstance() }

    DisposableEffect(user.uid) {
        val registration = firestore.collection("users").document(user.uid).collection("supportMessages")
            .orderBy("createdAt", Query.Direction.ASCENDING)
            .limitToLast(100)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    status = "Chat could not be refreshed. Check your connection and account setup."
                } else if (snapshot != null) {
                    messages.clear()
                    snapshot.documents.forEach { document ->
                        val messageText = document.getString("text") ?: return@forEach
                        val role = document.getString("role") ?: "user"
                        messages += ChatMessage(document.id, messageText, role == "assistant")
                    }
                }
            }
        onDispose { registration.remove() }
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text("Talk with Ziya", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text("Ask about the app or share a problem. Avoid passwords, verification codes, or private call details.", color = Muted, style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(12.dp))
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            reverseLayout = false,
            contentPadding = PaddingValues(vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(messages, key = { it.id }) { message ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (message.fromAssistant) Arrangement.Start else Arrangement.End) {
                    Surface(
                        color = if (message.fromAssistant) Color.White else Color(0xFFD9F0E9),
                        shape = RoundedCornerShape(18.dp),
                        modifier = Modifier.fillMaxWidth(0.86f),
                    ) {
                        Column(Modifier.padding(12.dp)) {
                            Text(if (message.fromAssistant) "Ziya" else "You", style = MaterialTheme.typography.labelSmall, color = Teal, fontWeight = FontWeight.SemiBold)
                            Text(message.text)
                        }
                    }
                }
            }
            if (messages.isEmpty()) {
                item {
                    Card(shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                        Text("Hi! I can help with setup, voice choices, and app questions.", Modifier.padding(16.dp), color = Muted)
                    }
                }
            }
        }
        status?.let { Text(it, color = Muted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 6.dp)) }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = text,
                onValueChange = { if (it.length <= 2000) text = it },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Ask Ziya…") },
                maxLines = 3,
                shape = RoundedCornerShape(22.dp),
            )
            Button(
                onClick = {
                    val message = text.trim()
                    if (message.isNotEmpty() && !sending) {
                        sending = true
                        text = ""
                        status = null
                        scope.launch {
                            try {
                                val result = FirebaseFunctions.getInstance("us-central1").getHttpsCallable("assistantReply")
                                    .call(mapOf("message" to message)).await()
                                val reply = (result.getData() as? Map<*, *>)?.get("reply") as? String
                                if (reply.isNullOrBlank()) {
                                    status = "Ziya replied in chat, but the reply text was unavailable for voice."
                                } else if (speakReplies) {
                                    try {
                                        synthesizeAndPlay(context, reply, voiceName)
                                    } catch (_: Exception) {
                                        status = "Ziya replied in chat. Cloud voice is unavailable right now."
                                    }
                                }
                            } catch (error: Exception) {
                                status = userFacingError(error)
                            } finally {
                                sending = false
                            }
                        }
                    }
                },
                enabled = text.isNotBlank() && !sending,
                contentPadding = PaddingValues(14.dp),
            ) {
                if (sending) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                else Icon(Icons.Outlined.Send, contentDescription = "Send")
            }
        }
        Text("Your message goes to cloud AI. If speech is enabled, Ziya's reply text is also sent to cloud voice. Avoid sensitive information.", color = Muted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
    }
}

private data class ChatMessage(val id: String, val text: String, val fromAssistant: Boolean)

@Composable
private fun AccountScreen(
    auth: FirebaseAuth?,
    signedIn: Boolean,
    voiceName: String,
    onVoiceChanged: (String) -> Unit,
    speakReplies: Boolean,
    onSpeakRepliesChanged: (Boolean) -> Unit,
    onAuthenticated: () -> Unit,
    onSignedOut: () -> Unit,
) {
    val context = LocalContext.current
    if (auth == null) {
        SignInRequired("Firebase is not configured in this build. Add google-services.json and set up Firebase to enable accounts, backups, and support chat.") {}
        return
    }
    if (!signedIn || auth.currentUser == null) {
        AuthScreen(auth, onAuthenticated)
        return
    }

    val user = auth.currentUser!!
    val scope = rememberCoroutineScope()
    var profile by remember { mutableStateOf<Map<*, *>?>(null) }
    var status by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var showDeleteDialog by remember { mutableStateOf(false) }
    var deletePassword by rememberSaveable { mutableStateOf("") }
    var emailVerified by remember(user.uid) { mutableStateOf(user.isEmailVerified) }

    LaunchedEffect(user.uid) {
        try {
            profile = FirebaseFirestore.getInstance().collection("users").document(user.uid).get().await().data
        } catch (_: Exception) {
            status = "Profile could not be loaded. Check your connection."
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("Your account", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        if (!emailVerified) {
            Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Verify your email", fontWeight = FontWeight.SemiBold)
                    Text("Confirm your email so it can be used to recover your account.", color = Muted, style = MaterialTheme.typography.bodySmall)
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                try {
                                    user.sendEmailVerification().await()
                                    status = "Verification email sent. Open the link, then return and refresh your account."
                                } catch (error: Exception) {
                                    status = userFacingError(error)
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Send verification email") }
                    TextButton(onClick = {
                        scope.launch {
                            try {
                                user.reload().await()
                                emailVerified = auth.currentUser?.isEmailVerified == true
                                status = if (emailVerified) "Email verified." else "Email is not verified yet."
                            } catch (error: Exception) {
                                status = userFacingError(error)
                            }
                        }
                    }) { Text("I verified my email — refresh") }
                }
            }
        }
        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${profile?.get("firstName") ?: ""} ${profile?.get("lastName") ?: ""}".trim().ifBlank { "Ziya member" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(user.email ?: "Email not available", color = Muted)
                Text((profile?.get("phone") as? String).orEmpty().ifBlank { "Phone not added" }, color = Muted)
                Text((profile?.get("company") as? String).orEmpty(), color = Muted)
            }
        }
        val registeredPhone = profile?.get("phone") as? String
        if (!registeredPhone.isNullOrBlank() && user.phoneNumber.isNullOrBlank()) {
            PhoneVerificationCard(auth, registeredPhone)
        }
        VoicePickerCard(voiceName, speakReplies, onVoiceChanged, onSpeakRepliesChanged)
        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Outlined.CloudDone, contentDescription = null, tint = Teal)
                    Text("Settings backup", fontWeight = FontWeight.SemiBold)
                }
                Text("Back up your profile and assistant preferences. Contacts, call logs, and audio are not included.", color = Muted, style = MaterialTheme.typography.bodySmall)
                Button(
                    onClick = {
                        loading = true
                        scope.launch {
                            try {
                                val settings = mapOf(
                                    "assistantName" to "Ziya",
                                    "voiceName" to voiceName,
                                    "speakReplies" to speakReplies,
                                    "backupUpdatedAt" to FieldValue.serverTimestamp(),
                                )
                                FirebaseFirestore.getInstance().collection("users").document(user.uid)
                                    .set(settings, SetOptions.merge()).await()
                                status = "Your settings backup is up to date."
                            } catch (error: Exception) {
                                status = userFacingError(error)
                            } finally {
                                loading = false
                            }
                        }
                    },
                    enabled = !loading,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    if (loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                    else Text("Back up settings now")
                }
                OutlinedButton(
                    onClick = {
                        loading = true
                        scope.launch {
                            try {
                                val saved = FirebaseFirestore.getInstance().collection("users").document(user.uid).get().await()
                                val savedVoice = saved.getString("voiceName")
                                if (savedVoice.isNullOrBlank()) {
                                    status = "No cloud voice settings were found yet. Back up your settings first."
                                } else {
                                    onVoiceChanged(savedVoice)
                                    onSpeakRepliesChanged(saved.getBoolean("speakReplies") ?: true)
                                    status = "Assistant settings restored from your account."
                                }
                            } catch (error: Exception) {
                                status = userFacingError(error)
                            } finally {
                                loading = false
                            }
                        }
                    },
                    enabled = !loading,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Restore settings from account") }
            }
        }
        status?.let { Text(it, color = Muted, style = MaterialTheme.typography.bodySmall) }
        OutlinedButton(onClick = onSignedOut, modifier = Modifier.fillMaxWidth()) { Text("Sign out") }
        Divider(color = Line)
        Text("Data controls", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        Text("Delete your account and cloud profile. Recent sign-in may be required by Firebase.", color = Muted, style = MaterialTheme.typography.bodySmall)
        OutlinedButton(onClick = { showDeleteDialog = true }, modifier = Modifier.fillMaxWidth()) { Text("Delete account and data") }
    }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false; deletePassword = "" },
            title = { Text("Delete account and data?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("This permanently removes your Ziya profile, preferences, and support chat. This cannot be undone.")
                    OutlinedTextField(
                        value = deletePassword,
                        onValueChange = { deletePassword = it },
                        label = { Text("Confirm your password") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        scope.launch {
                            try {
                                val credential = com.google.firebase.auth.EmailAuthProvider.getCredential(user.email ?: "", deletePassword)
                                user.reauthenticate(credential).await()
                                FirebaseFunctions.getInstance("us-central1").getHttpsCallable("deleteMyData").call().await()
                                user.delete().await()
                                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
                                showDeleteDialog = false
                                onSignedOut()
                            } catch (error: Exception) {
                                status = userFacingError(error)
                                showDeleteDialog = false
                            } finally {
                                deletePassword = ""
                            }
                        }
                    },
                    enabled = deletePassword.length >= 6,
                ) { Text("Delete permanently") }
            },
            dismissButton = { TextButton(onClick = { showDeleteDialog = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun PhoneVerificationCard(auth: FirebaseAuth, phone: String) {
    val activity = LocalContext.current as? Activity
    val scope = rememberCoroutineScope()
    var verificationId by rememberSaveable(phone) { mutableStateOf<String?>(null) }
    var code by rememberSaveable(phone) { mutableStateOf("") }
    var status by remember { mutableStateOf<String?>(null) }
    var sending by remember { mutableStateOf(false) }
    var verified by remember { mutableStateOf(false) }

    fun saveVerifiedPhone() {
        val uid = auth.currentUser?.uid ?: return
        scope.launch {
            try {
                FirebaseFirestore.getInstance().collection("users").document(uid)
                    .set(
                        mapOf(
                            "phoneVerified" to true,
                            "phoneVerifiedAt" to FieldValue.serverTimestamp(),
                        ),
                        SetOptions.merge(),
                    ).await()
            } catch (_: Exception) {
                status = "Phone verified, but your profile could not sync the verification status."
            }
        }
    }

    Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Verify your phone", fontWeight = FontWeight.SemiBold)
            Text("Firebase sends a one-time SMS code to $phone. Your number is used for account verification.", color = Muted, style = MaterialTheme.typography.bodySmall)
            if (verificationId == null) {
                Button(
                    onClick = {
                        if (activity == null) {
                            status = "Phone verification needs an Android activity."
                        } else {
                            sending = true
                            val options = PhoneAuthOptions.newBuilder(auth)
                                .setPhoneNumber(phone)
                                .setTimeout(60L, TimeUnit.SECONDS)
                                .setActivity(activity)
                                .setCallbacks(object : PhoneAuthProvider.OnVerificationStateChangedCallbacks() {
                                    override fun onVerificationCompleted(credential: com.google.firebase.auth.PhoneAuthCredential) {
                                        auth.currentUser?.linkWithCredential(credential)?.addOnCompleteListener { result ->
                                            sending = false
                                            verified = result.isSuccessful
                                            status = if (result.isSuccessful) "Phone number verified."
                                            else "Phone verification could not be completed. Try a code instead."
                                            if (result.isSuccessful) saveVerifiedPhone()
                                        }
                                    }

                                    override fun onVerificationFailed(error: FirebaseException) {
                                        sending = false
                                        status = "SMS could not be sent. Check Firebase phone-auth setup and try again."
                                    }

                                    override fun onCodeSent(id: String, token: PhoneAuthProvider.ForceResendingToken) {
                                        verificationId = id
                                        sending = false
                                        status = "Enter the code sent by SMS."
                                    }
                                })
                                .build()
                            PhoneAuthProvider.verifyPhoneNumber(options)
                        }
                    },
                    enabled = !sending && !verified,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    if (sending) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                    else Text(if (verified) "Phone verified" else "Send verification code")
                }
            }
            if (verificationId != null && !verified) {
                OutlinedTextField(code, { code = it }, label = { Text("SMS code") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                Button(
                    onClick = {
                        val credential = PhoneAuthProvider.getCredential(verificationId!!, code.trim())
                        sending = true
                        auth.currentUser?.linkWithCredential(credential)?.addOnCompleteListener { result ->
                            sending = false
                            verified = result.isSuccessful
                            status = if (result.isSuccessful) "Phone number verified."
                            else "That code could not be verified. Check it and try again."
                            if (result.isSuccessful) saveVerifiedPhone()
                        }
                    },
                    enabled = code.length >= 4 && !sending,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Verify phone number") }
            }
            status?.let { Text(it, color = Muted, style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
private fun AuthScreen(auth: FirebaseAuth, onAuthenticated: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var registering by rememberSaveable { mutableStateOf(false) }
    var firstName by rememberSaveable { mutableStateOf("") }
    var lastName by rememberSaveable { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    var company by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var status by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    val configured = FirebaseApp.getApps(context).isNotEmpty()

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(if (registering) "Create your Ziya account" else "Welcome back", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text("Your account backs up assistant settings and lets you chat with Ziya.", color = Muted)
        if (registering) {
            OutlinedTextField(firstName, { firstName = it }, label = { Text("First name") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
            OutlinedTextField(lastName, { lastName = it }, label = { Text("Last name") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
            OutlinedTextField(phone, { phone = it }, label = { Text("Phone number (include country code)") }, placeholder = { Text("+14155550123") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
            OutlinedTextField(company, { company = it }, label = { Text("Company") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        }
        OutlinedTextField(email, { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        OutlinedTextField(password, { password = it }, label = { Text("Password (at least 6 characters)") }, modifier = Modifier.fillMaxWidth(), visualTransformation = PasswordVisualTransformation(), singleLine = true)

        Button(
            onClick = {
                if (!configured) {
                    status = "Firebase isn't configured. Add app/google-services.json and set up Firebase first."
                    return@Button
                }
                if (email.isBlank() || password.length < 6 ||
                    (registering && (firstName.isBlank() || lastName.isBlank() || company.isBlank() || !normalizeNumber(phone).startsWith("+")))
                ) {
                    status = "Please complete the required fields. Use an international phone number such as +14155550123."
                    return@Button
                }
                loading = true
                status = null
                scope.launch {
                    try {
                        if (registering) {
                            val user = auth.createUserWithEmailAndPassword(email.trim(), password).await().user
                                ?: throw IllegalStateException("Account creation returned no user.")
                            FirebaseFirestore.getInstance().collection("users").document(user.uid)
                                .set(
                                    mapOf(
                                        "firstName" to firstName.trim(),
                                        "lastName" to lastName.trim(),
                                        "phone" to normalizeNumber(phone),
                                        "company" to company.trim(),
                                        "assistantName" to "Ziya",
                                        "email" to email.trim(),
                                        "createdAt" to FieldValue.serverTimestamp(),
                                    ),
                                    SetOptions.merge(),
                                ).await()
                            user.sendEmailVerification().await()
                            status = "Account created. Open Account to verify your phone number."
                        } else {
                            auth.signInWithEmailAndPassword(email.trim(), password).await()
                            status = "Signed in."
                        }
                        onAuthenticated()
                    } catch (error: Exception) {
                        status = userFacingError(error)
                    } finally {
                        loading = false
                    }
                }
            },
            enabled = !loading,
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
            else Text(if (registering) "Create account" else "Sign in")
        }
        if (!registering) {
            TextButton(
                onClick = {
                    if (email.isBlank()) {
                        status = "Enter your email address first."
                    } else {
                        scope.launch {
                            try {
                                auth.sendPasswordResetEmail(email.trim()).await()
                                status = "If an account exists for that email, a password reset link was sent."
                            } catch (_: Exception) {
                                status = "Password reset could not be sent. Check your connection and Firebase email settings."
                            }
                        }
                    }
                },
            ) { Text("Forgot password?") }
        }
        TextButton(onClick = { registering = !registering; status = null }) {
            Text(if (registering) "Already have an account? Sign in" else "New to Ziya? Create account")
        }
        status?.let { Text(it, color = Muted, style = MaterialTheme.typography.bodySmall) }
        Text("Ziya asks only for permissions needed for features you enable. Contacts and call audio are not uploaded.", color = Muted, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun SignInRequired(message: String, onSignIn: () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(Icons.Outlined.Lock, contentDescription = null, tint = Teal, modifier = Modifier.size(42.dp))
        Spacer(Modifier.height(14.dp))
        Text(message, color = Muted)
        Spacer(Modifier.height(14.dp))
        Button(onClick = onSignIn) { Text("Go to account") }
    }
}

private fun userFacingError(error: Throwable): String {
    val message = error.localizedMessage.orEmpty()
    return when {
        message.contains("App Check", ignoreCase = true) -> "This service needs Firebase App Check configured for this app."
        message.contains("network", ignoreCase = true) -> "Network unavailable. Check your connection and try again."
        message.contains("PERMISSION_DENIED", ignoreCase = true) -> "This action is not permitted by the account's security settings."
        message.contains("FAILED_PRECONDITION", ignoreCase = true) -> "This cloud feature isn't configured yet."
        message.isNotBlank() -> message.take(180)
        else -> "Something went wrong. Please try again."
    }
}

private fun isScreeningRoleHeld(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    val manager = context.getSystemService(RoleManager::class.java) ?: return false
    return manager.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING) &&
        manager.isRoleHeld(RoleManager.ROLE_CALL_SCREENING)
}

private fun hasPermission(context: Context, permission: String): Boolean =
    ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

private fun normalizeNumber(value: String): String = value.filterIndexed { index, char ->
    char.isDigit() || char == '+' && index == 0
}

private const val PREFS = "ziya_preferences"
private const val KEY_VOICE = "voice_name"
private const val KEY_BLOCKLIST_ENABLED = "blocklist_enabled"
private const val KEY_BLOCKED_NUMBERS = "blocked_numbers"
private const val KEY_SPEAK_REPLIES = "speak_replies"
