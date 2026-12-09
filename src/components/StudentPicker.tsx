import { useMemo, useState } from 'react';
import { Eraser, Search, UserPlus } from 'lucide-react';
import type { LaneRow } from '../lib/types';
import { getIndex } from '../lib/logic';
import { classLabel, eventFilterLabel, gradeLabel, matchesEvent, activeStudents, usedInEvent } from '../lib/students';
import { useDB } from '../store/store';
import { Btn, Modal } from './ui';

const LIMIT = 150;

/**
 * 從名冊挑選選手（可搜尋的點選清單）。
 * - 預設只列出符合該項目「年級＋性別」的學生，可切換「顯示全部學生」
 * - 同一項目、同一階段已排在其他跑道的學生會反灰，並標示「已排入第 X 組第 Y 道」
 * - 仍可手動輸入名冊以外的名字
 */
export function StudentPicker({
  lane,
  onPick,
  onClose,
}: {
  lane: LaneRow;
  onPick: (cls: string, name: string) => void;
  onClose: () => void;
}) {
  const db = useDB();
  const idx = getIndex(db);
  const heat = idx.heatsById[lane.heat_id];
  const ev = heat ? idx.eventsById[heat.event_id] : undefined;
  const all = activeStudents(db);
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [mCls, setMCls] = useState('');
  const [mName, setMName] = useState('');

  const used = useMemo(
    () => (ev && heat ? usedInEvent(idx, all, ev.id, heat.stage, lane.id) : new Map<string, string>()),
    [idx, all, ev, heat, lane.id],
  );

  const pool = useMemo(() => (ev && !showAll ? all.filter((s) => matchesEvent(s, ev)) : all), [all, ev, showAll]);
  const kw = q.trim();
  const list = useMemo(() => {
    const f = kw ? pool.filter((s) => s.name.includes(kw) || s.class_name.includes(kw) || gradeLabel(s.grade).includes(kw)) : pool;
    // 可選的排前面，已排入的沉到最後
    return [...f].sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)));
  }, [pool, kw, used]);

  const title = `第 ${lane.lane_no} 道${heat ? `（${heat.name}）` : ''}`;
  return (
    <Modal title={`從名冊挑選：${title}`} onClose={onClose}>
      <div className="space-y-3">
        {ev && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
            <div className="min-w-0 text-sm">
              <div className="truncate font-bold">{ev.name}</div>
              <div className="text-xs text-slate-500">
                {showAll ? '顯示全部學生' : `僅列出：${eventFilterLabel(ev)}`}（{pool.length} 人）
              </div>
            </div>
            <label className="flex shrink-0 items-center gap-2 text-sm font-bold text-slate-700">
              <input type="checkbox" className="h-5 w-5" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
              顯示全部
            </label>
          </div>
        )}

        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="輸入姓名或班級搜尋"
            className="min-h-[48px] w-full rounded-xl border border-slate-300 pl-10 pr-3"
          />
        </div>

        {all.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-slate-300 p-4 text-center text-sm font-bold text-slate-500">
            尚未建立學生名冊。請到「名單 › 全校學生名冊」匯入，或在下方手動輸入。
          </p>
        ) : (
          <ul className="max-h-[42dvh] space-y-1.5 overflow-y-auto">
            {list.slice(0, LIMIT).map((s) => {
              const u = used.get(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={!!u}
                    onClick={() => {
                      onPick(classLabel(s), s.name);
                      onClose();
                    }}
                    className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3 text-left ${
                      u ? 'border-slate-100 bg-slate-100 text-slate-400' : 'border-slate-200 bg-white active:bg-blue-50'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold">{s.name}</span>
                      <span className="block truncate text-xs">
                        {gradeLabel(s.grade)}
                        {s.class_name ? `・${s.class_name}` : ''}・{s.gender === 'male' ? '男' : '女'}
                      </span>
                    </span>
                    {u && <span className="shrink-0 whitespace-nowrap text-xs font-bold text-orange-600">已排入{u}</span>}
                  </button>
                </li>
              );
            })}
            {list.length === 0 && (
              <li className="p-4 text-center text-sm font-bold text-slate-500">
                沒有符合的學生{!showAll ? '，可勾選「顯示全部」或手動輸入' : ''}
              </li>
            )}
            {list.length > LIMIT && (
              <li className="p-2 text-center text-xs text-slate-500">還有 {list.length - LIMIT} 位，請輸入姓名縮小範圍</li>
            )}
          </ul>
        )}

        <details className="rounded-xl border border-slate-200 p-3" open={all.length === 0}>
          <summary className="flex min-h-[40px] cursor-pointer items-center gap-2 text-sm font-black text-slate-700">
            <UserPlus size={16} /> 不在名冊？手動輸入
          </summary>
          <div className="mt-2 flex gap-2">
            <input
              value={mCls}
              onChange={(e) => setMCls(e.target.value)}
              placeholder="班級（選填）"
              className="min-h-[48px] w-28 rounded-xl border border-slate-300 px-3"
            />
            <input
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder="姓名"
              className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-slate-300 px-3"
            />
          </div>
          <Btn
            tone="primary"
            className="mt-2 w-full"
            disabled={!mName.trim()}
            onClick={() => {
              onPick(mCls.trim(), mName.trim());
              onClose();
            }}
          >
            使用這個名字
          </Btn>
        </details>

        {(lane.student_name || lane.class_name) && (
          <Btn
            className="w-full"
            onClick={() => {
              onPick('', '');
              onClose();
            }}
          >
            <Eraser size={16} /> 清空這一道
          </Btn>
        )}
      </div>
    </Modal>
  );
}
