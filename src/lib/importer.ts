import type { GenderType, RaceFormat } from './types';

export interface ImportRow {
  event: string;
  gender: GenderType;
  format: RaceFormat;
  heat: string;
  lane: number;
  cls: string;
  name: string;
}

export interface ParseResult {
  rows: ImportRow[];
  errors: string[];
}

export function parseGender(s: string): GenderType | null {
  const t = s.trim();
  if (!t) return null;
  if (/混/.test(t) || /男女/.test(t)) return 'mixed';
  if (/^(男|male|m|boy)/i.test(t)) return 'male';
  if (/^(女|female|f|girl)/i.test(t)) return 'female';
  return null;
}

export function parseFormat(s: string): RaceFormat | null {
  const t = s.trim();
  if (!t) return null;
  if (/直接|^決賽$/.test(t)) return 'direct_final';
  if (/預賽|晉級|prelim/i.test(t)) return 'prelim_to_final';
  if (/direct|final/i.test(t)) return 'direct_final';
  return null;
}

function inferGender(eventName: string): GenderType {
  if (/混合|男女/.test(eventName)) return 'mixed';
  if (/女/.test(eventName)) return 'female';
  if (/男/.test(eventName)) return 'male';
  return 'mixed';
}

function splitLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
  return line.split(/[,，、]/).map((c) => c.trim());
}

/**
 * 支援兩種貼上格式：
 *  新：項目名稱, 性別(男/女/混合), 賽制(預賽/直接決賽), 組別, 跑道, 班級, 姓名
 *  舊：項目, 組別, 跑道, 班級, 姓名（性別由項目名稱推測；賽制視為直接決賽）
 * 以 Tab（Excel / Google Sheets 貼上）或逗號分隔皆可。
 */
export function parseImport(text: string): ParseResult {
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    const c = splitLine(raw);
    const n = i + 1;
    // 標題列
    if (/^(項目名稱|項目|event)$/i.test(c[0]) && !/^\d+$/.test(c[4] ?? '')) return;
    let event: string, gender: GenderType | null, format: RaceFormat | null;
    let heat: string, laneStr: string, cls: string, name: string;
    if (c.length >= 7) {
      [event, , , heat, laneStr, cls, name] = c;
      gender = parseGender(c[1]);
      format = parseFormat(c[2]);
      if (!gender) return void errors.push(`第 ${n} 行：性別「${c[1]}」無法辨識（請填 男／女／混合）`);
      if (!format) return void errors.push(`第 ${n} 行：賽制「${c[2]}」無法辨識（請填 預賽／直接決賽）`);
    } else if (c.length === 5 || c.length === 6) {
      [event, heat, laneStr, cls, name] = c;
      gender = inferGender(event);
      format = 'direct_final';
    } else {
      errors.push(`第 ${n} 行：欄位數量不符（需 7 欄：項目, 性別, 賽制, 組別, 跑道, 班級, 姓名）`);
      return;
    }
    const lane = parseInt((laneStr.match(/\d+/) ?? [''])[0], 10);
    if (!event) return void errors.push(`第 ${n} 行：項目名稱空白`);
    if (!Number.isFinite(lane) || lane < 1) return void errors.push(`第 ${n} 行：跑道「${laneStr}」不是有效數字`);
    rows.push({ event, gender, format, heat: heat || '第一組', lane, cls: cls ?? '', name: name ?? '' });
  });
  return { rows, errors };
}
