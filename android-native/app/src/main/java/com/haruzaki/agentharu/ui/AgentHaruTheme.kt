package com.haruzaki.agentharu.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Dark-first palette matching the web app (#0B0F17 background, blue accent).
private val AgentHaruColors = darkColorScheme(
    primary = Color(0xFF3B82F6),
    onPrimary = Color.White,
    primaryContainer = Color(0xFF2563EB),
    onPrimaryContainer = Color.White,
    secondary = Color(0xFF38BDF8),
    background = Color(0xFF0B0F17),
    onBackground = Color(0xFFE2E8F0),
    surface = Color(0xFF0E131D),
    onSurface = Color(0xFFE2E8F0),
    surfaceVariant = Color(0xFF111827),
    onSurfaceVariant = Color(0xFF94A3B8),
    outline = Color(0xFF1E293B),
    error = Color(0xFFF87171),
    onError = Color(0xFF450A0A),
    errorContainer = Color(0xFF3F1D1D),
    onErrorContainer = Color(0xFFFCA5A5)
)

@Composable
fun AgentHaruTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = AgentHaruColors, typography = Typography(), content = content)
}
