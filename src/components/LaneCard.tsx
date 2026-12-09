import { useEffect, useRef } from 'react';
import { Check, Lock, Pencil } from 'lucide-react';
import type { LaneRow } from '../lib/types';
import { floorCs, fmtTime, hasPerson, isActive, STATUS_SHORT } from '../lib/logic';
import { elapsedMs } from '../store/timer';

export type EditMode = null | 'swap' | 'status';

interface Props {
  lane: LaneRow;
  rank: number | null;
  running: boolean; // 本組計時中
  mode: EditMode; // 編輯模式中：點卡片不計時
  swapSelected: boolean;
  flash: boolean;
  compact: boolean; // 跑道多（>6）時縮小數字
  wide: boolean; // 奇數最後一道橫跨兩欄
  longPressMs: number;
  onPress: (ms: number) => void; // 傳入「手指按下瞬間」的計時毫秒
  onClickLane: () => void; // 編輯模式下的點擊
  onLongPress: () => void; // 長按（開底部快速操作選單）
  onEdit: () => void;
}

/**
 * 跑道卡片（高度由外層 grid 決定，卡片內容高度固定，點擊前後完全不變）。
 * - onPointerDown 瞬間就記錄並鎖定秒數：不必瞄準中心、拇指微滑也不會取消。
 * - 底部「名次＋秒數」列永遠佔位（未點擊顯示 --:--.--），按下後只替換文字。
 * - 棄賽／退賽的跑道淡灰鎖定，不會被計時；長按任一有人的跑道開快速操作選單。
 */
