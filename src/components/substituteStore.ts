import { useSyncExternalStore } from 'react';
import type { LaneStatus } from '../lib/types';
import { findSubstitute, getIndex } from '../lib/logic';
import { getState, setLaneStatus } from '../store/store';

let pending: string | null = null;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

/** 決賽組有人被標成 DNS 且有預賽下一順位可遞補 → 開啟遞補詢問 */
export function askSubstitute(laneId: string) {
  const st = getState();
  const lane = st.lanes[laneId];
  if (!lane || lane.status !== 'DNS') return;
  if (!findSubstitute(getIndex(st), lane)) return;
  pending = laneId;
  emit();
}

export function clearSubstitute() {
  pending = null;
  emit();
}

/** 統一的「改狀態」入口：標成 DNS 時自動檢查是否要遞補 */
export function markLane(laneId: string, status: LaneStatus) {
  const before = getState().lanes[laneId]?.status;
  setLaneStatus(laneId, status);
  if (status === 'DNS' && before !== 'DNS') askSubstitute(laneId);
}

export function useSubstitutePending(): string | null {
  return useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => pending,
    () => null,
  );
}
