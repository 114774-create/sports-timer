import { useSyncExternalStore } from 'react';
import type {
  DB,
  EventRow,
  GenderType,
  HeatRow,
  LaneRow,
  LaneStatus,
  PersistState,
  RaceFormat,
  RowMap,
  StudentRow,
  SyncOp,
  TableName,
} from '../lib/types';
import { LS_PREFIX, TABLE_NAMES } from '../lib/types';
import { laneId, uid } from '../lib/id';
import type { ImportRow } from '../lib/importer';
import { getIndex, laneAssignment, type Ranked } from '../lib/logic';
import type { PlanEvent } from '../lib/gridImport';
import type { ParsedStudent } from '../lib/students';

/* ================================================================== */
/* 本機狀態（localStorage 為第一寫入點）                               */
/* ================================================================== */
const KEY = `${LS_PREFIX}state_v2`;
const LEGACY_KEY = 'sports-day-timer/v2'; // 舊版 key：僅一次性搬移，之後不再使用

const empty = (): PersistState => ({ events: {}, heats: {}, lanes: {}, students: {}, queue: {} });

function load(): PersistState {
  try {
    let raw = localStorage.getItem(KEY);
    if (!raw) {
      const old = localStorage.getItem(LEGACY_KEY);
      if (old) {
        raw = old;
        localStorage.setItem(KEY, old);
        localStorage.removeItem(LEGACY_KEY);
      }
    }
    if (raw) {
      const p = JSON.parse(raw) as Partial<PersistState>;
      return { ...empty(), ...p, queue: p.queue ?? {} };
    }
  } catch {
    /* 損毀或無法讀取 → 空白開始 */
  }
  return empty();
}

let state: PersistState = load();
const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    // 空間不足等；資料仍在記憶體，且會同步到雲端
    console.warn('localStorage 寫入失敗', e);
  }
}

function setState(next: PersistState) {
  state = next;
  persist(); // 先寫本機，再通知（同步引擎會在 listener 內被觸發）
  listeners.forEach((l) => l());
}

export const getState = () => state;
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** React hook：取得整個資料庫（不可變更新，每次異動都是新物件） */
export function useDB(): DB {
  return useSyncExternalStore(subscribe, getState, getState);
}
export function usePendingCount(): number {
  return useSyncExternalStore(
    subscribe,
    () => Object.keys(state.queue).length,
    () => 0,
  );
}

let lastTs = 0;
const nextTs = () => (lastTs = Math.max(Date.now(), lastTs + 1));

/* ================================================================== */
/* 通用寫入（每筆異動都會進同步佇列）                                  */
/* ================================================================== */
interface Change {
  put?: { [T in TableName]?: RowMap[T][] };
  del?: { [T in TableName]?: string[] };
}

export function commit(c: Change) {
  const s: PersistState = {
    ...state,
    events: { ...state.events },
    heats: { ...state.heats },
    lanes: { ...state.lanes },
    students: { ...state.students },
    queue: { ...state.queue },
  };
  for (const t of TABLE_NAMES) {
    for (const row of (c.put?.[t] ?? []) as RowMap[typeof t][]) {
      const r = { ...row, updated_at: nextTs() };
      (s[t] as Record<string, unknown>)[r.id] = r;
      s.queue[`${t}:${r.id}`] = { table: t, id: r.id, op: 'upsert', ts: r.updated_at };
    }
    for (const id of c.del?.[t] ?? []) {
      delete (s[t] as Record<string, unknown>)[id];
      s.queue[`${t}:${id}`] = { table: t, id, op: 'delete', ts: nextTs() };
    }
  }
  setState(s);
}

/** 同步引擎確認某些佇列項目已送達（若期間又有新異動，ts 不同，會保留） */
export function ackQueue(ops: SyncOp[]) {
  const q = { ...state.queue };
  let changed = false;
  for (const op of ops) {
    const k = `${op.table}:${op.id}`;
    if (q[k] && q[k].ts === op.ts) {
      delete q[k];
      changed = true;
    }
  }
  if (changed) setState({ ...state, queue: q });
}

