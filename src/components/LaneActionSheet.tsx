import { Ban, Eraser, Pencil, RotateCcw, UserX } from 'lucide-react';
import type { LaneRow, LaneStatus } from '../lib/types';
import { STATUS_LABEL, fmtTime } from '../lib/logic';
import { Modal } from './ui';

/** 長按跑道卡片跳出的底部快速操作選單 */
export function LaneActionSheet({
  lane,
  running,
  onStatus,
  onClearTime,
  onEdit,
  onClose,
}: {
  lane: LaneRow;
  running: boolean;
  onStatus: (s: LaneStatus) => void;
  onClearTime: () => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const out = lane.status !== 'normal';
  const who = [lane.class_name, lane.student_name].filter(Boolean).join(' ');
  const row =
    'flex min-h-[60px] w-full items-center gap-3 rounded-2xl border px-4 text-left active:scale-[0.99]';
  return (
    <Modal title={`第 ${lane.lane_no} 道　${who || '空跑道'}`} onClose={onClose}>
      <div className="space-y-2">
        <p className="text-sm font-bold text-slate-500">
          目前狀態：{STATUS_LABEL[lane.status]}
          {lane.time_ms != null && lane.status === 'normal' ? `・${fmtTime(lane.time_ms)}` : ''}
        </p>

        {out ? (
          <button type="button" onClick={() => onStatus('normal')} className={`${row} border-emerald-600 bg-emerald-600 text-white`}>
            <RotateCcw size={24} />
            <span>
              <span className="block text-lg font-black">恢復出賽</span>
              <span className="block text-xs opacity-90">取消標記，立刻回到正常待跑狀態</span>
            </span>
          </button>
        ) : (
          <>
            <button type="button" onClick={() => onStatus('DNS')} className={`${row} border-slate-300 bg-white`}>
              <UserX size={24} className="text-slate-600" />
              <span>
                <span className="block text-lg font-black">缺席／棄賽（DNS）</span>
                <span className="block text-xs text-slate-500">起跑前請假或臨時棄賽，卡片鎖定不可計時</span>
              </span>
            </button>
            <button type="button" onClick={() => onStatus('DNF')} className={`${row} border-amber-300 bg-amber-50`}>
              <Ban size={24} className="text-amber-700" />
              <span>
                <span className="block text-lg font-black">中途退賽（DNF）</span>
                <span className="block text-xs text-slate-500">
                  開跑後跌倒或身體不適未完賽{running ? '（計時中也可標記）' : ''}
                </span>
              </span>
            </button>
            {lane.time_ms != null && (
              <button type="button" onClick={onClearTime} className={`${row} border-slate-300 bg-white`}>
                <Eraser size={24} className="text-slate-600" />
                <span>
                  <span className="block text-lg font-black">清除秒數</span>
                  <span className="block text-xs text-slate-500">按錯時重新計這一道</span>
                </span>
              </button>
            )}
          </>
        )}

        <button type="button" onClick={onEdit} className={`${row} border-slate-300 bg-white`}>
          <Pencil size={24} className="text-slate-600" />
          <span className="text-lg font-black">編輯選手／手動輸入秒數</span>
        </button>
        <button type="button" onClick={onClose} className="min-h-[52px] w-full rounded-2xl bg-slate-100 text-base font-black text-slate-600">
          取消
        </button>
      </div>
    </Modal>
  );
}
