import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const th = {
  app: { title: 'Precast Crane Optimizer', short: 'PCO' },
  time: { d: '{{n}} วัน', h: '{{n}} ชม.', m: '{{n}} นาที', hr: '{{n}} ชั่วโมง', min: '{{n}} นาที', sec: '{{n}} วินาที' },
  common: { cancel: 'ยกเลิก', create: 'สร้าง', open: 'เปิด', close: 'ปิด', remove: 'ลบออก', all: 'ทั้งหมด', none: 'ไม่มี', search: 'ค้นหา…', unit: { t: 't', m3: 'm³', min: 'นาที' } },
  welcome: {
    heading: 'เริ่มจากโฟลเดอร์โปรเจกต์',
    lead: 'ทุกงานต้องอยู่ในโฟลเดอร์โปรเจกต์ ระบบบันทึกอัตโนมัติลงโฟลเดอร์นี้ขณะทำงาน',
    newTitle: 'สร้างโปรเจกต์ใหม่', newHint: 'ตั้งชื่อ แล้วเลือกโฟลเดอร์ที่จะสร้างโปรเจกต์ไว้ข้างใน',
    name: 'ชื่อโปรเจกต์', namePh: 'เช่น อาคาร A เฟส 1', chooseAndCreate: 'เลือกที่เก็บและสร้าง',
    openTitle: 'เปิดโปรเจกต์เดิม', openHint: 'เลือกโฟลเดอร์ที่มีไฟล์ project.json', openBtn: 'เลือกโฟลเดอร์โปรเจกต์',
    recent: 'โปรเจกต์ล่าสุด', noRecent: 'ยังไม่มี',
    unsupported: 'เบราว์เซอร์นี้ไม่รองรับการบันทึกลงโฟลเดอร์ กรุณาเปิดด้วย Chrome หรือ Edge',
    errExists: 'มีโฟลเดอร์ชื่อ "{{name}}" อยู่แล้ว เลือกชื่ออื่นหรือที่เก็บอื่น',
    errNotProject: 'โฟลเดอร์นี้ไม่มี project.json',
    errPermission: 'ไม่ได้รับสิทธิ์เขียนโฟลเดอร์',
    openPco: 'เปิดไฟล์นำเสนอ (.pco)', pcoHint: 'ไฟล์ที่บันทึกจากหน้า Simulation เปิดแล้วเห็นภาพจำลองและผลลัพธ์ทันที ไม่ต้อง run ใหม่', errNotPco: 'ไฟล์นี้ไม่ใช่ไฟล์นำเสนอ PCO (.pco)',
  },
  pco: { save: 'บันทึกไฟล์นำเสนอ (.pco)', saving: 'กำลังบันทึก…', saveHint: 'รวมโปรเจกต์ โมเดล IFC ผล optimize และคำตอบนี้ไว้ในไฟล์เดียว เปิดจากหน้าแรกเพื่อดู simulation และผลลัพธ์ได้ทันที', saved: 'บันทึกไฟล์นำเสนอแล้ว: {{f}}', badge: 'ไฟล์นำเสนอ: {{f}}', copyHint: 'เปิดจากไฟล์นำเสนอ เป็นสำเนาในเบราว์เซอร์ การแก้ไขจะไม่บันทึกกลับไปที่ไฟล์ .pco' },
  nav: { model: 'โมเดล IFC', site: 'ผังไซต์', cranes: 'เครน', logistics: 'ขนส่ง', optimize: 'Optimize', results: 'ผลลัพธ์', simulation: 'Simulation' },
  phase: { soon: 'อยู่ใน Phase {{n}}', soonLead: 'หน้านี้จะพัฒนาในรอบถัดไป' },
  save: { saved: 'บันทึกแล้ว', pending: 'มีการแก้ไข', saving: 'กำลังบันทึก…', error: 'บันทึกไม่สำเร็จ', at: 'ล่าสุด {{time}}' },
  hw: { cpu: 'CPU {{n}} เธรด', gpu: 'GPU', noGpu: 'ไม่พบ GPU', mode: 'ประมวลผล' },
  model: {
    importIfc: 'นำเข้า IFC', replaceIfc: 'แทนที่ IFC', empty: 'ยังไม่มีโมเดล', emptyLead: 'นำเข้าไฟล์ IFC เพื่อเริ่มเลือกชิ้นงาน precast',
    loading: 'กำลังอ่าน IFC… {{pct}}%', loaded: 'โหลดไฟล์สำเร็จ', elements: 'ชิ้นงาน', precast: 'Precast', totalWeight: 'น้ำหนักรวม',
    byType: 'ตามประเภท', markType: 'ตั้งเป็น precast ทั้งประเภท', type: 'ประเภท', storey: 'ชั้น', count: 'จำนวน',
    name: 'ชื่อ', weight: 'น้ำหนัก', volume: 'ปริมาตร', stage: 'ลำดับ', rig: 'ยึดตรึง', install: 'ติดตั้ง',
    stages: { 0: 'เสา/ผนัง', 1: 'คาน', 2: 'พื้น/อื่น' },
    selection: 'เลือก {{n}} ชิ้น', setPrecast: 'ตั้งเป็น precast', unsetPrecast: 'ยกเลิก precast', clearSel: 'ล้างการเลือก',
    showOnly: 'แสดงเฉพาะ precast', density: 'ความหนาแน่น', hintClick: 'คลิกเลือก · Ctrl+คลิก เพิ่ม/ลด · ลากเมาส์หมุน · คลิกขวาลากเลื่อน',
    rigFull: 'เวลายึดตรึงชิ้นงานจากรถ trailer', installFull: 'เวลาติดตั้งที่อาคาร',
    ground: 'ระดับพื้นดิน', groundHint: 'ระดับ (Elevation) ของผิวดินตามพิกัด IFC ชิ้นที่อยู่ต่ำกว่านี้ทั้งชิ้น เช่น เสาเข็ม จะถือว่าอยู่ใต้ดิน',
    auto: 'อัตโนมัติ', autoHint: 'ใช้ระดับล่างสุดของชิ้นที่ไม่ใช่เสาเข็ม/ฐานราก', zeroHint: 'ใช้ระดับ ±0.00 ของไฟล์ IFC',
    showBelow: 'แสดงชิ้นที่อยู่ใต้ดิน (เสาเข็ม ฐานราก)', route: 'เส้นทาง', routeHint: 'ยกตรงจากรถ / ผ่านกองก่อน / ให้โปรแกรมเลือก', routeFor: 'เส้นทาง:', routeByType: 'ตามประเภท', routeByTypeHint: 'ใช้ค่าตามประเภทในหน้า Optimize', routeTypeShort: '({{r}})', autoDecided: 'โปรแกรมเลือก: {{r}}', layers: 'Layer โมเดล', show: 'แสดง',
    filterPrecast: 'Precast', filterAll: 'ทั้งหมด', weightAuto: 'อัตโนมัติ (ปริมาตร × ความหนาแน่น)', resetCam: 'มุมมองทั้งหมด',
  },
};

Object.assign(th, {
  site: {
    tools: { select: 'เลือก/ย้าย', line: 'วาดเส้น/รูปปิด', rect: 'สี่เหลี่ยม', point: 'วางจุด', measure: 'วัดระยะ', pan: 'เลื่อนมุมมอง' },
    toolHint: {
      select: 'คลิกเลือก · ลากจุดมุมเพื่อแก้ · ลากวงกลมกลางเส้นเพื่อเพิ่มจุด · Alt+คลิกจุดเพื่อลบ · Del ลบรูป',
      line: 'คลิกวาด{{kind}} · พิมพ์ระยะแล้ว Enter · คลิกจุดแรกหรือ Enter เพื่อปิดรูป · Esc ยกเลิก',
      rect: 'คลิกมุมแรก แล้วคลิกมุมตรงข้าม หรือพิมพ์ กว้าง,ยาว แล้ว Enter',
      point: 'คลิกวางจุด หรือพิมพ์ x,y / =E,N แล้ว Enter',
      measure: 'คลิก 2 จุดเพื่อวัดระยะและมุม',
      pan: 'ลากเพื่อเลื่อน · ล้อเมาส์ซูม · F ดูทั้งหมด',
    },
    kind: { polygon: 'รูปปิด', polyline: 'เส้น', point: 'จุด' },
    layers: { boundary: 'ขอบเขตไซต์', craneZone: 'พื้นที่ติดตั้งเครน', holding: 'พื้นที่พักรถ', yard: 'พื้นที่กองวัสดุ', forbidden: 'พื้นที่ห้าม', obstacle: 'สิ่งกีดขวาง', road: 'เส้นทางรถ', gate: 'ประตูไซต์', bay: 'จุดจอด trailer' },
    layersTitle: 'Layer ผังไซต์',
    routeBad: 'จุดจอด {{bay}}: {{dir}} ตามถนน', routeNoIn: 'รถเข้ามาไม่ได้', routeNoOut: 'รถออกไปประตูทางออกไม่ได้', holdBad: 'พื้นที่พักรถ {{name}} ใช้ไม่ได้: ไม่มีถนนเชื่อม', holdOk: 'พื้นที่พักรถ {{name}}: จอดได้ {{n}} คัน (ทางเข้าจากถนน)',
    snap: { endpoint: 'ปลายเส้น', midpoint: 'กึ่งกลาง', edge: 'บนเส้น', axisX: 'แนวแกน X', axisY: 'แนวแกน Y', align: 'แนวเดียวกัน', grid: 'กริด', none: '' },
    snapToggle: 'Snap', snapGrid: 'กริด snap',
    vcb: { length: 'ระยะ', dims: 'กว้าง,ยาว', coord: 'พิกัด', hint: '12.5 = ระยะตามทิศเมาส์ · 10<30 = ระยะ<มุม · @3,4 = ระยะเลื่อน · x,y = พิกัดภายใน · =E,N = พิกัด survey' },
    undo: 'ย้อนกลับ', redo: 'ทำซ้ำ', noSelection: 'เลือกรูปเพื่อแก้คุณสมบัติและพิกัดจุด', moveLayer: 'ย้าย layer', pickPoint: 'คลิกบนผังเพื่อเลือกจุด',
    props: { holdCap: 'จอดได้สูงสุด', trucks: 'คัน', holdCapHint: '0 = ตามพื้นที่ที่วาด (ช่องละ ยาวรถ + 2 ม. × กว้าง 4.5 ม.)', holdNote: 'รถที่ optimizer ให้มาจ่อได้ จะเข้ามาจอดพัก (ติดเครื่อง นับเป็น congestion) เมื่อถนนหลังจุดจอดเต็ม แล้ววิ่งต่อไปจุดจอดเมื่อว่าง ต้องวาดขอบพื้นที่ให้ติดถนน (ห่างไม่เกิน 15 ม.) รถวิ่งตามถนนเท่านั้น', height: 'ความสูง', capacity: 'ความจุสูงสุด', capacityHint: '0 = ไม่จำกัดจำนวนชิ้น ใช้ตามพื้นที่ที่วาดจริง', stackLayers: 'ซ้อนได้', layers: 'ชั้น', stackHint: 'ชิ้นแบน (สูงไม่เกิน 1.2 m เช่น พื้น แผ่นพื้น) ซ้อนได้กี่ชั้น ชิ้นสูง (ผนัง เสา) วางชั้นเดียว', yardNote: 'ชิ้นงานวางตามขนาดจริงในพื้นที่ที่วาด เว้นระยะ 0.6 m ชิ้นที่ต้องใช้ก่อนอยู่ด้านบน', pcs: 'ชิ้น', gridSpacing: 'ระยะกริดจุดเครน', width: 'ความกว้างถนน', length: 'ความยาว', bayWidth: 'ความกว้าง', heading: 'ทิศทาง', area: 'พื้นที่', perimeter: 'เส้นรอบรูป', lengthTotal: 'ความยาวรวม' },
    cranes: { title: 'จุดผู้สมัครตำแหน่งเครน', base: 'ขนาดฐานเครน', clearance: 'ระยะเผื่อ', candidates: 'จุดที่ตั้งเครนได้', rejected: 'ตัดออก {{n}} จุด (ชนอาคาร/พื้นที่ห้าม/สิ่งกีดขวาง/ขอบ)', needZone: 'วาดพื้นที่ติดตั้งเครนเพื่อสร้างจุด' },
    geo: {
      title: 'พิกัดอ้างอิง Survey', crs: 'ระบบพิกัด', rotation: 'มุมหมุน', e0Hint: 'Easting ของจุด (0,0) ในผัง', rotHint: 'มุมจากแกน X ของผังไปทิศตะวันออกของกริด ทวนเข็มนาฬิกา',
      useIfc: 'ใช้ค่าจาก IfcMapConversion', twoPoint: 'ปรับเทียบด้วย 2 จุด', twoPointHint: 'ใส่พิกัดในผัง (X,Y) กับพิกัด survey (E,N) ของจุดเดียวกัน 2 จุด',
      localPh: 'X, Y ในผัง', surveyPh: 'E, N survey', pick: 'เลือกจุดจากผัง', fit: 'คำนวณ', needPairs: 'ใส่พิกัดให้ครบทั้ง 2 คู่',
      fitted: 'ปรับเทียบแล้ว มุม {{rot}}° · ความต่างมาตราส่วน {{ppm}} ppm (ใช้มาตราส่วน 1)',
      src: { none: 'ยังไม่กำหนด', ifc: 'จาก IFC', manual: 'กำหนดเอง', twoPoint: 'ปรับเทียบ 2 จุด' },
      crsName: { UTM47N: 'WGS84 / UTM 47N', UTM48N: 'WGS84 / UTM 48N', 'IND75-47N': 'Indian 1975 / UTM 47N', 'IND75-48N': 'Indian 1975 / UTM 48N', LOCAL: 'ระบบพิกัดท้องถิ่น' },
    },
    paste: { title: 'วางพิกัดจากรายการ', hint: 'วางทีละบรรทัด (ชื่อ, E, N หรือ E, N) เพื่อสร้างรูปใน layer "{{layer}}"', create: 'สร้างจาก {{n}} จุด', need: 'ต้องมีอย่างน้อย {{n}} จุด', done: 'สร้างแล้ว {{n}} รูป' },
  },
});

