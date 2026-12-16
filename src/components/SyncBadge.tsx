import { supabaseConfigured } from '../lib/supabase';
import type { SyncStatus } from '../store/sync';

/** 精簡同步狀態：小圓點＋短文字；已設定 Supabase 時點一下可立即同步 */
export function SyncBadge({ status, onSync }: { status: SyncStatus; onSync: () => void }) {
  const p = status.pending;
  const cfg = {
    synced: { dot: 'bg-emerald-500', text: '已同步', full: '已即時同步', pulse: false },
    syncing: { dot: 'bg-amber-400', text: p > 0 ? `同步 ${p}` : '同步中', full: `同步中...（待傳 ${p} 筆）`, pulse: true },
    offline: { dot: 'bg-rose-500', text: p > 0 ? `離線 ${p}` : '離線', full: `離線模式（已存本機，待連線自動上傳・${p} 筆）`, pulse: false },
    local: { dot: 'bg-slate-400', text: '本機', full: '僅本機模式（未設定 Supabase）', pulse: false },
  }[status.state];
  return (
    <button
      type="button"
      title={cfg.full}
      aria-label={cfg.full}
      onClick={() => supabaseConfigured && onSync()}
      className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200 active:bg-slate-100"
    >
      <span className={`h-2.5 w-2.5 rounded-full ${cfg.dot} ${cfg.pulse ? 'animate-pulse' : ''}`} />
      <span className="whitespace-nowrap">{cfg.text}</span>
    </button>
  );
}