/** 把遠端資料併入本機（不進佇列）。本機有待送異動的 id 一律保留本機。 */
export function applyRemote(
  t: TableName,
  rows: { id: string; updated_at: number }[],
  deletedIds: string[] = [],
) {
  let changed = false;
  const tbl = { ...(state[t] as Record<string, { updated_at: number }>) };
  for (const r of rows) {
    if (state.queue[`${t}:${r.id}`]) continue;
    const cur = tbl[r.id];
    if (!cur || Number(r.updated_at) > cur.updated_at) {
      tbl[r.id] = { ...r, updated_at: Number(r.updated_at) };
      changed = true;
    }
  }
  const s = { ...state, [t]: tbl } as PersistState;
  const cascade = (heatIds: string[]) => {
    for (const lid of Object.keys(s.lanes)) {
      if (heatIds.includes(s.lanes[lid].heat_id)) {
        if (s.lanes === state.lanes) s.lanes = { ...state.lanes };
        delete s.lanes[lid];
      }
    }
  };
  for (const id of deletedIds) {
    if (state.queue[`${t}:${id}`]?.op === 'upsert') continue;
    if (id in tbl) {
      delete tbl[id];
      changed = true;
      if (t === 'heats') cascade([id]);
      if (t === 'events') {
        s.heats = { ...state.heats };
        const hs = Object.values(state.heats).filter((h) => h.event_id === id).map((h) => h.id);
        hs.forEach((h) => delete s.heats[h]);
        cascade(hs);
      }
    }
  }
  if (changed) setState(s);
}

/** 初次連線時：把「雲端沒有或本機較新」的列補進佇列（僅裁判端呼叫） */
export function enqueueMissing(remote: { [T in TableName]: { id: string; updated_at: number }[] }) {
  const q = { ...state.queue };
  let n = 0;
  for (const t of TABLE_NAMES) {
    const rmap = new Map(remote[t].map((r) => [r.id, Number(r.updated_at)]));
    for (const row of Object.values(state[t]) as { id: string; updated_at: number }[]) {
      const k = `${t}:${row.id}`;
      if (q[k]) continue;
      const ru = rmap.get(row.id);
      if (ru === undefined || row.updated_at > ru) {
        q[k] = { table: t, id: row.id, op: 'upsert', ts: row.updated_at };
        n++;
      }
    }
  }
  if (n) setState({ ...state, queue: q });
}

/** 「以雲端為準」：整批取代本機並清空佇列 */
export function overwriteLocal(rows: { [T in TableName]?: unknown[] }) {
  const s = empty();
  s.students = { ...state.students }; // 雲端沒有名冊表時，保留本機名冊
  for (const t of TABLE_NAMES) {
    if (!rows[t]) continue;
    if (t === 'students') s.students = {};
    for (const r of rows[t] as { id: string; updated_at: number }[]) {
      (s[t] as Record<string, unknown>)[r.id] = { ...r, updated_at: Number(r.updated_at) };
    }
  }
  setState(s);
}

/** 「以本機為準」：把全部本機資料標記為待上傳 */
export function enqueueAll() {
  const q: PersistState['queue'] = {};
  for (const t of TABLE_NAMES) {
    for (const row of Object.values(state[t]) as { id: string; updated_at: number }[]) {
      q[`${t}:${row.id}`] = { table: t, id: row.id, op: 'upsert', ts: nextTs() };
    }
  }
  setState({ ...state, queue: q });
}

/** 整批取代（匯入備份、載入範例時選「取代」）；差異會正確送出 delete */
export function replaceAll(data: { events: EventRow[]; heats: HeatRow[]; lanes: LaneRow[]; students?: StudentRow[] }) {
  const del: Change['del'] = {};
  // students 未提供（舊版備份、清除賽程）時不動名冊
  for (const t of TABLE_NAMES) {
    const list = data[t] as { id: string }[] | undefined;
    if (!list) continue;
    const keep = new Set(list.map((r) => r.id));
    del[t] = Object.keys(state[t]).filter((id) => !keep.has(id));
  }
  // 先刪除（保留 delete 佇列），再寫入
  commit({ del });
  commit({
    put: {
      events: data.events.map(sanitizeEvent),
      heats: data.heats.map(sanitizeHeat),
      lanes: data.lanes.map(sanitizeLane),
      ...(data.students ? { students: data.students.map(sanitizeStudent) } : {}),
    },
  });
}

