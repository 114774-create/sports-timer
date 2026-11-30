import { toast } from '../components/toastStore';

export async function copyText(text: string, okMsg = '已複製') {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
    return;
  } catch {
    /* 非 https 或權限被拒 → fallback */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    toast(ok ? okMsg : '複製失敗，請手動選取');
  } catch {
    toast('複製失敗，請手動選取');
  }
}
