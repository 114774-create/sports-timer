import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { REALTIME_CHANNEL, TABLE_NAMES, TABLES, type TableName } from '../lib/types';
import {
  ackQueue,
  applyRemote,
  enqueueAll,
  enqueueMissing,
  getState,
  overwriteLocal,
  subscribe as subscribeLocal,
} from './store';

/**
 * 離線優先同步引擎
 *  - 寫入一律先落地 localStorage 並進 Sync Queue（見 store.commit）
 *  - 裁判端：佇列有東西且有網路 → 批次 upsert / delete 到 Supabase，成功才從佇列移除
 *  - 全端：訂閱 Realtime（postgres_changes）即時套用別台的異動；重連、回到前景、每 30 秒補拉一次
 *  - 衝突：以 updated_at（毫秒）後寫者勝；本機尚有待送異動的 id 不會被遠端覆蓋
 */

export type Role = 'judge' | 'mc';
export type SyncState = 'local' | 'synced' | 'syncing' | 'offline';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  lastSync: number | null;
  message: string;
}

let status: SyncStatus = {
  state: supabase ? 'syncing' : 'local',
  pending: 0,
  lastSync: null,
  message: '',
};
const statusListeners = new Set<() => void>();

let role: Role = 'judge';
let started = false;
let flushing = false;
let lastError: string | null = null;
let rtConnected = false;
let firstPullDone = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let lastSync: number | null = null;

function recompute() {
  const pending = role === 'judge' ? Object.keys(getState().queue).length : 0;
  let state: SyncState;
  if (!supabase) state = 'local';
  else if (typeof navigator !== 'undefined' && navigator.onLine === false) state = 'offline';
  else if (lastError) state = 'offline';
  else if (flushing || pending > 0 || !rtConnected || !firstPullDone) state = 'syncing';
  else state = 'synced';
  const next: SyncStatus = { state, pending, lastSync, message: lastError ?? '' };
  if (
    next.state !== status.state ||
    next.pending !== status.pending ||
    next.lastSync !== status.lastSync ||
    next.message !== status.message
  ) {
    status = next;
    statusListeners.forEach((l) => l());
  }
}

const isNetworkError = (msg: string) => /fetch|network|load failed|timeout|abort/i.test(msg);

/* ---------------- 上傳 ---------------- */
async function flush() {
  if (!supabase || role !== 'judge' || flushing) return;
  const q = Object.values(getState().queue);
  if (q.length === 0) {
    recompute();
    return;
  }
  if (navigator.onLine === false) {
    recompute();
    return;
  }
  flushing = true;
  recompute();
  try {
    const s = getState();
    // upsert：父 → 子，避免外鍵失敗
    for (const t of TABLE_NAMES) {
      const rows = q
        .filter((o) => o.table === t && o.op === 'upsert')
        .map((o) => (s[t] as Record<string, unknown>)[o.id])
        .filter(Boolean);
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await supabase.from(TABLES[t]).upsert(rows.slice(i, i + 200));
        if (error) throw error;
      }
    }
    // delete：子 → 父
    for (const t of [...TABLE_NAMES].reverse()) {
      const ids = q.filter((o) => o.table === t && o.op === 'delete').map((o) => o.id);
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await supabase.from(TABLES[t]).delete().in('id', ids.slice(i, i + 100));
        if (error) throw error;
      }
    }
    ackQueue(q);
    lastSync = Date.now();
    lastError = null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
    lastError = isNetworkError(msg) ? '網路中斷' : `同步錯誤：${msg}`;
    scheduleRetry(isNetworkError(msg) ? 4000 : 15000);
  } finally {
    flushing = false;
    recompute();
  }
  // 傳送期間若又有新異動，繼續送
  if (!lastError && Object.keys(getState().queue).length > 0) scheduleFlush(100);
}

function scheduleFlush(delay = 250) {
  if (!supabase) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, delay);
}

function scheduleRetry(delay: number) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    lastError = null; // 重試前先清除，成功與否由 flush/pull 重新判定
    recompute();
    void pullAll().then(() => flush());
  }, delay);
}

/* ---------------- 下載 ---------------- */
async function fetchAll(t: TableName) {
  const out: { id: string; updated_at: number }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!
      .from(TABLES[t])
      .select('*')
      .order('id')
      .range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as { id: string; updated_at: number }[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function fetchEverything() {
  const [events, heats, lanes] = await Promise.all(TABLE_NAMES.map(fetchAll));
  return { events, heats, lanes };
}

async function pullAll() {
  if (!supabase) return;
  try {
    const remote = await fetchEverything();
    for (const t of TABLE_NAMES) applyRemote(t, remote[t]);
    if (!firstPullDone) {
      // 第一次連線：本機有而雲端沒有（或較新）的資料補送上去（僅裁判端）
      if (role === 'judge') enqueueMissing(remote);
      firstPullDone = true;
    }
    lastError = null;
    lastSync = Date.now();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
    lastError = isNetworkError(msg) ? '網路中斷' : `讀取錯誤：${msg}`;
    scheduleRetry(isNetworkError(msg) ? 4000 : 15000);
  }
  recompute();
  scheduleFlush(50);
}

/* ---------------- 啟動 / 公開 API ---------------- */
export function startSync() {
  if (started || !supabase) return;
  started = true;

  subscribeLocal(() => {
    recompute();
    if (role === 'judge') scheduleFlush();
  });

  window.addEventListener('online', () => {
    lastError = null;
    recompute();
    void pullAll();
  });
  window.addEventListener('offline', recompute);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pullAll();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void pullAll();
  }, 30000);

  const ch = supabase.channel(REALTIME_CHANNEL);
  for (const t of TABLE_NAMES) {
    ch.on('postgres_changes', { event: '*', schema: 'public', table: TABLES[t] }, (p) => {
      if (p.eventType === 'DELETE') {
        const id = (p.old as { id?: string })?.id;
        if (id) applyRemote(t, [], [id]);
      } else {
        applyRemote(t, [p.new as { id: string; updated_at: number }]);
      }
    });
  }
  ch.subscribe((s) => {
    const was = rtConnected;
    rtConnected = s === 'SUBSCRIBED';
    if (rtConnected && !was) void pullAll(); // 重連後補抓斷線期間漏掉的異動
    recompute();
  });

  void pullAll();
}

export function setSyncRole(r: Role) {
  role = r;
  recompute();
  if (r === 'judge') scheduleFlush(50);
}

export function syncNow() {
  lastError = null;
  recompute();
  void pullAll().then(() => flush());
}

/** 以雲端為準：覆蓋本機（用在別台已刪除資料、本機殘留舊資料時） */
export async function pullOverwrite(): Promise<void> {
  if (!supabase) throw new Error('未設定 Supabase');
  const remote = await fetchEverything();
  overwriteLocal(remote);
  lastSync = Date.now();
  recompute();
}

/** 以本機為準：清空雲端後把本機全部上傳 */
export async function pushOverwrite(): Promise<void> {
  if (!supabase) throw new Error('未設定 Supabase');
  for (const t of [...TABLE_NAMES].reverse()) {
    const { error } = await supabase.from(TABLES[t]).delete().neq('id', '');
    if (error) throw error;
  }
  enqueueAll();
  await flush();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => status,
    () => status,
  );
}
