package com.haruzaki.agentharu

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * On-device persistence via SharedPreferences (no extra storage library).
 * Holds connection settings + the current conversation. The API key never
 * leaves the device except to the provider/server the user configured.
 */
class SettingsStore(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("agent_haru_native", Context.MODE_PRIVATE)

    fun loadSettings(): AppSettings {
        val mode = runCatching {
            ConnectionMode.valueOf(prefs.getString(KEY_MODE, ConnectionMode.DIRECT.name)!!)
        }.getOrDefault(ConnectionMode.DIRECT)
        return AppSettings(
            mode = mode,
            serverUrl = prefs.getString(KEY_SERVER_URL, "") ?: "",
            apiBaseUrl = prefs.getString(KEY_API_BASE, "https://api.openai.com/v1") ?: "",
            apiKey = prefs.getString(KEY_API_KEY, "") ?: "",
            model = prefs.getString(KEY_MODEL, "gpt-4o-mini") ?: "gpt-4o-mini",
            systemPrompt = prefs.getString(KEY_SYSTEM, DEFAULT_SYSTEM_PROMPT) ?: DEFAULT_SYSTEM_PROMPT
        )
    }

    fun saveSettings(settings: AppSettings) {
        prefs.edit()
            .putString(KEY_MODE, settings.mode.name)
            .putString(KEY_SERVER_URL, settings.serverUrl.trim().trimEnd('/'))
            .putString(KEY_API_BASE, settings.apiBaseUrl.trim().trimEnd('/'))
            .putString(KEY_API_KEY, settings.apiKey.trim())
            .putString(KEY_MODEL, settings.model.trim())
            .putString(KEY_SYSTEM, settings.systemPrompt)
            .apply()
    }

    fun loadMessages(): List<ChatMessage> {
        val raw = prefs.getString(KEY_MESSAGES, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val out = mutableListOf<ChatMessage>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val role = if (o.optString("role") == "USER") MsgRole.USER else MsgRole.ASSISTANT
                out.add(
                    ChatMessage(
                        id = o.optString("id", newId("msg")),
                        role = role,
                        content = o.optString("content", ""),
                        plan = parsePlan(o.optJSONArray("plan")),
                        activities = parseActivities(o.optJSONArray("activities")),
                        startedAtEpochMs = o.optLong("startedAt", 0L).takeIf { it > 0 }
                    )
                )
            }
            out
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun saveMessages(messages: List<ChatMessage>) {
        try {
            val arr = JSONArray()
            for (m in messages) {
                val o = JSONObject()
                o.put("id", m.id)
                o.put("role", m.role.name)
                o.put("content", m.content)
                m.startedAtEpochMs?.let { o.put("startedAt", it) }
                val planArr = JSONArray()
                for (t in m.plan) {
                    planArr.put(
                        JSONObject()
                            .put("id", t.id)
                            .put("title", t.title)
                            .put("status", t.status.name)
                            .put("detail", t.detail ?: "")
                    )
                }
                o.put("plan", planArr)
                val actArr = JSONArray()
                for (a in m.activities) {
                    actArr.put(
                        JSONObject()
                            .put("id", a.id)
                            .put("kind", a.kind.name)
                            .put("label", a.label)
                            .put("durationMs", a.durationMs ?: -1L)
                            .put("elapsedMs", a.elapsedMs ?: -1L)
                            .put("at", a.atEpochMs)
                    )
                }
                o.put("activities", actArr)
                arr.put(o)
            }
            prefs.edit().putString(KEY_MESSAGES, arr.toString()).apply()
        } catch (_: Exception) {
            // Persistence is best-effort; the live conversation is unaffected.
        }
    }

    private fun parsePlan(arr: JSONArray?): List<PlanTask> {
        if (arr == null) return emptyList()
        val out = mutableListOf<PlanTask>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val status = runCatching { PlanStatus.valueOf(o.optString("status", "PENDING")) }
                .getOrDefault(PlanStatus.PENDING)
            out.add(
                PlanTask(
                    id = o.optString("id", newId("plan")),
                    title = o.optString("title", ""),
                    status = status,
                    detail = o.optString("detail", "").ifBlank { null }
                )
            )
        }
        return out
    }

    private fun parseActivities(arr: JSONArray?): List<ActivityEvent> {
        if (arr == null) return emptyList()
        val out = mutableListOf<ActivityEvent>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val kind = runCatching { ActivityKind.valueOf(o.optString("kind", "SYSTEM")) }
                .getOrDefault(ActivityKind.SYSTEM)
            out.add(
                ActivityEvent(
                    id = o.optString("id", newId("act")),
                    kind = kind,
                    label = o.optString("label", ""),
                    durationMs = o.optLong("durationMs", -1L).takeIf { it >= 0 },
                    elapsedMs = o.optLong("elapsedMs", -1L).takeIf { it >= 0 },
                    atEpochMs = o.optLong("at", System.currentTimeMillis())
                )
            )
        }
        return out
    }

    companion object {
        private const val KEY_MODE = "mode"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_API_BASE = "api_base_url"
        private const val KEY_API_KEY = "api_key"
        private const val KEY_MODEL = "model"
        private const val KEY_SYSTEM = "system_prompt"
        private const val KEY_MESSAGES = "messages_v1"
    }
}