/** 清除全部賽程與成績（不動學生名冊） */
export function clearAll() {
  replaceAll({ events: [], heats: [], lanes: [] });
}

/* 備份檔匯入時補預設值，容忍舊版格式 */
const sanitizeEvent = (e: EventRow): EventRow => ({
  ...e,
  gender_type: e.gender_type ?? 'mixed',
  race_format: e.race_format ?? 'direct_final',
  qualify_count: e.qualify_count ?? 5,
  lane_count: e.lane_count ?? 8,
  award_count: e.award_count ?? 3,
  sort_order: e.sort_order ?? 0,
});
const sanitizeStudent = (r: StudentRow): StudentRow => ({
  ...r,
  grade: Number(r.grade) || 1,
  class_name: r.class_name ?? '',
  gender: r.gender === 'female' ? 'female' : 'male',
  name: r.name ?? '',
  is_archived: !!r.is_archived,
});
const sanitizeHeat = (h: HeatRow): HeatRow => ({ ...h, stage: h.stage ?? 'final', sort_order: h.sort_order ?? 0 });
const sanitizeLane = (l: LaneRow): LaneRow => ({
  ...l,
  class_name: l.class_name ?? '',
  student_name: l.student_name ?? '',
  time_ms: l.time_ms ?? null,
  status: l.status ?? 'normal',
  note: l.note ?? '',
});

/* ================================================================== */
/* 領域操作                                                            */
/* ================================================================== */
const now = () => Date.now();

function blankLane(heatId: string, no: number): LaneRow {
  return {
    id: laneId(heatId, no),
    heat_id: heatId,
    lane_no: no,
    class_name: '',
    student_name: '',
    time_ms: null,
    status: 'normal',
    note: '',
    updated_at: now(),
  };
}

export function createEvent(p: {
  name: string;
  gender_type: GenderType;
  race_format: RaceFormat;
  qualify_count?: number;
  lane_count?: number;
}): string {
  const id = uid();
  const sort = Object.values(state.events).reduce((m, e) => Math.max(m, e.sort_order), -1) + 1;
  const ev: EventRow = {
    id,
    name: p.name.trim(),
    gender_type: p.gender_type,
    race_format: p.race_format,
    qualify_count: p.qualify_count ?? 5,
    lane_count: p.lane_count ?? 8,
    award_count: 3,
    sort_order: sort,
    updated_at: now(),
  };
  commit({ put: { events: [ev] } });
  addHeat(id);
  return id;
}

export function updateEvent(id: string, patch: Partial<EventRow>) {
  const cur = state.events[id];
  if (!cur) return;
  const next = { ...cur, ...patch };
  const puts: Change['put'] = { events: [next] };
  // 道數變大 → 為所有組補空跑道
  if (patch.lane_count && patch.lane_count > cur.lane_count) {
    const lanes: LaneRow[] = [];
    for (const h of getIndex(state).heatsByEvent[id] ?? []) {
      for (let n = 1; n <= patch.lane_count; n++) {
        if (!state.lanes[laneId(h.id, n)]) lanes.push(blankLane(h.id, n));
      }
    }
    puts.lanes = lanes;
  }
  commit({ put: puts });
}

export function deleteEvent(id: string) {
  const idx = getIndex(state);
  const heats = idx.heatsByEvent[id] ?? [];
  commit({
    del: {
      lanes: heats.flatMap((h) => (idx.lanesByHeat[h.id] ?? []).map((l) => l.id)),
      heats: heats.map((h) => h.id),
      events: [id],
    },
  });
}

