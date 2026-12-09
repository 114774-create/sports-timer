import { useMemo, useRef, useState } from 'react';
import { GraduationCap, History, Pencil, Plus, Search, Trash2, TriangleAlert, Upload, Download } from 'lucide-react';
import type { StudentRow } from '../lib/types';
import { gradeLabel, parseStudents, studentList } from '../lib/students';
import { readWorkbook } from '../lib/gridImport';
import { addStudent, deleteStudents, importStudents, loadSnapshot, replaceStudents, restoreSnapshot, updateStudent, useDB } from '../store/store';
import { buildStudentsBackup, download, parseStudentsBackup, stamp } from '../lib/exporter';
import { PromoteDialog } from '../components/PromoteDialog';
import { useSyncStatus } from '../store/sync';
import { Btn, Chip, Modal } from '../components/ui';
import { toast } from '../components/toastStore';

const PLACEHOLDER = `年級\t班級\t性別\t姓名
一年級\t1\t男\t王小明
一年級\t女\t林小美        ← 班級可省略（年級、性別、姓名）`;
const SHOW = 200;

export default function StudentsPanel() {
  const db = useDB();
  const sync = useSyncStatus();
  const all = studentList(db);
  const fileRef = useRef<HTMLInputElement>(null);
  const [grade, setGrade] = useState<number | 'all'>('all');
  const [sex, setSex] = useState<'all' | 'male' | 'female'>('all');
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(SHOW);
  const [form, setForm] = useState<StudentRow | 'new' | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [promoting, setPromoting] = useState(false);
  const [, bump] = useState(0);
  const backupRef = useRef<HTMLInputElement>(null);
  const snap = loadSnapshot();

  const activeN = useMemo(() => all.filter((s) => !s.is_archived).length, [all]);
  const archivedN = all.length - activeN;
  const grades = useMemo(() => [...new Set(all.filter((s) => !!s.is_archived === (view === 'archived')).map((s) => s.grade))].sort((a, b) => a - b), [all, view]);
  const kw = q.trim();
  const list = useMemo(
    () =>
      all.filter(
        (s) =>
          !!s.is_archived === (view === 'archived') &&
          (grade === 'all' || s.grade === grade) &&
          (sex === 'all' || s.gender === sex) &&
          (!kw || s.name.includes(kw) || s.class_name.includes(kw)),
      ),
    [all, grade, sex, kw, view],
  );

  const parsed = useMemo(
    () => (text.trim() ? parseStudents(text.split(/\r?\n/).map((l) => (l.includes('\t') ? l.split('\t') : l.split(/[,，\s]+/)))) : null),
    [text],
  );

  const doImport = () => {
    if (!parsed || parsed.students.length === 0) return toast('沒有可匯入的資料');
    if (
      mode === 'replace' &&
      !window.confirm(`這會先清除目前 ${activeN} 位在學學生，再匯入新名單的 ${parsed.students.length} 人（已畢業封存的紀錄保留）。確定覆蓋？`)
    )
      return;
    const r = importStudents(parsed.students, mode);
    toast(mode === 'replace' ? `已覆蓋全校名冊：共 ${r.added} 人` : `名冊已合併：新增 ${r.added} 人${r.updated ? `、更新 ${r.updated} 人` : ''}`);
    setText('');
  };

  const onBackupFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const list = parseStudentsBackup(await f.text());
      if (window.confirm(`匯入名冊備份（${list.length} 人）將取代目前整份名冊，確定？`)) {
        replaceStudents(list);
        toast(`已還原名冊：${list.length} 人`);
      }
    } catch {
      toast('無法讀取這個名冊備份檔');
    }
    if (backupRef.current) backupRef.current.value = '';
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const sheets = await readWorkbook(f);
      const rows = sheets.flatMap((s) => s.rows);
      setText(rows.map((r) => r.join('\t')).join('\n'));
    } catch {
      toast('無法讀取這個檔案');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const toggle = (id: string) => {
    const n = new Set(selected);
    n.has(id) ? n.delete(id) : n.add(id);
    setSelected(n);
  };

  return (
    <div className="space-y-4">
      {sync.studentsMissing && (
        <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" />
          <span>
            雲端的 sports_timer_students 資料表還沒建立，或缺少新欄位（is_archived）。名冊目前只存在這台裝置；請到 Supabase 重新執行最新的 supabase/schema.sql（可安全重跑），其他裝置才會同步到名冊。
          </span>
        </div>
      )}

      {/* 跨學年 */}
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <h2 className="text-lg font-black">跨學年管理</h2>
        <Btn size="lg" tone="primary" className="w-full" onClick={() => setPromoting(true)}>
          <GraduationCap size={20} /> 新學年全校升級
        </Btn>
        <p className="text-xs text-slate-500">六年級封存為畢業、一～五年級各升一級。執行前會預覽人數並需輸入確認。</p>
        <div className="grid grid-cols-2 gap-2">
          <Btn size="sm" onClick={() => download(`學生名冊備份_${stamp()}.json`, buildStudentsBackup(db), 'application/json')}>
            <Download size={16} /> 下載名冊備份
          </Btn>
          <Btn size="sm" onClick={() => backupRef.current?.click()}>
            <Upload size={16} /> 還原名冊備份
          </Btn>
          <input ref={backupRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => onBackupFile(e.target.files?.[0])} />
        </div>
        {snap && (
          <Btn
            size="sm"
            tone="orange"
            className="w-full"
            onClick={() => {
              if (window.confirm(`復原到「${snap.label}」的名冊（${new Date(snap.at).toLocaleString()}，${snap.students.length} 人）？目前名冊會被取代。`)) {
                restoreSnapshot();
                bump((n) => n + 1);
                toast('已復原到升級前的名冊');
              }
            }}
          >
            <History size={16} /> 復原到升級前（{new Date(snap.at).toLocaleDateString()}）
          </Btn>
        )}
      </section>

      {/* 匯入 */}
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <h2 className="text-lg font-black">匯入全校學生名單</h2>
        <p className="text-sm text-slate-600">
          從 Excel／Google 試算表貼上，或上傳 .xlsx。欄位順序可為 <b>年級, 班級, 性別, 姓名</b> 或 <b>年級, 性別, 姓名</b>（班級非必填）。同年級＋班級＋姓名重複匯入只會更新、不會重複新增。
        </p>
        <textarea
          className="min-h-[110px] w-full rounded-xl border border-slate-300 p-2 font-mono text-sm"
          placeholder={PLACEHOLDER}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {parsed && (
          <div className="text-sm font-bold">
            <span className="text-emerald-700">解析成功 {parsed.students.length} 位</span>
            {parsed.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-rose-600">
                {parsed.errors.slice(0, 5).map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {parsed.errors.length > 5 && <li>…還有 {parsed.errors.length - 5} 個錯誤</li>}
              </ul>
            )}
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 ${mode === 'append' ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>
            <input type="radio" name="impmode" className="mt-1 h-5 w-5" checked={mode === 'append'} onChange={() => setMode('append')} />
            <span>
              <span className="block text-sm font-black">新增／合併匯入</span>
              <span className="block text-xs text-slate-500">保留現有名單，只加入新學生（例：升級後只補匯入一年級新生）</span>
            </span>
          </label>
          <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 ${mode === 'replace' ? 'border-rose-500 bg-rose-50' : 'border-slate-200'}`}>
            <input type="radio" name="impmode" className="mt-1 h-5 w-5" checked={mode === 'replace'} onChange={() => setMode('replace')} />
            <span>
              <span className="block text-sm font-black">清空並覆蓋全校名冊</span>
              <span className="block text-xs text-slate-500">先清除舊的在學名單再匯入整份新名單（轉入、轉出、重新編班一次處理；已畢業紀錄保留）</span>
            </span>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Btn tone={mode === 'replace' ? 'danger' : 'primary'} disabled={!parsed?.students.length} onClick={doImport}>
            {mode === 'replace' ? '清空並覆蓋' : '新增／合併'}匯入
          </Btn>
          <Btn onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> 上傳 .xlsx
          </Btn>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
      </section>

      {/* 檢視 */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-black">{view === 'active' ? `在學名冊（${activeN}）` : `已畢業（${archivedN}）`}</h2>
          <Btn tone="primary" size="sm" onClick={() => setForm('new')}>
            <Plus size={16} /> 新增學生
          </Btn>
        </div>

        <div className="flex gap-2">
          <Chip active={view === 'active'} onClick={() => { setView('active'); setGrade('all'); setSelected(new Set()); }}>在學</Chip>
          <Chip active={view === 'archived'} onClick={() => { setView('archived'); setGrade('all'); setSelected(new Set()); }}>已畢業封存</Chip>
        </div>
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          <Chip active={grade === 'all'} onClick={() => setGrade('all')}>全部年級</Chip>
          {grades.map((g) => (
            <Chip key={g} active={grade === g} onClick={() => setGrade(g)}>
              {gradeLabel(g)}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={sex === 'all'} onClick={() => setSex('all')}>不分性別</Chip>
          <Chip active={sex === 'male'} onClick={() => setSex('male')}>男</Chip>
          <Chip active={sex === 'female'} onClick={() => setSex('female')}>女</Chip>
          <div className="relative min-w-[8rem] flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋姓名／班級" className="min-h-[40px] w-full rounded-full border border-slate-200 bg-white pl-9 pr-3 text-sm" />
          </div>
        </div>

        {selected.size > 0 && (
          <div className="flex items-center justify-between rounded-xl bg-rose-50 px-3 py-2">
            <span className="text-sm font-bold text-rose-700">已選 {selected.size} 位</span>
            <div className="flex gap-2">
              <Btn size="sm" onClick={() => setSelected(new Set())}>取消</Btn>
              <Btn
                size="sm"
                tone="danger"
                onClick={() => {
                  if (window.confirm(`刪除選取的 ${selected.size} 位學生？（已排進跑道的姓名不受影響）`)) {
                    deleteStudents([...selected]);
                    setSelected(new Set());
                  }
                }}
              >
                <Trash2 size={14} /> 刪除
              </Btn>
            </div>
          </div>
        )}

        {all.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-center text-sm font-bold text-slate-500">尚無學生。貼上名單匯入，或按「新增學生」。</p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {list.slice(0, limit).map((s) => (
                <li key={s.id} className="flex min-h-[52px] items-center gap-2 px-3">
                  <input type="checkbox" className="h-5 w-5 shrink-0" checked={selected.has(s.id)} onChange={() => toggle(s.id)} aria-label={`選取 ${s.name}`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{s.name}</div>
                    <div className="text-xs text-slate-500">
                      {gradeLabel(s.grade)}
                      {s.class_name ? `・${s.class_name}` : ''}
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${s.gender === 'male' ? 'bg-blue-100 text-blue-700' : 'bg-rose-100 text-rose-700'}`}>
                    {s.gender === 'male' ? '男' : '女'}
                  </span>
                  <button type="button" aria-label="編輯" onClick={() => setForm(s)} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 active:bg-slate-100">
                    <Pencil size={18} />
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="p-4 text-center text-sm font-bold text-slate-500">沒有符合的學生</li>}
            </ul>
            {list.length > limit && (
              <Btn className="w-full" onClick={() => setLimit(limit + SHOW)}>
                顯示更多（還有 {list.length - limit} 位）
              </Btn>
            )}
            <p className="text-xs text-slate-500">目前顯示 {Math.min(limit, list.length)}／{list.length} 位。勾選左側方塊可批次刪除。</p>
          </>
        )}
      </section>

      {promoting && <PromoteDialog onClose={() => setPromoting(false)} />}
      {form && <StudentForm s={form === 'new' ? null : form} onClose={() => setForm(null)} />}
    </div>
  );
}

