// ข้อมูลตัวอย่าง 3 ขนาด
// เล็ก = ข้อมูลจริงของแผนกคอมพิวเตอร์ ภาคเรียน 1/2569
// กลาง/ใหญ่ = ข้อมูลจำลองสำหรับทดสอบการรองรับข้อมูลจำนวนมาก
import { DEFAULT_SETTINGS } from './schema.js';

const VOC_SUBJECTS = [
  { id: 'S01', name: 'การเขียนโปรแกรมคอมพิวเตอร์', periods: 4, roomType: 'คอมพิวเตอร์' },
  { id: 'S02', name: 'การพัฒนาโปรแกรมบนอุปกรณ์พกพา', periods: 4, roomType: 'คอมพิวเตอร์' },
  { id: 'S03', name: 'ไมโครคอนโทรลเลอร์', periods: 4, roomType: 'คอมพิวเตอร์' },
  { id: 'S04', name: 'วงจรพัลส์และดิจิทัล', periods: 4, roomType: 'ทฤษฎี' },
  { id: 'S05', name: 'อุปกรณ์อิเล็กทรอนิกส์และวงจร', periods: 4, roomType: 'ทฤษฎี' },
  { id: 'S06', name: 'การใช้โปรแกรมคอมพิวเตอร์กราฟิก', periods: 4, roomType: 'คอมพิวเตอร์' },
  { id: 'S07', name: 'คณิตศาสตร์คอมพิวเตอร์', periods: 2, roomType: 'ทฤษฎี' },
];
const GEN_SUBJECTS = [
  { id: 'S08', name: 'ภาษาไทย', periods: 2 },
  { id: 'S09', name: 'ภาษาอังกฤษ', periods: 2 },
  { id: 'S10', name: 'วิทยาศาสตร์', periods: 2 },
];

function subjectsFor() {
  return [
    ...VOC_SUBJECTS.map((s) => ({ ...s, category: 'วิชาชีพเฉพาะ', teacherDepartment: 'คอมพิวเตอร์', combined: 'ไม่', advisorOnly: 'ไม่' })),
    ...GEN_SUBJECTS.map((s) => ({ ...s, category: 'วิชาสามัญ', roomType: '-', location: 'แผนกสามัญ', combined: 'ไม่', advisorOnly: 'ไม่' })),
    { id: 'S11', name: 'ลูกเสือ', category: 'กิจกรรม', periods: 2, roomType: '-', location: 'สนามหน้าเสาธง (เรียนรวม)', combined: 'ใช่', advisorOnly: 'ใช่', fixedTime: 'พุธ 15:00-17:00' },
  ];
}

export function sampleSmall() {
  return {
    settings: { ...DEFAULT_SETTINGS, term: '1/2569' },
    teachers: [
      { id: 'T01', name: 'ครูอภิชาต', department: 'คอมพิวเตอร์', position: 'หัวหน้าแผนก', minHours: 18, maxHours: 24, teachDaily: 'ใช่' },
      { id: 'T02', name: 'ครูเมธา', department: 'คอมพิวเตอร์', position: 'ครูประจำ', minHours: 18, maxHours: 35, teachDaily: 'ใช่', unavailable: 'จันทร์ 08:00-12:00; ศุกร์ 13:00-17:00' },
      { id: 'T03', name: 'ครูวิไล', department: 'คอมพิวเตอร์', position: 'ครูประจำ', minHours: 18, maxHours: 35, teachDaily: 'ใช่' },
      { id: 'T04', name: 'ครูอรยา', department: 'สามัญ', position: 'ครูแผนกสามัญ', minHours: 0, maxHours: 40, subjects: 'S08', teachDaily: 'ไม่' },
      { id: 'T05', name: 'ครูธนา', department: 'สามัญ', position: 'ครูแผนกสามัญ', minHours: 0, maxHours: 40, subjects: 'S10', teachDaily: 'ไม่' },
      { id: 'T06', name: 'ครูนฤมล', department: 'สามัญ', position: 'ครูแผนกสามัญ', minHours: 0, maxHours: 40, subjects: 'S09', teachDaily: 'ไม่' },
    ],
    groups: [
      { id: 'G1', name: 'ปวช.1/1', level: 'ปวช.1', students: 18, advisor: 'T01' },
      { id: 'G2', name: 'ปวช.1/2', level: 'ปวช.1', students: 17, advisor: 'T02' },
      { id: 'G3', name: 'ปวช.1/3', level: 'ปวช.1', students: 15, advisor: 'T03' },
    ],
    rooms: [
      { id: 'R01', name: 'ห้องคอมพิวเตอร์ 1', type: 'คอมพิวเตอร์' },
      { id: 'R02', name: 'ห้องคอมพิวเตอร์ 2', type: 'คอมพิวเตอร์' },
      { id: 'R03', name: 'ห้องทฤษฎี 1', type: 'ทฤษฎี' },
      { id: 'R04', name: 'ห้องทฤษฎี 2', type: 'ทฤษฎี' },
    ],
    subjects: subjectsFor(),
  };
}