const en: typeof th = {
  app: { title: 'Precast Crane Optimizer', short: 'PCO' },
  time: { d: '{{n}} d', h: '{{n}} h', m: '{{n}} min', hr: '{{n}} h', min: '{{n}} min', sec: '{{n}} s' },
  common: { cancel: 'Cancel', create: 'Create', open: 'Open', close: 'Close', remove: 'Remove', all: 'All', none: 'None', search: 'Search…', unit: { t: 't', m3: 'm³', min: 'min' } },
  welcome: {
    heading: 'Start from a project folder',
    lead: 'All work lives in a project folder. The app autosaves to it while you work.',
    newTitle: 'New project', newHint: 'Name it, then pick where the project folder is created',
    name: 'Project name', namePh: 'e.g. Building A phase 1', chooseAndCreate: 'Choose location & create',
    openTitle: 'Open project', openHint: 'Pick a folder that contains project.json', openBtn: 'Choose project folder',
    recent: 'Recent projects', noRecent: 'None yet',
    unsupported: 'This browser cannot save to folders. Please use Chrome or Edge.',
    errExists: 'A folder named "{{name}}" already exists there. Choose another name or location.',
    errNotProject: 'This folder has no project.json',
    errPermission: 'Write permission was not granted',
    openPco: 'Open presentation file (.pco)', pcoHint: 'A file saved from the Simulation page: opens straight into the simulation and results, no re-run', errNotPco: 'This is not a PCO presentation file (.pco)',
  },
  pco: { save: 'Save presentation (.pco)', saving: 'Saving…', saveHint: 'Project, IFC model, optimization run and this solution in one file: open it from the start page to show the simulation and results right away', saved: 'Presentation saved: {{f}}', badge: 'Presentation: {{f}}', copyHint: 'Opened from a presentation file: a working copy in this browser; changes are not written back to the .pco file' },
  nav: { model: 'IFC model', site: 'Site plan', cranes: 'Cranes', logistics: 'Logistics', optimize: 'Optimize', results: 'Results', simulation: 'Simulation' },
  phase: { soon: 'Coming in Phase {{n}}', soonLead: 'This page is built in a later round' },
  save: { saved: 'Saved', pending: 'Unsaved changes', saving: 'Saving…', error: 'Save failed', at: 'last {{time}}' },
  hw: { cpu: 'CPU {{n}} threads', gpu: 'GPU', noGpu: 'No GPU', mode: 'Compute' },
  model: {
    importIfc: 'Import IFC', replaceIfc: 'Replace IFC', empty: 'No model yet', emptyLead: 'Import an IFC file to start selecting precast elements',
    loading: 'Reading IFC… {{pct}}%', loaded: 'File loaded', elements: 'Elements', precast: 'Precast', totalWeight: 'Total weight',
    byType: 'By type', markType: 'Mark whole type as precast', type: 'Type', storey: 'Storey', count: 'Count',
    name: 'Name', weight: 'Weight', volume: 'Volume', stage: 'Stage', rig: 'Rig', install: 'Install',
    stages: { 0: 'Column/wall', 1: 'Beam', 2: 'Slab/other' },
    selection: '{{n}} selected', setPrecast: 'Set precast', unsetPrecast: 'Unset precast', clearSel: 'Clear selection',
    showOnly: 'Show precast only', density: 'Density', hintClick: 'Click to select · Ctrl+click add/remove · drag to orbit · right-drag to pan',
    rigFull: 'Time to rig the element off the trailer', installFull: 'Time to install at the building',
    ground: 'Ground level', groundHint: 'Ground surface elevation in IFC coordinates. Elements entirely below it (piles, footings) count as underground.',
    auto: 'Auto', autoHint: 'Use the lowest bottom of non-pile/footing elements', zeroHint: 'Use the IFC file’s ±0.00',
    showBelow: 'Show underground elements (piles, footings)', route: 'Route', routeHint: 'Straight off the trailer / via the yard / let the program choose', routeFor: 'Route:', routeByType: 'By type', routeByTypeHint: 'Use the type setting on the Optimize page', routeTypeShort: '({{r}})', autoDecided: 'Program chose: {{r}}', layers: 'Model layers', show: 'Show',
    filterPrecast: 'Precast', filterAll: 'All', weightAuto: 'Auto (volume × density)', resetCam: 'Fit all',
  },
};

Object.assign(en, {
  site: {
    tools: { select: 'Select / move', line: 'Line / polygon', rect: 'Rectangle', point: 'Point', measure: 'Tape measure', pan: 'Pan' },
    toolHint: {
      select: 'Click to select · drag corners to edit · drag the dot mid-edge to add a vertex · Alt+click a vertex to delete · Del removes',
      line: 'Click to draw a {{kind}} · type a length then Enter · click the first point or Enter to close · Esc cancels',
      rect: 'Click one corner then the opposite corner, or type width,height then Enter',
      point: 'Click to place, or type x,y / =E,N then Enter',
      measure: 'Click two points to measure distance and angle',
      pan: 'Drag to pan · wheel to zoom · F to fit',
    },
    kind: { polygon: 'polygon', polyline: 'line', point: 'point' },
    layers: { boundary: 'Site boundary', craneZone: 'Crane zone', holding: 'Truck holding area', yard: 'Storage yard', forbidden: 'No-go area', obstacle: 'Obstacle', road: 'Truck route', gate: 'Site gate', bay: 'Trailer bay' },
    layersTitle: 'Site layers',
    routeBad: 'Bay {{bay}}: {{dir}} by road', routeNoIn: 'trucks cannot get in', routeNoOut: 'trucks cannot get out to an exit gate', holdBad: 'Holding area {{name}} cannot be used: no road connection', holdOk: 'Holding area {{name}}: room for {{n}} trucks (entry from the road)',
    snap: { endpoint: 'Endpoint', midpoint: 'Midpoint', edge: 'On edge', axisX: 'On X axis', axisY: 'On Y axis', align: 'Aligned', grid: 'Grid', none: '' },
    snapToggle: 'Snap', snapGrid: 'Snap grid',
    vcb: { length: 'Length', dims: 'Width,height', coord: 'Coordinate', hint: '12.5 = length toward cursor · 10<30 = length<angle · @3,4 = offset · x,y = local coordinate · =E,N = survey coordinate' },
    undo: 'Undo', redo: 'Redo', noSelection: 'Select a shape to edit its properties and vertex coordinates', moveLayer: 'Move to layer', pickPoint: 'Click on the plan to pick a point',
    props: { holdCap: 'Room for', trucks: 'trucks', holdCapHint: '0 = as many as fit the drawn area (truck length + 2 m by 4.5 m each)', holdNote: 'Trucks the optimizer lets come in early park here (engine running, counted as congestion) when the road behind the bay is full, then drive on to the bay when it is free. Draw the area against a road (within 15 m): trailers drive on roads only.', height: 'Height', capacity: 'Max pieces', capacityHint: '0 = no piece limit; the drawn area decides', stackLayers: 'Stack up to', layers: 'layers', stackHint: 'Layers for flat pieces (up to 1.2 m tall, e.g. slabs, planks); tall pieces (walls, columns) stand one high', yardNote: 'Pieces are set down at their real size inside the drawn area, 0.6 m apart; a piece needed sooner always lies on top', pcs: 'pcs', gridSpacing: 'Crane grid spacing', width: 'Road width', length: 'Length', bayWidth: 'Width', heading: 'Heading', area: 'Area', perimeter: 'Perimeter', lengthTotal: 'Total length' },
    cranes: { title: 'Crane position candidates', base: 'Crane base size', clearance: 'Clearance', candidates: 'valid crane positions', rejected: '{{n}} rejected (building / no-go / obstacle / edge)', needZone: 'Draw a crane zone to generate positions' },
    geo: {
      title: 'Survey georeference', crs: 'Coordinate system', rotation: 'Rotation', e0Hint: 'Easting of plan point (0,0)', rotHint: 'Angle from plan X axis to grid east, counter-clockwise',
      useIfc: 'Use IfcMapConversion', twoPoint: 'Two-point calibration', twoPointHint: 'Enter plan (X,Y) and survey (E,N) coordinates of the same two points',
      localPh: 'Plan X, Y', surveyPh: 'Survey E, N', pick: 'Pick on plan', fit: 'Calibrate', needPairs: 'Fill in both pairs',
      fitted: 'Calibrated: rotation {{rot}}° · scale mismatch {{ppm}} ppm (scale kept at 1)',
      src: { none: 'Not set', ifc: 'From IFC', manual: 'Manual', twoPoint: 'Two-point' },
      crsName: { UTM47N: 'WGS84 / UTM 47N', UTM48N: 'WGS84 / UTM 48N', 'IND75-47N': 'Indian 1975 / UTM 47N', 'IND75-48N': 'Indian 1975 / UTM 48N', LOCAL: 'Local grid' },
    },
    paste: { title: 'Paste coordinates', hint: 'One point per line (name, E, N or E, N) to create a shape on layer "{{layer}}"', create: 'Create from {{n}} points', need: 'Needs at least {{n}} points', done: 'Created {{n}} shape(s)' },
  },
});

const craneFieldsTh = {
  name: 'ชื่อรุ่น/ชุด', manufacturer: 'ผู้ผลิต', reeving: 'จำนวน fall', jib: 'ความยาวแขนชุดนี้', minJib: 'Min jib', maxJib: 'Max jib', minRadius: 'รัศมีต่ำสุด',
  defaultHookHeight: 'ความสูงใต้ตะขอเริ่มต้น', counterJib: 'แขนถ่วง', baseSize: 'ขนาดฐาน', slewRadPerMin: 'ความเร็ว slew', trolleyMPerMin: 'ความเร็ว trolley',
  hook: 'ความเร็ว hook (ตะขอเปล่า → พิกัดเต็ม)', fixedCost: 'Fixed cost', variableCostPerHour: 'Variable cost', source: 'ที่มา', loadChart: 'Load chart', hoistCurve: 'ความเร็ว hook ตามน้ำหนัก',
};
const craneFieldsEn: typeof craneFieldsTh = {
  name: 'Model / configuration', manufacturer: 'Manufacturer', reeving: 'Falls', jib: 'Jib of this configuration', minJib: 'Min jib', maxJib: 'Max jib', minRadius: 'Min radius',
  defaultHookHeight: 'Default height under hook', counterJib: 'Counter-jib', baseSize: 'Base size', slewRadPerMin: 'Slew speed', trolleyMPerMin: 'Trolley speed',
  hook: 'Hook speed (empty → full load)', fixedCost: 'Fixed cost', variableCostPerHour: 'Variable cost', source: 'Source', loadChart: 'Load chart', hoistCurve: 'Hook speed by load',
};

