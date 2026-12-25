package com.haruzaki.agentharu.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.haruzaki.agentharu.AgentClient
import com.haruzaki.agentharu.AppSettings
import com.haruzaki.agentharu.ChatViewModel
import com.haruzaki.agentharu.ConnectionMode
import kotlinx.coroutines.launch

private data class ProviderPreset(val label: String, val baseUrl: String, val model: String)

private val PRESETS = listOf(
    ProviderPreset("OpenAI", "https://api.openai.com/v1", "gpt-4o-mini"),
    ProviderPreset(
        "Gemini",
        "https://generativelanguage.googleapis.com/v1beta/openai",
        "gemini-2.0-flash"
    ),
    ProviderPreset("OpenRouter", "https://openrouter.ai/api/v1", "openai/gpt-4o-mini")
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(viewModel: ChatViewModel, onBack: () -> Unit) {
    val initial = viewModel.settings
    var mode by remember { mutableStateOf(initial.mode) }
    var serverUrl by remember { mutableStateOf(initial.serverUrl) }
    var apiBaseUrl by remember { mutableStateOf(initial.apiBaseUrl) }
    var apiKey by remember { mutableStateOf(initial.apiKey) }
    var model by remember { mutableStateOf(initial.model) }
    var systemPrompt by remember { mutableStateOf(initial.systemPrompt) }
    var testing by remember { mutableStateOf(false) }
    var testResult by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val client = remember { AgentClient() }

    fun currentSettings() = AppSettings(
        mode = mode,
        serverUrl = serverUrl,
        apiBaseUrl = apiBaseUrl,
        apiKey = apiKey,
        model = model,
        systemPrompt = systemPrompt
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("ตั้งค่า") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Text("←", style = MaterialTheme.typography.titleLarge)
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .animateContentSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text(
                "แอพนี้เป็นแอพ Android จริง (Kotlin) หน้าจออยู่ในเครื่องแล้ว " +
                    "เลือกวิธีต่อ AI ได้ 2 แบบด้านล่าง",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Text("วิธีเชื่อมต่อ", style = MaterialTheme.typography.titleSmall)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { mode = ConnectionMode.DIRECT },
                verticalAlignment = Alignment.CenterVertically
            ) {
                RadioButton(
                    selected = mode == ConnectionMode.DIRECT,
                    onClick = { mode = ConnectionMode.DIRECT }
                )
                Column {
                    Text("ใช้ API Key ในเครื่อง (แนะนำ)", style = MaterialTheme.typography.bodyLarge)
                    Text(
                        "แอพคุยกับผู้ให้บริการ AI โดยตรง ไม่ต้องมีเซิร์ฟเวอร์",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { mode = ConnectionMode.SERVER },
                verticalAlignment = Alignment.CenterVertically
            ) {
                RadioButton(
                    selected = mode == ConnectionMode.SERVER,
                    onClick = { mode = ConnectionMode.SERVER }
                )
                Column {
                    Text("เซิร์ฟเวอร์ Agent Haru", style = MaterialTheme.typography.bodyLarge)
                    Text(
                        "ชี้ไปเซิร์ฟเวอร์เดิม (server.ts) เพื่อใช้เครื่องมือ GitHub/MCP ขั้นสูง",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (mode == ConnectionMode.DIRECT) {
                Text("ผู้ให้บริการ (กดเพื่อเติมค่าให้เอง)", style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (preset in PRESETS) {
                        OutlinedButton(
                            onClick = {
                                apiBaseUrl = preset.baseUrl
                                model = preset.model
                            },
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(preset.label, maxLines = 1)
                        }
                    }
                }
                OutlinedTextField(
                    value = apiBaseUrl,
                    onValueChange = { apiBaseUrl = it },
                    label = { Text("API Base URL (OpenAI-compatible)") },
                    supportingText = {
                        Text("เช่น https://api.openai.com/v1 หรือ https://openrouter.ai/api/v1")
                    },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                OutlinedTextField(
                    value = apiKey,
                    onValueChange = { apiKey = it },
                    label = { Text("API Key") },
                    supportingText = {
                        Text("เก็บในเครื่องนี้เท่านั้น (SharedPreferences) และส่งเฉพาะไปผู้ให้บริการที่ตั้งไว้")
                    },
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                OutlinedTextField(
                    value = model,
                    onValueChange = { model = it },
                    label = { Text("ชื่อโมเดล (Model)") },
                    supportingText = { Text("เช่น gpt-4o-mini, gemini-2.0-flash") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
            } else {
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text("Server URL") },
                    supportingText = {
                        Text(
                            "URL ของเซิร์ฟเวอร์ Agent Haru ที่กำลังรันอยู่ เช่น https://your-server.run.app " +
                                "(เซิร์ฟเวอร์นี้คือเว็บเวอร์ชันเดิมใน repo)"
                        )
                    },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                OutlinedTextField(
                    value = model,
                    onValueChange = { model = it },
                    label = { Text("ชื่อโมเดลบนเซิร์ฟเวอร์") },
                    supportingText = {
                        Text("ตั้งให้ตรงกับ Provider ฝั่งเซิร์ฟเวอร์ (หน้า Providers ของเว็บเดิม)")
                    },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                OutlinedTextField(
                    value = apiKey,
                    onValueChange = { apiKey = it },
                    label = { Text("API Key (ถ้าเซิร์ฟเวอร์ต้องใช้)") },
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
            }

            OutlinedTextField(
                value = systemPrompt,
                onValueChange = { systemPrompt = it },
                label = { Text("System Prompt") },
                supportingText = {
                    Text("แอพจะต่อท้ายคำสั่งให้ AI แสดงแผนงานเป็น checklist อัตโนมัติ")
                },
                modifier = Modifier.fillMaxWidth(),
                minLines = 3,
                maxLines = 6
            )

            OutlinedButton(
                onClick = {
                    testing = true
                    testResult = null
                    scope.launch {
                        testResult = client.testConnection(currentSettings())
                        testing = false
                    }
                },
                enabled = !testing,
                modifier = Modifier.fillMaxWidth()
            ) {
                if (testing) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp
                    )
                    Spacer(Modifier.width(8.dp))
                }
                Text(if (testing) "กำลังทดสอบ…" else "ทดสอบการเชื่อมต่อ")
            }
            if (testResult != null) {
                Text(
                    testResult!!,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (testResult!!.contains("ได้")) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.error
                    }
                )
            }

            Spacer(Modifier.height(4.dp))
            Button(
                onClick = {
                    viewModel.saveSettings(currentSettings())
                    onBack()
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("บันทึกและกลับไปแชท")
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}
