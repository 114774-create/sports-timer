import { useMemo, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { getIndex } from '../lib/logic';
import { classLabel, eventFilterLabel, matchesEvent, activeStudents, usedInEvent } from '../lib/students';
import { assignHeatsFromGroups, useDB } from '../store/store';
import { Btn, Chip, Modal } from './ui';
import { toast } from './toastStore';

/** n 人、每組最多 m 人 → 盡量平均：10 人、上限 4 → 4,3,3 */
export function splitEven<T>(items: T[], max: number): T[][] {
  if (items.length === 0) return [];
  const k = Math.ceil(items.length / Math.max(1, max));
  const base = Math.floor(items.length / k);
  const extra = items.length % k;
  const out: T[][] = [];
  let p = 0;
  for (let i = 0; i < k; i++) {
    const size = base + (i < extra ? 1 : 0);
    out.push(items.slice(p, p + size));
    p += size;
  }
  return out;
}

function shuffled<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** 從名冊一鍵分組排道：符合年級＋性別的學生平均拆成數組，依序填入第 1、2、3… 道 */
export function AutoAssignDialog({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const db = useDB();
  const idx = getIndex(db);
  const ev = idx.eventsById[eventId];
  const all = activeStudents(db);
  const stage = ev?.race_format === 'prelim_to_final' ? 'prelim' : 'final';

  const existingHeats = ev ? (idx.heatsByEvent[ev.id] ?? []).filter((h) => h.stage === stage) : [];
  const existingLanes = existingHeats.flatMap((h) => idx.lanesByHeat[h.id] ?? []);
  const hasPeople = existingLanes.some((l) => l.student_name.trim() || l.class_name.trim());
  const hasTimes = existingLanes.some((l) => l.time_ms != null);

  const [max, setMax] = useState(Math.min(5, ev?.lane_count ?? 5));
  const [showAll, setShowAll] = useState(false);
  const [random, setRandom] = useState(false);
  const [seed, setSeed] = useState(0);
  const [replace, setReplace] = useState(!hasPeople);

  const pool = useMemo(() => (ev ? all.filter((s) => showAll || matchesEvent(s, ev)) : []), [all, ev, showAll]);
  const candidates = useMemo(() => {
    if (!ev) return [];
    const used = replace ? new Map<string, string>() : usedInEvent(idx, all, ev.id, stage);
    const list = pool.filter((s) => !used.has(s.id));
    return random ? shuffled(list) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, replace, random, seed, idx, all, ev, stage]);
  const groups = useMemo(() => splitEven(candidates, max), [candidates, max]);

  if (!ev) return null;

  const go = () => {
    if (groups.length === 0) return toast('沒有可排入的學生');
    if (replace && hasTimes && !window.confirm('這會刪除目前各組已記錄的秒數，確定重排？')) return;
    assignHeatsFromGroups(
      ev.id,
      groups.map((g) => g.map((s) => ({ class_name: classLabel(s), student_name: s.name }))),
      replace,
    );
    toast(`已排入 ${candidates.length} 人、${groups.length} 組`);
    onClose();
  };

  return (
    <Modal title="從名冊一鍵分組排道" onClose={onClose} wide>
      <div className="space-y-3">
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <div className="font-black">{ev.name}</div>
          <div className="text-xs text-slate-500">
            {showAll ? '全部學生' : eventFilterLabel(ev)}：名冊內共 {pool.length} 人
            {!replace && pool.length !== candidates.length ? `，其中 ${pool.length - candidates.length} 人已排入` : ''}
          </div>
        </div>

        {all.length === 0 && (
          <p className="rounded-xl border-2 border-dashed border-slate-300 p-3 text-center text-sm font-bold text-slate-500">
            尚未建立學生名冊，請先到「全校學生名冊」匯入。
          </p>
        )}

        <div>
          <div className="mb-1 text-sm font-bold">每組上限人數</div>
          <div className="flex flex-wrap items-center gap-2">
            {[3, 4, 5, 6, 8].map((n) => (
              <Chip key={n} active={max === n} onClick={() => setMax(n)}>
                {n} 人
              </Chip>
            ))}
            <input
              type="number"
              min={1}
              max={16}
              value={max}
              onChange={(e) => setMax(Math.min(16, Math.max(1, parseInt(e.target.value, 10) || 1)))}
              className="min-h-[40px] w-20 rounded-xl border border-slate-300 px-2 text-center"
            />
          </div>
          {max > ev.lane_count && <p className="mt-1 text-xs font-bold text-orange-600">超過目前 {ev.lane_count} 道，產生時會自動增加跑道數</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Chip active={!random} onClick={() => setRandom(false)}>依名冊順序</Chip>
          <Chip active={random} onClick={() => setRandom(true)}>隨機打散</Chip>
          {random && (
            <button type="button" onClick={() => setSeed(seed + 1)} className="flex min-h-[40px] items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-sm font-bold">
              <Shuffle size={16} /> 重新打散
            </button>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" className="h-5 w-5" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          包含其他年級／性別（顯示全部學生）
        </label>
        <label className="flex items-start gap-2 text-sm font-bold">
          <input type="checkbox" className="mt-0.5 h-5 w-5" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          <span>
            先清除本項目現有的{stage === 'prelim' ? '預賽' : ''}組別再重排
            <span className="block text-xs font-normal text-slate-500">
              不勾選＝只把「尚未排入」的學生接在現有組別後面
              {hasTimes && replace ? '（現有秒數會一併刪除）' : ''}
            </span>
          </span>
        </label>

        <div>
          <div className="mb-1 text-sm font-black">預覽：{groups.length} 組・{candidates.length} 人</div>
          <ul className="max-h-[28dvh] space-y-1.5 overflow-y-auto">
            {groups.map((g, i) => (
              <li key={i} className="rounded-xl border border-slate-200 bg-white p-2 text-sm">
                <span className="mr-2 font-black">第 {i + 1} 組</span>
                {g.map((s, k) => (
                  <span key={s.id} className="mr-2 whitespace-nowrap">
                    <span className="text-slate-400">{k + 1}</span> {s.name}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Btn size="lg" onClick={onClose}>取消</Btn>
          <Btn size="lg" tone="green" disabled={groups.length === 0} onClick={go}>產生 {groups.length} 組</Btn>
        </div>
      </div>
    </Modal>
  );
}
