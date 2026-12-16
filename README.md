# MyLearn

เว็บเรียนส่วนตัว: อ่านบทเรียนสั้น ๆ 5–10 นาที ทำควิซแบบเลือกคำตอบ เลือกเรียนบทไหนหรือสอบท้ายขั้นไหนก่อนก็ได้ ทบทวนข้อที่ผิดแบบเว้นระยะ และเก็บ XP กับ Level แยกตามหมวดและ Level รวม

- 4 หมวดเริ่มต้น: ความรู้ทั่วไป 🌏 · จิตวิทยา 🧠 · AI 🤖 · พัฒนาตัวเอง 🌱
- เข้าได้คนเดียวด้วย PIN (จำเครื่องไว้ 180 วัน)
- Claude เขียนบทเรียนและข้อสอบเพิ่มผ่านตัวเชื่อม MCP ที่ `/api/mcp/<MCP_SECRET>`
- เรียนจบบทหรือสอบผ่านครั้งแรก จะบันทึกเข้า My Level ให้อัตโนมัติ (ถ้าตั้ง `MYLEVEL_MCP_URL`)

## ใช้อะไรบ้าง

Next.js 15 บน Vercel · Supabase (Postgres) · ตรวจคำตอบและให้ XP ในฐานข้อมูล (`submit_attempt`) · เทสต์ด้วย Vitest + PGlite

## ตั้งค่าครั้งแรก

1. **Supabase**: ย้ายฐานข้อมูลด้วย `npm run db:migrate` หรือให้ CI ทำ (ต้องมี Environment `PRD` ที่มี secret `DATABASE_URL`)
2. **ตั้ง PIN**: ครั้งแรกเปิดเว็บแล้วพิมพ์ PIN เดียวกับ `EDIT_PIN` เว็บจะตั้งให้เอง (ต้องเปิดช่วงตั้ง PIN ไว้ก่อน ดู `004_first_pin.sql`) หรือรัน `select private.set_pin('<PIN 4–12 หลัก>');` ใน Supabase SQL editor
3. **Vercel**: import repo นี้ แล้วใส่ env ตาม `.env.example` (`EDIT_PIN` ต้องตรงกับ PIN ที่ตั้ง)
4. **Claude**: เพิ่ม custom connector ด้วย URL `https://<โดเมน>/api/mcp/<MCP_SECRET>`

### Deploy ด้วย GitHub Actions (แทนข้อ 2–3)

ใส่ secrets ใน repo (Settings → Secrets and variables → Actions) แล้วกด Run ที่ Actions → `deploy-vercel`

- `VERCEL_TOKEN` (จำเป็น) สร้างที่ Vercel → Account Settings → Tokens
- `EDIT_PIN` (จำเป็น) PIN 4–12 หลัก
- `MCP_SECRET` (จำเป็น) ข้อความสุ่มยาว 24 ตัวขึ้นไป
- `MYLEVEL_MCP_URL` (ไม่บังคับ) URL ตัวเชื่อม My Level เพื่อบันทึกบทเรียนที่ผ่าน
- `DATABASE_URL` (ไม่บังคับ) ถ้ามี workflow จะตั้ง PIN ใน Supabase ให้ด้วย
- `VERCEL_TEAM_ID` (ไม่บังคับ) ถ้าจะสร้างโปรเจกต์ใน Vercel team

workflow จะสร้างหรือหาโปรเจกต์ `mylearn` ใน Vercel ตั้ง env แล้ว deploy production และแสดงลิงก์ในหน้าสรุปของ run โดยไม่พิมพ์ค่าลับออกมา

## พัฒนาบนเครื่อง

```bash
npm install
cp .env.example .env.local   # แล้วแก้ค่า
npm run dev
npm test
```

กติกาสำหรับ agent อยู่ใน [AGENTS.md](AGENTS.md)
