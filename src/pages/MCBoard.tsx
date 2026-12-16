import { useEffect, useMemo, useState } from 'react';
import { Copy, Flag, Trophy } from 'lucide-react';
import type { EventRow, GenderType } from '../lib/types';
import {
  awardRows,
  awardText,
  checkInText,
  eventResults,
  fmtTimeShort,
  fullEventName,
  gradeOf,
  STATUS_SHORT,
  getIndex,
  type Index,
} from '../lib/logic';
import { copyText } from '../lib/clipboard';
import { useDB } from '../store/store';
import { Btn, Chip, EventTitle, Medal } from '../components/ui';
import { RankTable } from './RankingPage';

/** 最近一次有成績異動的時間（用來找「最新完成項目」） */
function lastActivity(idx: Index, ev: EventRow): number {
  let t = 0;
  for (const h of idx.heatsByEvent[ev.id] ?? [])
    for (const l of idx.lanesByHeat[h.id] ?? []) if (l.time_ms != null) t = Math.max(t, l.updated_at);
  return t;
}

const SCALES = [
  { label: '標準', px: 16 },
  { label: '大字', px: 22 },
  { label: '特大', px: 30 },
];

/**
 * 起點檢錄／看板（唯讀；原司儀台）：
 * 不含任何計時或編輯控制項；資料由 Supabase Realtime 即時推入（見 store/sync.ts），
 * 計時員一按完，這裡就會自動更新。
 */
