import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

function reply(status: number, body: object) {
  return Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
}

function defaultKey(dictionary: string, legacy: string) {
  return JSON.parse(Deno.env.get(dictionary) ?? '{}').default ?? Deno.env.get(legacy);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const token = /^Bearer (\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) return reply(401, { error: 'unauthenticated' });

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const publishableKey = defaultKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
    const adminKey = defaultKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !publishableKey || !adminKey) return reply(503, { error: 'unavailable' });

    const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const verifier = createClient(url, publishableKey, options);
    const { data: caller, error: callerError } = await verifier.auth.getUser(token);
    if (callerError || !caller.user?.email) return reply(401, { error: 'unauthenticated' });

    const body = await request.json().catch(() => null);
    const password = body?.password;
    if (typeof password !== 'string' || !password) return reply(400, { error: 'password_required' });

    // The verified session supplies the account ID. The body supplies only proof of password.
    const { data: login, error: loginError } = await verifier.auth.signInWithPassword({
      email: caller.user.email, password
    });
    if (loginError?.status === 429) return reply(429, { error: 'try_later' });
    if (loginError?.code === 'invalid_credentials') return reply(403, { error: 'password_incorrect' });
    if (loginError) return reply(503, { error: 'unavailable' });
    if (!login.session || login.user?.id !== caller.user.id) return reply(403, { error: 'password_incorrect' });

    const admin = createClient(url, adminKey, options);
    const { error: deleteError } = await admin.auth.admin.deleteUser(caller.user.id);
    if (deleteError) return reply(500, { error: 'delete_failed' });
    return reply(200, { deleted: true });
  } catch {
    return reply(500, { error: 'unavailable' });
  }
});
