package com.haruzaki.agentharu.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.List
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.haruzaki.agentharu.ActivityKind
import com.haruzaki.agentharu.ChatMessage
import com.haruzaki.agentharu.PlanParser
import com.haruzaki.agentharu.PlanStatus
import kotlinx.coroutines.delay

@Composable
private fun PlanStatusIcon(status: PlanStatus) {
    when (status) {
        PlanStatus.COMPLETED -> Icon(
            imageVector = Icons.Filled.CheckCircle,
            contentDescription = "เสร็จแล้ว",
            tint = Color(0xFF34D399),
            modifier = Modifier.size(18.dp)
        )
        PlanStatus.IN_PROGRESS -> CircularProgressIndicator(
            modifier = Modifier.size(18.dp),
            strokeWidth = 2.dp,
            color = MaterialTheme.colorScheme.primary
        )
        PlanStatus.ERROR -> Icon(
            imageVector = Icons.Filled.Close,
            contentDescription = "ผิดพลาด",
            tint = MaterialTheme.colorScheme.error,
            modifier = Modifier.size(18.dp)
        )
        PlanStatus.PENDING -> Box(
            modifier = Modifier
                .size(16.dp)
                .border(1.5.dp, MaterialTheme.colorScheme.onSurfaceVariant, CircleShape)
        )
    }
}

@Composable
private fun ActivityDot(kind: ActivityKind) {
    val color = when (kind) {
        ActivityKind.THINKING -> Color(0xFF38BDF8)
        ActivityKind.TOOL -> MaterialTheme.colorScheme.primary
        ActivityKind.TOOL_DONE -> Color(0xFF34D399)
        ActivityKind.TOOL_ERROR -> MaterialTheme.colorScheme.error
        ActivityKind.TEXT -> Color(0xFF94A3B8)
        ActivityKind.PLAN -> Color(0xFF818CF8)
        ActivityKind.SYSTEM -> Color(0xFFFBBF24)
    }
    androidx.compose.foundation.Canvas(modifier = Modifier.size(8.dp)) {
        drawCircle(color = color)
    }
}

/**
 * "รายละเอียดงาน" card above an assistant answer — the native port of the
 * web TaskPlanCard: checklist (✓ done / spinner current / ○ pending) plus a
 * live activity log with elapsed time, collapsible in both sections.
 */
@Composable
fun TaskPlanCard(message: ChatMessage) {
    if (message.plan.isEmpty() && message.activities.isEmpty()) return

    var collapsed by remember(message.id) { mutableStateOf(false) }
    var showLog by remember(message.id) { mutableStateOf(message.isStreaming) }
    var now by remember(message.id) {
        mutableStateOf(System.currentTimeMillis())
    }

    LaunchedEffect(message.id, message.isStreaming) {
        if (message.isStreaming) showLog = true
        while (message.isStreaming) {
            delay(500)
            now = System.currentTimeMillis()
        }
    }

    val (done, total, currentIndex) = PlanParser.planProgress(message.plan)
    val allDone = total > 0 && done == total
    val elapsedMs = message.startedAtEpochMs?.let { (now - it).coerceAtLeast(0L) }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .animateContentSize(
                animationSpec = spring(
                    dampingRatio = Spring.DampingRatioMediumBouncy,
                    stiffness = Spring.StiffnessMediumLow
                )
            ),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = androidx.compose.foundation.BorderStroke(
            1.dp, MaterialTheme.colorScheme.outline
        )
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { collapsed = !collapsed }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = Icons.Filled.List,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    "รายละเอียดงาน",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold
                )
                if (total > 0) {
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "$done/$total",
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (!message.isStreaming && allDone) {
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "เสร็จสิ้น",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFF34D399),
                        fontWeight = FontWeight.Medium
                    )
                }
                if (message.isStreaming && currentIndex >= 0) {
                    Spacer(Modifier.width(8.dp))
                    Text(
                        message.plan[currentIndex].title,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                }
                Spacer(Modifier.weight(1f))
                if (elapsedMs != null) {
                    Text(
                        PlanParser.formatElapsed(elapsedMs),
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.width(6.dp))
                }
                Icon(
                    imageVector = if (collapsed) Icons.Filled.KeyboardArrowRight else Icons.Filled.KeyboardArrowDown,
                    contentDescription = if (collapsed) "ขยาย" else "ย่อ",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(18.dp)
                )
            }

            if (message.plan.isNotEmpty()) {
                val animatedProgress by animateFloatAsState(
                    targetValue = if (total > 0) done.toFloat() / total.toFloat() else 0f,
                    label = "planProgress"
                )
                LinearProgressIndicator(
                    progress = { animatedProgress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp),
                    color = MaterialTheme.colorScheme.primary,
                    trackColor = MaterialTheme.colorScheme.outline
                )
            }

            if (!collapsed) {
                HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                if (message.plan.isNotEmpty()) {
                    Column(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        for (task in message.plan) {
                            Row(verticalAlignment = Alignment.Top) {
                                Box(modifier = Modifier.padding(top = 1.dp)) {
                                    PlanStatusIcon(task.status)
                                }
                                Spacer(Modifier.width(10.dp))
                                val titleColor by animateColorAsState(
                                    targetValue = when (task.status) {
                                        PlanStatus.COMPLETED -> MaterialTheme.colorScheme.onSurfaceVariant
                                        PlanStatus.IN_PROGRESS -> MaterialTheme.colorScheme.onSurface
                                        PlanStatus.ERROR -> MaterialTheme.colorScheme.error
                                        PlanStatus.PENDING -> MaterialTheme.colorScheme.onSurfaceVariant
                                    },
                                    label = "planTitleColor"
                                )
                                Text(
                                    text = task.title,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = titleColor,
                                    fontWeight = if (task.status == PlanStatus.IN_PROGRESS) {
                                        FontWeight.Medium
                                    } else {
                                        FontWeight.Normal
                                    }
                                )
                            }
                        }
                    }
                }

                if (message.activities.isNotEmpty()) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { showLog = !showLog }
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Build,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            "บันทึกการทำงาน · ${message.activities.size} เหตุการณ์" +
                                if (message.isStreaming) " · กำลังทำงาน…" else "",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.weight(1f))
                        Icon(
                            imageVector = if (showLog) Icons.Filled.KeyboardArrowDown else Icons.Filled.KeyboardArrowRight,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                    AnimatedVisibility(
                        visible = showLog,
                        enter = fadeIn() + expandVertically(),
                        exit = fadeOut() + shrinkVertically()
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 180.dp)
                                .verticalScroll(rememberScrollState())
                                .padding(horizontal = 14.dp, vertical = 4.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            for (activity in message.activities) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    ActivityDot(activity.kind)
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        activity.label,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        modifier = Modifier.weight(1f)
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        when {
                                            activity.durationMs != null -> "${activity.durationMs}ms"
                                            activity.elapsedMs != null ->
                                                PlanParser.formatElapsed(activity.elapsedMs)
                                            else -> ""
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        fontFamily = FontFamily.Monospace,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