export const HEAT_NAMES = ['第一組', '第二組', '第三組', '第四組', '第五組', '第六組', '第七組', '第八組', '第九組', '第十組'];
export const heatNameAt = (i: number) => HEAT_NAMES[i] ?? `第${i + 1}組`;

export function addHeat(eventId: string, name?: string, stage: 'prelim' | 'final' = 'final'): string | null {
  const ev = state.events[eventId];
  if (!ev) return null;
  const idx = getIndex(state);
  const heats = idx.heatsByEvent[eventId] ?? [];
  const st = ev.race_format === 'prelim_to_final' ? 'prelim' : stage;
  const same = heats.filter((h) => h.stage === st);
  const id = uid();
  const heat: HeatRow = {
    id,
    event_id: eventId,
    name: name ?? heatNameAt(same.length),
    stage: st,
    sort_order: st === 'final' && ev.race_format === 'prelim_to_final' ? 1000 : same.length,
    updated_at: now(),
  };
  const lanes = Array.from({ length: ev.lane_count }, (_, i) => blankLane(id, i + 1));
  commit({ put: { heats: [heat], lanes } });
  return id;
}

export function renameHeat(id: string, name: string) {
  const h = state.heats[id];
  if (h) commit({ put: { heats: [{ ...h, name }] } });
}

export function deleteHeat(id: string) {
  const lanes = (getIndex(state).lanesByHeat[id] ?? []).map((l) => l.id);
  commit({ del: { lanes, heats: [id] } });
}

export function editLane(id: string, patch: Partial<LaneRow>) {
  const l = state.lanes[id];
  if (!l) return;
  commit({ put: { lanes: [{ ...l, ...patch }] } });
}

/** 計時點擊：鎖定該道秒數 */
export function recordTime(id: string, ms: number) {
  editLane(id, { time_ms: ms });
}
export function clearTime(id: string) {
  editLane(id, { time_ms: null });
}

export function setLaneStatus(id: string, status: LaneStatus) {
  editLane(id, status === 'normal' ? { status } : { status, time_ms: null });
}

/**
 * 只交換兩跑道的「班級／姓名／備註」，秒數與名次留在原跑道。
 * 兩道都還沒有秒數時，棄賽／退賽標記（DNS/DNF）屬於「人」，會跟著人一起換，
 * 避免請假的人換走後，原跑道卻還鎖著。
 */
export function swapPeople(aId: string, bId: string) {
  const a = state.lanes[aId];
  const b = state.lanes[bId];
  if (!a || !b || a.id === b.id) return;
  const moveStatus = a.time_ms == null && b.time_ms == null;
  commit({
    put: {
      lanes: [
        { ...a, class_name: b.class_name, student_name: b.student_name, note: b.note, ...(moveStatus ? { status: b.status } : {}) },
        { ...b, class_name: a.class_name, student_name: a.student_name, note: a.note, ...(moveStatus ? { status: a.status } : {}) },
      ],
    },
  });
}

/** 決賽遞補：以預賽下一順位取代棄賽者，狀態恢復正常；原棄賽者記在備註留存 */
export function substituteLane(laneId: string, cls: string, name: string, note: string) {
  editLane(laneId, { class_name: cls, student_name: name, status: 'normal', time_ms: null, note });
}

/** 清除一組所有秒數（保留名單與 DNS/DNF 標記） */
export function resetHeatTimes(heatId: string) {
  const lanes = (getIndex(state).lanesByHeat[heatId] ?? [])
    .filter((l) => l.time_ms != null)
    .map((l) => ({ ...l, time_ms: null }));
  if (lanes.length) commit({ put: { lanes } });
}

/** 在名單頁把某跑道與相鄰跑道對調人員（直接決賽自排） */
export function movePerson(heatId: string, laneNo: number, dir: -1 | 1) {
  swapPeople(laneId(heatId, laneNo), laneId(heatId, laneNo + dir));
}

/* ---------------- 預賽 → 決賽 ---------------- */
/**
 * 產生（或重新產生）決賽組。chosen 需已依預賽名次排序；
 * 第 N 名 → 第 N 道（嚴格順序，不使用中間道次規則）。
 */
