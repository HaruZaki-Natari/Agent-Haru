package com.haruzaki.agentharu.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.haruzaki.agentharu.ChatMessage
import com.haruzaki.agentharu.ChatViewModel
import com.haruzaki.agentharu.ConnectionMode
import com.haruzaki.agentharu.MsgRole
import com.haruzaki.agentharu.PlanParser

private val QUICK_PROMPTS = listOf(
    "ทำแผนทีละขั้นเพื่อเขียนแอพจดงาน แล้วเริ่มลงมือข้อแรกให้ดูเลย",
    "สรุปเทรนด์ AI ล่าสุดแบบเป็นข้อ ๆ พร้อมบอกว่าแต่ละข้อสำคัญยังไง",
    "สอนเขียนฟังก์ชันนับคำใน Kotlin พร้อมตัวอย่างโค้ดและวิธีรัน"
)

@Composable
private fun AssistantBody(message: ChatMessage, onOpenSettings: () -> Unit) {
    // Checklist lines the model printed are already summarised by the plan
    // card, so hide them from the answer body to avoid showing the plan twice.
    val hasModelPlan = message.plan.any { it.id.startsWith("plan_") }
    val displayContent = remember(message.id, message.content, hasModelPlan) {
        if (hasModelPlan) PlanParser.stripChecklists(message.content) else message.content
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        TaskPlanCard(message)

        if (displayContent.isNotBlank()) {
            SelectionContainer {
                Text(
                    text = displayContent,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
        AnimatedVisibility(
            visible = displayContent.isBlank() && message.isStreaming && message.error == null,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically()
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(
                    modifier = Modifier.size(16.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.primary
                )
                Spacer(Modifier.size(8.dp))
                Text(
                    "กำลังคิดและสร้างคำตอบ…",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        if (message.error != null) {
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text(
                        message.error,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onErrorContainer
                    )
                    val needsSettings = message.error!!.let {
                        it.contains("ตั้งค่า") || it.contains("กรอก") || it.contains("API Key")
                    }
                    if (needsSettings) {
                        TextButton(onClick = onOpenSettings) {
                            Text("เปิดหน้าตั้งค่า")
                        }
                    }
                }
            }
        }

        if (message.stopped) {
            Text(
                "หยุดการสร้างโดยผู้ใช้",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.secondary
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(viewModel: ChatViewModel, onOpenSettings: () -> Unit) {
    var input by remember { mutableStateOf("") }
    var welcomeShown by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { welcomeShown = true }
    val listState = rememberLazyListState()
    val messages = viewModel.messages
    val settings = viewModel.settings

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    fun submit() {
        val text = input
        if (text.isBlank() || viewModel.isStreaming) return
        input = ""
        viewModel.send(text)
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("Agent Haru", style = MaterialTheme.typography.titleMedium)
                        Text(
                            when (settings.mode) {
                                ConnectionMode.DIRECT -> "API โดยตรง · ${settings.model}"
                                ConnectionMode.SERVER ->
                                    if (settings.serverUrl.isBlank()) "ยังไม่ได้ตั้งค่าเซิร์ฟเวอร์"
                                    else "เซิร์ฟเวอร์ · ${settings.serverUrl}"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background
                ),
                actions = {
                    IconButton(
                        onClick = { viewModel.newChat() },
                        enabled = !viewModel.isStreaming
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = "แชทใหม่")
                    }
                    IconButton(onClick = onOpenSettings) {
                        Icon(Icons.Filled.Settings, contentDescription = "ตั้งค่า")
                    }
                }
            )
        },
        bottomBar = {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 3.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.Bottom
                ) {
                    OutlinedTextField(
                        value = input,
                        onValueChange = { input = it },
                        modifier = Modifier.weight(1f),
                        placeholder = { Text("พิมพ์ข้อความ…") },
                        maxLines = 5,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                        keyboardActions = KeyboardActions(onSend = { submit() })
                    )
                    Spacer(Modifier.size(8.dp))
                    if (viewModel.isStreaming) {
                        IconButton(
                            onClick = { viewModel.stop() },
                            modifier = Modifier.size(48.dp)
                        ) {
                            Icon(
                                Icons.Filled.Close,
                                contentDescription = "หยุด",
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(28.dp)
                            )
                        }
                    } else {
                        val sendContainer by animateColorAsState(
                            targetValue = if (input.isNotBlank()) {
                                MaterialTheme.colorScheme.primary
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant
                            },
                            label = "sendBg"
                        )
                        val sendContent by animateColorAsState(
                            targetValue = if (input.isNotBlank()) {
                                MaterialTheme.colorScheme.onPrimary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            label = "sendFg"
                        )
                        FilledIconButton(
                            onClick = { submit() },
                            enabled = input.isNotBlank(),
                            modifier = Modifier.size(48.dp),
                            colors = IconButtonDefaults.filledIconButtonColors(
                                containerColor = sendContainer,
                                contentColor = sendContent,
                                disabledContainerColor = sendContainer,
                                disabledContentColor = sendContent
                            )
                        ) {
                            Icon(
                                Icons.Filled.Send,
                                contentDescription = "ส่ง",
                                modifier = Modifier.size(24.dp)
                            )
                        }
                    }
                }
            }
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            if (messages.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                    verticalArrangement = Arrangement.Center
                ) {
                    Text(
                        "วันนี้ให้ Haru ช่วยทำอะไรดีครับ?",
                        style = MaterialTheme.typography.headlineSmall
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(
                        "ส่งข้อความ แล้วดู “รายละเอียดงาน” ด้านบนคำตอบ: แผนงานจะติ๊ก ✓ ทีละขั้น " +
                            "พร้อมบันทึกว่า AI กำลังใช้เครื่องมืออะไร ใช้เวลานานเท่าไหร่",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(20.dp))
                    AnimatedVisibility(
                        visible = welcomeShown,
                        enter = fadeIn(tween(450)) + slideInVertically(tween(450)) { it / 4 }
                    ) {
                    Column {
                    for (prompt in QUICK_PROMPTS) {
                        OutlinedButton(
                            onClick = { viewModel.send(prompt) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 10.dp)
                        ) {
                            Text(prompt, maxLines = 2)
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Button(onClick = onOpenSettings, modifier = Modifier.fillMaxWidth()) {
                        Text("ตั้งค่าการเชื่อมต่อ AI (ใส่ API Key / Server URL)")
                    }
                    }
                    }
                }
            } else {
                LazyColumn(
                    state = listState,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(18.dp),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 18.dp)
                ) {
                    items(messages, key = { it.id }) { message ->
                        if (message.role == MsgRole.USER) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End
                            ) {
                                Surface(
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                    shape = MaterialTheme.shapes.large,
                                    modifier = Modifier.widthIn(max = 320.dp)
                                ) {
                                    Text(
                                        text = message.content,
                                        style = MaterialTheme.typography.bodyLarge,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                                    )
                                }
                            }
                        } else {
                            AssistantBody(message, onOpenSettings)
                        }
                    }
                }
            }
        }
    }
}
