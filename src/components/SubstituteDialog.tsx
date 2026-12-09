import { fmtTimeShort, getIndex, findSubstitute } from '../lib/logic';
import { substituteLane, useDB } from '../store/store';
import { Btn, Modal } from './ui';
import { toast } from './toastStore';
import { clearSubstitute, useSubstitutePending } from './substituteStore';

/** 決賽臨時棄賽：詢問是否由預賽下一順位遞補同一道（跑道號不變） */
export function SubstituteDialog() {
  const laneId = useSubstitutePending();
  const db = useDB();
  if (!laneId) return null;
  const lane = db.lanes[laneId];
  const sub = lane ? findSubstitute(getIndex(db), lane) : null;
  if (!lane || !sub) {
    // 條件已不成立（例如已恢復出賽）
    queueMicrotask(clearSubstitute);
    return null;
  }
  const { cand } = sub;
  const who = (l: { class_name: string; student_name: string }) => [l.class_name, l.student_name].filter(Boolean).join(' ');
  const out = who(lane);
  const c = cand.lane;
  const go = () => {
    substituteLane(
      lane.id,
      c.class_name,
      c.student_name,
      `預賽第${cand.rank}名 ${fmtTimeShort(c.time_ms)}・遞補（原：${out || '—'} 棄賽）`,
    );
    toast(`第 ${lane.lane_no} 道已由 ${c.student_name} 遞補`);
    clearSubstitute();
  };
  return (
    <Modal title="決賽棄賽遞補" onClose={clearSubstitute}>
      <p className="text-base leading-relaxed">
        第 <b>{lane.lane_no}</b> 道（<b>{out || '—'}</b>）已標記棄賽，是否由預賽下一順位第 <b>{cand.rank}</b> 名（
        <b>{who(c)}</b>，{fmtTimeShort(c.time_ms)}）遞補進第 <b>{lane.lane_no}</b> 道？
      </p>
      <p className="mt-1 text-xs text-slate-500">跑道號不變；原棄賽者會記在該道備註，CSV 備查。</p>
      <div className="mt-4 grid gap-2">
        <Btn size="lg" tone="green" onClick={go}>
          一鍵遞補該跑道
        </Btn>
        <Btn size="lg" onClick={clearSubstitute}>
          維持空道棄賽
        </Btn>
      </div>
    </Modal>
  );
}
