package com.haruzaki.agentharu

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.haruzaki.agentharu.ui.AgentHaruTheme
import com.haruzaki.agentharu.ui.ChatScreen
import com.haruzaki.agentharu.ui.SettingsScreen

/**
 * Agent Haru — native Android edition (Kotlin + Jetpack Compose).
 *
 * A from-scratch port of the original web app's chat experience:
 * streaming answers, the "รายละเอียดงาน" plan card with activity log,
 * and both connection modes (direct provider API / Agent Haru server).
 * The ViewModel is created once per activity via remember; conversation
 * and settings are persisted on-device by SettingsStore.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            AgentHaruTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    val viewModel = remember { ChatViewModel(applicationContext) }
                    var screen by remember { mutableStateOf("chat") }
                    when (screen) {
                        "settings" -> SettingsScreen(
                            viewModel = viewModel,
                            onBack = { screen = "chat" }
                        )
                        else -> ChatScreen(
                            viewModel = viewModel,
                            onOpenSettings = { screen = "settings" }
                        )
                    }
                }
            }
        }
    }
}
