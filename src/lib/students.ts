import type { DB, EventRow, GenderType, LaneRow, StudentRow } from './types';
import type { Index } from './logic';

const CN = '一二三四五六七八九';
const CN_RE = '[一二三四五六七八九1-9]';

export const gradeLabel = (g: number): string => (g >= 1 && g <= 9 ? `${CN[g - 1]}年級` : '');
const numOf = (c: string): number => (CN.includes(c) ? CN.indexOf(c) + 1 : parseInt(c, 10));

/** 從項目名稱抓年級：「一年級60公尺預賽男子組」→ 1；沒有則 null */
export function eventGradeNum(name: string): number | null {
  const m = name.match(new RegExp(`(${CN_RE})\\s*年級`));
  return m ? numOf(m[1]) : null;
}

/** 年級欄位：一年級 / 1年級 / 1 / 一 / 301（三位數班級代碼，百位＝年級） */
export function parseGradeCell(s: string): { grade: number; classCode?: string } | null {
  const t = s.replace(/\s/g, '');
  let m = t.match(new RegExp(`^(${CN_RE})(?:年級|年|級)?$`));
  if (m) return { grade: numOf(m[1]) };
  m = t.match(/^([1-9])\d{2}$/);
  if (m) return { grade: parseInt(m[1], 10), classCode: t };
  return null;
}

export function parseStudentGender(s: string): 'male' | 'female' | null {
  const t = s.trim();
  if (/^(男|男生|男子|male|m|boy)$/i.test(t)) return 'male';
  if (/^(女|女生|女子|female|f|girl)$/i.test(t)) return 'female';
  return null;
}

export interface ParsedStudent {
  grade: number;
  class_name: string;
  gender: 'male' | 'female';
  name: string;
}

/**
 * 名冊貼上／匯入。班級欄位非必填，以「性別欄的位置」判斷欄位結構：
 *   年級, 班級, 性別, 姓名　｜　年級, 性別, 姓名　｜　年級, 班級, 姓名, 性別 … 皆可
 */
export function parseStudents(rows: string[][]): { students: ParsedStudent[]; errors: string[] } {
  const students: ParsedStudent[] = [];
  const errors: string[] = [];
  rows.forEach((raw, i) => {
    const cells = raw.map((c) => String(c ?? '').trim());
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    if (cells.length === 0) return;
    if (cells.some((c) => /^(姓名|年級)$/.test(c))) return; // 標題列
    const n = i + 1;
    let gi = -1;
    for (let k = 1; k < cells.length; k++) {
      if (parseStudentGender(cells[k])) {
        gi = k;
        break;
      }
    }
    if (gi < 0) return void errors.push(`第 ${n} 列：找不到性別欄（男／女）`);
    const g = parseGradeCell(cells[0]);
    if (!g) return void errors.push(`第 ${n} 列：年級「${cells[0]}」無法辨識（例：一年級、1）`);
    const between = cells.slice(1, gi).filter(Boolean);
    let name = cells[gi + 1] ?? '';
    let cls = between.join('');
    if (!name && between.length) {
      name = between[between.length - 1];
      cls = between.slice(0, -1).join('');
    } else if (name && !cls && cells[gi + 2]) {
      cls = cells[gi + 2];
    }
    if (!cls && g.classCode) cls = g.classCode;
    if (!name) return void errors.push(`第 ${n} 列：姓名空白`);
    students.push({ grade: g.grade, class_name: cls, gender: parseStudentGender(cells[gi])!, name });
  });
  return { students, errors };
}

/* ---------------- 查詢 / 篩選 ---------------- */
const cache = new WeakMap<object, StudentRow[]>();
export function studentList(db: DB): StudentRow[] {
  const hit = cache.get(db.students);
  if (hit) return hit;
  const list = Object.values(db.students).sort(
    (a, b) =>
      a.grade - b.grade ||
      a.class_name.localeCompare(b.class_name, 'zh-Hant', { numeric: true }) ||
      a.gender.localeCompare(b.gender) ||
      a.name.localeCompare(b.name, 'zh-Hant'),
  );
  cache.set(db.students, list);
  return list;
}

