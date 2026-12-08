import type { GenderType, RaceFormat, StudentRow } from './types';
import { classLabel, eventGradeNum, findStudent, gradeLabel } from './students';

/**
 * 橫向跑道表（學校 Excel / Google 試算表）解析。
 *   項目標題列 → (跑道列 → 姓名列 → 秒數/名次列)× 多組 → 下一個項目標題…
 */
export type Cells = string[][];
export interface SheetData {
  sheet: string;
  rows: Cells;
}

export interface GridHeat {
  names: { lane: number; name: string }[]; // 只含有姓名的跑道
  laneCount: number; // 表頭上的跑道數（例：5）
}
export interface GridEvent {
  sheet: string;
  name: string;
  grade: number | null;
  gender: GenderType;
  format: RaceFormat;
  heats: GridHeat[];
}
export interface GridParse {
  events: GridEvent[];
  warnings: string[];
}

const CNUM: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function parseNum(s: string): number | null {
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (s === '十') return 10;
  let m = s.match(/^十([一二三四五六七八九])$/);
  if (m) return 10 + CNUM[m[1]];
  m = s.match(/^([一二三四五六七八九])十([一二三四五六七八九])?$/);
  if (m) return CNUM[m[1]] * 10 + (m[2] ? CNUM[m[2]] : 0);
  return CNUM[s] ?? null;
}

/** 第一跑道 / 第1道 / 第三跑 / Lane 2 / L3 → 跑道編號 */
export function laneNoOf(cell: string): number | null {
  const t = cell.replace(/\s/g, '');
  let m = t.match(/^第?([一二三四五六七八九十\d]+)跑?道$/);
  if (m) return parseNum(m[1]);
  m = t.match(/^第([一二三四五六七八九十\d]+)跑$/);
  if (m) return parseNum(m[1]);
  m = t.match(/^(?:lane|L)[\s_-]*(\d+)$/i);
  if (m) return parseInt(m[1], 10);
  return null;
}

/** 跑道表頭：回傳 欄位 → 跑道編號；不是表頭回傳 null */
function laneHeader(cells: string[]): Map<number, number> | null {
  const map = new Map<number, number>();
  cells.forEach((c, i) => {
    const n = c ? laneNoOf(c) : null;
    if (n != null) map.set(i, n);
  });
  if (map.size > 0) return map;
  // 相容純數字寫法：1 | 2 | 3 …（需從 1 起連續遞增，避免誤判成績列）
  const filled = cells.map((c, i) => [i, c] as const).filter(([, c]) => c !== '');
  if (filled.length >= 2 && filled.every(([, c]) => /^\d{1,2}$/.test(c))) {
    const nums = filled.map(([, c]) => parseInt(c, 10));
    if (nums[0] === 1 && nums.every((n, k) => n === k + 1)) return new Map(filled.map(([i, c]) => [i, parseInt(c, 10)]));
  }
  return null;
}

const NAME_LABEL = /^(姓名|選手姓名|選手|學生姓名|學生|名字)$/;
const IGNORE_LABEL = /^(秒數|成績|名次|備註|班級|組別|得獎|簽名|時間)$/;

const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

export function inferEvent(title: string): Pick<GridEvent, 'name' | 'grade' | 'gender' | 'format'> {
  const gender: GenderType = /混合|男女/.test(title) ? 'mixed' : /男/.test(title) ? 'male' : /女/.test(title) ? 'female' : 'mixed';
  return {
    name: title,
    grade: eventGradeNum(title),
    gender,
    format: /預賽/.test(title) ? 'prelim_to_final' : 'direct_final',
  };
}

