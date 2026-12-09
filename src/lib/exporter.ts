import type { BackupFile, DB, StudentRow } from './types';
import {
  FORMAT_LABEL,
  GENDER_LABEL,
  STATUS_CSV,
  eventResults,
  fmtTimeShort,
  fullEventName,
  getIndex,
  heatRanks,
} from './logic';

function csvCell(v: string | number | null | undefined): string {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 回傳「UTF-8 with BOM」文字，Excel 直接開啟中文不亂碼 */
export function buildCsv(db: DB): string {
  const idx = getIndex(db);
  const header = [
    '項目', '性別組別', '賽制', '階段', '組別', '跑道', '班級', '姓名',
    '狀態', '成績(秒)', '組內名次', '預賽總排名', '決賽／總排名', '備註',
  ];
  const rows: (string | number)[][] = [header];
  for (const ev of idx.events) {
    const res = eventResults(idx, ev);
    const prelimRank = new Map(res.prelim?.map((r) => [r.lane.id, r.rank]) ?? []);
    const finRank = new Map(res.fin?.map((r) => [r.lane.id, r.rank]) ?? []);
    for (const heat of idx.heatsByEvent[ev.id] ?? []) {
      const lanes = idx.lanesByHeat[heat.id] ?? [];
      const inHeat = heatRanks(lanes, heat);
      for (const l of lanes) {
        if (!l.class_name && !l.student_name && l.time_ms == null) continue;
        rows.push([
          fullEventName(ev),
          GENDER_LABEL[ev.gender_type],
          FORMAT_LABEL[ev.race_format],
          heat.stage === 'prelim' ? '預賽' : '決賽',
          heat.name,
          l.lane_no,
          l.class_name,
          l.student_name,
          l.status === 'normal' ? (l.time_ms == null ? '未計時' : '完賽') : STATUS_CSV[l.status],
          fmtTimeShort(l.time_ms),
          inHeat.get(l.id) ?? '',
          heat.stage === 'prelim' ? prelimRank.get(l.id) ?? '' : '',
          heat.stage === 'final' ? finRank.get(l.id) ?? '' : '',
          l.note ?? '',
        ]);
      }
    }
  }
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function buildBackup(db: DB): string {
  const b: BackupFile = {
    app: 'sports-day-timer',
    version: 2,
    exported_at: new Date().toISOString(),
    events: Object.values(db.events),
    heats: Object.values(db.heats),
    lanes: Object.values(db.lanes),
    students: Object.values(db.students),
  };
  return JSON.stringify(b, null, 2);
}

export function parseBackup(text: string): BackupFile {
  const b = JSON.parse(text) as Partial<BackupFile>;
  if (!b || !Array.isArray(b.events) || !Array.isArray(b.heats) || !Array.isArray(b.lanes)) {
    throw new Error('不是有效的備份檔（缺少 events / heats / lanes）');
  }
  return b as BackupFile;
}

export function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};

/* ---------------- 學生名冊備份（升級前保險／跨學年留存） ---------------- */
export function buildStudentsBackup(db: DB): string {
  return JSON.stringify(
    { app: 'sports-day-timer-students', version: 1, exported_at: new Date().toISOString(), students: Object.values(db.students) },
    null,
    1,
  );
}

export function parseStudentsBackup(text: string): StudentRow[] {
  const b = JSON.parse(text);
  const list = Array.isArray(b) ? b : b?.students;
  if (!Array.isArray(list) || list.some((r) => !r || typeof r.id !== 'string' || typeof r.name !== 'string')) {
    throw new Error('這不是學生名冊備份檔');
  }
  return list as StudentRow[];
}
