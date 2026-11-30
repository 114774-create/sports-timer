import { LS_PREFIX } from './types';
const KEY = `${LS_PREFIX}pin`;
const UNLOCK = `${LS_PREFIX}unlocked`;

export function getPin(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}
export function setPin(pin: string) {
  try {
    if (pin) localStorage.setItem(KEY, pin);
    else localStorage.removeItem(KEY);
    sessionStorage.removeItem(UNLOCK);
  } catch {
    /* ignore */
  }
}
export function isUnlocked(): boolean {
  if (!getPin()) return true;
  try {
    return sessionStorage.getItem(UNLOCK) === '1';
  } catch {
    return false;
  }
}
export function tryUnlock(input: string): boolean {
  if (input !== getPin()) return false;
  try {
    sessionStorage.setItem(UNLOCK, '1');
  } catch {
    /* ignore */
  }
  return true;
}
