import { Check, Pencil } from 'lucide-react';
import type { LaneRow } from '../lib/types';
import { floorCs, fmtTime, hasPerson, isActive } from '../lib/logic';
import { elapsedMs } from '../store/timer';

interface Props {
  lane: LaneRow;
  rank: number | null;
  running: boolean; // 本組計時中
  swapMode: boolean;
  swapSelected: boolean;
  flash: boolean;
  compact: boolean; // 跑道多（>6）時縮小數字
  wide: boolean; // 奇數最後一道橫跨兩欄
  onPress: (ms: number) => void; // 傳入「手指按下瞬間」的計時毫秒
  onClickSwap: () => void;
  onEdit: () => void;
}

/**
 * 跑道卡片（高度由外層 grid 決定，卡片內容高度固定，點擊前後完全不變）。
 * - onPointerDown 瞬間就記錄並鎖定秒數：不必瞄準中心、拇指微滑也不會取消。
 * - 底部「名次＋秒數」列永遠佔位（未點擊顯示 --:--.--），按下後只替換文字。
 * - 計時中隱藏編輯鈕，整張卡片 100% 可點。
 */
export function LaneCard({ lane, rank, running, swapMode, swapSelected, flash, compact, wide, onPress, onClickSwap, onEdit }: Props) {
  const person = hasPerson(lane);
  const done = lane.status === 'normal' && lane.time_ms != null;
  const out = lane.status !== 'normal';
  const waiting = isActive(lane) && lane.time_ms == null;

  let skin = 'bg-white text-slate-900 border-slate-200';
  let numColor = 'text-blue-900';
  let sub = 'text-slate-500';
  let pill = 'bg-slate-100 text-slate-400';
  let timeColor = 'text-slate-300';

  if (!person && !done && !out) {
    skin = 'bg-slate-50 text-slate-400 border-slate-200 border-dashed';
    numColor = 'text-slate-300';
  } else if (out) {
    skin = 'bg-slate-200 text-slate-500 border-slate-300';
    numColor = 'text-slate-400';
    pill = 'bg-slate-600 text-white';
    timeColor = 'text-slate-400';
  } else if (done) {
    sub = 'opacity-75';
    timeColor = '';
    numColor = '';
    if (rank === 1) {
      skin = 'bg-gradient-to-br from-amber-100 to-yellow-300 text-amber-950 border-amber-300';
      pill = 'bg-amber-500 text-white';
    } else if (rank === 2) {
      skin = 'bg-gradient-to-br from-slate-100 to-sky-200 text-slate-900 border-slate-300';
      pill = 'bg-slate-500 text-white';
    } else if (rank === 3) {
      skin = 'bg-gradient-to-br from-orange-100 to-amber-300 text-orange-950 border-orange-300';
      pill = 'bg-orange-700 text-white';
    } else {
      skin = 'bg-slate-700 text-white border-slate-700';
      pill = 'bg-white/20 text-white';
    }
  } else if (waiting && running) {
    skin = 'bg-emerald-50 text-slate-900 border-emerald-400';
    numColor = 'text-emerald-800';
    pill = 'bg-emerald-100 text-emerald-300';
    timeColor = 'text-emerald-300';
  }

  if (swapMode) {
    skin = swapSelected
      ? 'bg-orange-100 text-slate-900 border-orange-500 border-dashed'
      : 'bg-white text-slate-900 border-orange-400 border-dashed';
    numColor = 'text-orange-700';
    sub = 'text-slate-500';
  }
  const ring = swapMode && swapSelected ? 'ring-4 ring-orange-400' : '';

  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
  const showEdit = !running && !swapMode;

  return (
    <div
      role="button"
      tabIndex={0}
      onPointerDown={(e) => {
        if (swapMode) return;
        // 先擷取按下瞬間的秒數，立刻交給上層記錄並鎖定
        onPress(floorCs(elapsedMs()));
        e.preventDefault();
      }}
      onClick={() => swapMode && onClickSwap()}
      className={`relative flex h-full min-h-0 select-none flex-col justify-between overflow-hidden rounded-2xl border p-2 shadow-sm transition-colors active:brightness-95 ${wide ? 'col-span-2' : ''} ${skin} ${ring} ${flash ? 'animate-pop' : ''}`}
      style={{ touchAction: 'none' }}
    >
      {/* 上：跑道號＋姓名班級＋(編輯鈕/已完賽) */}
      <div className="flex min-h-0 flex-1 items-center gap-2">
        <div className={`shrink-0 font-black leading-none tabular-nums ${numColor} ${compact ? 'text-[2.5rem]' : 'text-[3.25rem]'}`}>
          {lane.lane_no}
        </div>
        <div className={`min-w-0 flex-1 leading-tight ${out ? 'line-through' : ''}`}>
          {person ? (
            <>
              <div className="truncate text-base font-bold">{lane.student_name || '（未填姓名）'}</div>
              <div className={`truncate text-xs ${sub}`}>{lane.class_name}</div>
            </>
          ) : (
            <div className="text-sm">空跑道</div>
          )}
        </div>
        {/* 右上固定 slot：不計時才出現編輯鈕；計時中改顯示「已完賽」 */}
        <div className="flex h-9 w-9 shrink-0 items-center justify-center self-start">
          {showEdit ? (
            <button
              type="button"
              aria-label={`編輯第 ${lane.lane_no} 道`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-full ${done && rank != null && rank > 3 ? 'bg-white/15 text-white' : 'bg-black/5 text-slate-500'} active:bg-black/10`}
            >
              <Pencil size={16} />
            </button>
          ) : (
            done &&
            !swapMode && (
              <span className="flex flex-col items-center text-[10px] font-bold leading-none opacity-80">
                <Check size={16} />
                已完賽
              </span>
            )
          )}
        </div>
      </div>

      {/* 下：固定高度 的名次＋秒數列（永遠佔位，零版面跳動） */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-1">
        {out ? (
          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-black ${pill}`}>{lane.status}</span>
        ) : done ? (
          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-black ${pill}`}>
            {medal} {rank != null ? `第 ${rank} 名` : '已完賽'}
          </span>
        ) : (
          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-black ${pill}`}>
            {isActive(lane) ? '— 名' : '—'}
          </span>
        )}
        <span className={`whitespace-nowrap font-mono text-lg font-black tabular-nums ${timeColor}`}>
          {done ? fmtTime(lane.time_ms) : '--:--.--'}
        </span>
      </div>
    </div>
  );
}
