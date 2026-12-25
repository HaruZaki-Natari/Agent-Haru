package com.haruzaki.agentharu

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Events streamed from the agent run, mirroring the web SSE protocol. */
sealed class ChatEvent {
    data class TextDelta(val text: String) : ChatEvent()
    data class ThoughtDelta(val text: String) : ChatEvent()
    data class ToolStart(val id: String, val name: String) : ChatEvent()
    data class ToolResult(
        val id: String,
        val name: String,
        val ok: Boolean,
        val durationMs: Long
    ) : ChatEvent()

    data class ApprovalRequired(val toolName: String) : ChatEvent()
    object Done : ChatEvent()
}

class ChatStreamException(message: String) : IOException(message)

private fun normalizeBase(raw: String): String {
    val trimmed = raw.trim().trimEnd('/')
    if (trimmed.isEmpty()) return ""
    return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
        trimmed
    } else {
        "https://$trimmed"
    }
}

/**
 * Streaming chat client with two transports:
 *  - SERVER: POST {serverUrl}/api/agent/run (this repo's server.ts SSE API,
 *    same payload/event names as the web app — tools, plans, metrics).
 *  - DIRECT: POST {apiBaseUrl}/chat/completions (any OpenAI-compatible API,
 *    streamed from the phone itself — the APK works with no server at all).
 *
 * Runs blocking OkHttp reads on Dispatchers.IO; [cancel] aborts the call so
 * the Stop button works immediately.
 */
class AgentClient {