const activeCache = new WeakMap<object, StudentRow[]>();
/** 在學名單（排除已畢業封存者）：排道選單、分組、匯入補班級都只用這份 */
export function activeStudents(db: DB): StudentRow[] {
  const hit = activeCache.get(db.students);
  if (hit) return hit;
  const list = studentList(db).filter((s) => !s.is_archived);
  activeCache.set(db.students, list);
  return list;
}

/** 顯示在跑道上的班級文字：有班級用班級，沒有就用年級 */
export const classLabel = (s: Pick<StudentRow, 'grade' | 'class_name'>): string => s.class_name || gradeLabel(s.grade);

export function eventFilterLabel(ev: Pick<EventRow, 'name' | 'gender_type'>): string {
  const g = eventGradeNum(ev.name);
  const sex = ev.gender_type === 'male' ? '男子組' : ev.gender_type === 'female' ? '女子組' : '男女皆可';
  return `${g ? gradeLabel(g) : '不限年級'}・${sex}`;
}

/** 依項目的年級與性別過濾（混合組不限性別；項目名稱沒年級則不限年級） */
export function matchesEvent(s: StudentRow, ev: Pick<EventRow, 'name' | 'gender_type'>): boolean {
  const g = eventGradeNum(ev.name);
  if (g != null && s.grade !== g) return false;
  const sex: GenderType = ev.gender_type;
  if (sex === 'male' && s.gender !== 'male') return false;
  if (sex === 'female' && s.gender !== 'female') return false;
  return true;
}

function laneIsStudent(l: LaneRow, s: StudentRow): boolean {
  if (l.student_name.trim() !== s.name) return false;
  const c = l.class_name.trim();
  return c === '' || c === s.class_name || c === gradeLabel(s.grade);
}

/**
 * 同一項目、同一階段（預賽組 / 決賽組）中，學生已排在哪一道。
 * 回傳 studentId → 「第一組第 2 道」。exceptLaneId 為正在編輯的那一道（不算已排）。
 */
export function usedInEvent(
  idx: Index,
  students: StudentRow[],
  eventId: string,
  stage: 'prelim' | 'final',
  exceptLaneId?: string,
): Map<string, string> {
  const used = new Map<string, string>();
  const byName = new Map<string, StudentRow[]>();
  for (const s of students) (byName.get(s.name) ?? byName.set(s.name, []).get(s.name)!).push(s);
  for (const h of idx.heatsByEvent[eventId] ?? []) {
    if (h.stage !== stage) continue;
    for (const l of idx.lanesByHeat[h.id] ?? []) {
      if (l.id === exceptLaneId || !l.student_name.trim()) continue;
      const cands = (byName.get(l.student_name.trim()) ?? []).filter((s) => laneIsStudent(l, s));
      if (cands.length === 0) continue;
      const exact = cands.filter((s) => l.class_name.trim() !== '' && (s.class_name === l.class_name.trim() || gradeLabel(s.grade) === l.class_name.trim()));
      for (const s of exact.length ? exact : cands) {
        if (!used.has(s.id)) used.set(s.id, `${h.name}第 ${l.lane_no} 道`);
      }
    }
  }
  return used;
}

/** 匯入姓名時比對名冊：同名時優先同年級，再同性別 */
export function findStudent(
  students: StudentRow[],
  name: string,
  ev: { grade: number | null; gender_type: GenderType },
): StudentRow | null {
  const cands = students.filter((s) => s.name === name);
  if (cands.length === 0) return null;
  return (
    cands.find((s) => ev.grade != null && s.grade === ev.grade && (ev.gender_type === 'mixed' || s.gender === ev.gender_type)) ??
    cands.find((s) => ev.grade != null && s.grade === ev.grade) ??
    cands.find((s) => ev.gender_type !== 'mixed' && s.gender === ev.gender_type) ??
    cands[0]
  );
}
