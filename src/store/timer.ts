import { useSyncExternalStore } from 'react';
import { LS_PREFIX } from '../lib/types';

/**
 * 計時核心。
 * 以 performance.now()（單調遞增、不受系統時鐘調整影響）計算經過時間；
 * 同時記錄 Date.now() 作為「頁面被系統暫停 / 重新整理」時的備援：
 * 兩者差距超過 1.5 秒時（代表 performance.now() 在休眠期間停走），改用 Date.now() 差值。
 */
interface Run {
  heatId: string;
  startEpoch: number;
  startPerf: number;
}

const KEY = `${LS_PREFIX}run`;
let run: Run | null = null;
const ls = new Set<() => void>();

try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    const p = JSON.parse(raw) as { heatId: string; startEpoch: number };
    // 重新整理後還原：把 perf 起點換算回來
    run = { ...p, startPerf: performance.now() - (Date.now() - p.startEpoch) };
  }
} catch {
  /* ignore */
}

function emit() {
  try {
    if (run) localStorage.setItem(KEY, JSON.stringify({ heatId: run.heatId, startEpoch: run.startEpoch }));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  ls.forEach((l) => l());
}

export function startTimer(heatId: string) {
  run = { heatId, startEpoch: Date.now(), startPerf: performance.now() };
  emit();
}
export function stopTimer() {
  run = null;
  emit();
}
export const getRun = () => run;

export function elapsedMs(): number {
  if (!run) return 0;
  const p = performance.now() - run.startPerf;
  const d = Date.now() - run.startEpoch;
  return Math.abs(d - p) > 1500 ? d : p;
}

export function useRun(): Run | null {
  return useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => run,
    () => null,
  );
}

/* 預演歸零時通知計時頁清掉「復原紀錄」 */
let undoEpoch = 0;
const undoLs = new Set<() => void>();
export function bumpUndoEpoch() {
  undoEpoch++;
  undoLs.forEach((l) => l());
}
export function useUndoEpoch(): number {
  return useSyncExternalStore(
    (l) => {
      undoLs.add(l);
      return () => undoLs.delete(l);
    },
    () => undoEpoch,
    () => 0,
  );
}
