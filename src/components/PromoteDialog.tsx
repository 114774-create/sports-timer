import { useState } from 'react';
import { Download, GraduationCap } from 'lucide-react';
import { buildStudentsBackup, download, stamp } from '../lib/exporter';
import { promotePreview, promoteStudents, useDB, type ClassMode } from '../store/store';
import { Btn, Modal } from './ui';
import { toast } from './toastStore';

const CONFIRM_WORD = '升級';

/** 新學年全校升級：6 年級封存為畢業、1～5 年級 +1；需輸入「升級」才能執行，並自動存快照可一鍵復原 */
export function PromoteDialog({ onClose }: { onClose: () => void }) {
  const db = useDB();
  const [classMode, setClassMode] = useState<ClassMode>('keep');
  const [word, setWord] = useState('');
  const [saved, setSaved] = useState(false);
  const pv = promotePreview(classMode);

  const backup = () => {
    download(`學生名冊備份_${stamp()}.json`, buildStudentsBackup(db), 'application/json');
    setSaved(true);
  };
  const go = () => {
    const r = promoteStudents(classMode);
    toast(`升級完成：${r.graduated} 人畢業封存、${r.promoted} 人升一個年級`);
    onClose();
  };

  const opt = (mode: ClassMode, title: string, desc: string) => (
    <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 ${classMode === mode ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white'}`}>
      <input type="radio" name="classMode" className="mt-1 h-5 w-5" checked={classMode === mode} onChange={() => setClassMode(mode)} />
      <span>
        <span className="block text-sm font-black">{title}</span>
        <span className="block text-xs text-slate-500">{desc}</span>
      </span>
    </label>
  );

  return (
    <Modal title="新學年全校升級" onClose={onClose}>
      <div className="space-y-3">
        <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex items-center gap-2 font-black">
            <GraduationCap size={18} className="text-blue-600" />
            即將變動
          </div>
          <div>
            • 六年級 <b className="text-rose-600">{pv.graduating}</b> 人：標記為「已畢業」並封存（不再出現在排道選單，資料保留）
          </div>
          <div>
            • 一～五年級共 <b className="text-blue-700">{pv.moving}</b> 人：各升 1 個年級（一→二 … 五→六）
          </div>
          {pv.graduating + pv.moving === 0 && <div className="font-bold text-rose-600">目前沒有在學學生可升級。</div>}
        </div>

        <div className="space-y-1.5">
          <div className="text-sm font-bold">班級欄位怎麼處理？{pv.codes > 0 ? `（有 ${pv.codes} 人是 101、201 這類數字班級代碼）` : ''}</div>
          {opt('keep', '保持不變', '班級原樣保留（適合班名是甲／乙班、不含年級的學校）')}
          {opt('shift', '百位數 +1（101 → 201）', '只會調整 3 位數以上的純數字班級代碼，其他寫法不動')}
          {opt('clear', '清空班級欄位，待重新編班', '全部升級者的班級改為空白，編班後再匯入或手動補')}
        </div>

        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-bold text-amber-900">建議先備份：按下升級時系統也會自動留一份快照，名冊頁可「復原到升級前」。</p>
          <Btn className="mt-2 w-full" onClick={backup}>
            <Download size={18} /> 先下載名冊備份 JSON{saved ? '（已下載）' : ''}
          </Btn>
        </div>

        <label className="block">
          <span className="text-sm font-bold">
            請輸入「{CONFIRM_WORD}」兩個字確認
          </span>
          <input className="min-h-[52px] w-full rounded-xl border border-slate-300 px-3 text-lg" value={word} onChange={(e) => setWord(e.target.value)} placeholder={CONFIRM_WORD} />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <Btn size="lg" onClick={onClose}>
            取消
          </Btn>
          <Btn size="lg" tone="danger" disabled={word.trim() !== CONFIRM_WORD || pv.graduating + pv.moving === 0} onClick={go}>
            確認升級
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
