import { useSyncExternalStore } from 'react';

export interface HeaderInfo {
  title: string;
  sub?: string;
  onPress?: () => void;
  /** 每次切換組別遞增，App 標題列據此閃一下 */
  flash?: number;
}

let info: HeaderInfo | null = null;
const ls = new Set<() => void>();

/** 計時頁把「目前項目／組別」寫進頂部 Header；離開頁面時傳入 null 清除 */
export function setHeaderInfo(v: HeaderInfo | null) {
  info = v;
  ls.forEach((l) => l());
}

export function useHeaderInfo(): HeaderInfo | null {
  return useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => info,
    () => null,
  );
}
