import { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, TriangleAlert, Upload } from 'lucide-react';
import { looksLikeGrid, parseGridSheets, planGrid, readWorkbook, textToCells, type SheetData } from '../lib/gridImport';
import { getIndex } from '../lib/logic';
import { activeStudents } from '../lib/students';
import { importGrid, useDB } from '../store/store';
import { Btn, FormatBadge, GenderBadge } from './ui';
import { toast } from './toastStore';

const PLACEHOLDER = `把 Excel / Google 試算表的橫向跑道表整張選取複製，直接貼在這裡：

一年級60公尺預賽男子組
\t第一跑道\t第二跑道\t第三跑道\t第四跑道\t第五跑道
姓名\t童昱齊\t尤嵩允\t蘇宸漢\t陳盈佐\t
秒數`;

/** 橫向跑道表匯入：貼上 或 上傳 .xlsx（自動掃描所有工作表）→ 預覽 → 確認匯入 */
export function GridImportPanel() {
  const db = useDB();
  const idx = getIndex(db);
  const students = activeStudents(db);
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ name: string; sheets: SheetData[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Record<number, boolean> | null>(null);

  const sheets: SheetData[] | null = useMemo(() => {
    if (file) return file.sheets;
    if (text.trim()) return [{ sheet: '貼上內容', rows: textToCells(text) }];
    return null;
  }, [file, text]);

  const parsed = useMemo(() => (sheets ? parseGridSheets(sheets) : null), [sheets]);
  const plans = useMemo(() => (parsed ? planGrid(parsed.events, students) : []), [parsed, students]);
  const exists = useMemo(
    () => plans.map((p) => idx.events.some((e) => e.name === p.name && e.gender_type === p.gender)),
    [plans, idx.events],
  );
  useEffect(() => setPicked(null), [parsed]);
  const isOn = (i: number) => picked?.[i] ?? !exists[i]; // 已存在的項目預設不匯入（避免覆蓋成績）

  const chosen = plans.filter((_, i) => isOn(i));
  const people = chosen.reduce((n, e) => n + e.heats.reduce((m, h) => m + h.people.length, 0), 0);
  const heatsN = chosen.reduce((n, e) => n + e.heats.length, 0);
  const matched = chosen.reduce((n, e) => n + e.heats.reduce((m, h) => m + h.people.filter((p) => p.matched).length, 0), 0);
  const overwriting = plans.filter((_, i) => isOn(i) && exists[i]).length;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      setFile({ name: f.name, sheets: await readWorkbook(f) });
      setText('');
    } catch {
      toast('無法讀取這個檔案，請確認是 .xlsx / .xls');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const reset = () => {
    setFile(null);
    setText('');
  };

  const doImport = (mode: 'append' | 'replace') => {
    if (chosen.length === 0) return toast('沒有勾選任何項目');
    if (mode === 'replace' && !window.confirm('這會清除目前全部賽程與成績（學生名冊不受影響），確定取代？')) return;
    importGrid(chosen, mode);
    toast(`已匯入 ${chosen.length} 個項目、${heatsN} 組、${people} 位選手`);
    reset();
  };

  const wrongFormat = !file && text.trim() !== '' && !looksLikeGrid(text);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-black">
          <FileSpreadsheet size={20} className="text-emerald-600" /> 匯入橫向跑道表
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          直接上傳學校的 .xlsx（會掃描所有工作表），或從 Excel／Google 試算表複製貼上。系統自動辨識項目標題、年級、性別、賽制與各組跑道；空跑道不會建立選手。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Btn tone="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload size={18} /> {busy ? '讀取中…' : '上傳 .xlsx 檔'}
        </Btn>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        {file && (
          <span className="min-w-0 truncate text-sm font-bold text-slate-600">
            {file.name}（{file.sheets.length} 個工作表）
          </span>
        )}
        {(file || text) && (
          <Btn size="sm" onClick={reset}>
            清除
          </Btn>
        )}
      </div>

      {!file && (
        <textarea
          className="min-h-[120px] w-full rounded-xl border border-slate-300 p-2 font-mono text-sm"
          placeholder={PLACEHOLDER}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}

      {wrongFormat && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
          這看起來不是橫向跑道表（需要「第一跑道…」表頭列與「姓名」列）。若是直式表格，請用下方「直式批次匯入（備用）」。
        </p>
      )}

      {parsed && (
        <div className="space-y-2">
          <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm font-bold">
            偵測到 <span className="text-blue-700">{plans.length}</span> 個項目、
            {plans.reduce((n, e) => n + e.heats.length, 0)} 組、
            {plans.reduce((n, e) => n + e.heats.reduce((m, h) => m + h.people.length, 0), 0)} 位選手
            {students.length > 0 && (
              <span className="block text-xs font-normal text-slate-500">
                已勾選的選手中有 {matched}／{people} 位在名冊找到，班級／年級已自動帶入；找不到的帶入項目年級
              </span>
            )}
            {students.length === 0 && <span className="block text-xs font-normal text-slate-500">尚未建立學生名冊：班級預設帶入項目年級（例：一年級）</span>}
          </div>

          {parsed.warnings.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-800">
              {parsed.warnings.slice(0, 6).map((w) => (
                <li key={w} className="flex gap-1">
                  <TriangleAlert size={14} className="mt-px shrink-0" /> {w}
                </li>
              ))}
            </ul>
          )}

          <ul className="max-h-[50dvh] space-y-2 overflow-y-auto">
            {plans.map((p, i) => {
              const on = isOn(i);
              return (
                <li key={i} className={`rounded-xl border ${on ? 'border-blue-300 bg-white' : 'border-slate-200 bg-slate-50'}`}>
                  <details>
                    <summary className="flex min-h-[52px] cursor-pointer items-center gap-2 p-2">
                      <input
                        type="checkbox"
                        className="h-6 w-6 shrink-0"
                        checked={on}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setPicked({ ...(picked ?? {}), [i]: e.target.checked })}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-black">{p.name}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1">
                          <GenderBadge g={p.gender} />
                          <FormatBadge f={p.format} />
                          {p.grade && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{['', '一', '二', '三', '四', '五', '六', '七', '八', '九'][p.grade]}年級</span>}
                          <span className="text-xs text-slate-500">
                            {p.heats.length} 組・{p.heats.reduce((n, h) => n + h.people.length, 0)} 人・{p.sheet}
                          </span>
                          {exists[i] && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">已存在{on ? '・將覆蓋' : '・略過'}</span>}
                        </span>
                      </span>
                    </summary>
                    <div className="space-y-1 border-t border-slate-100 p-2 text-sm">
                      {p.heats.map((h, k) => (
                        <div key={k} className="flex flex-wrap gap-x-3 gap-y-0.5">
                          <span className="w-12 shrink-0 font-black">第{k + 1}組</span>
                          {h.people.length === 0 ? (
                            <span className="text-slate-400">（尚無名單，共 {h.laneCount} 道）</span>
                          ) : (
                            h.people.map((x) => (
                              <span key={x.lane} className="whitespace-nowrap">
                                <span className="text-slate-400">{x.lane}</span> {x.name}
                                {x.matched && x.cls && <span className="text-xs text-slate-400">（{x.cls}）</span>}
                              </span>
                            ))
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>

          {overwriting > 0 && <p className="text-xs font-bold text-orange-700">有 {overwriting} 個已存在的項目被勾選：會刪除該項目原本的組別與成績後重建。</p>}

          <div className="grid grid-cols-2 gap-2">
            <Btn size="lg" tone="green" disabled={chosen.length === 0} onClick={() => doImport('append')}>
              確認匯入（{chosen.length} 項）
            </Btn>
            <Btn size="lg" tone="danger" disabled={chosen.length === 0} onClick={() => doImport('replace')}>
              取代全部後匯入
            </Btn>
          </div>
        </div>
      )}
    </section>
  );
}