function StudentForm({ s, onClose }: { s: StudentRow | null; onClose: () => void }) {
  const [grade, setGrade] = useState(s?.grade ?? 1);
  const [cls, setCls] = useState(s?.class_name ?? '');
  const [gender, setGender] = useState<'male' | 'female'>(s?.gender ?? 'male');
  const [name, setName] = useState(s?.name ?? '');
  const [archived, setArchived] = useState(!!s?.is_archived);

  const save = (more: boolean) => {
    if (!name.trim()) return toast('請輸入姓名');
    if (s) updateStudent(s.id, { grade, class_name: cls.trim(), gender, name: name.trim(), is_archived: archived });
    else addStudent({ grade, class_name: cls, gender, name });
    if (more && !s) {
      setName('');
      toast(`已新增 ${name.trim()}`);
    } else onClose();
  };

  const seg = (on: boolean) =>
    `min-h-[48px] flex-1 rounded-xl border text-sm font-bold ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`;
  return (
    <Modal title={s ? '編輯學生' : '新增學生'} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <span className="text-sm font-bold">年級</span>
          <div className="mt-1 grid grid-cols-6 gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((g) => (
              <button key={g} type="button" className={seg(grade === g)} onClick={() => setGrade(g)}>
                {['', '一', '二', '三', '四', '五', '六'][g]}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className={seg(gender === 'male')} onClick={() => setGender('male')}>男</button>
          <button type="button" className={seg(gender === 'female')} onClick={() => setGender('female')}>女</button>
        </div>
        <label className="block">
          <span className="text-sm font-bold">班級（選填）</span>
          <input className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={cls} onChange={(e) => setCls(e.target.value)} placeholder="例：1、301、甲班" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">姓名</span>
          <input className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {s && (
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="h-5 w-5" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
            已畢業（封存，不出現在排道選單）
          </label>
        )}
        <div className={`grid gap-2 ${s ? 'grid-cols-2' : 'grid-cols-3'}`}>
          <Btn size="lg" onClick={onClose}>取消</Btn>
          {!s && <Btn size="lg" onClick={() => save(true)}>存後再加</Btn>}
          <Btn size="lg" tone="primary" onClick={() => save(false)}>儲存</Btn>
        </div>
        {s && (
          <Btn
            tone="danger"
            className="w-full"
            onClick={() => {
              if (window.confirm(`刪除 ${s.name}？`)) {
                deleteStudents([s.id]);
                onClose();
              }
            }}
          >
            <Trash2 size={16} /> 刪除這位學生
          </Btn>
        )}
      </div>
    </Modal>
  );
}
