# Agent Haru — Native Android (Kotlin)

แอพ Android **ตัวจริง** เขียนใหม่ด้วย **Kotlin + Jetpack Compose** จากแอพเว็บเดิม
ไม่ใช่เว็บห่อ (WebView/Capacitor) และไม่ใช่ PWA — ติดตั้งเป็น APK เปิดได้ทันที มีไอคอนหน้าโฮม

## ทำไมต้องมีเวอร์ชันนี้?

เวอร์ชันเว็บเดิม (โฟลเดอร์รากของ repo) โหลดมาเป็น APK แบบห่อเว็บแล้วเปิดไม่ได้
เนื่องจากตัวห่อเดิมชี้ `server.url` ไป URL เว็บชั่วคราวที่หมดอายุไปแล้ว
แอพเนทีฟตัวนี้ฝัง UI ไว้ใน APK เอง จึงเปิดได้เสมอทุกหน้าจอ

## ฟีเจอร์

- แชทสตรีมแบบเรียลไทม์ + ปุ่มหยุด + แชทใหม่ + ประวัติแชทเก็บในเครื่อง
- **การ์ดรายละเอียดงาน** เหนือคำตอบ (แบบภาพใน Antigravity):
  `- [ ]` รออยู่ → กำลังทำ (spinner) → `- [x]` เสร็จแล้ว ✓
  พร้อม **บันทึกการทำงาน** ว่า AI กำลังคิด/ใช้เครื่องมืออะไร ไฟล์ไหน ใช้เวลานานเท่าไหร่
- เชื่อมต่อ AI ได้ 2 โหมด (ตั้งค่าในแอพ ไอคอน ⚙️):
  1. **API Key ในเครื่อง** — คุยกับ OpenAI-compatible API โดยตรงจากมือถือ
     (OpenAI / Gemini แบบ OpenAI-compatible / OpenRouter / เซิร์ฟเวอร์อื่น)
     ไม่ต้องมีเซิร์ฟเวอร์ของเราเลย เหมาะกับแอพเดี่ยว
  2. **เซิร์ฟเวอร์ Agent Haru** — ใช้ `/api/agent/run` (SSE) ของ `server.ts` ใน repo นี้
     ได้เครื่องมือขั้นสูง (GitHub, MCP, sandbox ฝั่งเซิร์ฟเวอร์)

## โครงสร้าง

```
android-native/
├── settings.gradle.kts / build.gradle.kts / gradle.properties
└── app/
    ├── build.gradle.kts            # namespace com.haruzaki.agentharu, minSdk 26, targetSdk 35
    └── src/main/
        ├── AndroidManifest.xml
        ├── res/                    # ไอคอน adaptive-icon, theme
        └── java/com/haruzaki/agentharu/
            ├── MainActivity.kt     # entry point + navigation (แชท/ตั้งค่า)
            ├── Models.kt           # ChatMessage, PlanTask, ActivityEvent, AppSettings
            ├── PlanParser.kt       # พอร์ตจาก src/utils/plan.ts ของเว็บเดิม
            ├── ChatViewModel.kt    # state + การแปลง stream event เป็นแผนงาน/กิจกรรม
            ├── AgentClient.kt      # OkHttp SSE: โหมดเซิร์ฟเวอร์ + โหมด API โดยตรง
            ├── SettingsStore.kt    # SharedPreferences (ตั้งค่า + ประวัติแชท)
            └── ui/
                ├── AgentHaruTheme.kt
                ├── ChatScreen.kt       # หน้าแชท
                ├── TaskPlanCard.kt     # การ์ดรายละเอียดงาน + บันทึกการทำงาน
                └── SettingsScreen.kt   # ตั้งค่าการเชื่อมต่อ AI
```

## Build APK

### วิธีที่ 1: GitHub Actions (แนะนำ — ไม่ต้องลง Android Studio)

ใน repo มี workflow `.github/workflows/release-native-apk.yml` ให้แล้ว:

- กด **Actions → Build & Release Native Android APK (Kotlin) → Run workflow**
  ใส่เลขเวอร์ชัน (เช่น `1.1.0`) เพื่อสร้าง GitHub Release พร้อมไฟล์ APK
- หรือ push tag เช่น `v1.1.0` → workflow รีลีสให้อัตโนมัติ
- push ลง `main` ที่แก้ไฟล์ใน `android-native/` → แค่ build เก็บเป็น artifact (ไม่รีลีส)

ไฟล์ที่ได้:

| ไฟล์ | คืออะไร |
|---|---|
| `Agent-Haru-Native-vX.Y.Z.apk` | APK debug-signed — **ติดตั้งใช้ได้เลย** |
| `Agent-Haru-Native-vX.Y.Z-unsigned.apk` | release build ยังไม่เซ็น ใช้เซ็นด้วย keystore ของคุณเองก่อนขึ้น Play Store |

### วิธีที่ 2: เครื่องตัวเอง

ต้องการ JDK 17+ และ Android SDK 35:

```bash
cd android-native
gradle wrapper --gradle-version 8.9 --distribution-type bin   # ครั้งแรกเท่านั้น ถ้ายังไม่มี wrapper
./gradlew assembleDebug        # ได้ app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease      # ได้ app-release-unsigned.apk
```

## ติดตั้งและใช้งานครั้งแรก

1. โหลด APK จาก GitHub Releases → เปิดติดตั้ง (อนุญาต "ติดตั้งแอพที่ไม่รู้จัก" ถ้าระบบถาม)
2. เปิดแอพ → แตะ ⚙️ ตั้งค่า → เลือกโหมด **API Key ในเครื่อง**
3. เลือกผู้ให้บริการ (OpenAI/Gemini/OpenRouter) → วาง API Key + ชื่อโมเดล → **ทดสอบการเชื่อมต่อ** → บันทึก
4. กลับไปหน้าแชท พิมพ์ข้อความได้เลย — งานหลายขั้นจะโชว์การ์ดรายละเอียดงานให้ดูสด ๆ

## ข้อจำกัดของเวอร์ชัน 1.1.0

- โหมดเซิร์ฟเวอร์: เครื่องมือที่ต้องอนุมัติ (human approval) กดอนุมัติจากในแอพยังไม่ได้
  (ตั้งค่าเซิร์ฟเวอร์เป็นไม่ต้องอนุมัติ หรืออนุมัติจากเว็บเดิม) — งานแชทปกติไม่กระทบ
- แสดงคำตอบเป็นข้อความล้วน (ยังไม่มี Markdown renderer / code block ปุ่มก๊อปปี้แบบเว็บ)
- เก็บแชทล่าสุดไว้ในเครื่อง (ไม่มีหลายเธรด/ซิงก์คลาวด์แบบเว็บ)
