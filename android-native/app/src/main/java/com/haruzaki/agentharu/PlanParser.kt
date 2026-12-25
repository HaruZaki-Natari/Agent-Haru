package com.haruzaki.agentharu

/**
 * Kotlin port of the web app's `src/utils/plan.ts`:
 * builds the "รายละเอียดงาน" plan card + activity log from a chat stream.
 *
 * Plan sources, in priority order:
 *  1. A Markdown checklist the model itself emits (`- [ ] …` / `- [x] …`).
 *  2. A fallback task built from the user's prompt, gaining one entry per
 *     tool call — so the card is alive even when a model emits no checklist.
 */
object PlanParser {

    private val checklistRegex = Regex("""^\s*(?:[-*+•]\s*)?\[( |x|X|~|-)\]\s+(.+?)\s*$""")

    fun normalizeTitleKey(title: String): String =
        title.replace(Regex("[*_`>#]"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
            .lowercase()

    private fun slugify(title: String): String {
        val s = normalizeTitleKey(title)
            .replace(Regex("[^a-z0-9ก-๙]+", RegexOption.IGNORE_CASE), "-")
            .trim('-')
            .take(48)
        return s.ifEmpty { "task" }
    }

    fun formatElapsed(ms: Long): String {
        val totalSeconds = (ms.coerceAtLeast(0L) / 1000L).toInt()
        if (totalSeconds < 60) return "${totalSeconds}s"
        val minutes = totalSeconds / 60
        val seconds = totalSeconds % 60
        if (minutes < 60) return "${minutes}m ${seconds}s"
        val hours = minutes / 60
        return "${hours}h ${minutes % 60}m"
    }

    /** Parse `- [ ] / - [x] / - [~]` checklist lines out of streamed text. */
    fun parseChecklist(text: String): List<PlanTask> {
        if (text.isEmpty()) return emptyList()
        val seen = mutableSetOf<String>()
        val tasks = mutableListOf<PlanTask>()
        for (line in text.lineSequence()) {
            val m = checklistRegex.find(line) ?: continue
            val title = m.groupValues[2].replace("**", "").replace("`", "").trim()
            if (title.length < 2) continue
            val key = normalizeTitleKey(title)
            if (!seen.add(key)) continue
            val mark = m.groupValues[1].lowercase()
            val status = when (mark) {
                "x" -> PlanStatus.COMPLETED
                "~" -> PlanStatus.IN_PROGRESS
                else -> PlanStatus.PENDING
            }
            tasks.add(PlanTask(id = "plan_" + slugify(title), title = title, status = status))
        }
        return tasks
    }

    /** Remove checklist lines so the answer body doesn't duplicate the plan card. */
    fun stripChecklists(text: String): String {
        if (text.isEmpty()) return text
        return text.lineSequence()
            .filter { !checklistRegex.matches(it) }
            .joinToString("\n")
            .replace(Regex("\n{3,}"), "\n\n")
            .trim()
    }

    /**
     * Merge a freshly parsed model checklist into the current plan.
     * Completed tasks never regress; the first pending task becomes current.
     */
    fun mergeParsedPlan(current: List<PlanTask>, parsed: List<PlanTask>): List<PlanTask> {
        if (parsed.isEmpty()) return current
        val isFallback = current.isEmpty() || current.all { it.id.startsWith("fallback-") }
        if (isFallback) return promoteFirstPending(parsed)

        val byKey = current.associateBy { normalizeTitleKey(it.title) }
        val merged = parsed.map { task ->
            val prev = byKey[normalizeTitleKey(task.title)]
            if (prev == null) {
                task
            } else {
                val status = when {
                    prev.status == PlanStatus.COMPLETED || task.status == PlanStatus.COMPLETED ->
                        PlanStatus.COMPLETED
                    prev.status == PlanStatus.IN_PROGRESS || task.status == PlanStatus.IN_PROGRESS ->
                        PlanStatus.IN_PROGRESS
                    else -> task.status
                }
                task.copy(id = prev.id, status = status)
            }
        }
        return promoteFirstPending(merged)
    }

    private fun promoteFirstPending(tasks: List<PlanTask>): List<PlanTask> {
        if (tasks.any { it.status == PlanStatus.IN_PROGRESS }) return tasks
        if (tasks.all { it.status == PlanStatus.COMPLETED }) return tasks
        val idx = tasks.indexOfFirst { it.status == PlanStatus.PENDING }
        if (idx == -1) return tasks
        return tasks.mapIndexed { i, t ->
            if (i == idx) t.copy(status = PlanStatus.IN_PROGRESS) else t
        }
    }

    /** The initial fallback task shown the moment a run starts. */
    fun initialPlanForPrompt(prompt: String): List<PlanTask> {
        val oneLine = prompt.replace(Regex("\\s+"), " ").trim()
        val title = if (oneLine.isNotEmpty()) {
            "ดำเนินการ: " + oneLine.take(64)
        } else {
            "ดำเนินการตามคำสั่ง"
        }
        return listOf(PlanTask(id = "fallback-request", title = title, status = PlanStatus.IN_PROGRESS))
    }

    private val toolLabels = mapOf(
        "web_search" to "ค้นเว็บ",
        "search_web" to "ค้นเว็บ",
        "web_fetch" to "ดึงข้อมูลเว็บ",
        "fetch_url" to "ดึงข้อมูลเว็บ",
        "github_repo_inspect" to "ตรวจสอบ GitHub",
        "code_sandbox" to "รันโค้ดใน Sandbox",
        "http_request" to "เรียก HTTP",
        "knowledge_search" to "ค้นคลังความรู้",
        "memory" to "ใช้หน่วยความจำ",
        "memory_set" to "บันทึกหน่วยความจำ",
        "memory_get" to "อ่านหน่วยความจำ",
        "data_transform" to "แปลงข้อมูล",
        "remote_exec" to "รันคำสั่งบน Workstation",
        "remote_files" to "จัดการไฟล์บน Workstation",
        "datetime" to "เช็คเวลา",
        "current_time" to "เช็คเวลา",
        "get_current_time" to "เช็คเวลา"
    )

    fun humanizeTool(name: String): String = toolLabels[name] ?: name.replace("_", " ")

    /** Activity-log label for a tool call, keeping the raw tool name visible. */
    fun toolActivityLabel(name: String): String = "${humanizeTool(name)} · $name"

    /**
     * On a fallback plan (no model checklist), each tool execution becomes
     * (or completes) a plan task. Model-checklist plans stay untouched.
     */
    fun applyToolToPlan(
        current: List<PlanTask>,
        name: String,
        status: PlanStatus
    ): List<PlanTask> {
        val plan = if (current.isEmpty()) initialPlanForPrompt("") else current
        if (!plan.all { it.id.startsWith("fallback-") }) return plan

        val title = humanizeTool(name)
        val id = ("fallback-tool-" + slugify(name)).take(80)

        return if (plan.any { it.id == id }) {
            plan.map { t ->
                when {
                    t.id == id -> t.copy(status = status)
                    status == PlanStatus.IN_PROGRESS && t.status == PlanStatus.IN_PROGRESS ->
                        t.copy(status = PlanStatus.COMPLETED)
                    else -> t
                }
            }
        } else {
            plan.map { t ->
                if (t.status == PlanStatus.IN_PROGRESS) t.copy(status = PlanStatus.COMPLETED) else t
            } + PlanTask(id = id, title = title, status = status)
        }
    }

    /** When a run finishes: everything turns ✓ (or the running task turns ✗ on error). */
    fun finalizePlan(current: List<PlanTask>, ok: Boolean, hasContent: Boolean): List<PlanTask> {
        if (current.isEmpty()) return current
        return current.map { t ->
            when {
                t.status == PlanStatus.COMPLETED || t.status == PlanStatus.ERROR -> t
                ok -> t.copy(status = PlanStatus.COMPLETED)
                t.status == PlanStatus.IN_PROGRESS -> t.copy(status = PlanStatus.ERROR)
                hasContent -> t.copy(status = PlanStatus.COMPLETED)
                else -> t
            }
        }
    }

    /** Append an activity; repeated thinking lines coalesce into the last entry. */
    fun appendActivity(current: List<ActivityEvent>, next: ActivityEvent): List<ActivityEvent> {
        val list = current.toMutableList()
        if (next.kind == ActivityKind.THINKING && list.isNotEmpty() && list.last().kind == ActivityKind.THINKING) {
            list[list.lastIndex] = next
            return list
        }
        list.add(next)
        return if (list.size > 200) list.takeLast(200) else list
    }

    /** First meaningful line of a thought delta, for the activity log. */
    fun summarizeThought(text: String): String {
        val line = text.lineSequence()
            .map { it.replace(Regex("[#>*`]"), "").trim() }
            .firstOrNull { it.length > 1 }
            ?: return ""
        return line.take(90)
    }

    fun planProgress(tasks: List<PlanTask>): Triple<Int, Int, Int> {
        val done = tasks.count { it.status == PlanStatus.COMPLETED }
        val currentIndex = tasks.indexOfFirst { it.status == PlanStatus.IN_PROGRESS }
        return Triple(done, tasks.size, currentIndex)
    }
}
