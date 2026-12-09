import type {
  LaneStatus,
  DB,
  EventRow,
  GenderType,
  HeatRow,
  LaneRow,
  RaceFormat,
} from './types';

/* ------------------------------------------------------------------ */
/* 標籤                                                                */
/* ------------------------------------------------------------------ */
export const GENDER_LABEL: Record<GenderType, string> = {
  male: '男子組',
  female: '女子組',
  mixed: '男女混合組',
};
const GENDER_SHORT: Record<GenderType, string> = {
  male: '男子',
  female: '女子',
  mixed: '男女混合',
};
export const FORMAT_LABEL: Record<RaceFormat, string> = {
  prelim_to_final: '預賽＋決賽',
  direct_final: '直接決賽',
};

/** 三年級 60 公尺 + male → 三年級男子 60 公尺（與廣播稿慣用寫法一致） */
export function fullEventName(ev: Pick<EventRow, 'name' | 'gender_type'>): string {
  const g = GENDER_SHORT[ev.gender_type];
  if (/男子|女子|混合|男女/.test(ev.name)) return ev.name;
  const m = ev.name.match(/^(.*?年級)\s*(.*)$/);
  if (m) return `${m[1]}${g}${m[2] ? ' ' + m[2] : ''}`;
  return `${ev.name}${g}`;
}

/** 從項目名稱取出年級（供司儀台篩選），例：三年級 60 公尺 → 三年級 */
export function gradeOf(ev: Pick<EventRow, 'name'>): string {
  const m = ev.name.match(/([一二三四五六1-6])\s*年級/);
  return m ? `${m[1]}年級` : '其他';
}

/* ------------------------------------------------------------------ */
/* 時間                                                                */
/* ------------------------------------------------------------------ */
export const floorCs = (ms: number) => Math.floor(ms / 10) * 10;