export default function MCBoard() {
  const db = useDB();
  const idx = getIndex(db);
  const [gender, setGender] = useState<GenderType | 'all'>('all');
  const [grade, setGrade] = useState('all');
  const [latestOnly, setLatestOnly] = useState(false);
  const [scale, setScale] = useState(0);

  // 大字體廣播檢視：直接縮放 root font-size，Tailwind 的 rem 單位會整體跟著放大
  useEffect(() => {
    document.documentElement.style.fontSize = `${SCALES[scale].px}px`;
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [scale]);

  const grades = useMemo(() => [...new Set(idx.events.map(gradeOf))], [idx]);
  const latestId = useMemo(() => {
    let best: { id: string; t: number } | null = null;
    for (const e of idx.events) {
      const t = lastActivity(idx, e);
      if (t > 0 && (!best || t > best.t)) best = { id: e.id, t };
    }
    return best?.id ?? null;
  }, [idx]);

  let events = idx.events.filter(
    (e) => (gender === 'all' || e.gender_type === gender) && (grade === 'all' || gradeOf(e) === grade),
  );
  if (latestOnly) events = events.filter((e) => e.id === latestId);

  return (
    <div className="mx-auto max-w-4xl space-y-3 p-3 pb-6">
      <div className="space-y-2">
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          <Chip active={gender === 'all'} onClick={() => setGender('all')}>全部</Chip>
          <Chip active={gender === 'male'} onClick={() => setGender('male')}>男子組</Chip>
          <Chip active={gender === 'female'} onClick={() => setGender('female')}>女子組</Chip>
          <Chip active={gender === 'mixed'} onClick={() => setGender('mixed')}>男女混合</Chip>
        </div>
        {grades.length > 1 && (
          <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
            <Chip active={grade === 'all'} onClick={() => setGrade('all')}>全部年級</Chip>
            {grades.map((g) => (
              <Chip key={g} active={grade === g} onClick={() => setGrade(g)}>{g}</Chip>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={latestOnly} onClick={() => setLatestOnly(!latestOnly)}>只看最新完成項目</Chip>
          <span className="ml-auto flex gap-1">
            {SCALES.map((s, i) => (
              <Chip key={s.label} active={scale === i} onClick={() => setScale(i)}>{s.label}</Chip>
            ))}
          </span>
        </div>
      </div>

      {events.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-center text-lg font-bold">
          {latestOnly ? '還沒有任何項目完成計時' : '沒有符合條件的項目（資料若為空，請等待裁判端同步）'}
        </p>
      )}

      {events.map((ev) => (
        <EventPanel key={ev.id} ev={ev} idx={idx} isLatest={ev.id === latestId} />
      ))}
    </div>
  );
}

function EventPanel({ ev, idx, isLatest }: { ev: EventRow; idx: Index; isLatest: boolean }) {
  const res = eventResults(idx, ev);
  const awards = awardRows(ev, res);
  const checkInHeats = res.finalHeats.filter((h) =>
    (idx.lanesByHeat[h.id] ?? []).some((l) => l.student_name || l.class_name),
  );
  const prelimDone = res.prelimHeats.filter((h) => {
    const act = (idx.lanesByHeat[h.id] ?? []).filter((l) => l.status === 'normal' && (l.student_name || l.class_name));
    return act.length > 0 && act.every((l) => l.time_ms != null);
  }).length;

  return (
    <section className={`space-y-2 rounded-2xl border p-3 shadow-sm ${isLatest ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex flex-wrap items-center gap-2 text-xl">
        <EventTitle ev={ev} />
        {isLatest && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-black text-white">最新</span>}
      </div>

      {ev.race_format === 'prelim_to_final' && checkInHeats.length === 0 && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 font-bold text-amber-900">
          預賽進行中（{prelimDone}／{res.prelimHeats.length} 組完成），決賽名單尚未產生
        </p>
      )}

      {/* 決賽檢錄 */}
      {checkInHeats.map((h) => {
        const lanes = idx.lanesByHeat[h.id] ?? [];
        const text = checkInText(ev, h, lanes, checkInHeats.length > 1);
        return (
          <div key={h.id} className="rounded-xl border border-slate-300 p-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-lg font-black">
                <Flag size={18} className="text-orange-500" />決賽檢錄{checkInHeats.length > 1 ? `・${h.name}` : ''}
              </h3>
              <Btn size="sm" tone="primary" onClick={() => copyText(text, '已複製決賽檢錄名單')}>
                <Copy size={16} /> 複製決賽檢錄名單
              </Btn>
            </div>
            <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {lanes
                .filter((l) => l.student_name || l.class_name)
                .map((l) => (
                  <li
                    key={l.id}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${l.status !== 'normal' ? 'border-slate-200 bg-slate-100 text-slate-400 line-through' : 'border-slate-200'}`}
                  >
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-800 px-3 py-0.5 text-lg font-black leading-snug text-white">第 {l.lane_no} 道</span>
                    <span className="min-w-0 truncate text-lg font-bold">
                      {l.class_name} {l.student_name}
                    </span>
                    {l.status !== 'normal' && <span className="ml-auto shrink-0 whitespace-nowrap rounded-full bg-slate-600 px-2 text-xs font-black text-white">{STATUS_SHORT[l.status]}</span>}
                    {l.status === 'normal' && l.time_ms != null && (
                      <span className="ml-auto shrink-0 whitespace-nowrap font-mono font-black">{fmtTimeShort(l.time_ms)}</span>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        );
      })}

      {/* 最終頒獎 */}
      {res.finHasTimes && (
        <div className="rounded-xl border border-slate-300 p-2">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-lg font-black"><Trophy size={18} className="text-amber-500" />最終排名（前 {ev.award_count} 名）</h3>
            <Btn size="sm" tone="primary" onClick={() => copyText(awardText(ev, awards), '已複製最終頒獎名單')}>
              <Copy size={16} /> 複製最終頒獎名單
            </Btn>
          </div>
          <ul className="space-y-1">
            {awards.map((r) => (
              <li key={r.lane.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-2 py-1">
                <Medal rank={r.rank!} />
                <span className="text-xl font-black">
                  {r.lane.class_name} {r.lane.student_name}
                </span>
                <span className="ml-auto font-mono text-lg font-black tabular-nums">{fmtTimeShort(r.lane.time_ms)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 預賽成績（收合） */}
      {res.prelim && res.prelim.some((r) => r.rank != null) && (
        <details className="rounded-xl border border-slate-300 p-2">
          <summary className="min-h-[40px] cursor-pointer text-base font-black">預賽總排名（晉級前 {ev.qualify_count} 名）</summary>
          <div className="mt-2">
            <RankTable rows={res.prelim} award={0} qualify={ev.qualify_count} />
          </div>
        </details>
      )}
      <span className="sr-only">{fullEventName(ev)}</span>
    </section>
  );
}
