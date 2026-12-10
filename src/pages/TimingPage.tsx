import { useEffect, useMemo, useRef, useState } from 'react';
import { LS_PREFIX, type GenderType, type LaneRow } from '../lib/types';
import { fullEventName, getIndex, hasPerson, heatDone, heatRanks, isActive, qualifyInfo } from '../lib/logic';
import { clearTime, recordTime, resetHeatTimes, setLaneStatus, swapPeople, useDB } from '../store/store';
import { startTimer, stopTimer, useRun, useUndoEpoch } from '../store/timer';
import { useWakeLock } from '../hooks/useWakeLock';
import { Flag, Lightbulb, Play, RotateCcw, Settings2, Square, Undo2, Check, X } from 'lucide-react';
import { Chip, Modal, vibrate } from '../components/ui';
import { setHeaderInfo } from '../components/headerStore';
import { LaneCard, type EditMode } from '../components/LaneCard';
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
      toast('本組全部完成，可按「停止計時」');
    }
    if (!allRecorded) allDoneNotified.current = false;
  }, [running, allRecorded]);

  // 把目前項目／組別顯示在頂部 Header（點擊開啟項目選擇）
  useEffect(() => {
    if (!ev || !heat) {
      setHeaderInfo({ title: '計時', onPress: () => setPickerOpen(true) });
    } else {
      setHeaderInfo({ title: fullEventName(ev), sub: heat.name, onPress: () => setPickerOpen(true) });
    }
    return () => setHeaderInfo(null);
  }, [ev, heat]);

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

  const timerSkin = running
    ? 'bg-emerald-600 text-white border-emerald-700'
    : thisDone
      ? 'bg-slate-800 text-white border-slate-800'
      : 'bg-white text-slate-900 border-slate-200';
  const subText = running ? 'text-emerald-100' : thisDone ? 'text-slate-300' : 'text-slate-500';
  const iconBtn =
    'flex h-11 w-10 shrink-0 items-center justify-center rounded-xl border active:scale-95 disabled:opacity-30';
  const iconTone = running || thisDone ? 'border-white/25 bg-white/15 text-white' : 'border-slate-200 bg-slate-50 text-slate-700';

  // 只顯示到「最後一位有人的跑道」：5 道只排 4 人就只出現 1～4 道（整組都沒人時才全部顯示，方便補人）
  const lastPerson = lanes.reduce((m, l) => (hasPerson(l) ? Math.max(m, l.lane_no) : m), 0);
  const shownLanes = lastPerson > 0 ? lanes.filter((l) => l.lane_no <= lastPerson) : lanes;
  const n = shownLanes.length;
  const rows = Math.max(1, Math.ceil(n / 2));

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col gap-2 p-2">
      {/* 計時操作列：左大計時數字，右精簡按鈕 */}
      <div className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 shadow-sm ${timerSkin}`}>
        <div className="min-w-0 flex-1">
          <TimerDisplay running={running} frozenMs={frozen} className="text-[clamp(1.6rem,7.2vw,2.6rem)]" />
          <div className={`mt-1 flex items-center gap-1 truncate text-[11px] font-bold ${runningElsewhere ? 'text-rose-600' : subText}`}>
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
          {running ? (
            <button
              type="button"
              onClick={onStop}
              className="flex h-11 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl bg-rose-600 text-[11px] font-black text-white active:scale-95"
            >
              <Square size={18} fill="currentColor" />
              停止
            </button>
          ) : (
            <button
              type="button"
              onClick={onStart}
              className="flex h-11 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl bg-emerald-600 text-[11px] font-black text-white shadow-sm active:scale-95"
            >
              <Play size={18} fill="currentColor" />
              開始
            </button>
          )}
          <button type="button" aria-label="復原上一個" disabled={undoStack.length === 0} onClick={onUndo} className={`${iconBtn} ${iconTone}`}>
            <Undo2 size={20} />
          </button>
          <button
            type="button"
            aria-label="全部重設"
            onClick={onReset}
            className={`${iconBtn} ${armedReset ? 'border-rose-600 bg-rose-600 text-white' : iconTone}`}
          >
            {armedReset ? <Check size={20} /> : <RotateCcw size={20} />}
          </button>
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

      {/* 固定高度提示列：對調提示 ／ 重設確認 ／ 組別（高度恆定，不推動下方） */}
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
          <div className="-mx-2 flex h-full items-center gap-2 overflow-x-auto px-2">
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
            {prelimAllDone && !hasFinal && (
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
        )}
      </div>

      {/* 跑道網格：flex-1 撐滿剩餘高度，不捲動；奇數最後一道橫跨兩欄 */}
      <div
        className="grid min-h-0 flex-1 grid-cols-2 gap-2"
        style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`, touchAction: 'none' }}
      >
        {shownLanes.map((l, i) => (
          <LaneCard
            key={l.id}
            lane={l}
            rank={ranks.get(l.id) ?? null}
            running={running}
            mode={editMode}
            longPressMs={running ? 800 : 500}
            swapSelected={swapFirst === l.id}
            flash={flashId === l.id}
            compact={n > 6}
            wide={n % 2 === 1 && i === n - 1}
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
