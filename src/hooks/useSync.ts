import { useEffect } from 'react';
import { setSyncRole, startSync, syncNow, useSyncStatus, type Role } from '../store/sync';

/**
 * 離線同步 Hook：App 最上層呼叫一次。
 *  - 啟動同步引擎（未設定 Supabase 時為「僅本機模式」，不做任何網路動作）
 *  - role = 'mc'（司儀台）只接收、不上傳；role = 'judge' 才會送出佇列
 */
export function useSync(role: Role) {
  useEffect(() => {
    startSync();
  }, []);
  useEffect(() => {
    setSyncRole(role);
  }, [role]);
  const status = useSyncStatus();
  return { status, syncNow };
}