export function generateFinal(eventId: string, chosen: Ranked[]): string | null {
  const ev = state.events[eventId];
  if (!ev || chosen.length === 0) return null;
  const idx = getIndex(state);
  const old = (idx.heatsByEvent[eventId] ?? []).filter((h) => h.stage === 'final');
  const assign = laneAssignment(chosen, ev.lane_count);
  const hid = uid();
  const heat: HeatRow = {
    id: hid,
    event_id: eventId,
    name: '決賽',
    stage: 'final',
    sort_order: 1000,
    updated_at: now(),
  };
  const lanes: LaneRow[] = assign.map((a) => ({
    ...blankLane(hid, a.lane_no),
    class_name: a.class_name,
    student_name: a.student_name,
    note: a.note,
  }));
  const evPatch = assign.length > ev.lane_count ? [{ ...ev, lane_count: assign.length }] : [];
  commit({
    del: {
      lanes: old.flatMap((h) => (idx.lanesByHeat[h.id] ?? []).map((l) => l.id)),
      heats: old.map((h) => h.id),
    },
    put: { events: evPatch, heats: [heat], lanes },
  });
  return hid;
}

/* ---------------- 批次匯入 ---------------- */
export function importRows(rows: ImportRow[], mode: 'append' | 'replace') {
  if (mode === 'replace') clearAll();
  const cur = getIndex(state);
  const events: EventRow[] = [];
  const heats: HeatRow[] = [];
  const lanes: LaneRow[] = [];

  const evKey = (n: string, g: string) => `${n}|${g}`;
  const evMap = new Map<string, EventRow>();
  for (const e of cur.events) evMap.set(evKey(e.name, e.gender_type), { ...e });
  const heatMap = new Map<string, HeatRow>();
  for (const e of cur.events)
    for (const h of cur.heatsByEvent[e.id] ?? []) heatMap.set(`${e.id}|${h.stage}|${h.name}`, h);
  const laneMap = new Map<string, LaneRow>(Object.entries(state.lanes).map(([k, v]) => [k, { ...v }]));
  let sort = cur.events.reduce((m, e) => Math.max(m, e.sort_order), -1) + 1;
  const touchedEvents = new Set<string>();
  const heatCount = new Map<string, number>();

  for (const r of rows) {
    const k = evKey(r.event, r.gender);
    let ev = evMap.get(k);
    if (!ev) {
      ev = {
        id: uid(), name: r.event, gender_type: r.gender, race_format: r.format,
        qualify_count: 5, lane_count: 1, award_count: 3, sort_order: sort++, updated_at: now(),
      };
      evMap.set(k, ev);
    }
    touchedEvents.add(ev.id);
    const stage = ev.race_format === 'prelim_to_final' && r.heat !== '決賽' ? 'prelim' : 'final';
    const hk = `${ev.id}|${stage}|${r.heat}`;
    let heat = heatMap.get(hk);
    if (!heat) {
      const n = heatCount.get(ev.id) ?? (cur.heatsByEvent[ev.id]?.length ?? 0);
      heatCount.set(ev.id, n + 1);
      heat = {
        id: uid(), event_id: ev.id, name: r.heat, stage,
        sort_order: stage === 'final' && ev.race_format === 'prelim_to_final' ? 1000 : n,
        updated_at: now(),
      };
      heatMap.set(hk, heat);
      heats.push(heat);
    }
    ev.lane_count = Math.max(ev.lane_count, r.lane, ev.race_format === 'prelim_to_final' ? ev.qualify_count : 0);
    const lid = laneId(heat.id, r.lane);
    const base = laneMap.get(lid) ?? blankLane(heat.id, r.lane);
    laneMap.set(lid, { ...base, class_name: r.cls, student_name: r.name });
  }

  // 為所有受影響的組補齊空跑道，並收集變更列
  for (const ev of evMap.values()) {
    if (!touchedEvents.has(ev.id)) continue;
    events.push(ev);
    for (const h of heatMap.values()) {
      if (h.event_id !== ev.id) continue;
      for (let n = 1; n <= ev.lane_count; n++) {
        const lid = laneId(h.id, n);
        if (!laneMap.has(lid)) laneMap.set(lid, blankLane(h.id, n));
      }
    }
  }
  const changedHeatIds = new Set([...heatMap.values()].filter((h) => touchedEvents.has(h.event_id)).map((h) => h.id));
  for (const l of laneMap.values()) if (changedHeatIds.has(l.heat_id)) lanes.push(l);
  commit({ put: { events, heats, lanes } });
}

