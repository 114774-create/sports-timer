import { useRef } from 'react';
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
  onPress: (ms: number) => void; // 傳入「手指按下瞬間」的計時毫秒
  onClickSwap: () => void;
  onEdit: () => void;
}

/**
 * 跑道卡片。視覺優先級：第 N 道（超大）> 名次／秒數 > 班級姓名。
 * 精準又防誤觸：手指按下的瞬間就擷取計時秒數，但要等手指「在原地放開」才確認記錄；
 * 若按下後變成捲動（pointercancel）或移動超過 12px，則視為捲動、不記錄。
 */
export function LaneCard({ lane, rank, running, swapMode, swapSelected, flash, onPress, onClickSwap, onEdit }: Props) {
  const down = useRef<{ x: number; y: number; ms: number } | null>(null);
  const person = hasPerson(lane);
  const done = lane.status === 'normal' && lane.time_ms != null;
  const out = lane.status !== 'normal';
  const waiting = isActive(lane) && lane.time_ms == null;

  let skin = 'bg-white text-black border-black';
  if (!person && !done && !out) skin = 'bg-white text-gray-500 border-gray-400 border-dashed';
  else if (out) skin = 'bg-gray-300 text-gray-700 border-gray-500';
  else if (done) skin = 'bg-[#0a2a73] text-white border-[#0a2a73]';
  else if (waiting && running) skin = 'bg-[#22e05a] text-black border-green-800';

  if (swapMode && swapSelected) skin += ' !bg-orange-400 !text-black !border-orange-700';
  const ring = swapMode ? (swapSelected ? 'ring-[10px] ring-orange-500' : 'ring-[6px] ring-orange-400') : '';

  return (
    <div
      role="button"
      tabIndex={0}
      onPointerDown={(e) => {
        if (swapMode) return;
        down.current = { x: e.clientX, y: e.clientY, ms: floorCs(elapsedMs()) };
      }}
      onPointerUp={(e) => {
        const d = down.current;
        down.current = null;
        if (swapMode || !d) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 12) onPress(d.ms);
      }}
      onPointerCancel={() => {
        down.current = null;
      }}
      onPointerLeave={() => {
        down.current = null;
      }}
      onClick={() => swapMode && onClickSwap()}
      className={`flex min-h-[120px] select-none flex-col justify-between gap-1 rounded-2xl border-4 p-2 transition-transform active:scale-[0.97] ${skin} ${ring} ${flash ? 'animate-pop' : ''}`}
      style={{ touchAction: 'manipulation' }}
    >
      <div className="flex items-start justify-between gap-1">
        <div className="flex items-baseline gap-0.5 font-black leading-none">
          <span className="text-lg">第</span>
          <span className="text-6xl">{lane.lane_no}</span>
          <span className="text-lg">道</span>
        </div>
        {!swapMode && (
          <button
            type="button"
            aria-label={`編輯第 ${lane.lane_no} 道`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-black bg-white text-xl text-black"
            style={{ touchAction: 'manipulation' }}
          >
            ✎
          </button>
        )}
      </div>

      <div className={`min-w-0 leading-tight ${out ? 'line-through' : ''}`}>
        {person ? (
          <>
            <div className="truncate text-lg font-bold">{lane.student_name || '（未填姓名）'}</div>
            <div className="truncate text-sm opacity-80">{lane.class_name}</div>
          </>
        ) : (
          <div className="text-sm">空跑道</div>
        )}
      </div>

      {(done || out) && (
        <div className="flex items-center justify-between gap-1">
          {out ? (
            <span className="rounded-md bg-black px-2 py-0.5 text-xl font-black text-white">{lane.status}</span>
          ) : (
            <span className="rounded-lg bg-white px-2 py-0.5 text-xl font-black text-[#0a2a73]">
              {rank != null ? `第 ${rank} 名` : '—'}
            </span>
          )}
          {done && <span className="font-mono text-xl font-black tabular-nums">{fmtTime(lane.time_ms)}</span>}
        </div>
      )}
    </div>
  );
}
