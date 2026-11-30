import { useSyncExternalStore } from 'react';

let msg = '';
let id = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const ls = new Set<() => void>();

export function toast(m: string) {
  msg = m;
  id++;
  ls.forEach((l) => l());
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    msg = '';
    ls.forEach((l) => l());
  }, 2200);
}

export function useToast(): string {
  return useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => msg,
    () => '',
  );
}
export const toastId = () => id;
