import { useMemo, useState } from 'react';
import { useDB, generateFinal } from '../store/store';
import { fmtTimeShort, fullEventName, getIndex, laneAssignment, qualifyInfo } from '../lib/logic';
import { Btn, Modal } from './ui';
import { toast } from './toastStore';

/**
 * 一鍵產生決賽名單與跑道。
 * 規則：預賽第 N 名 → 決賽第 N 跑道（嚴格順序，不套用中間道次優先）。
 * 第 Q 名與第 Q+1 名同秒數時，必須由裁判選「全部晉級（加開跑道）」或「手動勾選」。
 */
export function FinalDialog({ eventId, onClose, onDone }: { eventId: string; onClose: () => void; onDone?: (heatId: string) => void }) {
  const db = useDB();
  const idx = getIndex(db);
  const ev = idx.eventsById[eventId];
  const info = useMemo(() => (ev ? qualifyInfo(idx, ev) : null), [idx, ev]);
  const [mode, setMode] = useState<'all' | 'manual' | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  if (!ev || !info) return null;

  const existingFinal = (idx.heatsByEvent[ev.id] ?? []).find((h) => h.stage === 'final');
  const finalTimed = existingFinal
    ? (idx.lanesByHeat[existingFinal.id] ?? []).some((l) => l.time_ms != null)
    : false;

  const { ranked, base, tie, cutoffTime } = info;
  let chosen = base;
  if (tie) {
    if (mode === 'all') chosen = ranked.filter((r) => r.lane.time_ms! <= cutoffTime!);
    else if (mode === 'manual') chosen = ranked.filter((r) => checked.has(r.lane.id));
    else chosen = [];
  }
  const candidates = tie ? ranked.filter((r) => r.lane.time_ms! <= cutoffTime!) : [];
  const needChoice = !!tie && mode === null;
  const assign = laneAssignment(chosen, ev.lane_count);

  const pickMode = (m: 'all' | 'manual') => {
    setMode(m);
    if (m === 'manual') {
      // 預設勾選：嚴格快於同秒者 + 同秒者中依序補滿到 Q 名
      const strictly = candidates.filter((r) => r.lane.time_ms! < cutoffTime!);
      const room = Math.max(0, ev.qualify_count - strictly.length);
      const tied = candidates.filter((r) => r.lane.time_ms === cutoffTime).slice(0, room);
      setChecked(new Set([...strictly, ...tied].map((r) => r.lane.id)));
    }
  };

  const go = () => {
    if (chosen.length === 0) return toast('沒有可晉級的選手');
    const hid = generateFinal(ev.id, chosen);
    toast(`已產生決賽（${chosen.length} 人）`);
    if (hid) onDone?.(hid);
    onClose();
  };

  return (
    <Modal title="產生決賽名單與跑道" onClose={onClose} wide>
      <p className="mb-2 text-lg font-black">{fullEventName(ev)}</p>
      <p className="mb-3 text-sm">
        預賽取前 <b>{ev.qualify_count}</b> 名晉級，嚴格「第 N 名進第 N 跑道」。（人數可在「名單」頁的項目設定修改）
      </p>

      {info.incompleteHeats.length > 0 && (
        <div className="mb-3 rounded-xl border-2 border-orange-600 bg-orange-100 p-3 font-bold">
          ⚠ 尚未完成計時：{info.incompleteHeats.map((h) => h.name).join('、')}。現在產生會以目前已有的成績為準。
        </div>
      )}
      {existingFinal && (
        <div className="mb-3 rounded-xl border-2 border-red-700 bg-red-100 p-3 font-bold">
          ⚠ 已有決賽組{finalTimed ? '，且已有決賽秒數' : ''}。重新產生會<u>刪除舊的決賽組</u>
          {finalTimed ? '與其秒數' : ''}。
        </div>
      )}

      {tie && (
        <div className="mb-3 rounded-xl border-4 border-orange-500 bg-orange-50 p-3">
          <p className="text-lg font-black">
            ⚠ 第 {ev.qualify_count} 名與第 {ev.qualify_count + 1} 名同秒數（{fmtTimeShort(cutoffTime)}）
          </p>
          <p className="mb-2 text-sm">同秒者：{tie.map((r) => `${r.lane.class_name} ${r.lane.student_name}`).join('、')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Btn tone={mode === 'all' ? 'orange' : 'default'} onClick={() => pickMode('all')}>
              全部晉級（加開第 {ev.qualify_count + 1} 道{candidates.length - ev.qualify_count > 1 ? '起' : ''}）
            </Btn>
            <Btn tone={mode === 'manual' ? 'orange' : 'default'} onClick={() => pickMode('manual')}>
              手動勾選晉級者
            </Btn>
          </div>
          {mode === 'manual' && (
            <ul className="mt-3 space-y-1">
              {candidates.map((r) => (
                <li key={r.lane.id}>
                  <label className="flex min-h-[48px] items-center gap-3 rounded-lg border-2 border-black bg-white px-3 text-base font-bold">
                    <input
                      type="checkbox"
                      className="h-6 w-6"
                      checked={checked.has(r.lane.id)}
                      onChange={() => {
                        const n = new Set(checked);
                        n.has(r.lane.id) ? n.delete(r.lane.id) : n.add(r.lane.id);
                        setChecked(n);
                      }}
                    />
                    預賽第 {r.rank} 名　{r.lane.class_name} {r.lane.student_name}　{fmtTimeShort(r.lane.time_ms)}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!needChoice && (
        <div className="mb-3 overflow-hidden rounded-xl border-2 border-black">
          <table className="w-full text-left text-base">
            <thead className="bg-black text-white">
              <tr>
                <th className="px-2 py-1">決賽跑道</th>
                <th className="px-2 py-1">班級</th>
                <th className="px-2 py-1">姓名</th>
                <th className="px-2 py-1">預賽成績</th>
              </tr>
            </thead>
            <tbody>
              {assign.map((a) => (
                <tr key={a.lane_no} className="border-t border-gray-400">
                  <td className="px-2 py-1 text-xl font-black">第 {a.lane_no} 道</td>
                  <td className="px-2 py-1">{a.class_name}</td>
                  <td className="px-2 py-1 font-bold">{a.student_name || <span className="text-gray-500">（空）</span>}</td>
                  <td className="px-2 py-1 text-sm">{a.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Btn size="lg" onClick={onClose}>
          取消
        </Btn>
        <Btn size="lg" tone="green" disabled={needChoice || chosen.length === 0} onClick={go}>
          {existingFinal ? '重新產生決賽' : '確認產生決賽'}
        </Btn>
      </div>
    </Modal>
  );
}