function generated(nGroups, nComp, nGenPerSubject, nCompRooms, nTheoryRooms) {
  const teachers = [];
  for (let i = 0; i < nComp; i += 1) {
    teachers.push({
      id: `T${String(i + 1).padStart(2, '0')}`,
      name: i === 0 ? 'ครูหัวหน้าแผนก' : `ครูคอมพิวเตอร์ ${i}`,
      department: 'คอมพิวเตอร์',
      position: i === 0 ? 'หัวหน้าแผนก' : 'ครูประจำ',
      minHours: 18,
      maxHours: i === 0 ? 24 : 35,
      teachDaily: 'ใช่',
      unavailable: i === 1 ? 'จันทร์ 08:00-12:00; ศุกร์ 13:00-17:00' : '',
      avoid: i === 2 ? 'อังคาร 08:00-10:00' : '',
    });
  }
  let n = nComp;
  for (const g of GEN_SUBJECTS) {
    for (let k = 0; k < nGenPerSubject; k += 1) {
      n += 1;
      teachers.push({ id: `T${String(n).padStart(2, '0')}`, name: `ครู${g.name} ${k + 1}`, department: 'สามัญ', position: 'ครูแผนกสามัญ', minHours: 0, maxHours: 40, subjects: g.id, teachDaily: 'ไม่' });
    }
  }
  const groups = [];
  for (let i = 0; i < nGroups; i += 1) {
    const level = i < nGroups / 2 ? 'ปวช.1' : 'ปวช.2';
    const num = (i % Math.ceil(nGroups / 2)) + 1;
    groups.push({ id: `G${i + 1}`, name: `${level}/${num}`, level, students: 15 + (i % 5), advisor: teachers[i % nComp].id });
  }
  const rooms = [];
  for (let i = 0; i < nCompRooms; i += 1) rooms.push({ id: `RC${i + 1}`, name: `ห้องคอมพิวเตอร์ ${i + 1}`, type: 'คอมพิวเตอร์' });
  for (let i = 0; i < nTheoryRooms; i += 1) rooms.push({ id: `RT${i + 1}`, name: `ห้องทฤษฎี ${i + 1}`, type: 'ทฤษฎี' });
  return { settings: { ...DEFAULT_SETTINGS, term: '1/2569' }, teachers, groups, rooms, subjects: subjectsFor() };
}

export function sampleMedium() {
  return generated(6, 6, 2, 4, 3);
}

export function sampleLarge() {
  return generated(12, 12, 3, 7, 5);
}

export const SAMPLES = {
  small: { label: 'เล็ก', description: 'ข้อมูลจริงของแผนก: ครู 6 คน กลุ่มเรียน 3 กลุ่ม ห้อง 4 ห้อง', make: sampleSmall },
  medium: { label: 'กลาง', description: 'จำลอง: ครู 12 คน กลุ่มเรียน 6 กลุ่ม ห้อง 7 ห้อง', make: sampleMedium },
  large: { label: 'ใหญ่', description: 'จำลอง: ครู 21 คน กลุ่มเรียน 12 กลุ่ม ห้อง 12 ห้อง', make: sampleLarge },
};
