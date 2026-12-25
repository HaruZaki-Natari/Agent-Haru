package com.haruzaki.agentharu

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Chat state holder. Consumes [AgentClient] stream events and, per event,
 * updates the assistant message's content, plan card and activity log —
 * the same derivation the web app performs in ChatWorkspace + plan.ts.
 */
class ChatViewModel(context: Context) : ViewModel() {

    private val store = SettingsStore(context.applicationContext)
    private val client = AgentClient()

    var settings by mutableStateOf(store.loadSettings())
        private set

    val messages = mutableStateListOf<ChatMessage>().apply {
        addAll(store.loadMessages())
    }

    var isStreaming by mutableStateOf(false)
        private set

    private var currentJob: Job? = null
    private var thoughtBuffer = StringBuilder()
    private var eventCount = 0

    fun saveSettings(newSettings: AppSettings) {
        settings = newSettings
        store.saveSettings(newSettings)
    }

    fun newChat() {
        if (isStreaming) return
        messages.clear()
        store.saveMessages(messages)
    }

    fun stop() {
        // Reset synchronously: after cancel() the job is cancelled, so no
        // suspending cleanup in its finally block would run reliably.
        isStreaming = false
        client.cancel()
        currentJob?.cancel()
        currentJob = null
    }

    fun send(text: String) {
        val prompt = text.trim()
        if (prompt.isEmpty() || isStreaming) return

        val startedAt = System.currentTimeMillis()
        val assistantId = newId("msg")
        val historySnapshot = messages.toList()

        val userMessage = ChatMessage(role = MsgRole.USER, content = prompt)
        val assistantMessage = ChatMessage(
            id = assistantId,
            role = MsgRole.ASSISTANT,
            content = "",
            plan = PlanParser.initialPlanForPrompt(prompt),
            activities = listOf(
                ActivityEvent(
                    kind = ActivityKind.SYSTEM,
                    label = "เริ่มงาน · " + when (settings.mode) {
                        ConnectionMode.DIRECT -> "API โดยตรง (${settings.model})"
                        ConnectionMode.SERVER -> "เซิร์ฟเวอร์ Agent Haru"
                    },
                    elapsedMs = 0L
                )
            ),
            startedAtEpochMs = startedAt,
            isStreaming = true
        )
        messages.add(userMessage)
        messages.add(assistantMessage)
        thoughtBuffer = StringBuilder()
        eventCount = 0
        isStreaming = true

        currentJob = viewModelScope.launch {
            var firstText = true
            try {
                client.stream(settings, historySnapshot + userMessage) { event ->
                    withContext(Dispatchers.Main) {
                        when (event) {
                            is ChatEvent.TextDelta -> {
                                updateAssistant(assistantId) { m ->
                                    val newContent = m.content + event.text
                                    val parsed = PlanParser.parseChecklist(newContent)
                                    val newPlan = if (parsed.isNotEmpty()) {
                                        PlanParser.mergeParsedPlan(m.plan, parsed)
                                    } else {
                                        m.plan
                                    }
                                    var newActivities = m.activities
                                    if (firstText) {
                                        newActivities = PlanParser.appendActivity(
                                            newActivities,
                                            ActivityEvent(
                                                kind = ActivityKind.TEXT,
                                                label = "เริ่มสร้างคำตอบ",
                                                elapsedMs = System.currentTimeMillis() - startedAt
                                            )
                                        )
                                    }
                                    m.copy(content = newContent, plan = newPlan, activities = newActivities)
                                }
                                firstText = false
                            }
                            is ChatEvent.ThoughtDelta -> {
                                thoughtBuffer.append(event.text)
                                val summary = PlanParser.summarizeThought(thoughtBuffer.toString())
                                if (summary.isNotEmpty()) {
                                    updateAssistant(assistantId) { m ->
                                        m.copy(
                                            activities = PlanParser.appendActivity(
                                                m.activities,
                                                ActivityEvent(
                                                    kind = ActivityKind.THINKING,
                                                    label = summary,
                                                    elapsedMs = System.currentTimeMillis() - startedAt
                                                )
                                            )
                                        )
                                    }
                                }
                            }
                            is ChatEvent.ToolStart -> {
                                updateAssistant(assistantId) { m ->
                                    m.copy(
                                        toolTraces = m.toolTraces + ToolTrace(
                                            id = event.id,
                                            name = event.name,
                                            status = "running"
                                        ),
                                        plan = PlanParser.applyToolToPlan(
                                            m.plan, event.name, PlanStatus.IN_PROGRESS
                                        ),
                                        activities = PlanParser.appendActivity(
                                            m.activities,
                                            ActivityEvent(
                                                kind = ActivityKind.TOOL,
                                                label = PlanParser.toolActivityLabel(event.name),
                                                elapsedMs = System.currentTimeMillis() - startedAt
                                            )
                                        )
                                    )
                                }
                            }
                            is ChatEvent.ToolResult -> {
                                updateAssistant(assistantId) { m ->
                                    m.copy(
                                        toolTraces = m.toolTraces.map { tr ->
                                            if (tr.id == event.id) {
                                                tr.copy(
                                                    status = if (event.ok) "completed" else "error",
                                                    durationMs = event.durationMs
                                                )
                                            } else {
                                                tr
                                            }
                                        },
                                        plan = PlanParser.applyToolToPlan(
                                            m.plan,
                                            event.name,
                                            if (event.ok) PlanStatus.COMPLETED else PlanStatus.ERROR
                                        ),
                                        activities = PlanParser.appendActivity(
                                            m.activities,
                                            ActivityEvent(
                                                kind = if (event.ok) ActivityKind.TOOL_DONE else ActivityKind.TOOL_ERROR,
                                                label = PlanParser.toolActivityLabel(event.name) +
                                                    if (event.ok) " — เสร็จ" else " — ผิดพลาด",
                                                durationMs = event.durationMs,
                                                elapsedMs = System.currentTimeMillis() - startedAt
                                            )
                                        )
                                    )
                                }
                            }
                            is ChatEvent.ApprovalRequired -> {
                                updateAssistant(assistantId) { m ->
                                    m.copy(
                                        activities = PlanParser.appendActivity(
                                            m.activities,
                                            ActivityEvent(
                                                kind = ActivityKind.SYSTEM,
                                                label = "รอการอนุมัติเครื่องมือ ${event.toolName} บนเซิร์ฟเวอร์ " +
                                                    "(กดอนุมัติได้จากเว็บ Agent Haru)",
                                                elapsedMs = System.currentTimeMillis() - startedAt
                                            )
                                        )
                                    )
                                }
                            }
                            ChatEvent.Done -> {
                                finishAssistant(assistantId, ok = true, stopped = false)
                            }
                        }
                        eventCount++
                        if (eventCount % 25 == 0) {
                            store.saveMessages(messages)
                        }
                    }
                }
                // stream() already emitted Done on success.
            } catch (e: CancellationException) {
                finishAssistant(assistantId, ok = false, stopped = true)
                isStreaming = false
                throw e
            } catch (e: Exception) {
                val message = e.message ?: "เชื่อมต่อไม่สำเร็จ"
                updateAssistant(assistantId) { m ->
                    m.copy(
                        error = message,
                        activities = PlanParser.appendActivity(
                            m.activities,
                            ActivityEvent(
                                kind = ActivityKind.TOOL_ERROR,
                                label = "หยุดจากข้อผิดพลาด",
                                elapsedMs = System.currentTimeMillis() - startedAt
                            )
                        )
                    )
                }
                finishAssistant(assistantId, ok = false, stopped = false)
            } finally {
                // NonCancellable: this finally also runs after Stop cancels the job.
                withContext(NonCancellable + Dispatchers.Main) {
                    isStreaming = false
                    store.saveMessages(messages)
                }
                currentJob = null
            }
        }
    }

    private fun updateAssistant(id: String, transform: (ChatMessage) -> ChatMessage) {
        val idx = messages.indexOfFirst { it.id == id }
        if (idx == -1) return
        messages[idx] = transform(messages[idx])
    }

    private fun finishAssistant(id: String, ok: Boolean, stopped: Boolean) {
        updateAssistant(id) { m ->
            if (!m.isStreaming && m.plan.all { it.status == PlanStatus.COMPLETED }) {
                m.copy(isStreaming = false, stopped = stopped || m.stopped)
            } else {
                m.copy(
                    isStreaming = false,
                    stopped = stopped || m.stopped,
                    plan = PlanParser.finalizePlan(m.plan, ok = ok && !stopped, hasContent = m.content.isNotBlank())
                )
            }
        }
    }

    override fun onCleared() {
        client.cancel()
        currentJob?.cancel()
        super.onCleared()
    }
}