Object.assign(th, {
  cranes: {
    title: 'เครน', tabProject: 'เครนในโปรเจกต์', tabLibrary: 'คลังเครน', emptyLibrary: 'คลังเครนยังว่าง เพิ่มรุ่นเครนก่อนกำหนดเครนในโปรเจกต์', openLibrary: 'ไปที่คลังเครน',
    addCrane: 'เพิ่มเครน', settingsTitle: 'ค่าการทำงานร่วมกันของเครน', settingsLead: 'ใช้ทุกเครนในโปรเจกต์ ความสูงกำหนดตั้งแต่แรก การ optimize จึงดูที่ buffer ระหว่างเครน',
    s: { jibBuffer: 'Buffer ระหว่างแขน', jibBufferHint: 'ระยะในแปลนขั้นต่ำระหว่างแขนเครน 2 ตัว ณ ทุกเวลา', verticalSeparation: 'ความสูงต่างที่ให้แขนซ้อนได้', verticalHint: 'ถ้าความสูงแขนต่างกันเกินค่านี้ วงแขนทับกันได้ แต่แขนบนห้ามชนสลิง/เสาของตัวล่าง',
      timeBuffer: 'เวลาเผื่อพื้นที่สวิงร่วม', liftSetup: 'เวลาเตรียมต่อรอบยก', liftSetupHint: 'เวลาคงที่ฝั่งเครนต่อการยก 1 ครั้ง (สัญญาณ ตรวจตะขอ)', capacityFactor: 'สัดส่วนใช้พิกัด', capacityHint: 'เช่น 0.9 = ยกได้ไม่เกิน 90% ของ load chart',
      rigging: 'น้ำหนักอุปกรณ์ยก', sling: 'ความยาวตะขอ + สลิง/belt', slingHint: 'ระยะจากตะขอถึงผิวบนของชิ้น precast ใช้ตรวจการชนของสลิงและชิ้นที่แขวนกับแขน/เสาเครนอีกตัว', alphaHint: 'สัดส่วนการเคลื่อนที่ trolley/slew พร้อมกัน (0 = พร้อมกันทั้งหมด)', betaHint: 'สัดส่วนการเคลื่อนที่แนวราบ/แนวดิ่งพร้อมกัน' },
    type: 'ชนิดเครน', position: 'ตำแหน่ง', height: 'ความสูง', userSet: 'กำหนดเอง', chooseType: '— เลือกรุ่นเครน —',
    typeSummary: 'เอื้อม {{r}} m · ยกสูงสุด {{c}} t · ปลายแขน {{tip}} t', allTypes: 'ทุกรุ่นในคลัง ({{n}})', optimizeTypes: 'โปรแกรมจะเลือกจาก {{n}} รุ่น',
    hookHeight: 'ความสูงใต้ตะขอ', hookHeightHint: 'วัดจากระดับพื้นดิน ใช้ตรวจการลอยข้ามอาคารและสิ่งกีดขวาง', heightOverFree: 'สูงกว่าความสูงตั้งอิสระของรุ่นในคลัง ({{h}} m) ต้องมีการยึดเสา (tie-in) กับอาคาร', heightLow: 'ต่ำกว่าความสูงตั้งอิสระของรุ่นในคลังมาก ({{h}} m) เครนในภาพ 3D จะดูเตี้ย', heightUseFree: 'ใช้ค่าในคลัง',
    pos: { ok: 'ตำแหน่งนี้ตั้งเครนได้', outsideZone: 'ฐานเครนไม่อยู่ในพื้นที่ติดตั้งเครน', outsideSite: 'ฐานเครนเลยขอบเขตไซต์', blocked: 'ฐานเครนชิดอาคาร/พื้นที่ห้าม/สิ่งกีดขวางเกินไป' },
    snapCandidate: 'ย้ายไปจุดที่ใกล้ที่สุดที่ตั้งได้', fromCandidates: 'โปรแกรมจะเลือกจาก {{n}} จุดในผังไซต์', noCandidates: 'ยังไม่มีจุดที่ตั้งเครนได้ วาดพื้นที่ติดตั้งเครนในหน้าผังไซต์',
    coverage: 'ยกได้ {{lift}} / เอื้อมถึง {{reach}} / ทั้งหมด {{total}} ชิ้น precast (ที่ตำแหน่งวาง)',
    lib: { fromCatalog: 'เพิ่มจากข้อมูลผู้ผลิต', new: 'สร้างใหม่', import: 'นำเข้า', export: 'ส่งออก', empty: 'ยังไม่มีเครนในคลัง', select: 'เลือกรุ่นเครนทางซ้ายเพื่อแก้ไข',
      duplicate: 'ทำสำเนา', imported: 'นำเข้า {{n}} รุ่น (ข้าม {{skipped}})', added: 'เพิ่ม {{n}} รุ่นแล้ว', notLibrary: 'ไฟล์นี้ไม่ใช่คลังเครน' },
    f: craneFieldsTh, falls: 'fall', fromCurve: 'คำนวณจากตารางความเร็วตามน้ำหนัก', fixedCostHint: 'ค่าขนย้าย ฐานราก ติดตั้งและรื้อถอน ต่อเครน 1 ตัว', variableCostHint: 'ค่าเช่าและคนขับ ต่อชั่วโมงที่เครนอยู่ในไซต์',
    loadChart: 'Load chart', hoistCurve: 'ความเร็ว hook ตามน้ำหนัก', radius: 'รัศมี', capacity: 'พิกัด', load: 'น้ำหนัก', speed: 'ความเร็ว',
    paste: 'วางจาก Excel', pasteHint: '2 คอลัมน์ต่อบรรทัด คั่นด้วย Tab, เว้นวรรค หรือ ;', replaceRows: 'แทนที่ด้วย {{n}} แถว',
    issue: { required: 'ต้องกรอก {{field}}', positive: '{{field}} ต้องมากกว่า 0', minGtMax: 'Min jib มากกว่า Max jib', outsideRange: 'ความยาวแขนอยู่นอกช่วง Min–Max jib', tooShort: 'Load chart ต้องมีอย่างน้อย 2 แถว',
      radiusOrder: 'รัศมีใน load chart ต้องเรียงจากน้อยไปมาก', capacityRises: 'พิกัดใน load chart เพิ่มขึ้นเมื่อรัศมีเพิ่ม ตรวจข้อมูลอีกครั้ง', shortOfJib: 'Load chart สิ้นสุดก่อนปลายแขน ส่วนที่เหลือจะยกไม่ได้', minRadiusLarge: 'รัศมีต่ำสุดมากผิดปกติ ค่านี้คือระยะ trolley เข้าใกล้เสาที่สุด (ปกติ 2–4 m) ไม่ใช่รัศมีแถวแรกของ load chart เครนจะยกชิ้นที่อยู่ใกล้กว่านี้ไม่ได้เลย (ระหว่างรัศมีต่ำสุดถึงแถวแรกใช้พิกัดของแถวแรก)', missingCost: 'ยังไม่มี {{field}} (จำเป็นถ้าเลือกเป้าหมายต้นทุน)' },
    cat: { title: 'ข้อมูลเครนจากผู้ผลิต', warning: 'แปลงจากเอกสารผู้ผลิตโดย GCrane และยังไม่ได้ตรวจสอบ ต้องตรวจ load chart และความเร็วกับเอกสารจริงก่อนใช้งาน และกรอกต้นทุนเอง', config: 'ชุด', max: 'ยกสูงสุด', tip: 'ปลายแขน', speeds: 'ความเร็ว', missingSpeed: 'ขาดค่าความเร็ว', picked: 'เลือก {{n}} รายการ', add: 'เพิ่ม {{n}} รายการ' },
  },
  log: {
    truckLength: 'ความยาวรถ trailer', truckLengthHint: 'ความยาวทั้งคัน หัวลาก + หางพ่วง (ม.) ใช้คำนวณระยะจ่อ และขนาดรถใน simulation', queueGap: 'ระยะเว้นขณะจ่อ', queueGapHint: 'ระยะจากท้ายคันหน้าถึงหัวคันหลังเมื่อรถจ่อรอในไซต์ (หัวถึงหัว = {{pitch}} ม.)',
    queueNote: 'รถจ่อรอในไซต์: คันหลังจอดห่างท้ายคันหน้า {{gap}} ม. (หัวถึงหัว {{len}} + {{gap}} = {{pitch}} ม.) จำนวนคันที่จ่อ optimizer เลือกเอง ถ้าถนนในไซต์ยาวไม่พอ คันที่เหลือรอนอกไซต์',
    title: 'ขนส่งและเวลา', hoursPerDay: 'เวลาทำงาน', hPerDay: 'ชม./วัน', hoursPerDayHint: 'ชั่วโมงทำงานต่อวัน (นับจากเวลาเริ่มงาน) ใช้แปลงนาทีเป็นวันทำงาน', fleet: 'รถ trailer', fleetSize: 'จำนวนรถ', vehicles: 'คัน', maxPieces: 'ชิ้นต่อเที่ยวสูงสุด', payload: 'น้ำหนักบรรทุก', speedOnSite: 'ความเร็วในไซต์',
    timing: 'เวลา', travel: 'เวลาวิ่งจากโรงงาน', travelHint: 'เวลาเดินทางเที่ยวเดียวจากโรงงานถึงประตูไซต์ ใช้คำนวณรอบการใช้รถ (นอกไซต์ ไม่คิดคาร์บอน)', headway: 'ระยะห่างเวลาที่ประตู', headwayHint: 'รถ 2 คันผ่านประตูห่างกันอย่างน้อยเท่านี้',
    shift: 'เลื่อนเวลาเข้าได้สูงสุด', shiftHint: 'Optimizer เลื่อนเวลาเข้าไซต์ของแต่ละเที่ยวได้ไม่เกินค่านี้ (ข้อ 12)', workHours: 'เวลาทำงาน',
    elementTimes: 'เวลาต่อชิ้นงานเริ่มต้น', elementTimesHint: 'ใช้กับชิ้นที่ยังไม่ได้กำหนดเวลาเองในหน้าโมเดล IFC', yardMin: 'เวลาเครนยกลงกอง', yardHint: 'เวลาเพิ่มต่อชิ้นเมื่อยกลงพื้นที่กองก่อนติดตั้ง',
    costs: 'ต้นทุน', tripCost: 'ค่ารถต่อเที่ยว', hourly: 'ค่ารถต่อชั่วโมงในไซต์', diesel: 'ราคาน้ำมันดีเซล', yardCost: 'ค่ายกซ้ำที่กองต่อชิ้น', craneCostNote: 'ต้นทุนเครน (fixed/variable) กรอกในคลังเครนแยกตามรุ่น',
    carbon: 'คาร์บอนจากรถ trailer', fuelDrive: 'น้ำมันขณะวิ่ง', fuelIdle: 'น้ำมันขณะจอดรอ', ef: 'ค่าการปล่อย (EF)', efHint: 'ดีเซล ≈ 2.68 kgCO₂e/L แก้ตามแหล่งอ้างอิงที่ใช้', sameRate: 'ใช้อัตราเดียวกัน',
    example: 'ตัวอย่าง 1 เที่ยว:', drive: 'วิ่ง', idle: 'จอดรอ', trips: 'เที่ยว',
  },
  ready: {
    title: 'ความพร้อมก่อน Optimize', lead: 'ตรวจข้อมูลทุกหน้า รายการสีส้มต้องแก้ก่อนคำนวณ', go: 'ไปแก้', ready: 'ข้อมูลพร้อมสำหรับ Phase 4–5', notReady: 'ยังขาดข้อมูลที่จำเป็น',
    precast: { ok: 'Precast {{n}} ชิ้น', bad: 'ยังไม่ได้เลือกชิ้น precast' },
    library: { ok: 'คลังเครน {{n}} รุ่น ข้อมูลครบ', bad: 'คลังเครนว่าง หรือมีรุ่นข้อมูลไม่ครบ {{broken}}' },
    costs: { ok: 'มีต้นทุนเครนครบ', bad: 'เครน {{n}} รุ่นยังไม่มีต้นทุน (ใช้ไม่ได้กับเป้าหมายต้นทุน)' },
    cranes: { ok: 'เครนในโปรเจกต์ {{n}} ตัว', bad: 'ยังไม่ได้เพิ่มเครนในโปรเจกต์' },
    fixedSet: { ok: 'ชนิด/ตำแหน่งที่กำหนดเองครบ', bad: 'มี {{n}} ช่องที่เลือก "กำหนดเอง" แต่ยังไม่ได้กรอก' },
    candidates: { ok: 'มีจุดตั้งเครน {{n}} จุด', bad: 'ยังไม่มีจุดตั้งเครน (วาดพื้นที่ติดตั้งเครน)' },
    heaviest: { ok: 'ชิ้นหนักสุด {{w}} t ≤ พิกัดสูงสุด {{c}} t', bad: 'ชิ้นหนักสุด {{w}} t เกินพิกัดสูงสุดของเครนที่เลือก {{c}} t' },
    bays: { ok: 'จุดจอด trailer {{n}} จุด', bad: 'ยังไม่มีจุดจอด trailer' },
    gate: { ok: 'มีประตูไซต์', bad: 'ยังไม่มีประตูไซต์' },
    holds: { ok: 'พื้นที่พักรถ {{n}} แห่ง มีถนนเชื่อมเข้า-ออกครบ', bad: 'พื้นที่พักรถที่ใช้ไม่ได้: {{bad}} (ไม่มีถนนจากประตูมาถึง ไม่มีถนนไปจุดจอด หรือเล็กเกินกว่าจะจอดรถได้) ลากขอบพื้นที่ให้ติดถนน (ห่างไม่เกิน 15 ม.)' },
    routes: { ok: 'รถ trailer วิ่งตามถนนเข้า-ออกได้ครบทั้ง {{n}} จุดจอด', bad: 'จุดจอดที่รถไปตามถนนไม่ได้: {{bad}} (↘ เข้าไม่ได้, ↗ ออกไม่ได้) ต่อถนนให้ถึง เพิ่มประตูออก หรือทำถนนเป็นวง/สองทาง ดูเส้นทางบนผังไซต์' },
    yard: { ok: 'มีพื้นที่กองวัสดุ', bad: 'ไม่มีพื้นที่กองวัสดุ (ทุกชิ้นจะยกตรงจากรถ)' },
    fleet: { ok: 'ตั้งค่ารถครบ', bad: 'จำนวนรถหรือชิ้นต่อเที่ยวต้องมากกว่า 0' },
  },
});

