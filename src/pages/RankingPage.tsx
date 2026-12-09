import { useState } from 'react';
import { Copy, Download, Flag } from 'lucide-react';
import type { GenderType } from '../lib/types';
import { awardRows, awardText, eventResults, fmtTimeShort, fullEventName, getIndex, hasPerson, STATUS_CSV, type Ranked } from '../lib/logic';
import { buildCsv, download, stamp } from '../lib/exporter';
import { copyText } from '../lib/clipboard';
import { updateEvent, useDB } from '../store/store';
import { Btn, Chip, EventTitle, Medal } from '../components/ui';
import { FinalDialog } from '../components/FinalDialog';

export function RankTable({ rows, award, qualify }: { rows: Ranked[]; award: number; qualify?: number }) {
  if (rows.length === 0) return <p className="p-3 text-center font-bold text-slate-500">尚無成績</p>;
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-left">
        <thead className="bg-slate-800 text-white">
          <tr>
            <th className="px-2 py-2">名次</th>
            <th className="px-2 py-2">班級</th>
            <th className="px-2 py-2">姓名</th>
            <th className="px-2 py-2 text-right">成績</th>
            <th className="hidden px-2 py-2 sm:table-cell">組別／道</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const hi = r.rank != null && r.rank <= award;
            const bg =
              r.rank === 1 ? 'bg-amber-50' : r.rank === 2 ? 'bg-slate-100' : r.rank === 3 ? 'bg-orange-200' : hi ? 'bg-blue-50' : '';
            return (
              <tr key={r.lane.id} className={`border-t border-slate-200 ${bg}`}>
                <td className="px-2 py-2">
                  {r.rank != null ? <Medal rank={r.rank} /> : <span className="font-bold text-slate-500">{r.lane.status !== 'normal' ? STATUS_CSV[r.lane.status] : '未計時'}</span>}
                </td>
                <td className="px-2 py-2 text-lg">{r.lane.class_name}</td>
                <td className="px-2 py-2 text-lg font-black">{r.lane.student_name}</td>
                <td className="px-2 py-2 text-right font-mono text-lg font-black tabular-nums">{fmtTimeShort(r.lane.time_ms) || '—'}</td>
                <td className="hidden px-2 py-2 text-sm sm:table-cell">
                  {r.heat.name}・{r.lane.lane_no} 道
                  {qualify != null && r.rank != null && r.rank <= qualify && (
                    <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">晉級</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function RankingPage() {
  const db = useDB();
  const idx = getIndex(db);
  const [gender, setGender] = useState<GenderType | 'all'>('all');
  const [eventId, setEventId] = useState<string | null>(null);
  const [finalOpen, setFinalOpen] = useState(false);

  const events = idx.events.filter((e) => gender === 'all' || e.gender_type === gender);
  const ev = events.find((e) => e.id === eventId) ?? events[0];
  if (!ev)
    return <div className="p-6 text-center text-xl font-bold">尚無項目。請先到「名單」頁匯入或載入範例。</div>;

  const res = eventResults(idx, ev);
  const awards = awardRows(ev, res);
  const isPrelimFmt = ev.race_format === 'prelim_to_final';
  const hasFinal = res.finalHeats.length > 0;
  const allLanes = (idx.heatsByEvent[ev.id] ?? []).flatMap((heat) => (idx.lanesByHeat[heat.id] ?? []).map((lane) => ({ heat, lane })));
  const absentees = allLanes.filter(({ lane }) => hasPerson(lane) && lane.status !== 'normal');
  const substituted = allLanes.filter(({ heat, lane }) => heat.stage === 'final' && lane.note.includes('遞補'));

  return (
    <div className="mx-auto max-w-4xl space-y-3 p-3 pb-6">
      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
        <Chip active={gender === 'all'} onClick={() => setGender('all')}>全部</Chip>
        <Chip active={gender === 'male'} onClick={() => setGender('male')}>男子組</Chip>
        <Chip active={gender === 'female'} onClick={() => setGender('female')}>女子組</Chip>
        <Chip active={gender === 'mixed'} onClick={() => setGender('mixed')}>男女混合</Chip>
      </div>
      <select
        className="min-h-[52px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-bold shadow-sm"
        value={ev.id}
        onChange={(e) => setEventId(e.target.value)}
      >
        {events.map((e) => (
          <option key={e.id} value={e.id}>{fullEventName(e)}</option>
        ))}
      </select>

      <div className="flex flex-wrap items-center gap-2 text-xl">
        <EventTitle ev={ev} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">頒獎取前</span>
        {[3, 5, 6, 8].map((n) => (
          <Chip key={n} active={ev.award_count === n} onClick={() => updateEvent(ev.id, { award_count: n })}>
            {n} 名
          </Chip>
        ))}
      </div>

      {/* 決賽／總排名 */}
      <section>
        <h2 className="mb-1 flex items-center gap-1.5 text-lg font-black">
          <Flag size={20} className="text-orange-500" />{isPrelimFmt ? '決賽排名' : '總排名（直接決賽）'}
        </h2>
        {isPrelimFmt && !hasFinal ? (
          <div className="rounded-xl border-2 border-dashed border-slate-300 p-4 text-center">
            <p className="mb-2 font-bold">尚未產生決賽。預賽完成後，一鍵取前 {ev.qualify_count} 名並依名次排進決賽跑道。</p>
            <Btn tone="orange" onClick={() => setFinalOpen(true)}>產生決賽名單與跑道</Btn>
          </div>
        ) : (
          <RankTable rows={res.fin ?? []} award={ev.award_count} />
        )}
        {res.finHasTimes && (
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Btn size="lg" tone="primary" onClick={() => copyText(awardText(ev, awards), '已複製得獎名單')}>
              <Copy size={18} /> 複製得獎名單（貼 LINE）
            </Btn>
            <Btn size="lg" onClick={() => download(`成績_${stamp()}.csv`, buildCsv(db), 'text/csv;charset=utf-8')}>
              <Download size={18} /> 匯出完整成績 CSV
            </Btn>
          </div>
        )}
      </section>

      {/* 預賽合併排名 */}
      {isPrelimFmt && res.prelim && (
        <section>
          <h2 className="mb-1 text-lg font-black">預賽總排名（所有組合併）</h2>
          <RankTable rows={res.prelim} award={0} qualify={ev.qualify_count} />
          {hasFinal && (
            <div className="mt-2">
              <Btn onClick={() => setFinalOpen(true)}>重新產生決賽</Btn>
            </div>
          )}
        </section>
      )}

      {/* 棄賽／未完賽紀錄：不計名次、不參與晉級，留存備查 */}
      {absentees.length > 0 && (
        <section>
          <h2 className="mb-1 text-lg font-black">棄賽／未完賽紀錄（不計名次）</h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {absentees.map(({ heat, lane }) => (
              <li key={lane.id} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-black">{[lane.class_name, lane.student_name].filter(Boolean).join(' ') || '（未填）'}</span>
                  <span className="ml-2 text-slate-500">
                    {heat.stage === 'prelim' ? '預賽' : '決賽'}・{heat.name}・第 {lane.lane_no} 道
                  </span>
                </span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-black ${lane.status === 'DNS' ? 'bg-slate-600 text-white' : 'bg-amber-600 text-white'}`}>
                  {STATUS_CSV[lane.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {substituted.length > 0 && (
        <section>
          <h2 className="mb-1 text-lg font-black">決賽遞補紀錄</h2>
          <ul className="space-y-1 rounded-2xl border border-slate-200 bg-white p-3 text-sm shadow-sm">
            {substituted.map(({ heat, lane }) => (
              <li key={lane.id}>
                {heat.name}第 {lane.lane_no} 道：{lane.student_name}　<span className="text-slate-500">{lane.note}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!res.finHasTimes && (
        <Btn size="lg" onClick={() => download(`成績_${stamp()}.csv`, buildCsv(db), 'text/csv;charset=utf-8')}>
          <Download size={18} /> 匯出完整成績 CSV
        </Btn>
      )}

      {finalOpen && <FinalDialog eventId={ev.id} onClose={() => setFinalOpen(false)} />}
    </div>
  );
}