    private val http = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.MINUTES)
        .build()

    @Volatile
    private var currentCall: Call? = null

    fun cancel() {
        currentCall?.cancel()
        currentCall = null
    }

    suspend fun stream(
        settings: AppSettings,
        history: List<ChatMessage>,
        sink: suspend (ChatEvent) -> Unit
    ) {
        withContext(Dispatchers.IO) {
            when (settings.mode) {
                ConnectionMode.SERVER -> streamViaServer(settings, history, sink)
                ConnectionMode.DIRECT -> streamDirect(settings, history, sink)
            }
        }
    }

    /** Returns a human-readable result message (never throws). */
    suspend fun testConnection(settings: AppSettings): String = withContext(Dispatchers.IO) {
        try {
            when (settings.mode) {
                ConnectionMode.SERVER -> {
                    val base = normalizeBase(settings.serverUrl)
                    if (base.isEmpty()) return@withContext "ยังไม่ได้กรอก URL เซิร์ฟเวอร์"
                    val req = Request.Builder().url("$base/api/health").get().build()
                    http.newCall(req).execute().use { resp ->
                        if (resp.isSuccessful) {
                            "เชื่อมต่อเซิร์ฟเวอร์ได้ ✓ ($base)"
                        } else {
                            "เซิร์ฟเวอร์ตอบ HTTP ${resp.code} — เช็ค URL และว่าเซิร์ฟเวอร์ Agent Haru รันอยู่"
                        }
                    }
                }
                ConnectionMode.DIRECT -> {
                    val base = normalizeBase(settings.apiBaseUrl)
                    if (base.isEmpty()) return@withContext "ยังไม่ได้กรอก API Base URL"
                    val modelsUrl = if (base.endsWith("/chat/completions")) {
                        base.removeSuffix("/chat/completions") + "/models"
                    } else {
                        "$base/models"
                    }
                    val builder = Request.Builder().url(modelsUrl).get()
                    if (settings.apiKey.isNotBlank()) {
                        builder.header("Authorization", "Bearer ${settings.apiKey.trim()}")
                    }
                    http.newCall(builder.build()).execute().use { resp ->
                        if (resp.isSuccessful) {
                            "เชื่อมต่อ API ได้ ✓"
                        } else {
                            "API ตอบ HTTP ${resp.code} — เช็ค Base URL / API Key / ชื่อโมเดล"
                        }
                    }
                }
            }
        } catch (e: Exception) {
            "เชื่อมต่อไม่ได้: ${e.message ?: "network error"}"
        }
    }

    // ---------------------------------------------------------------- SERVER

    private suspend fun streamViaServer(
        settings: AppSettings,
        history: List<ChatMessage>,
        sink: suspend (ChatEvent) -> Unit
    ) {
        val base = normalizeBase(settings.serverUrl)
        if (base.isEmpty()) {
            throw ChatStreamException(
                "ยังไม่ได้ตั้งค่าเซิร์ฟเวอร์ — เปิด ตั้งค่า แล้วกรอก Server URL " +
                    "(หรือสลับเป็นโหมดใช้ API Key โดยตรง)"
            )
        }

        val body = JSONObject().apply {
            put("messages", historyJson(history))
            put(
                "agent", JSONObject().apply {
                    put("id", "native-haru")
                    put("name", "Haru")
                    put("role", "Assistant")
                    put("systemInstruction", settings.systemPrompt + PLAN_INSTRUCTION)
                    put("providerId", "native-provider")
                    put("enabledPluginIds", JSONArray())
                    put("enabledMcpIds", JSONArray())
                    put("turboMode", true)
                    put("parallelTools", true)
                    put("maxSteps", 6)
                }
            )
            put(
                "provider", JSONObject().apply {
                    put("id", "native-server-provider")
                    put("name", "Agent Haru Server")
                    put("type", "openai_compatible")
                    put("baseUrl", "")
                    put("model", settings.model.ifBlank { "server-default" })
                    if (settings.apiKey.isNotBlank()) put("apiKey", settings.apiKey.trim())
                }
            )
            put("plugins", JSONArray())
            put("mcpServers", JSONArray())
            put(
                "chatOptions", JSONObject().apply {
                    put("thinkingLevel", "low")
                    put("temperature", 0.7)
                }
            )
        }

        val request = Request.Builder()
            .url("$base/api/agent/run")
            .header("Accept", "text/event-stream")
            .post(body.toString().toRequestBody("application/json".toMediaType()))
            .build()

        val call = http.newCall(request)
        currentCall = call
        call.execute().use { resp ->
            if (!resp.isSuccessful) {
                val text = resp.body?.string().orEmpty()
                throw ChatStreamException("เซิร์ฟเวอร์ตอบ HTTP ${resp.code}: ${text.take(200)}")
            }
            val source = resp.body?.source() ?: throw ChatStreamException("เซิร์ฟเวอร์ตอบกลับมาโดยไม่มีเนื้อหา")
            var eventName = "message"
            while (true) {
                val line = source.readUtf8Line() ?: break
                when {
                    line.isBlank() -> eventName = "message"
                    line.startsWith("event:") -> eventName = line.removePrefix("event:").trim()
                    line.startsWith("data:") -> {
                        val data = line.removePrefix("data:").trim()
                        if (data.isNotEmpty()) {
                            handleServerEvent(eventName, data, sink)
                        }
                    }
                }
            }
        }
        sink(ChatEvent.Done)
    }

    private suspend fun handleServerEvent(
        eventName: String,
        data: String,
        sink: suspend (ChatEvent) -> Unit
    ) {
        val payload = try {
            JSONObject(data)
        } catch (_: Exception) {
            return
        }
        when (eventName) {
            "text" -> {
                val text = payload.optString("text")
                if (text.isNotEmpty()) sink(ChatEvent.TextDelta(text))
            }
            "thought" -> {
                val text = payload.optString("text")
                if (text.isNotEmpty()) sink(ChatEvent.ThoughtDelta(text))
            }
            "tool_start" -> sink(
                ChatEvent.ToolStart(
                    id = payload.optString("id"),
                    name = payload.optString("name", "tool")
                )
            )
            "tool_result" -> sink(
                ChatEvent.ToolResult(
                    id = payload.optString("id"),
                    name = payload.optString("name", "tool"),
                    ok = payload.optBoolean("ok", false),
                    durationMs = payload.optLong("durationMs", 0L)
                )
            )
            "approval_required" -> sink(
                ChatEvent.ApprovalRequired(payload.optString("toolName", "tool"))
            )
            "error" -> throw ChatStreamException(
                payload.optString("message", "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์")
            )
            // meta / metrics / citations / memory_update: handled implicitly by the UI timing.
        }
    }

    // ---------------------------------------------------------------- DIRECT

    private suspend fun streamDirect(
        settings: AppSettings,
        history: List<ChatMessage>,
        sink: suspend (ChatEvent) -> Unit
    ) {
        val base = normalizeBase(settings.apiBaseUrl)
        if (base.isEmpty()) {
            throw ChatStreamException("ยังไม่ได้ตั้งค่า API Base URL — เปิด ตั้งค่า เพื่อกรอกข้อมูล")
        }
        if (settings.apiKey.isBlank() && !base.contains("localhost") && !base.contains("127.0.0.1")) {
            throw ChatStreamException(
                "ยังไม่ได้กรอก API Key — เปิด ตั้งค่า แล้วใส่คีย์ของคุณ " +
                    "(คีย์เก็บในเครื่องนี้เท่านั้น)"
            )
        }
        val endpoint = if (base.endsWith("/chat/completions")) base else "$base/chat/completions"

        val messages = JSONArray().apply {
            put(
                JSONObject().apply {
                    put("role", "system")
                    put("content", settings.systemPrompt + PLAN_INSTRUCTION)
                }
            )
            for (m in history.takeLast(30)) {
                put(
                    JSONObject().apply {
                        put("role", if (m.role == MsgRole.USER) "user" else "assistant")
                        put("content", m.content)
                    }
                )
            }
        }
        val body = JSONObject().apply {
            put("model", settings.model.ifBlank { "gpt-4o-mini" })
            put("messages", messages)
            put("stream", true)
            put("temperature", 0.7)
        }

        val builder = Request.Builder()
            .url(endpoint)
            .header("Accept", "text/event-stream")
            .post(body.toString().toRequestBody("application/json".toMediaType()))
        if (settings.apiKey.isNotBlank()) {
            builder.header("Authorization", "Bearer ${settings.apiKey.trim()}")
        }

        val call = http.newCall(builder.build())
        currentCall = call
        call.execute().use { resp ->
            if (!resp.isSuccessful) {
                val text = resp.body?.string().orEmpty()
                throw ChatStreamException(
                    "API ตอบ HTTP ${resp.code}: ${text.take(300)} " +
                        "(เช็ค Base URL, API Key และชื่อโมเดลในตั้งค่า)"
                )
            }
            val source = resp.body?.source() ?: throw ChatStreamException("เซิร์ฟเวอร์ตอบกลับมาโดยไม่มีเนื้อหา")
            while (true) {
                val line = source.readUtf8Line() ?: break
                handleDirectLine(line, sink)
            }
        }
        sink(ChatEvent.Done)
    }


    private suspend fun handleDirectLine(line: String, sink: suspend (ChatEvent) -> Unit) {
        if (!line.startsWith("data:")) return
        val data = line.removePrefix("data:").trim()
        if (data.isEmpty() || data == "[DONE]") return
        val payload = try {
            JSONObject(data)
        } catch (_: Exception) {
            return
        }
        val choices = payload.optJSONArray("choices") ?: return
        if (choices.length() == 0) return
        val delta = choices.getJSONObject(0).optJSONObject("delta") ?: return
        val content = delta.optString("content")
        if (content.isNotEmpty()) sink(ChatEvent.TextDelta(content))
        val reasoning = delta.optString("reasoning_content").ifEmpty {
            delta.optString("reasoning")
        }
        if (reasoning.isNotEmpty()) sink(ChatEvent.ThoughtDelta(reasoning))
    }

    private fun historyJson(history: List<ChatMessage>): JSONArray {
        val arr = JSONArray()
        for (m in history.takeLast(30)) {
            arr.put(
                JSONObject().apply {
                    put("role", if (m.role == MsgRole.USER) "user" else "assistant")
                    put("content", m.content)
                }
            )
        }
        return arr
    }
}