Object.assign(en, {
  cranes: {
    title: 'Cranes', tabProject: 'Project cranes', tabLibrary: 'Crane library', emptyLibrary: 'The crane library is empty. Add crane types before setting up project cranes.', openLibrary: 'Open library',
    addCrane: 'Add crane', settingsTitle: 'Crane interaction settings', settingsLead: 'Applies to every crane. Heights are set up front, so optimization looks at the buffers between cranes.',
    s: { jibBuffer: 'Jib buffer', jibBufferHint: 'Minimum plan clearance between two jibs at all times', verticalSeparation: 'Height gap allowing overlap', verticalHint: 'Jibs may overlap in plan when their heights differ by more than this; the upper jib must still clear the lower crane’s ropes and mast',
      timeBuffer: 'Shared swing time buffer', liftSetup: 'Setup per lift', liftSetupHint: 'Crane-side fixed time per lift (signals, hook checks)', capacityFactor: 'Chart utilisation', capacityHint: 'e.g. 0.9 = lift at most 90 % of the load chart',
      rigging: 'Rigging mass', sling: 'Hook block + slings/belts', slingHint: 'Distance from the hook to the top of the precast element; used to check slings and the hanging element against the other crane’s jib and mast', alphaHint: 'Overlap of trolley and slew motion (0 = fully simultaneous)', betaHint: 'Overlap of horizontal and vertical motion' },
    type: 'Crane type', position: 'Position', height: 'Height', userSet: 'User set', chooseType: '— choose a crane type —',
    typeSummary: 'reach {{r}} m · max {{c}} t · tip {{tip}} t', allTypes: 'All library types ({{n}})', optimizeTypes: 'The optimizer chooses from {{n}} types',
    hookHeight: 'Height under hook', hookHeightHint: 'Above ground level; used to check loads clear the building and obstacles', heightOverFree: 'Higher than the free-standing height of the library type ({{h}} m); the mast needs tie-ins to the building', heightLow: 'Much lower than the library type’s free-standing height ({{h}} m); the crane will look short in 3D', heightUseFree: 'Use library value',
    pos: { ok: 'Valid crane position', outsideZone: 'Base is outside the crane zone', outsideSite: 'Base is outside the site boundary', blocked: 'Base is too close to the building / no-go area / obstacle' },
    snapCandidate: 'Move to nearest valid position', fromCandidates: 'The optimizer chooses from {{n}} positions on the site plan', noCandidates: 'No valid crane positions yet — draw a crane zone on the site plan',
    coverage: 'Can lift {{lift}} / reaches {{reach}} / of {{total}} precast elements (at set point)',
    lib: { fromCatalog: 'Add from manufacturer data', new: 'New', import: 'Import', export: 'Export', empty: 'No crane types yet', select: 'Select a crane type on the left to edit it',
      duplicate: 'Duplicate', imported: 'Imported {{n}} types ({{skipped}} skipped)', added: 'Added {{n}} types', notLibrary: 'This file is not a crane library' },
    f: craneFieldsEn, falls: 'falls', fromCurve: 'Computed from the hook speed by load table', fixedCostHint: 'Mobilisation, foundation, erection and dismantling per crane', variableCostHint: 'Rental and operator per hour on site',
    loadChart: 'Load chart', hoistCurve: 'Hook speed by load', radius: 'Radius', capacity: 'Capacity', load: 'Load', speed: 'Speed',
    paste: 'Paste from Excel', pasteHint: 'Two columns per line, separated by tab, space or ;', replaceRows: 'Replace with {{n}} rows',
    issue: { required: '{{field}} is required', positive: '{{field}} must be greater than 0', minGtMax: 'Min jib is greater than max jib', outsideRange: 'Jib is outside the min–max jib range', tooShort: 'Load chart needs at least 2 rows',
      radiusOrder: 'Load chart radii must increase', capacityRises: 'Load chart capacity rises with radius — check the data', shortOfJib: 'Load chart ends before the jib tip; the rest cannot lift', minRadiusLarge: 'Min radius looks too large. It is the trolley’s closest approach to the mast (usually 2–4 m), not the first load-chart radius; the crane cannot lift anything closer than this (between min radius and the first row, the first row’s capacity applies)', missingCost: '{{field}} is missing (needed for the cost objective)' },
    cat: { title: 'Manufacturer crane data', warning: 'Transcribed from manufacturer documents by GCrane and not reviewed. Check load charts and speeds against the real data sheet and enter costs yourself.', config: 'Configuration', max: 'Max', tip: 'Tip', speeds: 'Speeds', missingSpeed: 'speed missing', picked: '{{n}} selected', add: 'Add {{n}}' },
  },
  log: {
    truckLength: 'Truck length', truckLengthHint: 'Overall length, tractor + trailer (m): sets the queue spacing and the truck size in the simulation', queueGap: 'Queue gap', queueGapHint: 'From the rear of the truck ahead to the front of the next while queueing on site (front to front = {{pitch}} m)',
    queueNote: 'Queueing on site: each truck stops {{gap}} m behind the one ahead (front to front {{len}} + {{gap}} = {{pitch}} m). The optimizer decides how many queue; when the site road is too short the rest wait outside.',
    title: 'Logistics & times', hoursPerDay: 'Working time', hPerDay: 'h/day', hoursPerDayHint: 'Working hours per day (from the start time); used to turn minutes into working days', fleet: 'Trailers', fleetSize: 'Fleet size', vehicles: 'trucks', maxPieces: 'Max pieces per trip', payload: 'Payload', speedOnSite: 'Speed on site',
    timing: 'Timing', travel: 'Plant → site travel', travelHint: 'One-way travel from the plant to the site gate; sets the fleet cycle (off site, no carbon counted)', headway: 'Gate headway', headwayHint: 'Minimum time between two trucks at the gate',
    shift: 'Max arrival shift', shiftHint: 'The optimizer may move each trip’s gate time by up to this much (item 12)', workHours: 'Working hours',
    elementTimes: 'Default times per element', elementTimesHint: 'Used for elements without their own times on the IFC model page', yardMin: 'Crane time to set down in yard', yardHint: 'Extra crane time per element routed via the storage yard',
    costs: 'Costs', tripCost: 'Cost per trip', hourly: 'Trailer cost per hour on site', diesel: 'Diesel price', yardCost: 'Double handling per element', craneCostNote: 'Crane fixed and variable costs are entered per type in the crane library',
    carbon: 'Trailer carbon', fuelDrive: 'Fuel while driving', fuelIdle: 'Fuel while idling', ef: 'Emission factor', efHint: 'Diesel ≈ 2.68 kgCO₂e/L; adjust to your reference', sameRate: 'Use the same rate',
    example: 'Example trip:', drive: 'driving', idle: 'idling', trips: 'trips',
  },
  ready: {
    title: 'Ready to optimize?', lead: 'Checks across all pages. Orange items must be fixed before calculating.', go: 'Fix', ready: 'Data is ready for Phases 4–5', notReady: 'Required data is missing',
    precast: { ok: '{{n}} precast elements', bad: 'No precast elements selected' },
    library: { ok: '{{n}} crane types, complete', bad: 'Library empty or types incomplete {{broken}}' },
    costs: { ok: 'Crane costs complete', bad: '{{n}} crane types have no cost (cannot use the cost objective)' },
    cranes: { ok: '{{n}} project cranes', bad: 'No project cranes yet' },
    fixedSet: { ok: 'User-set types/positions are filled in', bad: '{{n}} slots are set to "User set" but empty' },
    candidates: { ok: '{{n}} crane positions available', bad: 'No valid crane positions (draw a crane zone)' },
    heaviest: { ok: 'Heaviest lift {{w}} t ≤ max capacity {{c}} t', bad: 'Heaviest lift {{w}} t exceeds the strongest selected crane {{c}} t' },
    bays: { ok: '{{n}} trailer bays', bad: 'No trailer bays' },
    holds: { ok: 'All {{n}} holding areas are connected by road', bad: 'Holding areas that cannot be used: {{bad}} (no road from a gate, no road on to a bay, or too small for a truck). Draw the area against a road (within 15 m)' },
    routes: { ok: 'Trailers can drive in and out by road for all {{n}} bays', bad: 'Bays trucks cannot reach by road: {{bad}} (↘ no way in, ↗ no way out). Extend a road, add an exit gate, or make the road a loop / two-way. See the routes on the site plan' },
    gate: { ok: 'Site gate set', bad: 'No site gate' },
    yard: { ok: 'Storage yard set', bad: 'No storage yard (every element lifts straight off the trailer)' },
    fleet: { ok: 'Fleet set up', bad: 'Fleet size and pieces per trip must be above 0' },
  },
});

Object.assign(th, {
  plan: {
    title: 'แผนติดตั้งและการจำลอง', finishAt: 'เสร็จ {{at}}', onSiteShort: 'อยู่ในไซต์', lead: 'จำลองแผนที่กำหนดเอง (Phase 4) — Optimizer จะเพิ่มใน Phase 5',
    sequence: 'ลำดับการติดตั้ง', byDirection: 'ตามทิศทาง', manual: 'กำหนดเอง',
    dir: { xAsc: 'ซ้าย → ขวา', xDesc: 'ขวา → ซ้าย', yAsc: 'หน้า → หลัง', yDesc: 'หลัง → หน้า' },
    band: 'ความกว้างแถบ', bandHint: 'ติดตั้งทีละแถบตามทิศที่เลือก ภายในชั้นเดียวกัน', stageFirst: 'ทำเสาทั้งชั้นก่อน แล้วคาน แล้วพื้น',
    supportsHint: 'เรียงล่างขึ้นบนเสมอ และชิ้นที่รองรับ (เสาใต้คาน, คานใต้พื้น) ต้องติดตั้งก่อน', manualHint: 'ใส่เลขลำดับในแท็บ "ลำดับ" หลัง Run ชิ้นที่ไม่ได้ใส่เลขจะเรียงตามทิศ ชิ้นที่ยังไม่มีตัวรองรับจะถูกเลื่อนไปหลังตัวรองรับ',
    routes: 'เส้นทางชิ้นงาน', routesHint: 'ยกตรงจากรถ หรือยกลงกองก่อนแล้วค่อยติดตั้ง (ข้อ 8) — Optimizer จะเลือกรายชิ้นใน Phase 5',
    route: { direct: 'ยกตรง', yard: 'ผ่านกอง', auto: 'Optimize' },
    routeObjective: 'เป้าหมายตอนเลือกเส้นทาง (Optimize)', autoInfo: '{{n}} ชิ้นตั้งเป็น Optimize — กด Run แล้วโปรแกรมจะเลือกว่าชิ้นไหนผ่านกอง', noAuto: 'ยังไม่มีชิ้นที่ตั้งเป็น Optimize',
    elementOverrides: 'กำหนดรายชิ้นไว้ {{n}} ชิ้น (หน้าโมเดล IFC)', clearOverrides: 'ล้างทั้งหมด', runOptimize: 'Run + optimize เส้นทาง', searching: 'กำลังค้นหาเส้นทาง {{done}}/{{total}}', stop: 'หยุด',
    routeDone: 'Optimize เส้นทาง: {{yard}} จาก {{n}} ชิ้นผ่านกอง · ดัชนีรวม ({{obj}}) {{a}} → {{b}} (100 = ส่งตรงทั้งหมด, {{evals}} รอบ)', routeDoneCancelled: 'หยุดค้นหาแล้ว (ใช้ผลที่ดีที่สุดที่ได้): {{yard}} จาก {{n}} ชิ้นผ่านกอง · ดัชนีรวม ({{obj}}) {{a}} → {{b}}', autoTag: 'โปรแกรมเลือกเส้นทางนี้', yardLead: 'รถของกองมาก่อนล่วงหน้า', yardLeadHint: 'เที่ยวรถที่ส่งเข้ากองมาถึงก่อนเวลาที่ต้องใช้ชิ้นงานเท่านี้',
    run: 'Run แผนนี้', ranIn: 'คำนวณ {{ms}} ms · {{at}}', empty: 'ตั้งค่าแล้วกด Run เพื่อดูเวลา ต้นทุน คาร์บอน และการรอของรถ',
    errNoPrecast: 'ยังไม่มีชิ้น precast', errNoBay: 'ยังไม่มีจุดจอด trailer ในผังไซต์', errNoCrane: 'ยังไม่มีเครนที่ใช้ได้ (ตรวจหน้าเครน)',
    workdays: 'วันทำงาน', kpi: { time: 'เวลาแล้วเสร็จ', cost: 'ต้นทุนรวม', carbon: 'คาร์บอนรถ trailer', congestion: 'Congestion', congestionUnit: 'นาทีที่รถรอรวม' },
    violations: 'ข้อจำกัดไม่ผ่าน {{n}} รายการ', feasible: 'แผนนี้ผ่านข้อจำกัดทั้งหมด',
    v: { UNLIFTABLE: '{{name}}: ไม่มีเครนที่ยกได้ทั้งจากจุดจอดและถึงตำแหน่งวาง', CAPACITY: '{{name}}: น้ำหนัก {{value}} t เกินพิกัด {{limit}} t', REACH: '{{name}}: รัศมี {{value}} m เกินระยะเอื้อม',
      HOOK_HEIGHT: '{{name}}: ต้องการความสูงตะขอ {{value}} m แต่เครนสูง {{limit}} m', YARD_CAPACITY: 'พื้นที่กองมีชิ้นงานสูงสุด {{value}} ชิ้น เกินความจุ {{limit}}', YARD_FULL: '{{name}}: ไม่มีที่ว่างในลานกองที่เครนยกถึง (ต้องขยายพื้นที่ เพิ่มชั้นซ้อน หรือให้รถเข้ามาช้าลง)', SUPPORT_ORDER: '{{name}}: ติดตั้งก่อนตัวรองรับ',
      FLEET_SHORT: '{{name}}: รถไม่พอ ต้องรอรถที่ยังอยู่ในไซต์ (มี {{limit}} คัน)', CRANE_SEPARATION: 'ฐานเครนห่างกัน {{value}} m น้อยกว่าที่ต้องการ {{limit}} m' },
    cranes: 'เครน', lifts: 'จำนวนยก', util: 'ใช้งาน', conflictWait: 'รอเพราะแขนชนกัน', source: 'ที่มา', src: { user: 'กำหนดเอง', baseline: 'เลือกอัตโนมัติเบื้องต้น' },
    costLine: 'เครน fixed {{fixed}} · variable {{variable}} · รถต่อเที่ยว {{trips}} · รถต่อชั่วโมง {{hours}} · น้ำมัน {{fuel}} · ยกซ้ำที่กอง {{yard}} THB',
    tab: { gantt: 'แถบเวลา', trips: 'รถ trailer', sequence: 'ลำดับ' },
    trip: 'เที่ยว', truck: 'รถ', bay: 'จุดจอด', items: 'ชิ้นงาน', gateIn: 'เข้าประตู', atBay: 'ถึงจุดจอด', firstLift: 'เริ่มยก', gateOut: 'ออกประตู',
    waits: 'รอ นอกไซต์/จ่อ/จอด/ยก', waitsHint: 'นาทีที่รอนอกไซต์ (ถือว่ายังเดินทาง ไม่นับ congestion) / จ่อรอบนถนนในไซต์ / รอช่องจอดว่าง / รอเครนเริ่มยก', onSite: 'อยู่ในไซต์ (นาที)',
    priority: 'ลำดับเอง', start: 'เริ่ม', end: 'เสร็จ', duration: 'นาที', unload: 'ยกลงกอง', install: 'ติดตั้ง',
    ph: { empty: 'ตะขอเปล่า', rig: 'ยึดตรึง', loaded: 'ยกเคลื่อน', place: 'ติดตั้ง/วาง', wait: 'รอ', site: 'รถอยู่ในไซต์' }, hoverHint: 'ชี้ที่แถบเพื่อดูรายละเอียด', notFinite: 'แผนนี้คำนวณเวลาไม่สำเร็จ ดูรายการข้อจำกัดด้านบน',
  },
});