export function LaneCard({
  lane, rank, running, mode, swapSelected, flash, compact, wide, longPressMs, onPress, onClickLane, onLongPress, onEdit,
}: Props) {
  const person = hasPerson(lane);
  const done = lane.status === 'normal' && lane.time_ms != null;
  const out = lane.status !== 'normal';
  const waiting = isActive(lane) && lane.time_ms == null;

  const lp = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancelLp = () => {
    if (lp.current) clearTimeout(lp.current.timer);
    lp.current = null;
  };
  useEffect(() => cancelLp, []);

  let skin = 'bg-white text-slate-900 border-slate-200';
  let numColor = 'text-blue-900';
  let sub = 'text-slate-500';
  let pill = 'bg-slate-100 text-slate-400';
  let timeColor = 'text-slate-300';

  if (!person && !done && !out) {
    skin = 'bg-slate-50 text-slate-400 border-slate-200 border-dashed';
    numColor = 'text-slate-300';
  } else if (lane.status === 'DNS') {
    skin = 'bg-slate-100 text-slate-400 border-slate-200';
    numColor = 'text-slate-300';
    sub = 'text-slate-400';
    pill = 'bg-slate-500 text-white';
  } else if (lane.status === 'DNF') {
    skin = 'bg-amber-50 text-amber-900/60 border-amber-200';
    numColor = 'text-amber-300';
    sub = 'text-amber-800/60';
    pill = 'bg-amber-600 text-white';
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

  if (mode === 'swap') {
    skin = swapSelected
      ? 'bg-orange-100 text-slate-900 border-orange-500 border-dashed'
      : 'bg-white text-slate-900 border-orange-400 border-dashed';
    numColor = 'text-orange-700';
    sub = 'text-slate-500';
  } else if (mode === 'status') {
    // 保留各狀態底色，只把邊框換成醒目的玫瑰色虛線
    skin = skin.replace(/border-(slate|amber|emerald|orange|blue)-\d+/g, '').replace(/border-dashed/g, '') + ' border-rose-400 border-dashed';
  }
  const ring = mode === 'swap' && swapSelected ? 'ring-4 ring-orange-400' : '';

  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
  const showEdit = !running && !mode;
  const bigPill = out ? 'px-3 text-base' : 'px-2.5 text-sm';

  return (
    <div
      role="button"
      tabIndex={0}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        fired.current = false;
        if (person && !(mode === 'swap')) {
          cancelLp();
          lp.current = {
            x: e.clientX,
            y: e.clientY,
            timer: setTimeout(() => {
              fired.current = true;
              lp.current = null;
              onLongPress();
            }, longPressMs),
          };
        }
        if (mode) return;
        // 先擷取按下瞬間的秒數，立刻交給上層記錄並鎖定
        onPress(floorCs(elapsedMs()));
        e.preventDefault();
      }}
      onPointerMove={(e) => {
        if (lp.current && Math.hypot(e.clientX - lp.current.x, e.clientY - lp.current.y) > 24) cancelLp();
      }}
      onPointerUp={cancelLp}
      onPointerCancel={cancelLp}
      onPointerLeave={cancelLp}
      onClick={() => {
        if (mode && !fired.current) onClickLane();
      }}
      className={`relative flex h-full min-h-0 select-none flex-col justify-between overflow-hidden rounded-2xl border p-2 shadow-sm transition-colors active:brightness-95 ${wide ? 'col-span-2' : ''} ${skin} ${ring} ${flash ? 'animate-pop' : ''}`}
      style={{ touchAction: 'none' }}
    >
      {/* 上：跑道號＋姓名班級＋(編輯鈕/狀態) */}
      <div className="flex min-h-0 flex-1 items-center gap-2">
        <div className={`shrink-0 font-black leading-none tabular-nums ${numColor} ${compact ? 'text-[2.5rem]' : 'text-[3.25rem]'}`}>
          {lane.lane_no}
        </div>
        <div className={`min-w-0 flex-1 leading-tight ${out ? 'line-through decoration-1' : ''}`}>
          {person ? (
            <>
              <div className="truncate text-base font-bold">{lane.student_name || '（未填姓名）'}</div>
              <div className={`truncate text-xs ${sub}`}>{lane.class_name}</div>
            </>
          ) : (
            <div className="text-sm">空跑道</div>
          )}
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center self-start">
          {showEdit ? (
            <button
              type="button"
              aria-label={`編輯第 ${lane.lane_no} 道`}
              onPointerDown={(e) => {
                e.stopPropagation();
                cancelLp();
              }}
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-full ${done && rank != null && rank > 3 ? 'bg-white/15 text-white' : 'bg-black/5 text-slate-500'} active:bg-black/10`}
            >
              <Pencil size={16} />
            </button>
          ) : out ? (
            <Lock size={16} className="opacity-50" aria-label="已鎖定" />
          ) : (
            done &&
            !mode && (
              <span className="flex flex-col items-center text-[10px] font-bold leading-none opacity-80">
                <Check size={16} />
                已完賽
              </span>
            )
          )}
        </div>
      </div>

      {/* 下：固定高度的名次＋秒數列（永遠佔位，零版面跳動） */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-1">
        {out ? (
          <>
            <span className={`whitespace-nowrap rounded-full py-0.5 font-black ${bigPill} ${pill}`}>{STATUS_SHORT[lane.status]}</span>
            <span className="whitespace-nowrap text-[11px] font-bold opacity-70">
              {lane.status === 'DNS' ? '缺席 DNS' : '中途退賽 DNF'}・已鎖定
            </span>
          </>
        ) : (
          <>
            {done ? (
              <span className={`whitespace-nowrap rounded-full py-0.5 font-black ${bigPill} ${pill}`}>
                {medal} {rank != null ? `第 ${rank} 名` : '已完賽'}
              </span>
            ) : (
              <span className={`whitespace-nowrap rounded-full py-0.5 font-black ${bigPill} ${pill}`}>{isActive(lane) ? '— 名' : '—'}</span>
            )}
            <span className={`whitespace-nowrap font-mono text-lg font-black tabular-nums ${timeColor}`}>
              {done ? fmtTime(lane.time_ms) : '--:--.--'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
