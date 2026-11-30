import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** 未設定環境變數時為 null → App 以「僅本機模式」運作，所有功能仍可使用 */
export const supabase: SupabaseClient | null =
  url && key && !url.includes('YOUR-PROJECT')
    ? createClient(url, key, {
        auth: { persistSession: false },
        realtime: { params: { eventsPerSecond: 20 } },
      })
    : null;

export const supabaseConfigured = supabase !== null;