/* ================================================================== */
/* 學生名冊                                                            */
/* ================================================================== */
export function addStudent(p: ParsedStudent): string {
  const id = uid();
  commit({ put: { students: [{ id, grade: p.grade, class_name: p.class_name.trim(), gender: p.gender, name: p.name.trim(), is_archived: false, updated_at: now() }] } });
  return id;
}

export function updateStudent(id: string, patch: Partial<Omit<StudentRow, 'id' | 'updated_at'>>) {
  const cur = state.students[id];
  if (cur) commit({ put: { students: [{ ...cur, ...patch }] } });
}

export function deleteStudents(ids: string[]) {
  if (ids.length) commit({ del: { students: ids } });
}

const stuKey = (g: number, c: string, n: string) => `${g}|${c}|${n}`;

/** 匯入名冊：append＝同年級／班級／姓名視為同一人（更新性別），其餘新增；replace＝先清空 */
export function importStudents(list: ParsedStudent[], mode: 'append' | 'replace'): { added: number; updated: number } {
  // 覆蓋模式只清除「在學」名單，已畢業封存的紀錄保留
  if (mode === 'replace') deleteStudents(Object.values(state.students).filter((s) => !s.is_archived).map((s) => s.id));
  const byKey = new Map(
    Object.values(state.students)
      .filter((s) => !s.is_archived)
      .map((s) => [stuKey(s.grade, s.class_name, s.name), s]),
  );
  if (mode === 'replace') byKey.clear();
  const put: StudentRow[] = [];
  let added = 0;
  let updated = 0;
  for (const p of list) {
    const k = stuKey(p.grade, p.class_name, p.name);
    const cur = byKey.get(k);
    if (cur) {
      if (cur.gender !== p.gender) {
        const next = { ...cur, gender: p.gender };
        byKey.set(k, next);
        put.push(next);
        updated++;
      }
      continue;
    }
    const row: StudentRow = { id: uid(), grade: p.grade, class_name: p.class_name, gender: p.gender, name: p.name, is_archived: false, updated_at: now() };
    byKey.set(k, row);
    put.push(row);
    added++;
  }
  if (put.length) commit({ put: { students: put } });
  return { added, updated };
}

/* ================================================================== */
/* 橫向跑道表匯入 / 從名冊排道                                         */
/* ================================================================== */
/**
 * 寫入橫向跑道表解析結果。
 * 空跑道不建立選手（lane 只是空白列、計時頁不會變成可按的卡片），跑道編號與表頭一致。
 * 同名＋同性別的項目已存在時：只在 plan 被勾選時覆蓋（刪除該項目既有組別與成績後重建）。
 */
