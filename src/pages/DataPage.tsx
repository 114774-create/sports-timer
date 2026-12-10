import { useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Cloud, RotateCcw, Smartphone, Trash2 } from 'lucide-react';
import { buildBackup, buildCsv, download, parseBackup, stamp } from '../lib/exporter';
import { clearAll, rehearsalPlan, rehearsalReset, replaceAll, useDB, usePendingCount } from '../store/store';
import { flushNow, pullOverwrite, pushOverwrite, useSyncStatus } from '../store/sync';
import { supabaseConfigured } from '../lib/supabase';
import { Btn, Modal } from '../components/ui';
import { bumpUndoEpoch, stopTimer } from '../store/timer';
import { toast } from '../components/toastStore';
import { getPin, setPin } from '../lib/pin';

export default function DataPage() {
  const db = useDB();
  const pending = usePendingCount();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pin, setPinInput] = useState(getPin());
  const [busy, setBusy] = useState(false);
  const sync = useSyncStatus();
  const [rehearsalOpen, setRehearsalOpen] = useState(false);
  const [rWord, setRWord] = useState('');
  const [rBusy, setRBusy] = useState(false);
  const [rSaved, setRSaved] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [word, setWord] = useState('');
  const [saved, setSaved] = useState(false);

  // 有設定雲端時，必須在線（綠燈）才可歸零，才能保證其他平板同步清除
  const rBlocked = supabaseConfigured && (sync.state !== 'synced' || navigator.onLine === false);

  const doRehearsal = async () => {
    if (rBlocked) return;
    setRBusy(true);
    stopTimer(); // 本機計時歸零
    bumpUndoEpoch(); // 清掉計時頁復原紀錄，避免舊點擊被復原回來
    rehearsalReset(); // 一次 commit：刪決賽組、歸零成績；舊佇列同 id 的項目會被這次新寫入取代
    const ok = await flushNow();
    setRBusy(false);
    setRehearsalOpen(false);
    toast(
      !supabaseConfigured
        ? '已歸零（目前為僅本機模式）'
        : ok
          ? '已歸零並同步至雲端；若其他平板剛才處於離線狀態，請在該平板點「以雲端為準」刷新。'
          : '已在本機歸零，但雲端上傳尚未完成；連線穩定後會自動補傳，請先別關閉此頁。',
    );
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const b = parseBackup(await f.text());
      if (!window.confirm(`匯入將取代目前全部賽程與成績（備份內有 ${b.events.length} 個項目${b.students ? `、${b.students.length} 位學生` : '；此備份不含學生名冊，現有名冊會保留'}）。確定？`)) return;
      replaceAll({ events: b.events, heats: b.heats, lanes: b.lanes, students: b.students });
      toast('備份已匯入');
    } catch (e) {
      toast(e instanceof Error ? e.message : '匯入失敗');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : '操作失敗');
    } finally {
      setBusy(false);
    }
  };

  const section = 'rounded-2xl border border-slate-200 bg-white p-3 shadow-sm space-y-2';
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 pb-6">
      <section className={section}>
        <h2 className="text-lg font-black">備份與匯出</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Btn size="lg" onClick={() => download(`運動會備份_${stamp()}.json`, buildBackup(db), 'application/json')}>
            <ArrowDownToLine size={18} /> 匯出 JSON 備份
          </Btn>
          <Btn size="lg" onClick={() => fileRef.current?.click()}><ArrowUpFromLine size={18} /> 匯入 JSON 備份</Btn>
          <Btn size="lg" tone="primary" onClick={() => download(`成績_${stamp()}.csv`, buildCsv(db), 'text/csv;charset=utf-8')}>
            <ArrowDownToLine size={18} /> 匯出成績 CSV（Excel 可開）
          </Btn>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <p className="text-sm">所有資料即時存於本機瀏覽器，重新整理或斷網都不會遺失。但清除瀏覽器資料會一併清掉，比賽前後請務必匯出備份。</p>
      </section>

      <section className={section}>
        <h2 className="text-lg font-black">管理 PIN 碼（選用）</h2>
        <p className="text-sm">設定 4 位數 PIN 後，切換到裁判／管理畫面需輸入（司儀台畫面不受影響）。僅防誤觸，並非安全機制。</p>
        <div className="flex gap-2">
          <input
            inputMode="numeric"
            maxLength={4}
            className="min-h-[52px] w-32 rounded-xl border border-slate-300 px-3 text-center font-mono text-xl tracking-widest"
            value={pin}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="----"
          />
          <Btn
            tone="primary"
            onClick={() => {
              if (pin && pin.length !== 4) return toast('PIN 必須是 4 位數字');
              setPin(pin);
              toast(pin ? 'PIN 已設定' : 'PIN 已移除');
            }}
          >
            {pin ? '儲存 PIN' : '移除 PIN'}
          </Btn>
        </div>
      </section>

      <section className={section}>
        <h2 className="text-lg font-black">雲端同步工具</h2>
        {!supabaseConfigured ? (
          <p className="text-sm font-bold">
            尚未設定 Supabase（VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY），目前為僅本機模式。
          </p>
        ) : (
          <>
            <p className="text-sm">
              待上傳異動：<b>{pending}</b> 筆。一般情況下系統會自動同步；以下兩個按鈕僅在兩端資料不一致時使用。
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Btn
                disabled={busy}
                onClick={() =>
                  window.confirm('以雲端資料覆蓋本機？本機尚未上傳的異動會遺失。') &&
                  run(pullOverwrite, '已改用雲端資料')
                }
              >
                <Cloud size={16} />→<Smartphone size={16} /> 以雲端為準（覆蓋本機）
              </Btn>
              <Btn
                tone="danger"
                disabled={busy}
                onClick={() =>
                  window.confirm('清空雲端並以本機資料覆蓋？其他裝置的未同步資料會被取代。') &&
                  run(pushOverwrite, '已用本機資料覆蓋雲端')
                }
              >
                <Smartphone size={16} />→<Cloud size={16} /> 以本機為準（覆蓋雲端）
              </Btn>
            </div>
          </>
        )}
      </section>

      <section className={`${section} !border-amber-300 !bg-amber-50`}>
        <h2 className="text-lg font-black text-amber-800">預演歸零（清除測試成績）</h2>
        <p className="text-sm text-amber-900">
          預演結束後一鍵清除測試紀錄：刪除由預賽產生的決賽組，其餘組別只清秒數、棄賽標記與備註。
          <b>排好的名單、項目設定、全校學生名冊都不動</b>，並同步給其他平板。
        </p>
        <Btn tone="orange" className="w-full" onClick={() => { setRWord(''); setRSaved(false); setRehearsalOpen(true); }}>
          <RotateCcw size={18} /> 預演歸零
        </Btn>
      </section>

      <section className={section}>
        <h2 className="text-lg font-black text-rose-600">開新年度運動會</h2>
        <p className="text-sm text-slate-600">
          只清空去年的比賽項目、組別、跑道與成績，<b>學生名冊完整保留</b>（升級請到「名單 › 全校學生名冊」）。清除前建議先匯出備份留存。
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={() => { download(`成績_${stamp()}.csv`, buildCsv(db), 'text/csv;charset=utf-8'); setSaved(true); }}>
            <ArrowDownToLine size={16} /> 匯出 CSV
          </Btn>
          <Btn onClick={() => { download(`運動會備份_${stamp()}.json`, buildBackup(db), 'application/json'); setSaved(true); }}>
            <ArrowDownToLine size={16} /> 匯出 JSON
          </Btn>
        </div>
        <Btn tone="danger" className="w-full" onClick={() => { setWord(''); setResetOpen(true); }}>
          <Trash2 size={18} /> 清除本年度賽程與成績（保留學生名冊）
        </Btn>
      </section>

      {rehearsalOpen && (() => {
        const p = rehearsalPlan();
        return (
          <Modal title="預演歸零" onClose={() => !rBusy && setRehearsalOpen(false)}>
            <div className="space-y-3">
              <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
                <li>
                  將<b className="text-rose-600">刪除</b>：<b>{p.finalHeats.length}</b> 組由預賽產生的決賽組（{p.finalLanes.length} 道）
                </li>
                <li>
                  將<b className="text-amber-700">歸零</b>：<b>{p.timed}</b> 筆已計時秒數、<b>{p.marked}</b> 筆棄賽／退賽標記（備註一併清除）
                </li>
                <li>
                  將<b className="text-emerald-700">完整保留</b>：<b>{p.events}</b> 個比賽項目、所有預賽與直接決賽名單（{p.keepHeats.length} 組）、全校學生名冊（{p.students} 人）
                </li>
              </ul>
              <p className="text-xs text-slate-500">直接決賽的組別屬於原排定賽程，不會被刪除，只清成績。</p>

              {rBlocked && (
                <p className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-700">
                  請確認網路已連線（綠燈）再執行預演歸零，以確保雲端與其他平板同步清除。
                </p>
              )}

              <Btn className="w-full" onClick={() => { download(`運動會備份_${stamp()}.json`, buildBackup(db), 'application/json'); setRSaved(true); }}>
                <ArrowDownToLine size={16} /> 先下載 JSON 備份{rSaved ? '（已下載）' : ''}
              </Btn>

              <label className="block">
                <span className="text-sm font-bold">請輸入「歸零」兩個字確認</span>
                <input className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={rWord} onChange={(e) => setRWord(e.target.value)} placeholder="歸零" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <Btn size="lg" disabled={rBusy} onClick={() => setRehearsalOpen(false)}>取消</Btn>
                <Btn size="lg" tone="orange" disabled={rBusy || rBlocked || rWord.trim() !== '歸零'} onClick={doRehearsal}>
                  {rBusy ? '同步中…' : '執行歸零'}
                </Btn>
              </div>
            </div>
          </Modal>
        );
      })()}

      {resetOpen && (
        <Modal title="清除本年度賽程與成績" onClose={() => setResetOpen(false)}>
          <div className="space-y-3">
            <p className="text-sm">
              將刪除 <b>{Object.keys(db.events).length}</b> 個項目、<b>{Object.keys(db.heats).length}</b> 組、全部跑道與秒數
              {supabaseConfigured ? '，並同步清除雲端的賽程資料（其他裝置也會一起清空）' : ''}。學生名冊
              <b>（{Object.values(db.students).filter((x) => !x.is_archived).length} 位在學）</b>不受影響。
            </p>
            <p className={`rounded-xl p-2 text-sm font-bold ${saved ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
              {saved ? '已匯出備份。' : '尚未匯出備份：建議先回上一頁按「匯出 CSV／JSON」。'}
            </p>
            <label className="block">
              <span className="text-sm font-bold">請輸入「清除」兩個字確認</span>
              <input className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={word} onChange={(e) => setWord(e.target.value)} placeholder="清除" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <Btn size="lg" onClick={() => setResetOpen(false)}>取消</Btn>
              <Btn
                size="lg"
                tone="danger"
                disabled={word.trim() !== '清除'}
                onClick={() => {
                  stopTimer();
                  clearAll();
                  setResetOpen(false);
                  toast('已清除本年度賽程與成績，名冊保留');
                }}
              >
                確認清除
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
