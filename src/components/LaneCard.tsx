import { useEffect, useRef } from 'react';
import { Check, Lock, Pencil } from 'lucide-react';
import type { LaneRow } from '../lib/types';
import { floorCs, fmtTime, hasPerson, isActive, STATUS_SHORT } from '../lib/logic';
import { elapsedMs } from '../store/timer';

export type EditMode = null | 'swap' | 'status';
export type LaneLayout = 'single' | 'double';

interface Props {
  lane: LaneRow;
  rank: number | null;
  running: boolean; // 本組計時中
  mode: EditMode; // 編輯模式中：點卡片不計時
  layout: LaneLayout; // single＝一排一道的橫條；double＝兩欄
  swapSelected: boolean;
  flash: boolean;
  compact: boolean; // 跑道多（>6）時縮小數字
  wide: boolean; // 兩欄時奇數最後一道橫跨兩欄
  longPressMs: number;
  onPress: (ms: number) => void; // 傳入「手指按下瞬間」的計時毫秒
  onClickLane: () => void; // 編輯模式下的點擊
  onLongPress: () => void; // 長按（開底部快速操作選單）
  onEdit: () => void;
}

/**
 * 跑道卡片（高度由外層 grid 決定，卡片內容高度固定，點擊前後完全不變）。
 * - 奇數道＝磚紅、偶數道＝天空藍（對應操場實體跑道），完賽後仍保留左側色條方便核對。
 * - onPointerDown 瞬間就記錄並鎖定秒數：不必瞄準中心、拇指微滑也不會取消。
 * - 名次＋秒數的位置永遠佔位（未點擊顯示 --:--.--），按下後只替換文字。
 * - 棄賽／退賽的跑道淡灰鎖定；長按任一有人的跑道開快速操作選單。
 */
