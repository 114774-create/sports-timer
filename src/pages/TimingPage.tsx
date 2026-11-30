import { useEffect, useMemo, useRef, useState } from 'react';
import { LS_PREFIX, type GenderType, type LaneRow } from '../lib/types';
import { fullEventName, getIndex, heatDone, heatRanks, isActive, qualifyInfo } from '../lib/logic';
import { clearTime, recordTime, resetHeatTimes, swapPeople, useDB } from '../store/store';
import { startTimer, stopTimer, useRun } from '../store/timer';
import { useWakeLock } from '../hooks/useWakeLock';
import { Btn, Chip, GenderBadge, FormatBadge, vibrate } from '../components/ui';
import { LaneCard } from '../components/LaneCard';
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
  const [swapMode, setSwapMode] = useState(false);
  const [swapFirst, setSwapFirst] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [armedReset, setArmedReset] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const events = idx.events.filter((e) => gender === 'all' || e.gender_type === gender);
  const ev = events.find((e) => e.id === sel.eventId) ?? events[0];
  const heats = ev ? idx.heatsByEvent[ev.id] ?? [] : [];
  const heat = heats.find((h) => h.id === sel.heatId) ?? heats[0];
  const lanes: LaneRow[] = heat ? idx.lanesByHeat[heat.id] ?? [] : [];
  const ranks = useMemo(() => (heat ? heatRanks(lanes, heat) : new Map<string, number>()), [lanes, heat]);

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
    setSwapMode(false);
    setSwapFirst(null);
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

  if (!ev || !heat) {
    return (
      <div className="p-6 text-center text-xl font-bold">
        目前沒有賽程。請到「名單」頁批次匯入，或按「載入範例資料」直接試用。
      </div>
    );
  }

  const activeLanes = lanes.filter(isActive);
  const doneCount = activeLanes.filter((l) => l.time_ms != null).length;
  const frozen = lanes.reduce<number | null>(
    (m, l) => (l.status === 'normal' && l.time_ms != null ? Math.max(m ?? 0, l.time_ms) : m),
    null,
  );
  const thisDone = heatDone(lanes);
  const heatIdx = heats.findIndex((h) => h.id === heat.id);

  const onStart = () => {
    if (runningElsewhere) return toast(`「${runningHeat?.name ?? '其他組'}」正在計時中，請先停止`);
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
    ? 'bg-[#22e05a] text-black border-green-900'
    : thisDone
      ? 'bg-[#0a2a73] text-white border-[#0a2a73]'
      : 'bg-white text-black border-black';

  return (
    <div className="mx-auto max-w-5xl space-y-3 p-3">
      {/* 項目選擇 */}
      <div className="space-y-2">
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          <Chip active={gender === 'all'} onClick={() => setGender('all')}>全部</Chip>
          <Chip active={gender === 'male'} onClick={() => setGender('male')}>男子組</Chip>
          <Chip active={gender === 'female'} onClick={() => setGender('female')}>女子組</Chip>
          <Chip active={gender === 'mixed'} onClick={() => setGender('mixed')}>男女混合</Chip>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="min-h-[52px] min-w-0 flex-1 rounded-xl border-2 border-black bg-white px-3 text-lg font-bold"
            value={ev.id}
            onChange={(e) => choose(e.target.value)}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {fullEventName(e)}（{e.race_format === 'prelim_to_final' ? '預賽＋決賽' : '直接決賽'}）
              </option>
            ))}
          </select>
          <GenderBadge g={ev.gender_type} big />
        </div>
      </div>

      {/* 組別導覽 */}
      <div className="flex items-center gap-2">
        <Btn disabled={heatIdx <= 0} onClick={() => choose(ev.id, heats[heatIdx - 1].id)}>‹ 上一組</Btn>
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1">
          {heats.map((h) => {
            const d = heatDone(idx.lanesByHeat[h.id] ?? []);
            const active = h.id === heat.id;
            const isRun = run?.heatId === h.id;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => choose(ev.id, h.id)}
                className={`min-h-[48px] shrink-0 rounded-xl border-2 px-3 text-base font-black ${
                  active ? 'border-black bg-black text-white' : d ? 'border-[#0a2a73] bg-blue-100 text-[#0a2a73]' : 'border-black bg-white'
                } ${isRun ? 'ring-4 ring-green-500' : ''}`}
              >
                {d ? '✓ ' : ''}
                {h.stage === 'final' && ev.race_format === 'prelim_to_final' ? '🏁 ' : ''}
                {h.name}
              </button>
            );
          })}
        </div>
        <Btn disabled={heatIdx >= heats.length - 1} onClick={() => choose(ev.id, heats[heatIdx + 1].id)}>下一組 ›</Btn>
      </div>

      {prelimAllDone && !hasFinal && (
        <Btn size="lg" tone="orange" className="w-full" onClick={() => setFinalOpen(true)}>
          預賽全部完成 → 產生決賽名單與跑道
        </Btn>
      )}

      {/* 大型計時器 */}
      <div className={`rounded-2xl border-4 p-3 ${timerSkin}`}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-base font-bold">
          <span className="flex items-center gap-2">
            {heat.name}
            <FormatBadge f={ev.race_format} />
            {heat.stage === 'final' && ev.race_format === 'prelim_to_final' && <span>（決賽）</span>}
          </span>
          <span>
            已完成 {doneCount}／{activeLanes.length}
            {wake ? '　💡恆亮' : ''}
          </span>
        </div>
        <TimerDisplay running={running} frozenMs={frozen} className="text-center text-[clamp(3.5rem,18vw,8rem)]" />
        {runningElsewhere && (
          <p className="mt-1 text-center font-bold text-red-700">「{runningHeat?.name}」正在計時中</p>
        )}
      </div>

      {/* 控制列 */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {running ? (
          <Btn size="lg" tone="danger" onClick={onStop}>■ 停止計時</Btn>
        ) : (
          <Btn size="lg" tone="green" onClick={onStart}>▶ 開始計時</Btn>
        )}
        <Btn size="lg" disabled={undoStack.length === 0} onClick={onUndo}>↶ 復原上一個</Btn>
        <Btn size="lg" tone={armedReset ? 'danger' : 'default'} onClick={onReset}>
          {armedReset ? '再按一次確認重設' : '全部重設'}
        </Btn>
        <Btn
          size="lg"
          tone={swapMode ? 'orange' : 'default'}
          onClick={() => {
            setSwapMode(!swapMode);
            setSwapFirst(null);
          }}
        >
          ⇄ 對調跑道人員
        </Btn>
      </div>

      {swapMode && (
        <div className="rounded-xl border-4 border-orange-500 bg-orange-100 p-3 text-center text-lg font-black">
          對調模式：依序點兩個跑道，只交換「班級與姓名」，秒數與名次不動
          {swapFirst && <div className="text-base">已選第 {db.lanes[swapFirst]?.lane_no} 道，請點第二個跑道</div>}
        </div>
      )}

      {/* 跑道卡片 */}
      <div className="grid grid-cols-2 gap-3 pb-24 landscape:grid-cols-4 lg:grid-cols-4">
        {lanes.map((l) => (
          <LaneCard
            key={l.id}
            lane={l}
            rank={ranks.get(l.id) ?? null}
            running={running}
            swapMode={swapMode}
            swapSelected={swapFirst === l.id}
            flash={flashId === l.id}
            onPress={(ms) => onPress(l, ms)}
            onClickSwap={() => onSwapClick(l)}
            onEdit={() => setEditing(l.id)}
          />
        ))}
      </div>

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
