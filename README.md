# PCO · Precast Crane Optimizer

เว็บแอพวางแผนเครนและลำดับติดตั้ง precast สร้างใหม่โดยยกแกนคำนวณมาจาก III-GCrane v3.3.5
ข้อกำหนดทั้งหมดอยู่ที่ [docs/PHASE0_SPEC_TH.md](docs/PHASE0_SPEC_TH.md)

## วิธีเปิดโปรแกรม (Chrome หรือ Edge)

ดับเบิลคลิกไอคอนเครนสีแดง **"Precast Crane Optimizer (PCO)"** บน Desktop หรือในโฟลเดอร์นี้
- โปรแกรมจะเปิดในเบราว์เซอร์เอง
- หน้าต่างดำที่ย่ออยู่ใน taskbar คือตัวเซิร์ฟเวอร์ ต้องเปิดค้างไว้ระหว่างใช้งาน ปิดหน้าต่างนั้นเมื่อเลิกใช้
- ถ้าโปรแกรมเปิดอยู่แล้ว กดไอคอนซ้ำจะเปิดแค่หน้าเบราว์เซอร์

**ห้ามเปิดจาก `index.html` โดยตรง** ไฟล์นั้นเป็นส่วนหนึ่งของโค้ด เปิดเองจะได้หน้าว่าง

**เครื่องใหม่ หรือย้ายโฟลเดอร์ไปที่อื่น:**
1. ติดตั้ง Node.js (LTS) จาก https://nodejs.org
2. ดับเบิลคลิก `ติดตั้งครั้งแรก (Setup).bat` ระบบจะติดตั้งส่วนที่ต้องใช้ สร้างไอคอน PCO ให้ แล้วเปิดโปรแกรม

ในโปรแกรมให้สร้างหรือเปิดโฟลเดอร์โปรเจกต์ ระบบบันทึกอัตโนมัติลงโฟลเดอร์นั้น

สำหรับนักพัฒนา (รันเองจาก terminal):

```powershell
npm install
npm run dev
```

ไอคอนสร้างจาก `node scripts/make-icon.mjs` และ shortcut สร้างจาก `scripts/make-shortcuts.ps1` (`scripts/launch.bat` เรียกให้ทุกครั้งที่เปิด)

ไฟล์ IFC ตัวอย่าง: `samples/sample-precast-frame.ifc` (โครงสร้าง 2 ชั้น 170 ชิ้น + ฐานรากและเสาเข็ม 30 ชิ้น) สร้างใหม่ได้ด้วย `node scripts/make-sample-ifc.mjs`

## หน้าผังไซต์ (Phase 2)

| ปุ่ม | เครื่องมือ |
|---|---|
| V | เลือก/ย้าย (ลากจุดมุม, ลากจุดกลางเส้นเพื่อเพิ่มจุด, Alt+คลิกจุดเพื่อลบ, Del ลบรูป) |
| L | วาดเส้น/รูปปิด ตาม layer ที่เลือก |
| R | สี่เหลี่ยม |
| P | วางจุด (ประตูไซต์, จุดจอด trailer) |
| T | วัดระยะ |
| H / Space+ลาก / คลิกขวาลาก | เลื่อนมุมมอง · ล้อเมาส์ซูม · F ดูทั้งหมด · S เปิด/ปิด snap |
| Ctrl+Z / Ctrl+Y | ย้อนกลับ / ทำซ้ำ |

ช่องพิมพ์ค่า (มุมขวาล่าง) พิมพ์ได้ทันทีโดยไม่ต้องคลิก แล้วกด Enter:
`12.5` ระยะตามทิศเมาส์ · `10<30` ระยะ<มุม · `@3,4` ระยะเลื่อน · `x,y` พิกัดในผัง · `=E,N` พิกัด survey · `กว้าง,ยาว` สำหรับสี่เหลี่ยม

## คำสั่งอื่น

| คำสั่ง | ใช้ทำอะไร |
|---|---|
| `npm test` | unit tests (vitest) |
| `npm run typecheck` | ตรวจ TypeScript |
| `npm run build` | build สำหรับใช้งานจริงลง `dist/` |
| `node scripts/check-ifc.cjs <file.ifc>` | ตรวจว่า web-ifc อ่านไฟล์ได้และนับชิ้นตามประเภท |
| `npx vite-node scripts/make-demo-project.ts` | สร้าง `samples/Demo Project` (ใช้ทดสอบ engine) |
| `npx vite-node scripts/try-optimize.ts nsga2 40 50` | รัน optimizer 1 รอบกับ Demo Project (algorithm, population, generation) |
| `npx vite-node scripts/run-demo.ts` | รัน engine กับ Demo Project แล้วพิมพ์ผล |
| `node scripts/convert-gcrane-library.mjs` | แปลงคลังเครน GCrane เป็น `src/data/crane-catalog.json` |

## โครงสร้าง

| โฟลเดอร์ | เนื้อหา |
|---|---|
| `src/project/` | โครงสร้างข้อมูลโปรเจกต์, อ่าน/เขียนโฟลเดอร์ (File System Access API), auto-save |
| `src/ifc/` | อ่าน IFC ด้วย web-ifc ใน Web Worker |
| `src/viewer/` | 3D viewer (three.js) |
| `src/engine/` | แกนคำนวณ: `model` (ข้อมูล, ตัวรองรับ, เวลาเคลื่อนที่), `plan` (ลำดับ, การมอบงาน, เที่ยวรถ), `simulate` (จำลองเวลา ต้นทุน คาร์บอน congestion) |
| `src/cranes/`, `src/site/` | คลังเครน, ผังไซต์, พิกัด survey |
| `src/pages/`, `src/components/` | หน้าจอและส่วนประกอบ UI |
| `reference/gcrane-v3.3.5/` | ซอร์สเดิมของ GCrane ใช้เป็นต้นฉบับตอน port engine (Phase 4–5) |

## สถานะ Phase

- [x] Phase 0 — Spec
- [x] Phase 1 — โครงแอพ, โปรเจกต์ + auto-save, ธีมแดง, TH/EN, IFC viewer, เลือก precast
- [x] Phase 2 — เครื่องมือวาดผังไซต์ + พิกัด survey, ระดับพื้นดินและ layer โมเดล
- [x] Phase 3 — คลังเครน (นำเข้า/ส่งออก, ข้อมูลผู้ผลิต 310 ชุดจาก GCrane), เครนในโปรเจกต์, trailer, ต้นทุน, คาร์บอน, ตรวจความพร้อม
- [x] Phase 4 — Engine: จำลองแผน (ลำดับ, เครน, รถ, ประตู, จุดจอด, กอง, แขนชนกัน) + หน้าแผนและการจำลอง
- [x] Phase 5 — Optimizer: algorithm จาก GCrane (NSGA-II, Memetic, NSGA-III, MOEA/D, MOPSO, GA), 1–4 วัตถุประสงค์, รันขนานหลายเธรด, GPU ตารางระยะ, เปรียบเทียบด้วย Hypervolume, Pareto
- [x] Phase 6 — หน้าผลลัพธ์ (Pareto 3D, trade-off รายคู่, parallel coordinates, TOPSIS, HV/IGD+ ราย seed, เทียบ NSGA-II แบบจับคู่, Spearman, S-curve/ต้นทุน/คาร์บอนสะสม), ส่งออก CSV (.zip), เปิดผลใน runs/ ย้อนหลัง, Simulation 3D พร้อม KPI สด + บันทึกวิดีโอ WebM
