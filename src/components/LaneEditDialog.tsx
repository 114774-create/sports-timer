import { useState } from 'react';
import type { LaneRow, LaneStatus } from '../lib/types';
import { fmtTimeShort, parseTime } from '../lib/logic';
import { editLane } from '../store/store';
import { askSubstitute } from './substituteStore';
import { UserSearch } from 'lucide-react';
import { Btn, Modal } from './ui';
import { StudentPicker } from './StudentPicker';

/** 單格快速編輯：改姓名、補登臨時選手、標記 DNS / DNF、補登或清除秒數 */
export function LaneEditDialog({ lane, onClose }: { lane: LaneRow; onClose: () => void }) {
  const [cls, setCls] = useState(lane.class_name);
  const [name, setName] = useState(lane.student_name);
  const [status, setStatus] = useState<LaneStatus>(lane.status);
  const [time, setTime] = useState(fmtTimeShort(lane.time_ms));
  const [err, setErr] = useState('');
  const [picking, setPicking] = useState(false);

  const save = () => {
    let t: number | null = null;
    if (status === 'normal' && time.trim()) {
      t = parseTime(time);
      if (t == null) return setErr('秒數格式不正確，例：8.12 或 1:02.30');
    }
    editLane(lane.id, {
      class_name: cls.trim(),
      student_name: name.trim(),
      status,
      time_ms: status === 'normal' ? t : null,
    });
    if (status === 'DNS' && lane.status !== 'DNS') askSubstitute(lane.id); // 決賽組棄賽 → 詢問遞補
    onClose();
  };

  const field = 'min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg';
  return (
    <Modal title={`編輯 第 ${lane.lane_no} 道`} onClose={onClose}>
      <div className="space-y-3">
        <Btn tone="primary" className="w-full" onClick={() => setPicking(true)}>
          <UserSearch size={18} /> 從名冊挑選選手
        </Btn>
        <label className="block">
          <span className="text-sm font-bold">班級</span>
          <input className={field} value={cls} onChange={(e) => setCls(e.target.value)} inputMode="text" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">姓名（臨時上場可直接輸入）</span>
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div>
          <span className="text-sm font-bold">出賽狀態（棄賽、退賽不計名次）</span>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {(
              [
                ['normal', '正常出賽'],
                ['DNS', '缺席／棄賽（DNS）'],
                ['DNF', '中途退賽（DNF）'],
              ] as [LaneStatus, string][]
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setStatus(v)}
                className={`min-h-[52px] rounded-xl border border-slate-300 px-1 text-xs font-bold leading-tight ${
                  status === v ? (v === 'normal' ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-800 bg-slate-800 text-white') : 'bg-white text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {status === 'normal' && (
          <label className="block">
            <span className="text-sm font-bold">秒數（補登／修正；留空 = 未計時）</span>
            <input
              className={`${field} font-mono`}
              value={time}
              onChange={(e) => {
                setTime(e.target.value);
                setErr('');
              }}
              inputMode="decimal"
              placeholder="例：8.12"
            />
          </label>
        )}
        {err && <p className="font-bold text-rose-600">{err}</p>}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Btn size="lg" onClick={onClose}>
            取消
          </Btn>
          <Btn size="lg" tone="primary" onClick={save}>
            儲存
          </Btn>
        </div>
      </div>
      {picking && (
        <StudentPicker
          lane={lane}
          onClose={() => setPicking(false)}
          onPick={(c, n) => {
            setCls(c);
            setName(n);
          }}
        />
      )}
    </Modal>
  );
}
