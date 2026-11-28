import { createClient } from '@supabase/supabase-js';

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

if (!rawSupabaseUrl || !supabaseAnonKey) {
  const missingVars = [
    !rawSupabaseUrl && 'VITE_SUPABASE_URL',
    !supabaseAnonKey && 'VITE_SUPABASE_ANON_KEY',
  ].filter(Boolean);

  throw new Error(
    `Missing required Supabase environment variable(s): ${missingVars.join(', ')}. ` +
      'Please configure them in .env.local and restart the Vite dev server.'
  );
}

if (
  supabaseAnonKey.startsWith('sb_secret_') ||
  /service_role/i.test(supabaseAnonKey)
) {
  throw new Error(
    'Refusing to initialize Supabase in the browser with a secret or service-role key. ' +
      'Use only your Supabase publishable (anon) key in VITE_SUPABASE_ANON_KEY.'
  );
}

// @supabase/supabase-js appends /rest/v1 internally, so normalize if the REST endpoint URL was provided.
const supabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/i, '');

let parsedUrl;
try {
  parsedUrl = new URL(supabaseUrl);
} catch {
  throw new Error(
    `Invalid VITE_SUPABASE_URL "${rawSupabaseUrl}". Expected a valid https://<project-ref>.supabase.co URL.`
  );
}

if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
  throw new Error(
    `Invalid VITE_SUPABASE_URL protocol "${parsedUrl.protocol}". Expected https://.`
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
export { supabaseUrl };
export default supabase;