export function parseGridSheet(sheet: string, input: Cells): { events: GridEvent[]; warnings: string[] } {
  const rows = input.map((r) => r.map(clean));
  const events: GridEvent[] = [];
  const warnings: string[] = [];
  const firstIdx = (r: string[]) => r.findIndex((c) => c !== '');
  const isBlank = (r: string[]) => firstIdx(r) < 0;
  let cur: GridEvent | null = null;
  let lanes: Map<number, number> | null = null;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const f = firstIdx(r);
    if (f < 0) continue;
    const first = r[f];

    const hdr = laneHeader(r);
    if (hdr && !NAME_LABEL.test(first)) {
      lanes = hdr;
      continue;
    }
    if (NAME_LABEL.test(first)) {
      if (!cur) {
        warnings.push(`「${sheet}」第 ${i + 1} 列：姓名列之前找不到項目標題，已略過`);
        continue;
      }
      const map =
        lanes ??
        new Map<number, number>(r.map((_, c) => c).filter((c) => c > f).map((c) => [c, c - f] as [number, number]));
      const names: GridHeat['names'] = [];
      let laneCount = 0;
      for (const [col, lane] of [...map.entries()].sort((a, b) => a[1] - b[1])) {
        laneCount = Math.max(laneCount, lane);
        const nm = clean(r[col]);
        if (nm && !/^[-—－]+$/.test(nm)) names.push({ lane, name: nm });
      }
      cur.heats.push({ names, laneCount });
      continue;
    }
    if (IGNORE_LABEL.test(first)) continue;

    // 只有一個儲存格有字 → 可能是項目標題或總標題
    const single = r.filter((c) => c !== '').length === 1;
    if (!single) continue;
    let j = i + 1;
    while (j < rows.length && isBlank(rows[j])) j++;
    const nextIsLaneHeader = j < rows.length && !!laneHeader(rows[j]) && !NAME_LABEL.test(rows[j][firstIdx(rows[j])]);
    const looksLikeEvent = eventGradeNum(first) != null && /公尺|接力|\d+\s*m|賽/.test(first);
    if (nextIsLaneHeader || looksLikeEvent) {
      cur = { sheet, ...inferEvent(first), heats: [] };
      events.push(cur);
      lanes = null;
    }
    // 其餘（例如「青山國小運動會個人賽預賽」總標題）自動忽略
  }

  const kept = events.filter((e) => {
    if (e.heats.length === 0) {
      warnings.push(`「${sheet}」項目「${e.name}」沒有偵測到跑道／姓名列，已略過`);
      return false;
    }
    return true;
  });
  return { events: kept, warnings };
}

export function parseGridSheets(sheets: SheetData[]): GridParse {
  const events: GridEvent[] = [];
  const warnings: string[] = [];
  for (const s of sheets) {
    const r = parseGridSheet(s.sheet, s.rows);
    events.push(...r.events);
    warnings.push(...r.warnings);
  }
  return { events, warnings };
}

/** 貼上的文字（Excel / Google Sheets 為 Tab 分隔） */
export function textToCells(text: string): Cells {
  const lines = text.split(/\r?\n/);
  const hasTab = lines.some((l) => l.includes('\t'));
  return lines.map((l) => {
    if (hasTab) return l.split('\t');
    // 沒有 Tab（例如手動貼成空白分隔）：表頭／姓名列用空白拆開，其餘視為單格標題
    const t = l.trim();
    if (/^(姓名|選手|學生|秒數|名次|成績)/.test(t)) return t.split(/[\s,，、]+/);
    if (t && laneNoOf(t.split(/[\s,，、]+/)[0] ?? '') != null) return ['', ...t.split(/[\s,，、]+/)];
    return [l];
  });
}

export function looksLikeGrid(text: string): boolean {
  const cells = textToCells(text).map((r) => r.map(clean));
  return cells.some((r) => laneHeader(r)) && cells.some((r) => r.some((c) => NAME_LABEL.test(c)));
}

/* ---------------- 預覽計畫（比對名冊補班級） ---------------- */
export interface PlanPerson {
  lane: number;
  name: string;
  cls: string;
  matched: boolean; // 在名冊中找到
}
export interface PlanHeat {
  people: PlanPerson[];
  laneCount: number;
}
export interface PlanEvent extends Omit<GridEvent, 'heats'> {
  heats: PlanHeat[];
  laneCount: number;
}

export function planGrid(events: GridEvent[], students: StudentRow[]): PlanEvent[] {
  return events.map((e) => {
    const fallback = e.grade ? gradeLabel(e.grade) : '';
    const heats: PlanHeat[] = e.heats.map((h) => ({
      laneCount: h.laneCount,
      people: h.names.map((n) => {
        const s = findStudent(students, n.name, { grade: e.grade, gender_type: e.gender });
        return { lane: n.lane, name: n.name, cls: s ? classLabel(s) : fallback, matched: !!s };
      }),
    }));
    const laneCount = Math.max(1, ...heats.map((h) => Math.max(h.laneCount, ...h.people.map((p) => p.lane))));
    const { heats: _h, ...rest } = e;
    void _h;
    return { ...rest, heats, laneCount };
  });
}

/** 讀取 .xlsx / .xls：自動掃描所有工作表 */
export async function readWorkbook(file: File): Promise<SheetData[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return wb.SheetNames.map((sheet) => ({
    sheet,
    rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet], { header: 1, defval: '', raw: false, blankrows: false }).map((r) =>
      r.map((c) => String(c ?? '')),
    ),
  }));
}
