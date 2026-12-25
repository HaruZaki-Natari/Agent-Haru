# Haru.io ⭐ — รวมเกม .io ออฟไลน์ (Rust ทั้งหมด)

แอพเดียวรวมเกมแนว .io 3 เกม เล่นออฟไลน์ 100% ในเครื่อง ไม่ต้องต่อเน็ต
**ตัวเกมทั้งหมดเขียนด้วย Rust** (`rust-game/`) แล้ว compile เป็น WebAssembly
ฝังลงใน APK ของ Android (`android-shell/` เป็นเพียงเชลล์เปิดเกมในเครื่อง)

## เกมที่มีในแอพ

| เกม | แนว | วิธีเล่นโดยย่อ |
|---|---|---|
| 🐍 งูยาวทะลวงโลก | slither.io | เลี้ยวตามเมาส์/นิ้ว/WASD เก็บลูกแก้วเร่งโต โหมด boost ได้ อย่าชนงูตัวอื่นหรือออกนอกวง |
| 🫧 เซลล์ยักษ์กลืนโลก | agar.io | ลากทิศทางเพื่อเคลื่อนที่ กินจุดเล็ก ๆ ให้ตัวใหญ่ กลืนเซลล์เล็กกว่า ระวังไวรัสเขียวตัวแตก |
| 🛡️ รถถังคึกคะนอง | diep.io | WASD/ลากนิ้วขับ เมาส์เล็ง คลิก/Space ยิงรูปทรงเก็บ XP เลเวลอัพ อัปเกรดปืน/ความเร็ว/เลือด ยิงรถถัง AI |

รายละเอียดในทุกเกม: AI ควบคุมศัตรูเองทั้งหมด, ตัวละครหลักใช้สไปรต์พิกเซลหลายเฟรม
(กะพริบตา ก้าวขาสลับซ้ายขวา ปากอ้า-หุบ) เคลื่อนไหวแบบแอนิเมชัน, เอฟเฟกต์พาร์ติเคิล,
สถิติสูงสุดของแต่ละเกมเก็บในเครื่อง (`localStorage`)

## โครง repo

```
.
├── index.html          # หน้าจอเมนู + บ้านเกม (UI) — ตัวเกมทั้งหมดอยู่ใน Rust
├── rust-game/          # โค้ดเกม Rust ทั้งหมด (src/lib.rs) -> WebAssembly
├── android-shell/      # แอพ Android (เชลล์ WebView บาง ๆ เปิดเกมออฟไลน์ใน APK)
└── .github/workflows/release-io-apk.yml   # build Rust -> APK -> ออก GitHub Release
```

## Build / รีลีส APK

GitHub Actions (`Build & Release Haru.io APK (Rust)`) จะทำครบวงจรให้:

1. ติดตั้ง Rust + target `wasm32-unknown-unknown`, build เกมเป็น WebAssembly
2. แปลงเป็น JS bindings แล้วฝังลง `android-shell/.../assets/www`
3. Build APK (debug-signed ตัวติดตั้งได้เลย + release แบบยังไม่เซ็น)
4. ออก GitHub Release พร้อมไฟล์ APK เมื่อ push แท็ก `v*` หรือกด Run workflow

ไฟล์ที่ได้: `HaruIO-v<version>.apk` (ติดตั้งใช้ได้เลย) และ `HaruIO-v<version>-unsigned.apk`

## รัน/เล่นบนเครื่อง (สำหรับพัฒนา)

ตัวเกมต้อง build เป็น WebAssembly ก่อน เมื่อได้ `haru_io_games.js` + `.wasm` ไว้ข้าง `index.html`
แล้วเปิดผ่านเซิร์ฟเวอร์ static ใดก็ได้ (เช่น `python3 -m http.server`) ในเบราว์เซอร์
หรือ build APK ตามขั้นตอนใน workflow ด้านบน — บนมือถือแนะนำติดตั้งจาก APK ใน Release
