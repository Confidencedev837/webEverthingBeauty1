import { createClient } from '@supabase/supabase-js';

const directSupabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://oldcuvmiwnvrtypnxwou.supabase.co';
const supabaseUrl =
  typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}/api/eb`
    : directSupabaseUrl;

const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_5_65_nDIk9Y8yLmK8-IOIg_OSQPGEMc';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