Object.assign(en, {
  plan: {
    title: 'Plan & simulation', finishAt: 'done {{at}}', onSiteShort: 'On site', lead: 'Simulate a user-defined plan (Phase 4) — the optimizer arrives in Phase 5',
    sequence: 'Installation sequence', byDirection: 'By direction', manual: 'Manual',
    dir: { xAsc: 'Left → right', xDesc: 'Right → left', yAsc: 'Front → back', yDesc: 'Back → front' },
    band: 'Band width', bandHint: 'Install band by band in the chosen direction within each floor', stageFirst: 'All columns of a floor first, then beams, then slabs',
    supportsHint: 'Always bottom-up, and supporting elements (columns under beams, beams under slabs) go first', manualHint: 'Enter numbers in the "Sequence" tab after a run. Unnumbered elements follow the direction; elements whose supports are missing move after their supports.',
    routes: 'Element routing', routesHint: 'Lift straight off the trailer, or set down in the yard first (item 8) — the optimizer decides per element in Phase 5',
    route: { direct: 'Direct', yard: 'Via yard', auto: 'Optimize' },
    routeObjective: 'Objective for route choice (Optimize)', autoInfo: '{{n}} elements set to Optimize — press Run and the program picks which go via the yard', noAuto: 'No elements set to Optimize',
    elementOverrides: '{{n}} elements set individually (IFC model page)', clearOverrides: 'Clear all', runOptimize: 'Run + optimize routes', searching: 'Searching routes {{done}}/{{total}}', stop: 'Stop',
    routeDone: 'Route optimization: {{yard}} of {{n}} via yard · combined index ({{obj}}) {{a}} → {{b}} (100 = all direct, {{evals}} runs)', routeDoneCancelled: 'Stopped (best so far): {{yard}} of {{n}} via yard · combined index ({{obj}}) {{a}} → {{b}}', autoTag: 'Route chosen by the program', yardLead: 'Stock trips arrive early by', yardLeadHint: 'Trips delivering to the yard arrive this much before the elements are needed',
    run: 'Run this plan', ranIn: 'Computed in {{ms}} ms · {{at}}', empty: 'Set up and press Run to see time, cost, carbon and truck waiting',
    errNoPrecast: 'No precast elements yet', errNoBay: 'No trailer bay on the site plan', errNoCrane: 'No usable crane (check the Cranes page)',
    workdays: 'working days', kpi: { time: 'Completion', cost: 'Total cost', carbon: 'Trailer carbon', congestion: 'Congestion', congestionUnit: 'total truck waiting minutes' },
    violations: '{{n}} constraint violations', feasible: 'This plan meets every constraint',
    v: { UNLIFTABLE: '{{name}}: no crane can lift it from a bay to its set point', CAPACITY: '{{name}}: {{value}} t exceeds capacity {{limit}} t', REACH: '{{name}}: radius {{value}} m beyond reach',
      HOOK_HEIGHT: '{{name}}: needs hook height {{value}} m, crane has {{limit}} m', YARD_CAPACITY: 'Yard holds up to {{value}} elements, capacity {{limit}}', YARD_FULL: '{{name}}: no free space the crane can reach in the yard (enlarge it, allow more layers, or deliver later)', SUPPORT_ORDER: '{{name}}: installed before its supports',
      FLEET_SHORT: '{{name}}: not enough trucks, waits for one still on site ({{limit}} trucks)', CRANE_SEPARATION: 'Crane bases {{value}} m apart, need {{limit}} m' },
    cranes: 'Cranes', lifts: 'Lifts', util: 'Utilisation', conflictWait: 'Waiting for jib clearance', source: 'Source', src: { user: 'User set', baseline: 'Baseline pick' },
    costLine: 'Crane fixed {{fixed}} · variable {{variable}} · trips {{trips}} · truck hours {{hours}} · fuel {{fuel}} · yard handling {{yard}} THB',
    tab: { gantt: 'Timeline', trips: 'Trailers', sequence: 'Sequence' },
    trip: 'Trip', truck: 'Truck', bay: 'Bay', items: 'Elements', gateIn: 'Gate in', atBay: 'At bay', firstLift: 'First lift', gateOut: 'Gate out',
    waits: 'Wait off-site/queue/bay/lift', waitsHint: 'Minutes waiting off site (still travelling, not congestion) / queueing on a site road / for a free bay / for the crane to start', onSite: 'On site (min)',
    priority: 'Manual #', start: 'Start', end: 'End', duration: 'min', unload: 'Set down in yard', install: 'Install',
    ph: { empty: 'Empty hook', rig: 'Rigging', loaded: 'Loaded move', place: 'Install / set down', wait: 'Waiting', site: 'Truck on site' }, hoverHint: 'Hover a bar for details', notFinite: 'Could not compute times for this plan — see the violations above',
  },
});

Object.assign(th, {
  opt: {
    tabOptimizer: 'Optimizer', tabManual: 'แผนกำหนดเอง',
    objectives: 'วัตถุประสงค์', objHint: 'เลือก {{n}} ข้อ (1 ข้อ = GA, 2–3 ข้อ = NSGA-II แนะนำ, 4 ข้อ = NSGA-III แนะนำ)',
    algorithms: 'Algorithm', singleGA: 'เลือก 1 วัตถุประสงค์ — ใช้ Single-objective GA', recommended: 'แนะนำ',
    algo: { nsga2: 'NSGA-II', memetic: 'Memetic NSGA-II', nsga3: 'NSGA-III', moead: 'MOEA/D', mopso: 'MOPSO', 'single-ga': 'GA (1 เป้าหมาย)' },
    population: 'Population size', generations: 'Generation', seeds: 'Seed (เช่น 1-30 หรือ 1, 2, 5)',
    sequence: 'ลำดับการติดตั้ง', seqUser: 'ตามที่ตั้งไว้', seqOpt: 'Optimize ลำดับ',
    thr: { title: 'เธรดคืออะไร', what: 'เธรด = จำนวน "รัน" ที่คำนวณพร้อมกัน 1 รัน = 1 algorithm กับ 1 seed ใช้ CPU 1 เธรด', runs: 'ตอนนี้เลือก {{algos}} algorithm × {{seeds}} seed = {{runs}} รัน', now: 'ใช้ {{threads}} เธรด: รันพร้อมกัน {{threads}} รัน อีก {{wait}} รันรอคิว (ประมาณ {{waves}} รอบ)', machine: 'เครื่องนี้มี {{cpu}} เธรด ถ้าเว้นว่างจะใช้ {{auto}} (เหลือ 1 ให้หน้าจอยังลื่น)', tip: 'เพิ่มเธรด → งานทั้งหมดเสร็จเร็วขึ้น แต่รันเดียวไม่เร็วขึ้น และผลลัพธ์เหมือนเดิมทุกครั้ง ใส่เกินจำนวนเธรดของเครื่องไม่ช่วย' },
    compute: 'ประมวลผล', hw: 'เครื่องนี้: CPU {{threads}} เธรด · GPU {{gpu}}', threads: 'จำนวนเธรด', threadsHint: 'รันหลาย seed/algorithm พร้อมกันตามจำนวนเธรด (ว่าง = อัตโนมัติ)', threadsExplain: 'เธรด = จำนวนรัน (algorithm × seed) ที่คำนวณพร้อมกัน แต่ละเธรดใช้ CPU 1 แกนย่อย เครื่องนี้มี {{cpu}} เธรด ว่างไว้ = ใช้ {{auto}} (เหลือ 1 ให้หน้าจอลื่น) · มีทั้งหมด {{runs}} รัน ถ้าเธรดน้อยกว่าจำนวนรัน รันที่เหลือจะรอคิว · เพิ่มเธรดทำให้งานทั้งหมดเสร็จเร็วขึ้น แต่ไม่ได้ทำให้รันเดียวเร็วขึ้น และใส่เกินจำนวนเธรดของเครื่องไม่ช่วย',
    computeNote: 'CPU: รันหลาย seed/algorithm ขนานกันในหลายเธรด · GPU: คำนวณตารางระยะ (จุดเครน × ชิ้นงาน/จุดจอด) ด้วย WebGPU; การจัดตารางและตรวจการชนยังรันบน CPU',
    budget: '{{runs}} รัน × {{evals}} การประเมิน = {{total}} · ขนานกัน {{threads}} เธรด',
    run: 'เริ่ม Optimize', stop: 'หยุด', empty: 'เลือกวัตถุประสงค์และ algorithm แล้วกดเริ่ม Optimize',
    errNoObjective: 'เลือกวัตถุประสงค์อย่างน้อย 1 ข้อ', errNoAlgo: 'เลือก algorithm อย่างน้อย 1 ตัว',
    running: 'กำลัง Optimize… {{s}}', done: 'เสร็จใน {{s}}', pct: 'เสร็จแล้ว {{p}}%', threadsUsed: '{{n}} เธรด', tableMs: 'ตารางระยะ {{n}} ค่า {{ms}} ms', queued: 'รอคิว',
    saved: 'บันทึกผลแล้ว: {{f}}', compare: 'เปรียบเทียบ algorithm', run1: 'รัน', front: 'คำตอบ Pareto', bestOf: '{{k}} ดีสุด', time: 'เวลาคำนวณ', evals: 'ประเมิน',
    baseline: 'แผนเบื้องต้น (baseline)', stopped: 'หยุดก่อน', algorithm: 'Algorithm', seedsN: 'จำนวน seed', meanSd: '(เฉลี่ย ± SD)',
    hvNote: 'HV = Hypervolume ของชุดคำตอบที่ผ่านข้อจำกัด เทียบบนสเกลเดียวกันทุกรัน (ยิ่งมากยิ่งดี) · 3–4 วัตถุประสงค์ประมาณด้วย Monte Carlo',
    pareto2d: 'กราฟ Pareto', convergence: 'การลู่เข้า (HV ตามจำนวนการประเมิน)', pareto: 'ชุดคำตอบ Pareto รวมทุกรัน ({{n}})', source: 'มาจาก',
    pickHint: 'คลิกแถวหรือจุดบนกราฟเพื่อดูรายละเอียดของคำตอบนั้น (ตารางเครน รถ ลำดับ)', detail: 'รายละเอียดคำตอบจาก {{src}}', decodedIn: 'ถอดรหัส {{ms}} ms',
  },
});

