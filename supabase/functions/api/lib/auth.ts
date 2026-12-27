import bcrypt from 'npm:bcryptjs@2.4.3';
import { Context } from 'jsr:@hono/hono@^4.7.0';
import { getSupabaseAdmin } from './db.ts';

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64Url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? enc.encode(input) : input;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64u: string): Uint8Array {
  const padLen = (4 - (b64u.length % 4)) % 4;
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function getJwtSigningKey(): Promise<CryptoKey> {
  const envSecret = (Deno.env.get('JWT_SECRET') || '').trim();
  const baseSecret = envSecret || `pv-hmac-fallback:${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''}`;
  return crypto.subtle.importKey(
    'raw',
    enc.encode(baseSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signJwt(
  payload: { id: string; role?: string },
  expiresInSeconds = 30 * 24 * 60 * 60
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const bodyB64 = toBase64Url(
    JSON.stringify({
      ...payload,
      iat: nowSec,
      exp: nowSec + expiresInSeconds,
    })
  );
  const signingInput = `${headerB64}.${bodyB64}`;
  const key = await getJwtSigningKey();
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(signingInput));
  return `${signingInput}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifyJwt(token: string): Promise<{ id: string; role?: string; exp?: number } | null> {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [headerB64, bodyB64, sigB64] = parts;
    const key = await getJwtSigningKey();
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sigB64),
      enc.encode(`${headerB64}.${bodyB64}`)
    );
    if (!ok) return null;
    const payload = JSON.parse(dec.decode(fromBase64Url(bodyB64)));
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp < nowSec) return null;
    if (!payload.id) return null;
    return payload;
  } catch {
    return null;
  }
}

export function hashPasswordSync(plain: string): string {
  return bcrypt.hashSync(String(plain), 10);
}

export function comparePasswordSync(plain: string, hash: string): boolean {
  if (!plain || !hash) return false;
  return bcrypt.compareSync(String(plain), String(hash));
}

export async function logAdminAction(params: {
  admin: Record<string, any>;
  action: string;
  targetType?: string;
  targetId?: string | number | null;
  summary: string;
  details?: Record<string, any>;
  req?: Request;
}) {
  try {
    const sb = getSupabaseAdmin();
    const ip =
      params.req?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      params.req?.headers.get('x-real-ip') ||
      '';
    await sb.from('admin_audit_logs').insert({
      admin_id: Number(params.admin.id),
      admin_identifier: params.admin.username || params.admin.mobile_number || 'admin',
      action: params.action,
      target_type: params.targetType || 'System',
      target_id: params.targetId ? String(params.targetId) : '',
      summary: params.summary,
      details: params.details || {},
      ip_address: ip,
    });
  } catch (err) {
    console.error('[AuditLog Error]', err);
  }
}

export function parseNumericId(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function requireUser(c: Context): Promise<{ user?: any; error?: Response }> {
  const auth = c.req.header('authorization') || '';
  if (!auth.startsWith('Bearer ')) {
    return { error: c.json({ success: false, message: 'Authentication required. Please sign in.' }, 401) };
  }
  const token = auth.slice(7).trim();
  const decoded = await verifyJwt(token);
  if (!decoded) {
    return {
      error: c.json({ success: false, message: 'Session expired or invalid token. Please sign in again.' }, 401),
    };
  }
  const userId = parseNumericId(decoded.id);
  if (!userId) {
    return { error: c.json({ success: false, message: 'Invalid session token.' }, 401) };
  }
  const sb = getSupabaseAdmin();
  const { data: user, error } = await sb.from('users').select('*').eq('id', userId).maybeSingle();
  if (error || !user) {
    return { error: c.json({ success: false, message: 'User account not found or removed.' }, 401) };
  }
  if (user.status === 'suspended') {
    return {
      error: c.json(
        { success: false, message: 'Your account is currently suspended. Contact support for assistance.' },
        403
      ),
    };
  }
  return { user };
}

export async function requireAdmin(c: Context): Promise<{ admin?: any; error?: Response }> {
  const auth = c.req.header('authorization') || '';
  if (!auth.startsWith('Bearer ')) {
    return { error: c.json({ success: false, message: 'Admin authentication required.' }, 401) };
  }
  const token = auth.slice(7).trim();
  const decoded = await verifyJwt(token);
  if (!decoded) {
    return { error: c.json({ success: false, message: 'Invalid or expired admin session.' }, 401) };
  }
  const adminId = parseNumericId(decoded.id);
  if (!adminId) {
    return { error: c.json({ success: false, message: 'Invalid admin session token.' }, 401) };
  }
  const sb = getSupabaseAdmin();
  const { data: admin, error } = await sb.from('users').select('*').eq('id', adminId).maybeSingle();
  if (error || !admin || admin.role !== 'admin') {
    return { error: c.json({ success: false, message: 'Administrator privileges required.' }, 403) };
  }
  if (admin.status === 'suspended') {
    return { error: c.json({ success: false, message: 'Administrator account is suspended.' }, 403) };
  }
  return { admin };
}
