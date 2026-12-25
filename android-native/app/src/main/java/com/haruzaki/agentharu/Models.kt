package com.haruzaki.agentharu

import java.util.UUID

fun newId(prefix: String = "id"): String = prefix + "_" + UUID.randomUUID().toString().take(12)

enum class MsgRole { USER, ASSISTANT }

enum class PlanStatus { PENDING, IN_PROGRESS, COMPLETED, ERROR }

/** One step of the "รายละเอียดงาน" plan card shown above an assistant answer. */
data class PlanTask(
    val id: String,
    val title: String,
    val status: PlanStatus,
    val detail: String? = null
)

enum class ActivityKind { THINKING, TOOL, TOOL_DONE, TOOL_ERROR, TEXT, PLAN, SYSTEM }

/** One line of the activity log under the plan card (what the AI is doing). */
data class ActivityEvent(
    val id: String = newId("act"),
    val kind: ActivityKind,
    val label: String,
    val durationMs: Long? = null,
    val elapsedMs: Long? = null,
    val atEpochMs: Long = System.currentTimeMillis()
)

data class ToolTrace(
    val id: String,
    val name: String,
    val status: String, // "running" | "completed" | "error"
    val durationMs: Long? = null
)

data class ChatMessage(
    val id: String = newId("msg"),
    val role: MsgRole,
    val content: String = "",
    val plan: List<PlanTask> = emptyList(),
    val activities: List<ActivityEvent> = emptyList(),
    val toolTraces: List<ToolTrace> = emptyList(),
    val startedAtEpochMs: Long? = null,
    val isStreaming: Boolean = false,
    val stopped: Boolean = false,
    val error: String? = null
)

/** How the native app reaches an AI model. */
enum class ConnectionMode {
    /** Call the provider API directly from the phone (standalone APK). */
    DIRECT,

    /** Call an Agent Haru server (this repo's server.ts) over its SSE API. */
    SERVER
}

data class AppSettings(
    val mode: ConnectionMode = ConnectionMode.DIRECT,
    /** SERVER mode: base URL of a running Agent Haru server, e.g. https://…run.app */
    val serverUrl: String = "",
    /** DIRECT mode: OpenAI-compatible base URL. */
    val apiBaseUrl: String = "https://api.openai.com/v1",
    /** DIRECT mode: API key, stored only on this device. */
    val apiKey: String = "",
    val model: String = "gpt-4o-mini",
    val systemPrompt: String = DEFAULT_SYSTEM_PROMPT
)

const val DEFAULT_SYSTEM_PROMPT =
    "You are Agent Haru, a fast and precise AI assistant. Answer helpfully and clearly. " +
        "When a task has 2 or more steps, first show a short plan as a Markdown checklist " +
        "(- [ ] Step title) and keep the titles short. For a simple one-step question, " +
        "just answer directly."

const val PLAN_INSTRUCTION =
    "\n\n[Task Plan Display] When the task has 2+ steps, begin with a short Markdown checklist " +
        "using '- [ ] pending', '- [~] current step' and '- [x] finished step' lines, max 8 items, " +
        "each title under 60 characters. The app turns this checklist into a live task card."