/** 00:08.12 */
export function fmtTime(ms: number | null | undefined): string {
  if (ms == null) return '--:--.--';
  const cs = Math.floor(ms / 10);
  const c = cs % 100;
  const s = Math.floor(cs / 100) % 60;
  const m = Math.floor(cs / 6000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(m)}:${p(s)}.${p(c)}`;
}

/** 廣播／CSV 用：8.12 秒、1:02.30 */
export function fmtTimeShort(ms: number | null | undefined): string {
  if (ms == null) return '';
  const cs = Math.floor(ms / 10);
  const c = cs % 100;
  const s = Math.floor(cs / 100) % 60;
  const m = Math.floor(cs / 6000);
  const p = (n: number) => String(n).padStart(2, '0');
  return m > 0 ? `${m}:${p(s)}.${p(c)}` : `${s}.${p(c)}`;
}

/** 接受 "8.12"、"08.12"、"1:02.3"、"1:02" → 毫秒；無法解析回傳 null */
export function parseTime(input: string): number | null {
  const t = input.trim().replace(/：/g, ':').replace(/。/g, '.');
  if (!t) return null;
  const m = t.match(/^(?:(\d+):)?(\d+)(?:\.(\d{1,3}))?$/);
  if (!m) return null;
  const min = m[1] ? parseInt(m[1], 10) : 0;
  const sec = parseInt(m[2], 10);
  const frac = m[3] ? parseFloat('0.' + m[3]) : 0;
  return floorCs(Math.round((min * 60 + sec + frac) * 1000));
}

/* ------------------------------------------------------------------ */
/* 跑道狀態                                                            */
/* ------------------------------------------------------------------ */
/** 白話中文狀態（括號附註英文） */
export const STATUS_LABEL: Record<LaneStatus, string> = {
  normal: '正常出賽',
  DNS: '缺席／棄賽（DNS）',
  DNF: '中途退賽（DNF）',
};
/** 卡片上的大字標籤 */
export const STATUS_SHORT: Record<LaneStatus, string> = { normal: '', DNS: '棄賽', DNF: '退賽' };
/** CSV／排名頁備查用 */
export const STATUS_CSV: Record<LaneStatus, string> = { normal: '', DNS: '棄賽（DNS）', DNF: '未完賽（DNF）' };

/** 該跑道有人、且會出賽（等待計時） */
export const isActive = (l: LaneRow) =>
  l.status === 'normal' && (l.student_name.trim() !== '' || l.class_name.trim() !== '');
/** 有有效成績（可計入名次） */
export const isRanked = (l: LaneRow) => l.status === 'normal' && l.time_ms != null;
export const hasPerson = (l: LaneRow) =>
  l.student_name.trim() !== '' || l.class_name.trim() !== '';

export function heatDone(lanes: LaneRow[]): boolean {
  const active = lanes.filter(isActive);
  if (active.length === 0) return false;
  return active.every((l) => l.time_ms != null);
}

/* ------------------------------------------------------------------ */
/* 索引（對同一個 DB 物件只算一次）                                    */
/* ------------------------------------------------------------------ */
export interface Index {
  events: EventRow[];
  eventsById: Record<string, EventRow>;
  heatsByEvent: Record<string, HeatRow[]>;
  lanesByHeat: Record<string, LaneRow[]>;
  heatsById: Record<string, HeatRow>;
}

const cache = new WeakMap<object, Index>();

export function getIndex(db: DB): Index {
  const hit = cache.get(db);
  if (hit) return hit;
  const events = Object.values(db.events).sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'zh-Hant'),
  );
  const heatsByEvent: Record<string, HeatRow[]> = {};
  for (const h of Object.values(db.heats)) (heatsByEvent[h.event_id] ??= []).push(h);
  for (const k in heatsByEvent)
    heatsByEvent[k].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'zh-Hant'));
  const lanesByHeat: Record<string, LaneRow[]> = {};
  for (const l of Object.values(db.lanes)) (lanesByHeat[l.heat_id] ??= []).push(l);
  for (const k in lanesByHeat) lanesByHeat[k].sort((a, b) => a.lane_no - b.lane_no);
  const eventsById: Record<string, EventRow> = {};
  for (const e of events) eventsById[e.id] = e;
  const idx: Index = { events, eventsById, heatsByEvent, lanesByHeat, heatsById: db.heats };
  cache.set(db, idx);
  return idx;
}

/* ------------------------------------------------------------------ */
/* 排名（並列：1,2,2,4）                                               */
/* ------------------------------------------------------------------ */
export interface Ranked {
  lane: LaneRow;
  heat: HeatRow;
  rank: number | null; // null = 無名次（DNS / DNF / 未計時）
}

/** 跨組合併排序。同秒數同名次；DNS/DNF/未計時排在最後且 rank = null。空跑道不列入。 */
export function rankItems(items: { lane: LaneRow; heat: HeatRow }[]): Ranked[] {
  const ranked = items
    .filter((i) => isRanked(i.lane))
    .sort(
      (a, b) =>
        a.lane.time_ms! - b.lane.time_ms! ||
        a.heat.sort_order - b.heat.sort_order ||
        a.lane.lane_no - b.lane.lane_no,
    );
  const out: Ranked[] = [];
  ranked.forEach((it, i) => {
    const prev = out[i - 1];
    const rank = prev && prev.lane.time_ms === it.lane.time_ms ? prev.rank! : i + 1;
    out.push({ ...it, rank });
  });
  const rest = items
    .filter((i) => !isRanked(i.lane) && hasPerson(i.lane))
    .sort((a, b) => a.heat.sort_order - b.heat.sort_order || a.lane.lane_no - b.lane.lane_no)
    .map((i) => ({ ...i, rank: null }));
  return [...out, ...rest];
}

/** 單組名次 laneId → rank */
export function heatRanks(lanes: LaneRow[], heat: HeatRow): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rankItems(lanes.map((lane) => ({ lane, heat })))) {
    if (r.rank != null) m.set(r.lane.id, r.rank);
  }
  return m;
}

export interface EventResults {
  prelimHeats: HeatRow[];
  finalHeats: HeatRow[];
  /** 預賽合併排名（只有預賽＋決賽制才有） */
  prelim: Ranked[] | null;
  /** 決賽（或直接決賽）合併排名 */
  fin: Ranked[] | null;
  /** 決賽／總排名是否已有任何成績（可頒獎） */
  finHasTimes: boolean;
}

export function eventResults(idx: Index, ev: EventRow): EventResults {
  const heats = idx.heatsByEvent[ev.id] ?? [];
  const prelimHeats = heats.filter((h) => h.stage === 'prelim');
  const finalHeats = heats.filter((h) => h.stage === 'final');
  const toItems = (hs: HeatRow[]) =>
    hs.flatMap((heat) => (idx.lanesByHeat[heat.id] ?? []).map((lane) => ({ lane, heat })));
  const prelim = prelimHeats.length ? rankItems(toItems(prelimHeats)) : null;
  const fin = finalHeats.length ? rankItems(toItems(finalHeats)) : null;
  return {
    prelimHeats,
    finalHeats,
    prelim,
    fin,
    finHasTimes: !!fin && fin.some((r) => r.rank != null),
  };
}

/** 得獎名單：名次 ≤ award_count（並列者一併列入） */
export function awardRows(ev: EventRow, res: EventResults): Ranked[] {
  if (!res.fin) return [];
  return res.fin.filter((r) => r.rank != null && r.rank <= ev.award_count);
}

/* ------------------------------------------------------------------ */
/* 預賽 → 決賽                                                         */
/* ------------------------------------------------------------------ */
export interface QualifyInfo {
  ranked: Ranked[]; // 預賽所有有成績者（由快到慢）
  base: Ranked[]; // 嚴格取前 Q 名
  /** 第 Q 名與第 Q+1 名同秒數時，所有同秒數者；否則 null */
  tie: Ranked[] | null;
  cutoffTime: number | null;
  incompleteHeats: HeatRow[]; // 尚未完成計時的預賽組
}

export function qualifyInfo(idx: Index, ev: EventRow): QualifyInfo {
  const res = eventResults(idx, ev);
  const ranked = (res.prelim ?? []).filter((r) => r.rank != null);
  const Q = Math.max(1, ev.qualify_count);
  const base = ranked.slice(0, Q);
  let tie: Ranked[] | null = null;
  let cutoffTime: number | null = null;
  if (ranked.length > Q && ranked[Q - 1].lane.time_ms === ranked[Q].lane.time_ms) {
    cutoffTime = ranked[Q - 1].lane.time_ms!;
    tie = ranked.filter((r) => r.lane.time_ms === cutoffTime);
  }
  const incompleteHeats = res.prelimHeats.filter(
    (h) => !heatDone(idx.lanesByHeat[h.id] ?? []),
  );
  return { ranked, base, tie, cutoffTime, incompleteHeats };
}

/**
 * 嚴格「第 N 名 → 第 N 道」（不套用國際賽事中間道次規則）。
 * chosen 必須已依預賽名次排序。
 */
export function laneAssignment(chosen: Ranked[], minLanes: number) {
  const laneCount = Math.max(minLanes, chosen.length);
  return Array.from({ length: laneCount }, (_, i) => {
    const r = chosen[i];
    return {
      lane_no: i + 1,
      class_name: r?.lane.class_name ?? '',
      student_name: r?.lane.student_name ?? '',
      note: r ? `預賽第${r.rank}名 ${fmtTimeShort(r.lane.time_ms)}` : '',
    };
  });
}

/* ------------------------------------------------------------------ */
/* 廣播稿                                                              */
/* ------------------------------------------------------------------ */
export function checkInText(ev: EventRow, heat: HeatRow, lanes: LaneRow[], multi: boolean): string {
  const parts = lanes
    .filter((l) => hasPerson(l) && l.status !== 'DNS')
    .map((l) => `第 ${l.lane_no} 道 ${[l.class_name, l.student_name].filter(Boolean).join(' ')}`);
  const absent = lanes.filter((l) => hasPerson(l) && l.status === 'DNS').map((l) => `第 ${l.lane_no} 道`);
  const title = `${fullEventName(ev)}${multi ? '決賽 ' + heat.name : '決賽'}檢錄`;
  return `${title}：${parts.join('、')}${absent.length ? `（${absent.join('、')}缺席／棄賽，請勿呼叫）` : ''}`;
}

/* ------------------------------------------------------------------ */
/* 決賽臨時棄賽 → 預賽下一順位遞補                                     */
/* ------------------------------------------------------------------ */
export interface Substitute {
  heat: HeatRow;
  ev: EventRow;
  cand: Ranked; // 預賽下一順位（有名次、且不在決賽名單內）
}
const personKey = (l: LaneRow) => `${l.class_name.trim()}|${l.student_name.trim()}`;

/**
 * 決賽組的某道標記為 DNS 後，找出可遞補者：預賽＋決賽制、預賽有成績、
 * 且尚未排進決賽的最快一位。找不到回傳 null（此時不需詢問）。
 */
export function findSubstitute(idx: Index, lane: LaneRow): Substitute | null {
  const heat = idx.heatsById[lane.heat_id];
  if (!heat || heat.stage !== 'final') return null;
  const ev = idx.eventsById[heat.event_id];
  if (!ev || ev.race_format !== 'prelim_to_final') return null;
  const res = eventResults(idx, ev);
  const inFinal = new Set<string>();
  const replaced = new Set<string>(); // 已被遞補換下的棄賽者（備註：遞補（原：班級 姓名 棄賽））
  for (const h of res.finalHeats) {
    for (const l of idx.lanesByHeat[h.id] ?? []) {
      if (hasPerson(l)) inFinal.add(personKey(l));
      const m = l.note.match(/原：(.+?) 棄賽/);
      if (m) replaced.add(m[1].trim());
    }
  }
  const label = (l: LaneRow) => [l.class_name, l.student_name].filter(Boolean).join(' ');
  const cand = (res.prelim ?? []).find((r) => r.rank != null && !inFinal.has(personKey(r.lane)) && !replaced.has(label(r.lane)));
  return cand ? { heat, ev, cand } : null;
}

export function awardText(ev: EventRow, rows: Ranked[]): string {
  const medal = (r: number) => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : '▫️');
  const lines = rows.map(
    (r) =>
      `${medal(r.rank!)} 第 ${r.rank} 名　${[r.lane.class_name, r.lane.student_name]
        .filter(Boolean)
        .join(' ')}　${fmtTimeShort(r.lane.time_ms)}`,
  );
  return `【${fullEventName(ev)} 頒獎名單】\n${lines.join('\n')}`;
}
