import { supabaseConfigured } from '../lib/supabase';
import type { SyncStatus } from '../store/sync';

export function SyncBadge({ status, onSync }: { status: SyncStatus; onSync: () => void }) {
  const p = status.pending;
  const cfg = {
    synced: { dot: '🟢', text: '已即時同步', cls: 'bg-green-100 border-green-700 text-green-900' },
    syncing: { dot: '🟡', text: p > 0 ? `同步中...（待傳 ${p} 筆）` : '同步中...', cls: 'bg-yellow-100 border-yellow-700 text-yellow-900' },
    offline: {
      dot: '🔴',
      text: `離線模式（已存本機，待連線自動上傳${p > 0 ? `・${p} 筆` : ''}）`,
      cls: 'bg-red-100 border-red-700 text-red-900',
    },
    local: { dot: '⚪', text: '僅本機模式（未設定 Supabase）', cls: 'bg-gray-100 border-gray-600 text-gray-900' },
  }[status.state];
  return (
    <div className={`flex items-center gap-2 rounded-lg border-2 px-2 py-1 text-sm font-bold ${cfg.cls}`}>
      <span className="truncate">
        {cfg.dot} {cfg.text}
      </span>
      {supabaseConfigured && (
        <button
          type="button"
          onClick={onSync}
          className="min-h-[36px] shrink-0 rounded-md border-2 border-black bg-white px-2 text-sm font-black active:brightness-90"
        >
          立即同步
        </button>
      )}
    </div>
  );
}
