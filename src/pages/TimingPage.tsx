import { useEffect, useMemo, useRef, useState } from 'react';
import { LS_PREFIX, type EventRow, type GenderType, type HeatRow, type LaneRow } from '../lib/types';
import { fullEventName, getIndex, hasPerson, heatDone, heatRanks, isActive, qualifyInfo } from '../lib/logic';
import { clearTime, generateFinal, recordTime, resetHeatTimes, setLaneStatus, swapPeople, useDB } from '../store/store';
import { startTimer, stopTimer, useRun, useUndoEpoch } from '../store/timer';
import { useWakeLock } from '../hooks/useWakeLock';
import { ArrowDownUp, ArrowRight, Flag, LayoutGrid, Lightbulb, Lock, Play, RotateCcw, Rows3, Settings2, Square, Undo2, Check, X } from 'lucide-react';
import { Chip, Modal, vibrate } from '../components/ui';
import { setHeaderInfo } from '../components/headerStore';
import { LaneCard, type EditMode, type LaneLayout } from '../components/LaneCard';
import { LaneActionSheet } from '../components/LaneActionSheet';
import { markLane } from '../components/substituteStore';
import { LaneEditDialog } from '../components/LaneEditDialog';
import { FinalDialog } from '../components/FinalDialog';
import { TimerDisplay } from '../components/TimerDisplay';
import { toast } from '../components/toastStore';

