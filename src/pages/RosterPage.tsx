import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, UserSearch, UserX, Wand2 } from 'lucide-react';
import { markLane } from '../components/substituteStore';
import type { EventRow, GenderType, LaneRow, RaceFormat } from '../lib/types';
import { fullEventName, getIndex, hasPerson, STATUS_SHORT } from '../lib/logic';
import { parseImport } from '../lib/importer';
import { sampleText } from '../lib/sample';
import {
  addHeat,
  createEvent,
  deleteEvent,
  deleteHeat,
  editLane,
  importRows,
  movePerson,
  renameHeat,
  updateEvent,
  useDB,
} from '../store/store';
import { Btn, EventTitle, Modal } from '../components/ui';
import { FinalDialog } from '../components/FinalDialog';
import { GridImportPanel } from '../components/GridImportPanel';
import { StudentPicker } from '../components/StudentPicker';
import { AutoAssignDialog } from '../components/AutoAssignDialog';
import StudentsPanel from './StudentsPanel';
import { toast } from '../components/toastStore';

const PLACEHOLDER = `項目名稱\t性別\t賽制\t組別\t跑道\t班級\t姓名
三年級 60 公尺\t男\t預賽\t第一組\t1\t301\t王小明
三年級 60 公尺\t男\t預賽\t第一組\t2\t302\t李大華
一年級 50 公尺\t混合\t直接決賽\t第一組\t1\t101\t林小安`;

export default function RosterPage() {
  const db = useDB();
  const [tab, setTab] = useState<'schedule' | 'students'>('schedule');
  const n = Object.values(db.students).filter((s) => !s.is_archived).length;
  const seg = (on: boolean) =>
    `h-10 flex-1 rounded-full text-sm font-black ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`;
  return (
    <div className="mx-auto max-w-5xl space-y-3 p-3 pb-6">
      <div className="flex rounded-full bg-slate-200 p-1">
        <button type="button" className={seg(tab === 'schedule')} onClick={() => setTab('schedule')}>賽程與跑道</button>
        <button type="button" className={seg(tab === 'students')} onClick={() => setTab('students')}>全校學生名冊（{n}）</button>
      </div>
      {tab === 'schedule' ? <ScheduleTab /> : <StudentsPanel />}
    </div>
  );
}