Object.assign(en, {
  opt: {
    tabOptimizer: 'Optimizer', tabManual: 'Manual plan',
    objectives: 'Objectives', objHint: '{{n}} selected (1 = GA, 2–3 = NSGA-II recommended, 4 = NSGA-III recommended)',
    algorithms: 'Algorithms', singleGA: 'One objective selected — uses the single-objective GA', recommended: 'recommended',
    algo: { nsga2: 'NSGA-II', memetic: 'Memetic NSGA-II', nsga3: 'NSGA-III', moead: 'MOEA/D', mopso: 'MOPSO', 'single-ga': 'GA (single objective)' },
    population: 'Population size', generations: 'Generations', seeds: 'Seeds (e.g. 1-30 or 1, 2, 5)',
    sequence: 'Installation sequence', seqUser: 'As set', seqOpt: 'Optimize order',
    thr: { title: 'What are threads?', what: 'Threads = how many runs compute at the same time. One run = one algorithm with one seed, using one CPU thread.', runs: 'Now: {{algos}} algorithm(s) × {{seeds}} seed(s) = {{runs}} runs', now: 'With {{threads}} thread(s): {{threads}} run together, {{wait}} wait in the queue (about {{waves}} round(s))', machine: 'This machine has {{cpu}} threads; empty uses {{auto}} (one left free so the screen stays smooth)', tip: 'More threads finish the whole job sooner; a single run is not faster and results are identical. More than the machine has does not help.' },
    compute: 'Compute', hw: 'This machine: CPU {{threads}} threads · GPU {{gpu}}', threads: 'Threads', threadsHint: 'Runs seeds/algorithms in parallel (empty = automatic)', threadsExplain: 'Threads = how many runs (algorithm × seed) compute at the same time, one CPU thread each. This machine has {{cpu}}; empty uses {{auto}} (one left free for the screen). There are {{runs}} runs: with fewer threads the rest wait in a queue. More threads finish the whole job sooner but do not speed up a single run, and more than the machine has does not help.',
    computeNote: 'CPU: seeds/algorithms run in parallel threads · GPU: WebGPU computes the radius table (crane positions × elements/bays); scheduling and collision checks still run on the CPU',
    budget: '{{runs}} runs × {{evals}} evaluations = {{total}} · {{threads}} parallel threads',
    run: 'Start optimization', stop: 'Stop', empty: 'Choose objectives and algorithms, then start',
    errNoObjective: 'Select at least one objective', errNoAlgo: 'Select at least one algorithm',
    running: 'Optimizing… {{s}}', done: 'Finished in {{s}}', pct: '{{p}}% done', threadsUsed: '{{n}} threads', tableMs: 'radius table {{n}} values {{ms}} ms', queued: 'queued',
    saved: 'Saved: {{f}}', compare: 'Algorithm comparison', run1: 'Run', front: 'Pareto points', bestOf: 'Best {{k}}', time: 'Run time', evals: 'Evaluations',
    baseline: 'Baseline plan', stopped: 'stopped', algorithm: 'Algorithm', seedsN: 'Seeds', meanSd: '(mean ± SD)',
    hvNote: 'HV = hypervolume of each feasible front on a common scale (higher is better) · 3–4 objectives use a Monte Carlo estimate',
    pareto2d: 'Pareto chart', convergence: 'Convergence (HV vs evaluations)', pareto: 'Combined Pareto set ({{n}})', source: 'From',
    pickHint: 'Click a row or a point to see that solution in detail (cranes, trucks, sequence)', detail: 'Solution from {{src}}', decodedIn: 'decoded in {{ms}} ms',
  },
});

Object.assign(th, {
  res: {
    open: 'ดูในหน้าผลลัพธ์', source: 'ชุดผล', currentRun: 'รันล่าสุด (ยังอยู่ในหน้าจอ)', pickFile: 'เลือกไฟล์ผลใน runs/…', refresh: 'โหลดรายการไฟล์ใหม่',
    running: 'กำลัง Optimize อยู่ — ผลจะแสดงเมื่อรันเสร็จ',
    empty: 'ยังไม่มีผล Optimize — ไปที่หน้า Optimize แล้วกดเริ่ม', emptyFiles: 'เลือกไฟล์ผลที่บันทึกไว้ (runs/) จากช่อง "ชุดผล" ด้านบน หรือรัน Optimize ใหม่',
    oldFile: 'ไฟล์นี้บันทึกจากเวอร์ชันเก่า ไม่มีสำเนาข้อมูลโปรเจกต์ — ถอดรหัสคำตอบด้วยข้อมูลปัจจุบัน ถ้าแก้โปรเจกต์ไปแล้วผลอาจไม่ตรง',
    tab: { trade: 'Trade-off', algos: 'เปรียบเทียบ algorithm', solution: 'คำตอบที่เลือก' },
    summary: '{{runs}} รัน · {{pts}} คำตอบที่ผ่านข้อจำกัด · Pareto รวม {{nd}}',
    tally: { total: 'Optimize ทั้งหมด', unit: 'คำตอบ', feasible: 'ผ่านข้อจำกัด', distinct: 'ผ่านและไม่ซ้ำกัน', pareto: 'Pareto', runs: 'จำนวนรอบ run' },
    exportCsv: 'ส่งออก CSV (.zip)', savedTo: 'บันทึกแล้ว: {{f}}',
    ndLegend: 'ขอบเข้ม = Pareto รวมทุกรัน', ndOnly: 'แสดงเฉพาะ Pareto รวม',
    pareto3d: 'Pareto 3 มิติ', p3dHint: 'ลากเพื่อหมุน · scroll เพื่อซูม · คลิกจุดเพื่อเลือกคำตอบ · ✳ = แผนเบื้องต้น',
    topsis: 'จัดอันดับคำตอบ (TOPSIS)', closeness: 'คะแนน', topsisNote: 'ปรับน้ำหนักแต่ละเป้าหมายเพื่อจัดอันดับคำตอบในตาราง (ไม่ใช่เป้าหมายที่ 5 และไม่เปลี่ยนค่าจริงของแผน) · ดับเบิลคลิกเพื่อดูรายละเอียด',
    matrix: 'Trade-off รายคู่', matrixNote: 'ทุกคู่ของเป้าหมาย สีและรูปทรง = algorithm · จุดใหญ่ = Pareto รวม (อาจดูเหมือนถูก dominate ในภาพ 2 มิติ)',
    parallel: 'Parallel coordinates (ทั้ง 4 ตัวชี้วัด)', parallelNote: 'แต่ละเส้น = 1 คำตอบ ยิ่งต่ำยิ่งดีทุกแกน · เส้นเข้ม = 5 อันดับแรกของ TOPSIS · ชี้เพื่อดูค่า คลิกเพื่อเลือก',
    algoTable: 'สถิติราย algorithm', meanCI: 'เฉลี่ย [95% CI]', feasEval: 'การประเมินที่ผ่าน',
    algoNote: 'HV ยิ่งสูงยิ่งดี · IGD+ ยิ่งต่ำยิ่งดี (เทียบกับ Pareto รวมทุกรัน ไม่ใช่ Pareto จริง) · CI = bootstrap 95% ของค่าเฉลี่ยข้าม seed · สเกลปรับตามชุดผลนี้ ใช้เทียบข้ามโปรเจกต์ไม่ได้',
    seedHV: 'HV ราย seed', seedIGD: 'IGD+ ราย seed', convergence: 'HV ตามจำนวนการประเมิน', evals: 'จำนวนการประเมิน',
    convNote: 'เส้น = ค่าเฉลี่ยข้าม seed · แถบ = ต่ำสุด–สูงสุด · ใช้ดูแนวโน้ม ไม่ได้ยืนยันว่าลู่เข้าแล้ว',
    paired: 'ผลต่าง HV เทียบ NSGA-II (seed เดียวกัน)', pairedNeed: 'ต้องรัน NSGA-II และ algorithm อื่นด้วย seed เดียวกันอย่างน้อย 2 seed',
    pairedNote: 'จุด = ผลต่างเฉลี่ย · เส้น = bootstrap 95% CI · W/L/T = ชนะ/แพ้/เสมอ · p = sign test แบบ exact · * = Holm p < 0.05',
    corr: 'สหสัมพันธ์ระหว่างเป้าหมาย (Spearman)', corrNote: 'ค่ากลางของ Spearman ภายในชุดคำตอบแต่ละรัน · แดง = ไปทางเดียวกัน · น้ำเงิน = ขัดกัน (trade-off) · — = คำนวณไม่ได้',
    pickFirst: 'ยังไม่ได้เลือกคำตอบ — คลิกจุดหรือแถวในแท็บ Trade-off', pickTop: 'เลือกอันดับ 1 ของ TOPSIS', pickBaseline: 'ดูแผนเบื้องต้น',
    solutionOf: 'คำตอบ: {{src}}', thisPlan: 'คำตอบนี้', workTime: 'เวลาทำงาน', elements: 'ชิ้นที่ติดตั้งแล้ว', count: 'จำนวน',
    sCurve: 'ความคืบหน้าการติดตั้ง (S-curve)', cumCost: 'ต้นทุนสะสม', cumCarbon: 'คาร์บอนสะสม', onSite: 'รถในไซต์และของในกอง',
    trucks: 'รถในไซต์', yard: 'ชิ้นในกอง', util: 'อัตราการใช้งานเครน', costSplit: 'องค์ประกอบต้นทุน (THB)',
    cb: { craneFixed: 'เครน (fixed)', craneVariable: 'เครน (รายชั่วโมง)', truckTrips: 'ค่าเที่ยวรถ', truckHours: 'ค่ารถรายชั่วโมง', fuel: 'ค่าน้ำมัน', yardHandling: 'ยกผ่านกอง' },
  },
  sim: {
    views: 'มุมมองกล้อง', view: { iso: 'มุมมอง 3 มิติ (เห็นทั้งหมด)', top: 'มุมมองด้านบน (ทิศเหนือขึ้น)', front: 'มุมมองด้านหน้า (มองจากทิศใต้)', back: 'มุมมองด้านหลัง (มองจากทิศเหนือ)', left: 'มุมมองด้านซ้าย (มองจากทิศตะวันตก)', right: 'มุมมองด้านขวา (มองจากทิศตะวันออก)' }, viewShort: { iso: '3D', top: 'บน', front: 'หน้า', back: 'หลัง', left: 'ซ้าย', right: 'ขวา' },
    open: 'เปิด Simulation 3D', empty: 'เลือกคำตอบจากหน้าผลลัพธ์/Optimize แล้วกด "เปิด Simulation 3D" หรือจำลองแผนเบื้องต้นของโปรเจกต์นี้',
    useBaseline: 'จำลองแผนเบื้องต้น', noModel: 'ยังไม่มีโมเดล IFC — นำเข้าที่หน้าโมเดลก่อน', loadingModel: 'กำลังโหลดโมเดล…',
    plan: 'แผน', violations: 'ผิดข้อจำกัด {{n}} จุด', elapsed: 'ผ่านไป', installed: 'ติดตั้งแล้ว {{n}}/{{total}} ชิ้น',
    onSite: 'คัน', pcs: 'ชิ้น', start: 'กลับจุดเริ่ม', end: 'ไปจุดจบ', play: 'เล่น', pause: 'หยุดชั่วคราว', fit: 'มุมมองทั้งไซต์',
    speed: 'ความเร็ว', speedOpt: 'x{{n}} (ดูจบ ~{{d}})', lenS: '{{n}} วินาที', lenM: '{{n}} นาที', lenH: '{{n}} ชม.', rings: 'วงรัศมีแขน', ghost: 'แสดงชิ้นที่ยังไม่ติดตั้งแบบจาง',
    record: 'บันทึกวิดีโอ (WebM)', stopRec: 'หยุดและบันทึก', savingRec: 'กำลังบันทึก…', saved: 'บันทึกวิดีโอแล้ว: {{f}} ({{mb}} MB)',
    noRecorder: 'เบราว์เซอร์นี้บันทึกวิดีโอไม่ได้ (ใช้ Chrome หรือ Edge)',
    ph: { idle: 'ว่าง', empty: 'ตะขอเปล่า', rig: 'ผูก/ยึด', loaded: 'ยกชิ้นงาน', place: 'ติดตั้ง' },
  },
});