export function LaneCard({
  lane, rank, running, mode, layout, swapSelected, flash, compact, wide, longPressMs,
  onPress, onClickLane, onLongPress, onEdit,
}: Props) {
  const person = hasPerson(lane);
  const done = lane.status === 'normal' && lane.time_ms != null;
  const out = lane.status !== 'normal';
  const waiting = isActive(lane) && lane.time_ms == null;
  const odd = lane.lane_no % 2 === 1;
  const single = layout === 'single';

  const lp = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancelLp = () => {
    if (lp.current) clearTimeout(lp.current.timer);
    lp.current = null;
  };
  useEffect(() => cancelLp, []);

  // 道次色條（左側）：待跑＝粗；已完賽／棄賽＝細
  const stripeColor = odd ? 'border-l-rose-600' : 'border-l-sky-500';
  const stripeSoft = odd ? 'border-l-rose-300' : 'border-l-sky-300';
  const lane8 = odd ? 'bg-rose-50/70' : 'bg-sky-50/70';
  const lane8Hot = odd ? 'bg-rose-100' : 'bg-sky-100';

  let skin = `${lane8} text-slate-900 border-slate-200 border-l-8 ${stripeColor}`;
  let numColor = odd ? 'text-rose-800' : 'text-sky-800';
  let sub = 'text-slate-500';
  let pill = 'bg-white/80 text-slate-400';
  let timeColor = 'text-slate-300';

  if (!person && !done && !out) {
    skin = `bg-slate-50 text-slate-400 border-slate-200 border-dashed border-l-8 ${stripeSoft}`;
    numColor = 'text-slate-300';
  } else if (lane.status === 'DNS') {
    skin = `bg-slate-100 text-slate-400 border-slate-200 border-l-4 ${stripeSoft}`;
    numColor = 'text-slate-300';
    sub = 'text-slate-400';
    pill = 'bg-slate-500 text-white';
  } else if (lane.status === 'DNF') {
    skin = `bg-amber-50 text-amber-900/60 border-amber-200 border-l-4 ${stripeSoft}`;
    numColor = 'text-amber-300';
    sub = 'text-amber-800/60';
    pill = 'bg-amber-600 text-white';
  } else if (done) {
    sub = 'opacity-75';
    timeColor = '';
    numColor = '';
    if (rank === 1) {
      skin = `bg-gradient-to-br from-amber-100 to-yellow-300 text-amber-950 border-amber-300 border-l-4 ${stripeColor}`;
      pill = 'bg-amber-500 text-white';
    } else if (rank === 2) {
      skin = `bg-gradient-to-br from-slate-100 to-sky-200 text-slate-900 border-slate-300 border-l-4 ${stripeColor}`;
      pill = 'bg-slate-500 text-white';
    } else if (rank === 3) {
      skin = `bg-gradient-to-br from-orange-100 to-amber-300 text-orange-950 border-orange-300 border-l-4 ${stripeColor}`;
      pill = 'bg-orange-700 text-white';
    } else {
      skin = `bg-slate-700 text-white border-slate-700 border-l-4 ${stripeColor}`;
      pill = 'bg-white/20 text-white';
    }
  } else if (waiting && running) {
    skin = `${lane8Hot} text-slate-900 border-emerald-400 border-l-8 ${stripeColor}`;
    pill = 'bg-white/80 text-emerald-300';
    timeColor = 'text-emerald-300';
  }

  if (mode === 'swap') {
    skin = swapSelected
      ? `bg-orange-100 text-slate-900 border-orange-500 border-dashed border-l-8 ${stripeColor}`
      : `bg-white text-slate-900 border-orange-400 border-dashed border-l-8 ${stripeColor}`;
    numColor = 'text-orange-700';
    sub = 'text-slate-500';
  } else if (mode === 'status') {
    // 保留各狀態底色，只把邊框換成醒目的玫瑰色虛線（左側色條不動）
    skin = skin.replace(/border-(slate|amber|emerald|orange)-\d+/g, '').replace(/border-dashed/g, '') + ' border-rose-400 border-dashed';
  }
  const ring = mode === 'swap' && swapSelected ? 'ring-4 ring-orange-400' : '';

  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
  const showEdit = !running && !mode;
  const bigPill = out ? 'px-3 text-base' : 'px-2.5 text-sm';

  const pointerHandlers = {
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false;
      if (person && mode !== 'swap') {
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
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (lp.current && Math.hypot(e.clientX - lp.current.x, e.clientY - lp.current.y) > 24) cancelLp();
    },
    onPointerUp: cancelLp,
    onPointerCancel: cancelLp,
    onPointerLeave: cancelLp,
    onClick: () => {
      if (mode && !fired.current) onClickLane();
    },
  };

  const slot = (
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
  );

  const nameBlock = (
    <div className={`min-w-0 flex-1 leading-tight ${out ? 'line-through decoration-1' : ''}`}>
      {person ? (
        <>
          <div className={`truncate font-bold ${single ? 'text-xl' : 'text-base'}`}>{lane.student_name || '（未填姓名）'}</div>
          <div className={`truncate text-xs ${sub}`}>{lane.class_name}</div>
        </>
      ) : (
        <div className="text-sm">空跑道</div>
      )}
    </div>
  );

  const rankPill = out ? (
    <span className={`whitespace-nowrap rounded-full py-0.5 font-black ${bigPill} ${pill}`}>{STATUS_SHORT[lane.status]}</span>
  ) : done ? (
    <span className={`whitespace-nowrap rounded-full py-0.5 font-black ${bigPill} ${pill}`}>
      {medal} {rank != null ? `第 ${rank} 名` : '已完賽'}
    </span>
  ) : (
    <span className={`whitespace-nowrap rounded-full py-0.5 font-black ${bigPill} ${pill}`}>{isActive(lane) ? '— 名' : '—'}</span>
  );

  const base = `relative min-h-0 select-none overflow-hidden rounded-2xl border p-2 shadow-sm transition-colors active:brightness-95 ${skin} ${ring} ${flash ? 'animate-pop' : ''}`;

  /* ------------------------- 單欄實景橫條 ------------------------- */
  if (single) {
    return (
      <div role="button" tabIndex={0} {...pointerHandlers} className={`${base} flex h-full items-center gap-2`} style={{ touchAction: 'none' }}>
        <div className={`w-12 shrink-0 text-center font-black leading-none tabular-nums ${numColor} ${compact ? 'text-4xl' : 'text-5xl'}`}>{lane.lane_no}</div>
        {nameBlock}
        {/* 右側固定寬度：上＝秒數、下＝名次/狀態（永遠佔位，零版面跳動） */}
        <div className="flex w-[6.75rem] shrink-0 flex-col items-end justify-center gap-1">
          {out ? (
            <span className="whitespace-nowrap text-[11px] font-bold opacity-70">{lane.status === 'DNS' ? '缺席 DNS' : '退賽 DNF'}・已鎖定</span>
          ) : (
            <span className={`whitespace-nowrap font-mono text-xl font-black leading-none tabular-nums ${timeColor}`}>{done ? fmtTime(lane.time_ms) : '--:--.--'}</span>
          )}
          {rankPill}
        </div>
        {slot}
      </div>
    );
  }

  /* ------------------------- 兩欄卡片 ------------------------- */
  return (
    <div
      role="button"
      tabIndex={0}
      {...pointerHandlers}
      className={`${base} flex flex-col justify-between ${wide ? 'col-span-2' : ''}`}
      style={{ touchAction: 'none' }}
    >
      <div className="flex min-h-0 flex-1 items-center gap-2">
        <div className={`shrink-0 font-black leading-none tabular-nums ${numColor} ${compact ? 'text-[2.5rem]' : 'text-[3.25rem]'}`}>{lane.lane_no}</div>
        {nameBlock}
        {slot}
      </div>
      <div className="flex h-8 shrink-0 items-center justify-between gap-1">
        {rankPill}
        {out ? (
          <span className="whitespace-nowrap text-[11px] font-bold opacity-70">{lane.status === 'DNS' ? '缺席 DNS' : '中途退賽 DNF'}・已鎖定</span>
        ) : (
          <span className={`whitespace-nowrap font-mono text-lg font-black tabular-nums ${timeColor}`}>{done ? fmtTime(lane.time_ms) : '--:--.--'}</span>
        )}
      </div>
    </div>
  );
}