export function importGrid(plans: PlanEvent[], mode: 'append' | 'replace') {
  if (mode === 'replace') clearAll();
  const idx = getIndex(state);
  const events: EventRow[] = [];
  const heats: HeatRow[] = [];
  const lanes: LaneRow[] = [];
  const delHeats: string[] = [];
  const delLanes: string[] = [];
  let sort = idx.events.reduce((m, e) => Math.max(m, e.sort_order), -1) + 1;

  for (const p of plans) {
    const exist = idx.events.find((e) => e.name === p.name && e.gender_type === p.gender);
    const qualify = exist?.qualify_count ?? 5;
    const laneCount = Math.max(p.laneCount, p.format === 'prelim_to_final' ? qualify : 1);
    let ev: EventRow;
    if (exist) {
      ev = { ...exist, race_format: p.format, lane_count: laneCount };
      for (const h of idx.heatsByEvent[exist.id] ?? []) {
        delHeats.push(h.id);
        for (const l of idx.lanesByHeat[h.id] ?? []) delLanes.push(l.id);
      }
    } else {
      ev = {
        id: uid(), name: p.name, gender_type: p.gender, race_format: p.format,
        qualify_count: qualify, lane_count: laneCount, award_count: 3, sort_order: sort++, updated_at: now(),
      };
    }
    events.push(ev);
    const stage = p.format === 'prelim_to_final' ? 'prelim' : 'final';
    p.heats.forEach((ph, i) => {
      const hid = uid();
      heats.push({ id: hid, event_id: ev.id, name: heatNameAt(i), stage, sort_order: i, updated_at: now() });
      for (let n = 1; n <= ev.lane_count; n++) {
        const person = ph.people.find((x) => x.lane === n);
        lanes.push({ ...blankLane(hid, n), class_name: person?.cls ?? '', student_name: person?.name ?? '' });
      }
    });
  }
  commit({ del: { lanes: delLanes, heats: delHeats }, put: { events, heats, lanes } });
}

/**
 * 從名冊分組排道：groups 每個陣列＝一組，依序填入第 1、2、3… 道。
 * replace＝先刪除該項目目前階段（預賽或直接決賽）的全部組別；否則接在現有組別後面。
 */
export function assignHeatsFromGroups(
  eventId: string,
  groups: { class_name: string; student_name: string }[][],
  replace: boolean,
): string | null {
  const ev = state.events[eventId];
  if (!ev || groups.length === 0) return null;
  const idx = getIndex(state);
  const stage = ev.race_format === 'prelim_to_final' ? 'prelim' : 'final';
  const old = (idx.heatsByEvent[eventId] ?? []).filter((h) => h.stage === stage);
  const keep = replace ? [] : old;
  const delHeats = replace ? old : [];
  const need = Math.max(ev.lane_count, ...groups.map((g) => g.length));
  const evNext: EventRow = { ...ev, lane_count: need };
  const heats: HeatRow[] = [];
  const lanes: LaneRow[] = [];
  groups.forEach((g, i) => {
    const hid = uid();
    heats.push({ id: hid, event_id: eventId, name: heatNameAt(keep.length + i), stage, sort_order: keep.length + i, updated_at: now() });
    for (let n = 1; n <= need; n++) {
      const p = g[n - 1];
      lanes.push({ ...blankLane(hid, n), class_name: p?.class_name ?? '', student_name: p?.student_name ?? '' });
    }
  });
  // 道數變大時，既有組別也補空跑道
  if (need > ev.lane_count) {
    for (const h of keep) for (let n = ev.lane_count + 1; n <= need; n++) lanes.push(blankLane(h.id, n));
  }
  commit({
    del: {
      lanes: delHeats.flatMap((h) => (idx.lanesByHeat[h.id] ?? []).map((l) => l.id)),
      heats: delHeats.map((h) => h.id),
    },
    put: { events: [evNext], heats, lanes },
  });
  return heats[0]?.id ?? null;
}

/* ================================================================== */
/* 跨學年                                                              */
/* ================================================================== */
export type ClassMode = 'keep' | 'shift' | 'clear';

const isCode3 = (c: string) => /^\d{3,}$/.test(c.trim());

/** 升級預覽統計（不寫入） */
export function promotePreview(mode: ClassMode) {
  const act = Object.values(state.students).filter((s) => !s.is_archived);
  const graduating = act.filter((s) => s.grade === 6);
  const moving = act.filter((s) => s.grade >= 1 && s.grade <= 5);
  const codes = moving.filter((s) => isCode3(s.class_name)).length;
  return { graduating: graduating.length, moving: moving.length, codes, mode };
}