Object.assign(en, {
  res: {
    open: 'Open in Results', source: 'Result set', currentRun: 'Latest run (on screen)', pickFile: 'Pick a saved file in runs/…', refresh: 'Reload file list',
    running: 'Optimization running — results appear when it finishes',
    empty: 'No optimization results yet — go to Optimize and start a run', emptyFiles: 'Pick a saved result file (runs/) in "Result set" above, or run the optimizer',
    oldFile: 'This file was saved by an older version without a project snapshot — solutions are decoded with the current project and may differ if it changed',
    tab: { trade: 'Trade-offs', algos: 'Algorithm comparison', solution: 'Picked solution' },
    summary: '{{runs}} runs · {{pts}} feasible solutions · {{nd}} in the pooled Pareto set',
    tally: { total: 'Optimized in total', unit: 'solutions', feasible: 'Feasible', distinct: 'Feasible, distinct', pareto: 'Pareto', runs: 'Runs' },
    exportCsv: 'Export CSV (.zip)', savedTo: 'Saved: {{f}}',
    ndLegend: 'dark edge = pooled Pareto set', ndOnly: 'Pooled Pareto set only',
    pareto3d: '3D Pareto', p3dHint: 'Drag to rotate · scroll to zoom · click a point to pick it · ✳ = baseline plan',
    topsis: 'Ranking (TOPSIS)', closeness: 'Score', topsisNote: 'Weights rank the results in the table (not a fifth objective; plan values do not change) · double-click for detail',
    matrix: 'Pairwise trade-offs', matrixNote: 'Every objective pair; colour and shape = algorithm · large marks = pooled Pareto set (may look dominated in 2D)',
    parallel: 'Parallel coordinates (all 4 measures)', parallelNote: 'One line per solution, lower is better on every axis · bold = TOPSIS top 5 · hover for values, click to pick',
    algoTable: 'Algorithm statistics', meanCI: 'mean [95% CI]', feasEval: 'Feasible evals',
    algoNote: 'HV higher is better · IGD+ lower is better (against the pooled set, not a true front) · CI = bootstrap 95% of the mean over seeds · scale is specific to this result set',
    seedHV: 'HV per seed', seedIGD: 'IGD+ per seed', convergence: 'HV vs evaluations', evals: 'Evaluations',
    convNote: 'Line = mean over seeds · band = min–max · shows progress, does not prove convergence',
    paired: 'HV difference vs NSGA-II (same seeds)', pairedNeed: 'Run NSGA-II and another algorithm on at least 2 shared seeds',
    pairedNote: 'Dot = mean difference · bar = bootstrap 95% CI · W/L/T = wins/losses/ties · p = exact sign test · * = Holm p < 0.05',
    corr: 'Objective correlations (Spearman)', corrNote: 'Median within-run Spearman correlation · red = move together · blue = conflict (trade-off) · — = undefined',
    pickFirst: 'No solution picked — click a point or row in Trade-offs', pickTop: 'Pick TOPSIS #1', pickBaseline: 'Show baseline plan',
    solutionOf: 'Solution: {{src}}', thisPlan: 'This solution', workTime: 'Working time', elements: 'Installed elements', count: 'Count',
    sCurve: 'Installation progress (S-curve)', cumCost: 'Cumulative cost', cumCarbon: 'Cumulative carbon', onSite: 'Trucks on site and yard stock',
    trucks: 'Trucks on site', yard: 'In yard', util: 'Crane utilisation', costSplit: 'Cost breakdown (THB)',
    cb: { craneFixed: 'Cranes (fixed)', craneVariable: 'Cranes (hourly)', truckTrips: 'Trip charges', truckHours: 'Trailer hours', fuel: 'Fuel', yardHandling: 'Yard handling' },
  },
  sim: {
    views: 'Camera view', view: { iso: '3D view (fit everything)', top: 'Top view (north up)', front: 'Front view (from the south)', back: 'Back view (from the north)', left: 'Left view (from the west)', right: 'Right view (from the east)' }, viewShort: { iso: '3D', top: 'Top', front: 'Front', back: 'Back', left: 'Left', right: 'Right' },
    open: 'Open 3D simulation', empty: 'Pick a solution in Results/Optimize and press "Open 3D simulation", or simulate this project’s baseline plan',
    useBaseline: 'Simulate baseline plan', noModel: 'No IFC model yet — import one on the Model page', loadingModel: 'Loading model…',
    plan: 'Plan', violations: '{{n}} violations', elapsed: 'Elapsed', installed: '{{n}}/{{total}} installed',
    onSite: 'trucks', pcs: 'pcs', start: 'Back to start', end: 'Go to end', play: 'Play', pause: 'Pause', fit: 'Fit site',
    speed: 'Speed', speedOpt: 'x{{n}} (plays in ~{{d}})', lenS: '{{n}} s', lenM: '{{n}} min', lenH: '{{n}} h', rings: 'Jib reach rings', ghost: 'Show uninstalled elements faintly',
    record: 'Record video (WebM)', stopRec: 'Stop and save', savingRec: 'Saving…', saved: 'Video saved: {{f}} ({{mb}} MB)',
    noRecorder: 'This browser cannot record video (use Chrome or Edge)',
    ph: { idle: 'Idle', empty: 'Empty hook', rig: 'Rigging', loaded: 'Lifting', place: 'Placing' },
  },
});

// ---- Additions (deep-merged so they can extend existing sections) ----
type Tree = { [k: string]: string | Tree };
function merge(into: Tree, add: Tree) {
  for (const [k, v] of Object.entries(add)) {
    if (typeof v === 'object' && typeof into[k] === 'object') merge(into[k] as Tree, v);
    else into[k] = v;
  }
}
merge(th as unknown as Tree, {
  model: {
    resizeList: 'ลากขึ้น-ลงเพื่อปรับความสูงรายการชิ้นงาน (ดับเบิลคลิก = ขยายเต็ม/คืนค่า)', boxSelect: 'ครอบเลือก', boxHint: 'เปิดแล้วลากเมาส์เพื่อครอบเลือกในโมเดล (กด Shift ค้างแล้วลากได้ทุกเมื่อ)',
    hiddenRow: 'ชิ้นนี้ถูกซ่อนอยู่ในโมเดล 3D', undoHide: 'ยกเลิกซ่อน', undoHideHint: 'ย้อนการซ่อน / แสดงเฉพาะที่เลือก / แสดงทั้งหมด ครั้งล่าสุด (กดซ้ำเพื่อย้อนต่อ)', showAllHint: 'เลิกซ่อนทุกชิ้นที่ซ่อนไว้',
    unhideSel: 'เลิกซ่อนที่เลือก ({{n}})', unhideSelHint: 'ชิ้นที่ซ่อนอยู่เลือกได้จากรายการชิ้นงานด้านล่าง แล้วกดปุ่มนี้เพื่อให้กลับมาแสดง',
    hideSel: 'ซ่อนที่เลือก', hideSelHint: 'ซ่อนชิ้นที่เลือกในโมเดล 3D (ไม่มีผลกับการคำนวณ)',
    isolate: 'แสดงเฉพาะที่เลือก', isolateHint: 'ซ่อนชิ้นอื่นทั้งหมด เหลือเฉพาะชิ้นที่เลือก', showAll: 'แสดงทั้งหมด ({{n}})',
    hintClick: 'คลิกเลือก · Ctrl+คลิก เพิ่ม/ลด · Shift+ลาก ครอบเลือก · ลากเมาส์หมุน · คลิกขวาลากเลื่อน',
    hintBox: 'ลากซ้าย→ขวา: เลือกชิ้นที่อยู่ในกรอบทั้งชิ้น · ลากขวา→ซ้าย: เลือกชิ้นที่แตะกรอบ · Ctrl+ลาก: เพิ่มเข้าชุดเดิม · คลิกขวาลากเลื่อน · ล้อเมาส์ซูม',
    filterSelected: 'ที่เลือก', showMore: 'แสดงเพิ่ม',
    listHint: 'คลิกแถว แล้ว Shift+คลิกอีกแถว = เลือกทั้งช่วง · Shift+คลิกช่อง PC = ตั้ง precast ทั้งช่วง · ช่อง PC ของแถวที่เลือกอยู่ = ใช้กับทุกชิ้นที่เลือก',
  },
});
merge(en as unknown as Tree, {
  model: {
    resizeList: 'Drag up or down to resize the element list (double-click: full height / back)', boxSelect: 'Box select', boxHint: 'When on, drag in the model to select with a box (Shift+drag works any time)',
    hiddenRow: 'Hidden in the 3D view', undoHide: 'Undo hide', undoHideHint: 'Step back the last hide / isolate / show all (press again to go further back)', showAllHint: 'Show every hidden element again',
    unhideSel: 'Unhide selected ({{n}})', unhideSelHint: 'Hidden elements can be selected in the element list below; this shows them again',
    hideSel: 'Hide selected', hideSelHint: 'Hide the selected elements in the 3D view (does not affect calculations)',
    isolate: 'Isolate', isolateHint: 'Hide everything except the selected elements', showAll: 'Show all ({{n}})',
    hintClick: 'Click to select · Ctrl+click add/remove · Shift+drag box select · drag to orbit · right-drag to pan',
    hintBox: 'Drag left→right: elements fully inside · right→left: elements touching the box · Ctrl+drag: add · right-drag to pan · wheel to zoom',
    filterSelected: 'Selected', showMore: 'Show more',
    listHint: 'Click a row, then Shift+click another = select the range · Shift+click a PC box = set precast for the range · PC box on a selected row = applies to the whole selection',
  },
});