function ScheduleTab() {
  const db = useDB();
  const idx = getIndex(db);
  const [text, setText] = useState('');
  const [formFor, setFormFor] = useState<EventRow | 'new' | null>(null);
  const [finalFor, setFinalFor] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [assignFor, setAssignFor] = useState<string | null>(null);

  const parsed = text.trim() ? parseImport(text) : null;
  const hasData = idx.events.length > 0;

  const doImport = (mode: 'append' | 'replace') => {
    if (!parsed || parsed.rows.length === 0) return toast('沒有可匯入的資料');
    importRows(parsed.rows, mode);
    toast(`已匯入 ${parsed.rows.length} 筆跑道資料`);
    setText('');
  };

  const loadSample = (mode: 'append' | 'replace') => {
    importRows(parseImport(sampleText()).rows, mode);
    toast('已載入範例資料（3 個項目）');
  };

  return (
    <div className="space-y-4">
      <GridImportPanel />

      {/* 直式批次匯入（備用） */}
      <details className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <summary className="flex min-h-[40px] cursor-pointer items-center text-base font-black">直式批次匯入（備用）</summary>
        <div className="mt-2">
        <h2 className="mb-1 text-lg font-black">批次匯入（從 Excel／Google Sheets 直接貼上）</h2>
        <p className="mb-2 text-sm">
          欄位順序：<b>項目名稱, 性別(男/女/混合), 賽制(預賽/直接決賽), 組別, 跑道, 班級, 姓名</b>
          。預賽項目的「組別」為預賽各組；決賽跑道由系統依預賽名次自動產生。
        </p>
        <textarea
          className="min-h-[140px] w-full rounded-xl border border-slate-200 bg-slate-50 p-2 font-mono text-sm"
          placeholder={PLACEHOLDER}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {parsed && (
          <div className="my-2 text-sm font-bold">
            <span className="text-emerald-700">解析成功 {parsed.rows.length} 筆</span>
            {parsed.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-rose-600">
                {parsed.errors.slice(0, 6).map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {parsed.errors.length > 6 && <li>…還有 {parsed.errors.length - 6} 個錯誤</li>}
              </ul>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Btn tone="primary" disabled={!parsed?.rows.length} onClick={() => doImport('append')}>
            加入／更新
          </Btn>
          <Btn
            tone="danger"
            disabled={!parsed?.rows.length}
            onClick={() => window.confirm('這會清除目前全部賽程與成績，確定取代？') && doImport('replace')}
          >
            取代全部
          </Btn>
          <Btn onClick={() => loadSample('append')}>載入範例資料</Btn>
          {hasData && (
            <Btn
              onClick={() => window.confirm('清除目前全部資料並載入範例？') && loadSample('replace')}
            >
              範例（取代全部）
            </Btn>
          )}
        </div>
      </div>
      </details>

      {/* 項目列表 */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-black">比賽項目（{idx.events.length}）</h2>
        <Btn tone="primary" onClick={() => setFormFor('new')}><Plus size={18} /> 新增項目</Btn>
      </div>

      {idx.events.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-center text-lg font-bold">
          尚無項目。貼上名單匯入，或按「載入範例資料」。
        </p>
      )}

      {idx.events.map((ev) => {
        const heats = idx.heatsByEvent[ev.id] ?? [];
        return (
          <details key={ev.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm" open={idx.events.length <= 3}>
            <summary className="flex min-h-[56px] cursor-pointer flex-wrap items-center gap-2 p-3 text-lg">
              <EventTitle ev={ev} />
              <span className="text-sm text-slate-600">{heats.length} 組・{ev.lane_count} 道</span>
            </summary>
            <div className="space-y-3 border-t border-slate-200 p-3">
              <div className="flex flex-wrap gap-2">
                <Btn size="sm" onClick={() => setFormFor(ev)}>項目設定</Btn>
                <Btn size="sm" tone="primary" onClick={() => setAssignFor(ev.id)}>
                  <Wand2 size={14} /> 從名冊排道
                </Btn>
                {ev.race_format === 'prelim_to_final' && (
                  <Btn size="sm" tone="orange" onClick={() => setFinalFor(ev.id)}>產生決賽名單與跑道</Btn>
                )}
                <Btn size="sm" onClick={() => addHeat(ev.id)}><Plus size={16} /> 新增一組</Btn>
                <Btn
                  size="sm"
                  tone={confirmDel === ev.id ? 'danger' : 'default'}
                  onClick={() => {
                    if (confirmDel === ev.id) {
                      deleteEvent(ev.id);
                      setConfirmDel(null);
                    } else {
                      setConfirmDel(ev.id);
                      setTimeout(() => setConfirmDel(null), 3500);
                    }
                  }}
                >
                  {confirmDel === ev.id ? '再按一次刪除整個項目' : '刪除項目'}
                </Btn>
              </div>

              {heats.map((h) => {
                const lanes = idx.lanesByHeat[h.id] ?? [];
                return (
                  <div key={h.id} className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <div className="mb-2 flex items-center gap-2">
                      <input
                        key={h.name}
                        className="min-h-[44px] w-40 rounded-lg border border-slate-300 px-2 text-base font-black"
                        defaultValue={h.name}
                        onBlur={(e) => e.target.value.trim() && e.target.value !== h.name && renameHeat(h.id, e.target.value.trim())}
                      />
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                        {h.stage === 'prelim' ? '預賽' : '決賽'}
                      </span>
                      <div className="flex-1" />
                      <Btn
                        size="sm"
                        onClick={() => window.confirm(`刪除「${h.name}」及其成績？`) && deleteHeat(h.id)}
                      >
                        刪除此組
                      </Btn>
                    </div>
                    <ul className="space-y-1">
                      {lanes.map((l) => (
                        <LaneRowEditor key={l.id} lane={l} isFirst={l.lane_no === 1} isLast={l.lane_no === lanes[lanes.length - 1].lane_no} />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}

      {formFor && <EventForm ev={formFor === 'new' ? null : formFor} onClose={() => setFormFor(null)} />}
      {finalFor && <FinalDialog eventId={finalFor} onClose={() => setFinalFor(null)} />}
      {assignFor && <AutoAssignDialog eventId={assignFor} onClose={() => setAssignFor(null)} />}
    </div>
  );
}

function LaneRowEditor({ lane, isFirst, isLast }: { lane: LaneRow; isFirst: boolean; isLast: boolean }) {
  const [picking, setPicking] = useState(false);
  const inp = 'min-h-[44px] min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-base';
  const out = lane.status !== 'normal';
  const person = hasPerson(lane);
  const smallBtn = 'flex h-10 items-center justify-center gap-1 rounded-lg border px-2 text-sm font-bold active:brightness-95 disabled:opacity-30';
  return (
    <li className={`rounded-xl p-1.5 ${out ? 'bg-slate-100' : ''}`}>
      <div className="flex items-center gap-1">
        <span className="w-9 shrink-0 text-center text-base font-black text-blue-900">{lane.lane_no}</span>
        <input
          key={'c' + lane.updated_at}
          className={`${inp} w-16 shrink-0 ${out ? 'text-slate-400 line-through' : ''}`}
          placeholder="班級"
          defaultValue={lane.class_name}
          onBlur={(e) => e.target.value !== lane.class_name && editLane(lane.id, { class_name: e.target.value.trim() })}
        />
        <input
          key={'n' + lane.updated_at}
          className={`${inp} flex-1 ${out ? 'text-slate-400 line-through' : ''}`}
          placeholder="姓名（可從名冊挑選）"
          defaultValue={lane.student_name}
          onBlur={(e) => e.target.value !== lane.student_name && editLane(lane.id, { student_name: e.target.value.trim() })}
        />
      </div>
      <div className="mt-1 flex items-center gap-1 pl-10">
        <button
          type="button"
          onClick={() => setPicking(true)}
          className={`${smallBtn} border-blue-200 bg-blue-50 text-blue-700`}
          aria-label={`從名冊挑選第 ${lane.lane_no} 道`}
        >
          <UserSearch size={18} /> 名冊
        </button>
        <button type="button" disabled={isFirst} onClick={() => movePerson(lane.heat_id, lane.lane_no, -1)} className={`${smallBtn} w-10 border-slate-300 bg-white text-slate-700`} aria-label="與上一道對調">
          <ArrowUp size={16} />
        </button>
        <button type="button" disabled={isLast} onClick={() => movePerson(lane.heat_id, lane.lane_no, 1)} className={`${smallBtn} w-10 border-slate-300 bg-white text-slate-700`} aria-label="與下一道對調">
          <ArrowDown size={16} />
        </button>
        <span className="flex-1" />
        {out && <span className="whitespace-nowrap rounded-full bg-slate-600 px-2 py-0.5 text-xs font-black text-white">{STATUS_SHORT[lane.status]}</span>}
        {out ? (
          <button type="button" onClick={() => markLane(lane.id, 'normal')} className={`${smallBtn} border-emerald-600 bg-emerald-600 text-white`}>
            <RotateCcw size={16} /> 恢復出賽
          </button>
        ) : (
          <button
            type="button"
            disabled={!person}
            onClick={() => markLane(lane.id, 'DNS')}
            className={`${smallBtn} border-slate-300 bg-white text-slate-700`}
            aria-label={`第 ${lane.lane_no} 道標記缺席／棄賽`}
          >
            <UserX size={16} /> 棄賽
          </button>
        )}
      </div>
      {picking && (
        <StudentPicker
          lane={lane}
          onClose={() => setPicking(false)}
          onPick={(cls, name) => editLane(lane.id, { class_name: cls, student_name: name })}
        />
      )}
    </li>
  );
}

function EventForm({ ev, onClose }: { ev: EventRow | null; onClose: () => void }) {
  const [name, setName] = useState(ev?.name ?? '');
  const [gender, setGender] = useState<GenderType>(ev?.gender_type ?? 'male');
  const [format, setFormat] = useState<RaceFormat>(ev?.race_format ?? 'prelim_to_final');
  const [qualify, setQualify] = useState(ev?.qualify_count ?? 5);
  const [lanes, setLanes] = useState(ev?.lane_count ?? 8);

  const save = () => {
    if (!name.trim()) return toast('請輸入項目名稱');
    if (ev) {
      updateEvent(ev.id, {
        name: name.trim(),
        gender_type: gender,
        race_format: format,
        qualify_count: Math.max(1, qualify),
        lane_count: Math.max(1, lanes),
      });
    } else {
      createEvent({
        name,
        gender_type: gender,
        race_format: format,
        qualify_count: Math.max(1, qualify),
        lane_count: Math.max(format === 'prelim_to_final' ? qualify : 1, lanes),
      });
    }
    onClose();
  };

  const seg = (active: boolean, color = 'bg-slate-900 text-white') =>
    `min-h-[48px] flex-1 rounded-xl border border-slate-300 px-2 text-sm font-bold ${active ? color : 'bg-white text-slate-700'}`;

  return (
    <Modal title={ev ? `項目設定：${fullEventName(ev)}` : '新增比賽項目'} onClose={onClose}>
      <div className="space-y-3">
        <label className="block">
          <span className="text-sm font-bold">項目名稱（例：三年級 60 公尺）</span>
          <input className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div>
          <span className="text-sm font-bold">性別組別</span>
          <div className="mt-1 flex gap-2">
            <button type="button" className={seg(gender === 'male', 'bg-blue-600 text-white border-blue-600')} onClick={() => setGender('male')}>男子組</button>
            <button type="button" className={seg(gender === 'female', 'bg-rose-500 text-white')} onClick={() => setGender('female')}>女子組</button>
            <button type="button" className={seg(gender === 'mixed', 'bg-purple-600 text-white')} onClick={() => setGender('mixed')}>男女混合</button>
          </div>
        </div>
        <div>
          <span className="text-sm font-bold">賽制</span>
          <div className="mt-1 flex gap-2">
            <button type="button" className={seg(format === 'prelim_to_final')} onClick={() => setFormat('prelim_to_final')}>預賽＋決賽</button>
            <button type="button" className={seg(format === 'direct_final')} onClick={() => setFormat('direct_final')}>直接決賽</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {format === 'prelim_to_final' && (
            <label className="block">
              <span className="text-sm font-bold">晉級決賽人數</span>
              <input type="number" min={1} max={16} className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={qualify} onChange={(e) => setQualify(parseInt(e.target.value, 10) || 1)} />
            </label>
          )}
          <label className="block">
            <span className="text-sm font-bold">跑道數</span>
            <input type="number" min={1} max={16} className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={lanes} onChange={(e) => setLanes(parseInt(e.target.value, 10) || 1)} />
          </label>
        </div>
        {ev && ev.race_format !== format && (
          <p className="text-sm font-bold text-rose-600">提醒：變更賽制不會自動調整既有的組別，建議先清空後重建。</p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Btn size="lg" onClick={onClose}>取消</Btn>
          <Btn size="lg" tone="primary" onClick={save}>儲存</Btn>
        </div>
      </div>
    </Modal>
  );
}