const SEL_KEY = `${LS_PREFIX}sel`;
function loadSel(): { eventId?: string; heatId?: string } {
  try {
    return JSON.parse(localStorage.getItem(SEL_KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** 本機偏好（只存 localStorage，不同步 Supabase，每台平板各自設定） */
const DIR_KEY = `${LS_PREFIX}lane_dir`;
const LAYOUT_KEY = `${LS_PREFIX}lane_layout`;
function loadPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
function savePref(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* ignore */
  }
}

export default function TimingPage() {
  const db = useDB();
  const idx = getIndex(db);
  const run = useRun();
  const wake = useWakeLock(true);

  const [sel, setSel] = useState(loadSel);
  const [gender, setGender] = useState<GenderType | 'all'>('all');
  const [editMode, setEditMode] = useState<EditMode>(null);
  const [sheetLane, setSheetLane] = useState<string | null>(null);
  const [swapFirst, setSwapFirst] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const undoEpoch = useUndoEpoch();
  useEffect(() => setUndoStack([]), [undoEpoch]); // 預演歸零後清空復原紀錄
  const [flashId, setFlashId] = useState<string | null>(null);
  const [armedReset, setArmedReset] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dir, setDir] = useState<'desc' | 'asc'>(() => loadPref(DIR_KEY, ['desc', 'asc'] as const, 'desc')); // desc＝由上往下 5→1
  const [layoutPref, setLayoutPref] = useState<'auto' | 'single' | 'double'>(() => loadPref(LAYOUT_KEY, ['auto', 'single', 'double'] as const, 'auto'));
  const [nextLocked, setNextLocked] = useState(false);
  const [switchTick, setSwitchTick] = useState(0);
  const activeChip = useRef<HTMLButtonElement | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const events = idx.events.filter((e) => gender === 'all' || e.gender_type === gender);
  const ev = events.find((e) => e.id === sel.eventId) ?? events[0];
  const heats = ev ? idx.heatsByEvent[ev.id] ?? [] : [];
  const heat = heats.find((h) => h.id === sel.heatId) ?? heats[0];
  const lanes: LaneRow[] = heat ? idx.lanesByHeat[heat.id] ?? [] : [];
  const ranks = useMemo(() => (heat ? heatRanks(lanes, heat) : new Map<string, number>()), [lanes, heat]);

  const swapMode = editMode === 'swap';
  const running = !!heat && run?.heatId === heat.id;
  const runningElsewhere = !!run && !!heat && run.heatId !== heat.id;
  const runningHeat = run ? idx.heatsById[run.heatId] : undefined;

  const choose = (eventId: string, heatId?: string) => {
    const hs = idx.heatsByEvent[eventId] ?? [];
    const target =
      heatId ?? (hs.find((h) => !heatDone(idx.lanesByHeat[h.id] ?? []))?.id ?? hs[0]?.id);
    const next = { eventId, heatId: target };
    setSel(next);
    try {
      localStorage.setItem(SEL_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setEditMode(null);
    setSwapFirst(null);
    setSheetLane(null);
    setUndoStack([]);
  };

  // 計時中該組所有人都記完 → 提示可停錶（不自動停，這樣最後一筆仍可「復原」重按）
  const allDoneNotified = useRef(false);
  const allRecorded = lanes.length > 0 && lanes.filter(isActive).every((l) => l.time_ms != null);
  useEffect(() => {
    if (running && allRecorded && !allDoneNotified.current) {
      allDoneNotified.current = true;
      vibrate([80, 60, 80]);
    }
    if (!allRecorded) allDoneNotified.current = false;
  }, [running, allRecorded]);

  // 剛完賽後 0.5 秒內「下一組」鎖定，避免按最後一道時連點誤跳組
  useEffect(() => {
    if (!allRecorded) return setNextLocked(false);
    setNextLocked(true);
    const t = setTimeout(() => setNextLocked(false), 500);
    return () => clearTimeout(t);
  }, [allRecorded, heat?.id]);

  // 把目前項目／組別顯示在頂部 Header（點擊開啟項目選擇）
  useEffect(() => {
    if (!ev || !heat) {
      setHeaderInfo({ title: '計時', onPress: () => setPickerOpen(true) });
    } else {
      setHeaderInfo({ title: fullEventName(ev), sub: heat.name, onPress: () => setPickerOpen(true), flash: switchTick });
    }
    return () => setHeaderInfo(null);
  }, [ev, heat, switchTick]);

  useEffect(() => {
    activeChip.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [heat?.id]);

  if (!ev || !heat) {
    return (
      <div className="p-6 text-center text-lg font-bold text-slate-600">
        目前沒有賽程。請到「名單」頁批次匯入，或按「載入範例資料」直接試用。
      </div>
    );
  }

  const activeLanes = lanes.filter(isActive);
  const doneCount = activeLanes.filter((l) => l.time_ms != null).length;
  const absentCount = lanes.filter((l) => hasPerson(l) && l.status !== 'normal').length;
  const frozen = lanes.reduce<number | null>(
    (m, l) => (l.status === 'normal' && l.time_ms != null ? Math.max(m ?? 0, l.time_ms) : m),
    null,
  );
  const thisDone = heatDone(lanes);
  const heatIdx = heats.findIndex((h) => h.id === heat.id);

  const onStart = () => {
    if (runningElsewhere) return toast(`「${runningHeat?.name ?? '其他組'}」正在計時中，請先停止`);
    if (editMode) {
      setEditMode(null); // 開跑前自動離開編輯模式，避免忘了關而點不到計時
      setSwapFirst(null);
    }
    startTimer(heat.id);
    vibrate(80);
  };
  const onStop = () => {
    stopTimer();
    vibrate(60);
  };

  const onPress = (l: LaneRow, ms: number) => {
    if (!running) return;
    if (!isActive(l) || l.time_ms != null) return; // 已鎖定／空道／DNS／DNF
    recordTime(l.id, ms);
    setUndoStack((s) => [...s, l.id]);
    setFlashId(l.id);
    setTimeout(() => setFlashId((f) => (f === l.id ? null : f)), 450);
    vibrate(60);
  };

  const onUndo = () => {
    const s = [...undoStack];
    while (s.length) {
      const id = s.pop()!;
      const l = db.lanes[id];
      if (l && l.time_ms != null) {
        clearTime(id);
        setUndoStack(s);
        vibrate(30);
        toast(`已復原：第 ${l.lane_no} 道`);
        return;
      }
    }
    setUndoStack([]);
    toast('沒有可復原的點擊');
  };

  const onReset = () => {
    if (!armedReset) {
      setArmedReset(true);
      resetTimer.current = setTimeout(() => setArmedReset(false), 3500);
      return;
    }
    if (resetTimer.current) clearTimeout(resetTimer.current);
    setArmedReset(false);
    if (running) stopTimer();
    resetHeatTimes(heat.id);
    setUndoStack([]);
    toast('本組已重設');
  };

  /** 「棄賽／編輯」模式：點一下切換——正常 → 棄賽（計時中則為中途退賽），已標記 → 恢復出賽 */
  const onStatusTap = (l: LaneRow) => {
    const who = l.student_name || `第 ${l.lane_no} 道`;
    if (!hasPerson(l)) return toast('這是空跑道');
    vibrate(25);
    if (l.status !== 'normal') {
      setLaneStatus(l.id, 'normal');
      return toast(`第 ${l.lane_no} 道（${who}）已恢復出賽`);
    }
    if (l.time_ms != null) return toast('這一道已有秒數，請長按它開啟選單處理');
    const st = running ? 'DNF' : 'DNS';
    markLane(l.id, st);
    toast(`第 ${l.lane_no} 道（${who}）已標記${st === 'DNS' ? '缺席／棄賽（DNS）' : '中途退賽（DNF）'}・再點一次可恢復`);
  };

  const onSwapClick = (l: LaneRow) => {
    vibrate(25);
    if (!swapFirst) return setSwapFirst(l.id);
    if (swapFirst === l.id) return setSwapFirst(null);
    swapPeople(swapFirst, l.id);
    setSwapFirst(null);
    toast('已對調姓名（秒數與名次不動）');
  };

  // 預賽全部完成且尚未有決賽 → 顯示產生決賽橫幅
  const prelimAllDone =
    ev.race_format === 'prelim_to_final' && qualifyInfo(idx, ev).incompleteHeats.length === 0 && heats.some((h) => h.stage === 'prelim');
  const hasFinal = heats.some((h) => h.stage === 'final');

  const complete = heatDone(lanes); // 本組所有「非棄賽／非退賽」選手都已有秒數
  const timerSkin = complete
    ? 'bg-slate-800 text-white border-slate-800'
    : running
      ? 'bg-emerald-600 text-white border-emerald-700'
      : 'bg-white text-slate-900 border-slate-200';
  const subText = complete ? 'text-slate-300' : running ? 'text-emerald-100' : 'text-slate-500';
  const iconBtn =
    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border active:scale-95 disabled:opacity-30';
  const iconTone = running || complete ? 'border-white/25 bg-white/15 text-white' : 'border-slate-200 bg-slate-50 text-slate-700';

  // 只顯示到「最後一位有人的跑道」：5 道只排 4 人就只出現 1～4 道（整組都沒人時才全部顯示，方便補人）
  const lastPerson = lanes.reduce((m, l) => (hasPerson(l) ? Math.max(m, l.lane_no) : m), 0);
  const shownLanes = lastPerson > 0 ? lanes.filter((l) => l.lane_no <= lastPerson) : lanes;
  const n = shownLanes.length;
  const maxLane = shownLanes.reduce((m, l) => Math.max(m, l.lane_no), 1);
  const effLayout: LaneLayout = layoutPref === 'auto' ? (n > 6 ? 'double' : 'single') : layoutPref;
  const ordered = dir === 'desc' ? [...shownLanes].reverse() : shownLanes; // 計時員視角：desc＝由上往下 5、4、3、2、1
  const cols = effLayout === 'single' ? 1 : 2;
  const rows = Math.max(1, Math.ceil(n / cols));

  /* ---------- 「下一組」智慧尋找 ---------- */
  const pendingHeat = (h: HeatRow) => {
    const ls = idx.lanesByHeat[h.id] ?? [];
    return ls.some(isActive) && !heatDone(ls); // 有人要跑、且還沒跑完
  };
  const findNext = (): { ev: EventRow; heat: HeatRow } | null => {
    // 1) 同項目其他尚未完賽的組別（先往後、再往前）
    const same = heats.filter((h) => h.id !== heat.id && pendingHeat(h));
    const inEv = same.find((h) => heats.indexOf(h) > heatIdx) ?? same[0];
    if (inEv) return { ev, heat: inEv };
    // 2) 依名單頁順序往下找；到底部從頭循環
    const all = idx.events.flatMap((e) => (idx.heatsByEvent[e.id] ?? []).map((h) => ({ ev: e, heat: h })));
    const cur = all.findIndex((x) => x.heat.id === heat.id);
    for (let k = 1; k <= all.length; k++) {
      const x = all[(cur + k) % all.length];
      if (x.heat.id !== heat.id && pendingHeat(x.heat)) return x;
    }
    return null; // 3) 全部完賽
  };
  const next = complete ? findNext() : null;

  const goNext = () => {
    if (nextLocked) return;
    if (!next) {
      window.location.hash = '/ranking';
      return;
    }
    stopTimer(); // 剛跑完的組別：計時停止（秒數早已寫入本機與同步佇列）
    setGender('all');
    choose(next.ev.id, next.heat.id); // 新組別：計時歸零、回到「開始計時」；跑道方向沿用本機設定
    setSwitchTick((t) => t + 1);
    vibrate(60);
  };

  const quickFinal = () => {
    if (nextLocked) return;
    const info = qualifyInfo(idx, ev);
    if (info.tie) return setFinalOpen(true); // 第 5、6 名同秒 → 既有裁決視窗
    const hid = generateFinal(ev.id, info.base);
    if (hid) {
      toast(`已產生決賽（${info.base.length} 人），起點端可看到檢錄名單`);
      vibrate(60);
    }
  };

  const nextLabel = next ? `下一組：${fullEventName(next.ev)}・${next.heat.name}` : '🎉 全部組別皆已完賽・前往查看排名';
  const showFinalBtn = complete && ev.race_format === 'prelim_to_final' && heat.stage === 'prelim' && prelimAllDone && !hasFinal;
  const nextBtn = `flex h-full min-w-0 items-center justify-center gap-2 rounded-2xl px-3 text-center text-sm font-black leading-tight text-white shadow transition-opacity active:brightness-90 ${nextLocked ? 'opacity-50' : ''} ${next ? 'bg-blue-600' : 'bg-orange-500'}`;

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col gap-2 p-2">
      {/* 計時數字＋小型輔助鈕（復原／重設或停止／編輯工具） */}
      <div className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-1.5 shadow-sm ${timerSkin}`}>
        <div className="min-w-0 flex-1">
          <TimerDisplay running={running && !complete} frozenMs={frozen} className="text-[clamp(1.6rem,8vw,2.6rem)]" />
          <div className={`mt-0.5 flex items-center gap-1 truncate text-[11px] font-bold ${runningElsewhere ? 'text-rose-600' : subText}`}>
            {runningElsewhere ? (
              <>「{runningHeat?.name}」計時中</>
            ) : (
              <>
                已完成 {doneCount}／{activeLanes.length}
                {absentCount > 0 && <span className="ml-1">・棄賽/退賽 {absentCount}</span>}
                {wake && <Lightbulb size={12} className="ml-1" aria-label="螢幕恆亮" />}
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label="復原上一個" disabled={undoStack.length === 0} onClick={onUndo} className={`${iconBtn} ${iconTone}`}>
            <Undo2 size={20} />
          </button>
          {running ? (
            <button type="button" aria-label="停止計時" onClick={onStop} className={`${iconBtn} border-rose-300 bg-rose-600 text-white`}>
              <Square size={16} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="全部重設"
              onClick={onReset}
              className={`${iconBtn} ${armedReset ? 'border-rose-600 bg-rose-600 text-white' : iconTone}`}
            >
              {armedReset ? <Check size={20} /> : <RotateCcw size={20} />}
            </button>
          )}
          <button
            type="button"
            aria-label="編輯工具：對調跑道人員／標記棄賽"
            onClick={() => {
              setEditMode(editMode ? null : 'status');
              setSwapFirst(null);
            }}
            className={`${iconBtn} ${editMode ? 'border-orange-500 bg-orange-500 text-white' : iconTone}`}
          >
            <Settings2 size={20} />
          </button>
        </div>
      </div>

      {/* 主操作區：固定高度 56px，三段式原地切換（待起跑／計時中／完賽→下一組），絕不撐開版面 */}
      <div className="h-14 shrink-0">
        {complete ? (
          showFinalBtn ? (
            <div className="grid h-full grid-cols-[2fr_3fr] gap-2">
              <button type="button" onClick={quickFinal} className={`flex h-full min-w-0 items-center justify-center gap-1 rounded-2xl bg-amber-500 px-2 text-center text-sm font-black leading-tight text-white shadow active:brightness-90 ${nextLocked ? 'opacity-50' : ''}`}>
                <Flag size={18} className="shrink-0" />
                產生本項目決賽
              </button>
              <button type="button" onClick={goNext} className={nextBtn}>
                <span className="line-clamp-2 min-w-0">{nextLabel}</span>
                <ArrowRight size={22} className="shrink-0" />
              </button>
            </div>
          ) : (
            <button type="button" onClick={goNext} className={`${nextBtn} w-full text-base`}>
              <span className="line-clamp-2 min-w-0">{nextLabel}</span>
              <ArrowRight size={24} className="shrink-0" />
            </button>
          )
        ) : running ? (
          <div className="flex h-full items-center justify-center gap-2 rounded-2xl bg-emerald-800 px-3 text-lg font-black text-white shadow-inner">
            <span className="h-3 w-3 animate-pulse rounded-full bg-emerald-300" />
            計時中（已跑 {doneCount} / {activeLanes.length} 道）
            <Lock size={16} className="opacity-60" aria-label="已鎖定" />
          </div>
        ) : runningElsewhere && run ? (
          <button
            type="button"
            onClick={() => {
              const rh = idx.heatsById[run.heatId];
              if (rh) choose(rh.event_id, rh.id);
            }}
            className="flex h-full w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 px-3 text-base font-black text-white shadow"
          >
            「{runningHeat?.name}」計時中，點此回到該組 <ArrowRight size={20} />
          </button>
        ) : (
          <button
            type="button"
            aria-label="開始計時"
            onPointerDown={(e) => {
              e.preventDefault();
              onStart(); // 手指一碰即起錶，不必等放開
            }}
            onClick={(e) => e.detail === 0 && onStart()} // 鍵盤／輔助工具
            className="flex h-full w-full items-center justify-center gap-3 rounded-2xl bg-emerald-600 text-3xl font-black text-white shadow-md active:bg-emerald-700"
            style={{ touchAction: 'none' }}
          >
            <Play size={30} fill="currentColor" />
            開始計時
          </button>
        )}
      </div>

      {/* 固定高度提示列：編輯模式 ／ 重設確認 ／ 組別＋方向＋排版（高度恆定，不推動下方） */}
      <div className="h-10 shrink-0">
        {editMode ? (
          <div className="flex h-full items-stretch gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditMode('swap');
                setSwapFirst(null);
              }}
              className={`min-w-0 flex-1 truncate rounded-xl px-2 text-xs font-black ${editMode === 'swap' ? 'bg-orange-500 text-white' : 'border border-orange-300 bg-white text-orange-700'}`}
            >
              {editMode === 'swap' && swapFirst ? `已選第 ${db.lanes[swapFirst]?.lane_no} 道→點另一道` : '對調人員（秒數不動）'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditMode('status');
                setSwapFirst(null);
              }}
              className={`min-w-0 flex-1 truncate rounded-xl px-2 text-xs font-black ${editMode === 'status' ? 'bg-rose-600 text-white' : 'border border-rose-300 bg-white text-rose-700'}`}
            >
              {editMode === 'status' ? '點跑道：棄賽／恢復' : '標記棄賽／編輯'}
            </button>
            <button
              type="button"
              aria-label="完成編輯"
              onClick={() => {
                setEditMode(null);
                setSwapFirst(null);
              }}
              className="flex w-11 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-white"
            >
              <X size={18} />
            </button>
          </div>
        ) : armedReset ? (
          <div className="flex h-full items-center justify-center rounded-xl bg-rose-600 px-3 text-xs font-black text-white">
            再按一次 ✓ 確認重設本組全部秒數
          </div>
        ) : (
          <div className="flex h-full items-center gap-2">
            <div className="-ml-2 flex h-full min-w-0 flex-1 items-center gap-2 overflow-x-auto pl-2">
              {heats.map((h) => {
                const d = heatDone(idx.lanesByHeat[h.id] ?? []);
                const active = h.id === heat.id;
                const isRun = run?.heatId === h.id;
                return (
                  <button
                    key={h.id}
                    ref={active ? activeChip : undefined}
                    type="button"
                    onClick={() => choose(ev.id, h.id)}
                    className={`flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-sm font-black ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : d
                          ? 'border-blue-200 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-700'
                    } ${isRun ? 'ring-2 ring-emerald-500' : ''}`}
                  >
                    {d && <Check size={14} />}
                    {h.stage === 'final' && ev.race_format === 'prelim_to_final' && <Flag size={13} />}
                    {h.name}
                  </button>
                );
              })}
              {prelimAllDone && !hasFinal && !showFinalBtn && (
                <button
                  type="button"
                  onClick={() => setFinalOpen(true)}
                  className="flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-orange-500 px-3 text-sm font-black text-white"
                >
                  <Flag size={14} />
                  產生決賽
                </button>
              )}
            </div>
            {/* 本機偏好：跑道方向／排版（不同步 Supabase） */}
            <button
              type="button"
              aria-label={`跑道方向：${dir === 'desc' ? `${maxLane} 到 1` : `1 到 ${maxLane}`}，點一下反轉`}
              onClick={() => {
                const v = dir === 'desc' ? 'asc' : 'desc';
                setDir(v);
                savePref(DIR_KEY, v);
              }}
              className="flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-300 bg-white px-2.5 text-xs font-black text-slate-800 active:bg-slate-100"
            >
              <ArrowDownUp size={16} />
              方向：{dir === 'desc' ? `${maxLane}→1` : `1→${maxLane}`}
            </button>
            <button
              type="button"
              aria-label={effLayout === 'single' ? '切換為兩欄' : '切換為單欄'}
              onClick={() => {
                const v = effLayout === 'single' ? 'double' : 'single';
                setLayoutPref(v);
                savePref(LAYOUT_KEY, v);
              }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 active:bg-slate-100"
            >
              {effLayout === 'single' ? <LayoutGrid size={18} /> : <Rows3 size={18} />}
            </button>
          </div>
        )}
      </div>

      {/* 跑道區：預設單欄實景橫條（一排一道），均分剩餘高度、不捲動 */}
      <div
        className={`grid min-h-0 flex-1 gap-2 ${cols === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}
        style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`, touchAction: 'none' }}
      >
        {ordered.map((l, i) => (
          <LaneCard
            key={l.id}
            lane={l}
            rank={ranks.get(l.id) ?? null}
            running={running}
            mode={editMode}
            layout={effLayout}
            longPressMs={running ? 800 : 500}
            swapSelected={swapFirst === l.id}
            flash={flashId === l.id}
            compact={n > 6}
            wide={effLayout === 'double' && n % 2 === 1 && i === n - 1}
            onPress={(ms) => onPress(l, ms)}
            onClickLane={() => (editMode === 'swap' ? onSwapClick(l) : onStatusTap(l))}
            onLongPress={() => {
              vibrate(40);
              setSheetLane(l.id);
            }}
            onEdit={() => setEditing(l.id)}
          />
        ))}
      </div>

      {pickerOpen && (
        <Modal title="選擇比賽項目" onClose={() => setPickerOpen(false)}>
          <div className="space-y-3">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              <Chip active={gender === 'all'} onClick={() => setGender('all')}>全部</Chip>
              <Chip active={gender === 'male'} onClick={() => setGender('male')}>男子組</Chip>
              <Chip active={gender === 'female'} onClick={() => setGender('female')}>女子組</Chip>
              <Chip active={gender === 'mixed'} onClick={() => setGender('mixed')}>男女混合</Chip>
            </div>
            <ul className="space-y-2">
              {events.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => {
                      choose(e.id);
                      setPickerOpen(false);
                    }}
                    className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded-xl border px-3 text-left ${
                      e.id === ev.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <span className="min-w-0 truncate font-bold">{fullEventName(e)}</span>
                    <span className="shrink-0 text-xs font-bold text-slate-500">
                      {e.race_format === 'prelim_to_final' ? '預賽＋決賽' : '直接決賽'}
                    </span>
                  </button>
                </li>
              ))}
              {events.length === 0 && <li className="p-4 text-center text-sm font-bold text-slate-500">沒有符合的項目</li>}
            </ul>
          </div>
        </Modal>
      )}
      {sheetLane && db.lanes[sheetLane] && (
        <LaneActionSheet
          lane={db.lanes[sheetLane]}
          running={running}
          onClose={() => setSheetLane(null)}
          onStatus={(st) => {
            const l = db.lanes[sheetLane];
            markLane(sheetLane, st);
            toast(st === 'normal' ? `第 ${l.lane_no} 道已恢復出賽` : `第 ${l.lane_no} 道已標記${st === 'DNS' ? '缺席／棄賽（DNS）' : '中途退賽（DNF）'}`);
            setSheetLane(null);
          }}
          onClearTime={() => {
            clearTime(sheetLane);
            toast('已清除這一道的秒數');
            setSheetLane(null);
          }}
          onEdit={() => {
            setEditing(sheetLane);
            setSheetLane(null);
          }}
        />
      )}
      {editing && db.lanes[editing] && (
        <LaneEditDialog key={editing} lane={db.lanes[editing]} onClose={() => setEditing(null)} />
      )}
      {finalOpen && (
        <FinalDialog
          eventId={ev.id}
          onClose={() => setFinalOpen(false)}
          onDone={(hid) => choose(ev.id, hid)}
        />
      )}
    </div>
  );
}