merge(th as unknown as Tree, {
  site: {
    cranes: { offsetInfo: 'ฐานเครน (สี่เหลี่ยมทั้งฐาน) ต้องอยู่ในพื้นที่ติดตั้งเครนและในไซต์ทั้งหมด: จุดศูนย์กลางห่างขอบ ≥ ฐาน÷2 = {{zone}} m และห่างอาคาร พื้นที่ห้าม สิ่งกีดขวาง ≥ ฐาน÷2 + ระยะเผื่อ = {{bldg}} m (จุดอยู่บนกริดตามระยะกริดของพื้นที่)', baseFromType: 'ใช้ฐาน {{b}} m ตามรุ่นเครนในคลังที่ใหญ่ที่สุดที่เครนในโปรเจกต์เลือกได้ (มากกว่าค่าที่ตั้งไว้ตรงนี้)' },
    props: {
      traffic: 'การเดินรถ', twoWay: 'สองทาง', oneWay: 'ทางเดียว',
      twoWayHint: 'รถวิ่งได้ทั้งสองทาง แยกช่องซ้าย/ขวา (ชิดซ้าย) รถสวนกันไม่ทับกัน', oneWayHint: 'รถวิ่งได้ทางเดียวตามทิศที่วาด (จุดแรก → จุดสุดท้าย) ดูลูกศรบนผัง',
      widthHint: 'ถนนสองทางต้องกว้างอย่างน้อย {{w}} m รถ trailer จึงวิ่งสวนกันได้', twoLaneOk: 'สองทาง (ตามที่เลือก) กว้างตั้งแต่ {{w}} m: รถวิ่งสวนกันได้ และแซงคันที่จอดบนถนนได้', twoLaneNarrow: 'แคบกว่า {{w}} m: ถือเป็นถนนช่องเดียว รถแซงคันที่จอดบนถนนไม่ได้ ต้องรอ (ควรกว้างอย่างน้อย {{w}} m ให้รถสวนกันได้)', oneWayNote: 'ทางเดียว (ตามที่เลือก ไม่ว่าถนนจะกว้างเท่าไร): รถวิ่งตามทิศที่วาดเท่านั้น แซงคันที่จอดอยู่ข้างหน้าไม่ได้ ต้องรอจนคันนั้นออกไปก่อน',
      reverse: 'กลับทิศทางเดินรถ', gateUse: 'ใช้เป็น', gate: { both: 'เข้าและออก', in: 'ทางเข้าเท่านั้น', out: 'ทางออกเท่านั้น' },
    },
  },
  res: {
    noFeas: 'ไม่พบแผนที่ผ่านข้อจำกัดเลย', noFeasHint: 'สัดส่วนของแผนที่ถูกประเมินซึ่งติดข้อจำกัดแต่ละข้อ แก้ข้อที่อยู่บนสุดก่อน (ตำแหน่งเครน ชนิดเครน จุดจอด ลานกอง หรือค่าขีดจำกัด)', noFeasNone: 'ไฟล์ผลนี้ไม่มีข้อมูลข้อจำกัด (รูปแบบเก่า)',
    p3dPareto: 'Pareto ({{n}}) จุดใหญ่', p3dArchive: 'คำตอบอื่นที่เก็บไว้ ({{n}})', p3dCloud: 'ทุกคำตอบที่ยกได้ ({{n}})', p3dShapes: 'รูปทรงจุด = อัลกอริทึม', p3dFeasibleOnly: 'ทุกจุดเป็นคำตอบที่ผ่านข้อจำกัด (feasible)', p3dColor: 'สี', p3dColorOff: 'สี: ไม่ใช้', p3dColorHint: 'วัตถุประสงค์ที่ 4 แสดงเป็นสี (อ่อน = ค่าน้อย, เข้ม = ค่ามาก)', p3dBaseInfeasible: 'แผนเบื้องต้นไม่ผ่านข้อจำกัด จึงไม่แสดง',
    feasEvals: 'ประเมินแล้วผ่านข้อจำกัด {{n}} จาก {{total}} ครั้ง', feasDistinct: 'คำตอบที่ผ่านข้อจำกัดไม่ซ้ำกัน {{n}} คำตอบ', nonPareto: 'ไม่ใช่ Pareto {{n}}', tblAll: 'ทุกคำตอบที่ผ่าน ({{n}})', tblNd: 'เฉพาะ Pareto ({{n}})', notKept: 'เป็นผลประเมินที่บันทึกค่าไว้เท่านั้น ไม่ได้เก็บแผนไว้ จึงเปิดดูรายละเอียดไม่ได้', evalOnly: 'ผลประเมิน (ไม่ได้เก็บแผน)', showMore: 'แสดง {{n}} จาก {{total}} · แสดงเพิ่ม',
    queueCol: 'รถจ่อในไซต์', queueHint: 'จำนวนรถ trailer สูงสุดที่จอดจ่อรอบนถนนในไซต์พร้อมกัน (0 = เข้าทีละคัน รถรอนอกไซต์) ยิ่งจ่อมาก เครนรอน้อยลง แต่ carbon และ congestion สูงขึ้น',
    craneXY: 'พิกัดตั้งเครน (x, y)', craneEN: 'พิกัดตั้งเครน (E, N)', craneXYHint: 'ตำแหน่งตั้งเครนแต่ละตัวในคำตอบนี้ (เครนตัวที่ 1, 2, … ตามหน้าเครน) เป็นเมตรในระบบพิกัดไซต์ หรือ E/N เมื่อผูกพิกัด survey แล้ว', gainNote: 'ตัวเลขเล็ก −1.8% / +0.9% หลังค่า คือเทียบกับแผนเบื้องต้น (baseline) ของโปรเจกต์: − (สีเขียว) = ต่ำกว่า baseline เท่านั้น % คือดีกว่า, + (สีส้ม) = สูงกว่า คือแย่กว่า',
  },
  plan: {
    park: 'หมุนแขนหลบ', setout: 'พิกัดวางตำแหน่งในไซต์ (เครน จุดจอด trailer ประตู ลานกอง)', setoutCsv: 'บันทึกพิกัด CSV', setoutKind: 'ประเภท', setoutNote: 'รายละเอียด', setoutUses: 'ใช้งาน', setoutK: { crane: 'ฐานเครน', bay: 'จุดจอด trailer', gate: 'ประตู', yard: 'ลานกอง (กึ่งกลาง)' }, dirPicked: 'ทิศทางการติดตั้งที่เลือก: {{d}}',
    v: {
      NO_ROUTE_IN: 'จุดจอด {{name}}: ไม่มีถนนจากประตูเข้ามาถึง (รถ trailer วิ่งได้เฉพาะบนถนน) ต่อถนนให้ถึงจุดจอด หรือย้ายจุดจอดให้ชิดถนน (ไม่เกิน 15 ม.)',
      NO_ROUTE_OUT: 'จุดจอด {{name}}: ไม่มีถนนจากจุดจอดออกไปประตูทางออก (เช่น ถนนทางเดียวไม่มีทางวนกลับ) เพิ่มประตูออก ทำถนนเป็นวง หรือเปลี่ยนเป็นสองทาง',
      ROAD_BLOCKED: 'เที่ยว {{name}}: รถต้องวิ่งผ่านรถ trailer ที่จอดขวางถนนอยู่ (ถนนเลนเดียว) ควรย้ายจุดจอดออกข้างถนน หรือเพิ่มถนน/ทำเป็น 2 ทาง',
      CRANE_CLASH: '{{name}}: หาช่วงเวลาที่แขนเครนไม่ชนกันไม่ได้ (เก็บไว้ในแผนแต่ชน)',
      CRANE_HEIGHT: '{{name}}: ความสูงเครนต่างกัน {{value}} m ไม่พอ แขนเครนตัวบนจะกวาดชนหัวเสา/สลิงยึดของเครนตัวล่าง ต้องต่างกันอย่างน้อย {{limit}} m (ปรับความสูงใต้ตะขอในหน้าเครน)',
    },
    seqMode: { userDir: 'ผู้ใช้กำหนดทิศทาง', manual: 'ผู้ใช้กำหนดลำดับเอง', optDir: 'Optimize เลือกทิศทาง', optFree: 'Optimize จัดลำดับอิสระ' },
    seqModeHint: {
      userDir: 'ติดตั้งไล่จากด้านหนึ่งไปอีกด้าน ตามทิศที่เลือก',
      manual: 'ใส่ลำดับรายชิ้นในตารางลำดับหลังจำลอง ชิ้นที่ไม่ใส่ไล่ตามทิศ',
      optDir: 'ลองทั้ง 4 ทิศ (ซ้าย→ขวา, ขวา→ซ้าย, หน้า→หลัง, หลัง→หน้า) แล้วเลือกที่ดีที่สุด',
      optFree: 'Optimizer จัดลำดับรายชิ้นเอง (ยังติดตั้งตัวรองรับก่อนเสมอ)',
    },
    dirHint: 'ทิศทางติดตั้ง (แกน X ซ้าย→ขวา / แกน Y หน้า→หลัง ตามผังไซต์)', dirStartHint: 'ทิศทางของแผนเริ่มต้นที่ Optimizer ใช้เปรียบเทียบ',
    routesHint2: 'ตั้งตามประเภทที่นี่ หรือรายชิ้นที่หน้าโมเดล IFC (ค่ารายชิ้นมีผลก่อน):', routesOnModel: 'ไปหน้าโมเดล IFC',
    routeCounts: 'ยกตรง {{d}} · ผ่านกอง {{y}} · ให้ Optimize เลือก {{a}} ชิ้น',
    routeObjectiveHint: 'ใช้เมื่อกด "จำลองแผนนี้" (Optimizer ใช้เป้าหมายด้านล่าง)',
    routeObjectiveHint2: 'ชิ้นที่ตั้งเป็น Optimize จะเลือกเส้นทางให้ดีที่สุดโดยรวม ตามเป้าหมายที่เลือกไว้ใน Optimizer ({{objs}})',
  },
  opt: {
    title: 'Optimizer', lead: 'กำหนดสิ่งที่ต้องการล็อกไว้ ส่วนที่เลือก "Optimize" Optimizer จะหาให้ · จำลองแผนนี้ = ตรวจแผนตามค่าที่ตั้ง (เร็ว)',
    cranesTitle: 'เครน', cranesHint: 'ชนิดและตำแหน่งเครนแต่ละตัว: กำหนดเองหรือให้ Optimize', cranesLink: 'ไปหน้าเครน',
    quickRun: 'จำลองแผนนี้', quickHint: 'ใช้ค่าที่ตั้งไว้ + วิธีเลือกพื้นฐาน · ชิ้นที่ให้ Optimize เลือกเส้นทางจะค้นหาแบบเร็ว · โหมด Optimize ทิศทางจะลองครบ 4 ทิศ',
    runHint: 'ค้นหาหลายเป้าหมายพร้อมกัน (เวลา ต้นทุน คาร์บอน ความแออัด) สำหรับทุกอย่างที่ไม่ได้ล็อก',
    openNote: 'ลำดับการติดตั้งเปิดให้ Optimize: กด Run optimizer เพื่อหาให้', fixedNote: 'ลำดับการติดตั้งล็อกตามที่ผู้ใช้กำหนด',
    viewQuick: 'แผนที่จำลอง', viewOpt: 'ผล Optimizer', emptyBoth: 'กด "จำลองแผนนี้" เพื่อตรวจแผนตามค่าที่ตั้ง หรือ "Run optimizer" เพื่อหาแผนที่ดีกว่า',
  },
});
merge(en as unknown as Tree, {
  site: {
    cranes: { offsetInfo: 'The whole crane base (square) stays inside the crane zone and the site: its centre is ≥ base÷2 = {{zone}} m from their edges and ≥ base÷2 + clearance = {{bldg}} m from buildings, forbidden areas and obstacles (points sit on the zone grid)', baseFromType: 'Using a {{b}} m base: the largest library type the project cranes may use (larger than the value set here)' },
    props: {
      traffic: 'Traffic', twoWay: 'Two-way', oneWay: 'One-way',
      twoWayHint: 'Both directions, one lane each (keep left): trucks pass without overlapping', oneWayHint: 'Trucks drive only in the drawn direction (first point → last); see the arrows on the plan',
      widthHint: 'At least {{w}} m for two trailers to pass each other on a two-way road', twoLaneOk: 'Two-way (as chosen) and at least {{w}} m wide: trailers pass each other and can pass one parked on the road.', twoLaneNarrow: 'Narrower than {{w}} m: treated as a single lane, so a trailer cannot pass one parked on the road and waits (make it at least {{w}} m for trailers to pass each other).', oneWayNote: 'One-way (as chosen, whatever the width): trucks drive only in the drawn direction and never pass one parked ahead; they wait until it leaves.',
      reverse: 'Reverse direction', gateUse: 'Use as', gate: { both: 'Entry and exit', in: 'Entry only', out: 'Exit only' },
    },
  },
  res: {
    noFeas: 'No feasible plan was found', noFeasHint: 'Share of evaluated plans that hit each constraint. Fix the top ones first (crane positions, crane types, bays, yard or limits).', noFeasNone: 'No constraint data in this run file (older format).',
    p3dPareto: 'Pareto ({{n}}), large markers', p3dArchive: 'Other kept solutions ({{n}})', p3dCloud: 'All feasible results ({{n}})', p3dShapes: 'Marker shape = algorithm', p3dFeasibleOnly: 'Every point is a feasible result', p3dColor: 'Colour', p3dColorOff: 'Colour: off', p3dColorHint: 'Fourth objective as colour (light = low, dark = high)', p3dBaseInfeasible: 'The baseline plan is infeasible, so it is not shown',
    feasEvals: 'Feasible evaluations: {{n}} of {{total}}', feasDistinct: 'Distinct feasible results: {{n}}', nonPareto: 'non-Pareto {{n}}', tblAll: 'All feasible ({{n}})', tblNd: 'Pareto only ({{n}})', notKept: 'Recorded evaluation only: its plan was not kept, so it cannot be opened', evalOnly: 'evaluation (not kept)', showMore: 'Showing {{n}} of {{total}}, show more',
    queueCol: 'Queued on site', queueHint: 'Most trailers queueing on site roads at the same time (0 = one at a time, the rest wait off site). More queueing means less crane waiting but more carbon and congestion',
    craneXY: 'Crane bases (x, y)', craneEN: 'Crane bases (E, N)', craneXYHint: 'Where each crane stands in this result (crane 1, 2, … as on the Cranes page): local site metres, or survey E/N when the site is georeferenced', gainNote: 'The small −1.8% / +0.9% after a value compares it with the project baseline plan: − (green) = that much lower, i.e. better; + (amber) = that much higher, i.e. worse.',
  },
  plan: {
    park: 'Slew clear', setout: 'Set-out coordinates (cranes, trailer bays, gates, yards)', setoutCsv: 'Save coordinates CSV', setoutKind: 'Kind', setoutNote: 'Details', setoutUses: 'Uses', setoutK: { crane: 'Crane base', bay: 'Trailer bay', gate: 'Gate', yard: 'Yard (centre)' }, dirPicked: 'Installation direction picked: {{d}}',
    v: {
      NO_ROUTE_IN: 'Bay {{name}}: no road leads there from an entry gate (trailers drive on roads only). Extend a road to the bay or move it next to a road (within 15 m)',
      NO_ROUTE_OUT: 'Bay {{name}}: no road leads from it to an exit gate (e.g. a one-way road with no way back). Add an exit gate, make the road a loop, or make it two-way',
      ROAD_BLOCKED: 'Trip {{name}}: a truck has to pass a trailer parked across a single-lane road. Move the bay off the road, or add a road / make it two-way',
      CRANE_CLASH: '{{name}}: no clash-free time found for the jibs (kept in the plan, but clashing)',
      CRANE_HEIGHT: '{{name}}: height difference {{value}} m is not enough; the upper jib would sweep through the lower crane’s tower top/ties. Need at least {{limit}} m (set hook heights on the Cranes page)',
    },
    seqMode: { userDir: 'Direction set by user', manual: 'Order set by user', optDir: 'Optimizer picks the direction', optFree: 'Optimizer orders freely' },
    seqModeHint: {
      userDir: 'Install from one side to the other in the chosen direction',
      manual: 'Enter priorities in the sequence table after a run; the rest follow the direction',
      optDir: 'Tries all 4 directions (left→right, right→left, front→back, back→front) and keeps the best',
      optFree: 'The optimizer orders elements itself (supports still go first)',
    },
    dirHint: 'Installation direction (X: left→right / Y: front→back on the site plan)', dirStartHint: 'Direction of the starting plan the optimizer compares against',
    routesHint2: 'Set per type here, or per element on the IFC Model page (element settings win):', routesOnModel: 'Go to the Model page',
    routeCounts: 'Direct {{d}} · via yard {{y}} · optimizer decides {{a}} elements',
    routeObjectiveHint: 'Used by "Simulate this plan" (the optimizer uses its objectives below)',
    routeObjectiveHint2: 'Elements set to Optimize get the routes that are best overall for the optimizer objectives ({{objs}})',
  },
  opt: {
    title: 'Optimizer', lead: 'Fix what you want fixed; whatever is set to "Optimize" the optimizer searches · Simulate this plan = check the plan as set (fast)',
    cranesTitle: 'Cranes', cranesHint: 'Type and position of each crane: fixed by you or optimized', cranesLink: 'Go to Cranes',
    quickRun: 'Simulate this plan', quickHint: 'Your settings + basic heuristics · elements left to the optimizer get a quick route search · "optimizer picks the direction" tries all 4',
    runHint: 'Multi-objective search (time, cost, carbon, congestion) over everything not fixed',
    openNote: 'The installation sequence is left open: Run optimizer searches it', fixedNote: 'The installation sequence is fixed as you set it',
    viewQuick: 'Simulated plan', viewOpt: 'Optimizer results', emptyBoth: 'Press "Simulate this plan" to check the plan as set, or "Run optimizer" to search for better plans',
  },
});

Object.assign(th, {
  gain: { title: 'ตัวเลข ±% :', base: 'เทียบกับแผนเบื้องต้น (baseline) ของโปรเจกต์ ทุกเป้าหมายยิ่งต่ำยิ่งดี', better: '= ต่ำกว่า baseline 5% (ดีขึ้น)', worse: '= สูงกว่า baseline 2% (แย่ลง)', none: 'ไม่มีตัวเลข = เท่ากับ baseline' },
});
Object.assign(en, {
  gain: { title: '±% :', base: 'compared with the project baseline plan; lower is better for every objective', better: '= 5% below the baseline (better)', worse: '= 2% above the baseline (worse)', none: 'no tag = same as the baseline' },
});

const saved = (() => { try { return localStorage.getItem('pco.lang'); } catch { return null; } })();

void i18n.use(initReactI18next).init({
  resources: { th: { translation: th }, en: { translation: en } },
  lng: saved === 'en' ? 'en' : 'th',
  fallbackLng: 'th',
  interpolation: { escapeValue: false },
});

export function setLanguage(lng: 'th' | 'en') {
  void i18n.changeLanguage(lng);
  document.documentElement.lang = lng;
  try { localStorage.setItem('pco.lang', lng); } catch { /* per-viewer convenience only */ }
}

export default i18n;
