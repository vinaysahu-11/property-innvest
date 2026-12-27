import { createClient } from 'jsr:@supabase/supabase-js@^2';

let cachedAdminClient: ReturnType<typeof createClient> | null = null;

export function getSupabaseAdmin() {
  if (cachedAdminClient) return cachedAdminClient;
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase runtime credentials are unavailable.');
  }
  cachedAdminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedAdminClient;
}

export function getPublicSupabaseUrl(): string {
  return (Deno.env.get('SUPABASE_URL') || 'https://oqgrlcbetyyljlrdnjgo.supabase.co').replace(/\/+$/, '');
}
