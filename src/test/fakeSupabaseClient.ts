import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createFakeSupabase, type FakeSupabase } from './fakeSupabase';

/** A real Supabase client whose requests are answered by the in-memory fake. */
export function fakeSupabaseClient(fake: FakeSupabase = createFakeSupabase()): {
  client: SupabaseClient;
  fake: FakeSupabase;
} {
  const fetchImpl: typeof fetch = async (input, init) => {
    if (fake.offline) throw new TypeError('Failed to fetch');
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? init.body : null;
    const res = fake.handle({ method, url, body });
    return new Response(res.body === '' ? null : res.body, {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const client = createClient('http://fake.local', 'fake-publishable-key', {
    global: { fetch: fetchImpl },
    // The real client retries failed reads with 1–4 s waits; tests want the answer now.
    db: { retry: false },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { client, fake };
}
