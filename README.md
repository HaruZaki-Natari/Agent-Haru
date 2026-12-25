# Agent-Haru

AI agent studio — มีให้ 2 ตัวใน repo เดียวกัน:

| ตัว | โฟลเดอร์ | คืออะไร |
|---|---|---|
| **เว็บแอพเดิม** | ราก repo (`src/`, `server.ts`) | React + Express: แชทสตรีม, เครื่องมือ, GitHub/MCP, หน้า Providers/Workflows/Remote ฯลฯ รันเว็บ/PWA ได้ |
| **แอพ Android จริง (ใหม่)** | [`android-native/`](android-native/README.md) | ก็อปประสบการณ์แชทเดิมไปเขียนใหม่ด้วย **Kotlin + Jetpack Compose** — ติดตั้งเป็น APK เปิดได้ทันที ไม่ใช่เว็บห่อ |

## อยากได้แอพมือถือติดตั้งเลย → ใช้ Kotlin (`android-native/`)

APK เว็บห่อแบบเดิมเปิดไม่ติด เพราะมันชี้ไป URL เว็บชั่วคราวที่หมดอายุแล้ว
ตัว Kotlin ฝังหน้าจอไว้ใน APK เอง มีการ์ด **รายละเอียดงาน** (✓ เสร็จ / กำลังทำ / ○ รอ)
พร้อมบันทึกกิจกรรมแบบในภาพของ Antigravity และต่อ AI ได้ทั้งใส่ API Key ในเครื่อง
หรือชี้ไปเซิร์ฟเวอร์เดิม รายละเอียดเต็ม + วิธี build อยู่ที่ [`android-native/README.md`](android-native/README.md)

**รีลีส APK:** push tag `vX.Y.Z` หรือกด Run workflow
`Build & Release Native Android APK (Kotlin)` บน GitHub Actions —
จะได้ Release พร้อมไฟล์ `Agent-Haru-Native-vX.Y.Z.apk` ให้ดาวน์โหลดไปติดตั้ง

## รันเว็บเวอร์ชันเดิม

```bash
npm install
npm run dev        # http://localhost:3000  (เซิร์ฟเวอร์ + เว็บในตัวเดียวกัน)
npm run build      # build เว็บ production ลง dist/
```

ตั้งค่า `GEMINI_API_KEY` ใน `.env` (ดู `.env.example`) หรือใส่คีย์ของผู้ให้บริการ
ในหน้า Providers ของเว็บ

## หมายเหตุ

- `.github/workflows/release-apk.yml` (Capacitor ห่อเว็บ) เป็นของเดิม
  ปรับเป็นสั่งงานเองเท่านั้นแล้ว ไม่ชนกับตัวรีลีส Kotlin
- ตัวรีลีส Kotlin หลัก: `.github/workflows/release-native-apk.yml`