const SNAP_KEY = `${LS_PREFIX}students_snapshot`;
export interface StudentSnapshot {
  at: number;
  label: string;
  students: StudentRow[];
}
export function loadSnapshot(): StudentSnapshot | null {
  try {
    return JSON.parse(localStorage.getItem(SNAP_KEY) ?? 'null');
  } catch {
    return null;
  }
}
function saveSnapshot(label: string) {
  try {
    const snap: StudentSnapshot = { at: Date.now(), label, students: Object.values(state.students) };
    localStorage.setItem(SNAP_KEY, JSON.stringify(snap));
  } catch {
    /* 容量不足時略過；使用者仍可用下載的 JSON 備份 */
  }
}

/** 名冊整份換成指定內容（升級復原、名冊備份匯入） */
export function replaceStudents(list: StudentRow[]) {
  const keep = new Set(list.map((s) => s.id));
  commit({
    del: { students: Object.keys(state.students).filter((id) => !keep.has(id)) },
    put: { students: list.map((s) => sanitizeStudent({ ...s, updated_at: now() })) },
  });
}

/** 一鍵全校升級：6 年級封存為畢業、1～5 年級 +1；先自動存一份快照供復原 */
export function promoteStudents(classMode: ClassMode): { graduated: number; promoted: number } {
  saveSnapshot('升級前');
  const put: StudentRow[] = [];
  let graduated = 0;
  let promoted = 0;
  for (const s of Object.values(state.students)) {
    if (s.is_archived) continue;
    if (s.grade === 6) {
      put.push({ ...s, is_archived: true, updated_at: now() });
      graduated++;
    } else if (s.grade >= 1 && s.grade <= 5) {
      let cls = s.class_name;
      if (classMode === 'clear') cls = '';
      else if (classMode === 'shift' && isCode3(cls)) cls = String(parseInt(cls, 10) + 100);
      put.push({ ...s, grade: s.grade + 1, class_name: cls, updated_at: now() });
      promoted++;
    }
  }
  if (put.length) commit({ put: { students: put } });
  return { graduated, promoted };
}

export function restoreSnapshot(): boolean {
  const snap = loadSnapshot();
  if (!snap) return false;
  replaceStudents(snap.students);
  try {
    localStorage.removeItem(SNAP_KEY);
  } catch {
    /* ignore */
  }
  return true;
}

/* ================================================================== */
/* 預演歸零                                                            */
/* ================================================================== */
/**
 * 計算預演歸零的影響範圍（不寫入）。
 * - 刪除：賽制為「預賽＋決賽」之項目底下、stage=final 的決賽組（直接決賽的組別絕不動）
 * - 歸零：保留組別中，每一道的秒數／DNS・DNF／備註
 * - 保留：項目設定、預賽與直接決賽名單、學生名冊
 */
export function rehearsalPlan() {
  const idx = getIndex(state);
  const finalHeats = Object.values(state.heats).filter((h) => h.stage === 'final' && idx.eventsById[h.event_id]?.race_format === 'prelim_to_final');
  const finalIds = new Set(finalHeats.map((h) => h.id));
  const keepHeats = Object.values(state.heats).filter((h) => !finalIds.has(h.id));
  const keepLanes = keepHeats.flatMap((h) => idx.lanesByHeat[h.id] ?? []);
  const dirty = keepLanes.filter((l) => l.time_ms != null || l.status !== 'normal' || (l.note ?? '') !== '');
  return {
    finalHeats,
    finalLanes: finalHeats.flatMap((h) => idx.lanesByHeat[h.id] ?? []),
    keepHeats,
    keepLanes,
    dirty,
    timed: keepLanes.filter((l) => l.time_ms != null).length,
    marked: keepLanes.filter((l) => l.status !== 'normal').length,
    events: idx.events.length,
    students: Object.keys(state.students).length,
  };
}

/** 執行預演歸零：一次 commit，所有被動到的列 updated_at 都是最新（同步以較新者為準） */
export function rehearsalReset() {
  const p = rehearsalPlan();
  commit({
    del: { lanes: p.finalLanes.map((l) => l.id), heats: p.finalHeats.map((h) => h.id) },
    put: {
      heats: p.keepHeats,
      lanes: p.dirty.map((l) => ({ ...l, time_ms: null, status: 'normal' as const, note: '' })),
    },
  });
  return p;
}
