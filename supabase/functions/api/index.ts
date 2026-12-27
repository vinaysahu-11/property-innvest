import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { Hono } from 'jsr:@hono/hono@^4.7.0';
import { cors } from 'jsr:@hono/hono@^4.7.0/cors';
import { registerPublicRoutes } from './routes/public.ts';
import { registerUserRoutes } from './routes/user.ts';
import { registerAdminRoutes } from './routes/admin.ts';

function stripApiPrefix(pathname: string): string {
  let clean = pathname.replace(/^\/functions\/v1\/api(?=\/|$)/, '');
  clean = clean.replace(/^\/api(?=\/|$)/, '');
  if (!clean) return '/';
  return clean.startsWith('/') ? clean : `/${clean}`;
}

const app = new Hono();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: [
      'authorization',
      'x-client-info',
      'apikey',
      'content-type',
      'x-idempotency-key',
    ],
    maxAge: 86400,
  })
);

registerPublicRoutes(app);
registerUserRoutes(app);
registerAdminRoutes(app);

app.all('*', (c) => {
  return c.json({ success: false, message: 'Requested service endpoint was not found.' }, 404);
});

app.onError((err, c) => {
  console.error('[Edge API Error]', err);
  const status = Number((err as any)?.statusCode) || 500;
  const message =
    status >= 500
      ? 'We could not complete your request right now. Please try again shortly.'
      : (err as Error).message || 'Invalid request.';
  return c.json({ success: false, message }, status as any);
});

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const normalizedPath = stripApiPrefix(url.pathname);
  if (normalizedPath !== url.pathname) {
    url.pathname = normalizedPath;
    const rewrittenReq = new Request(url.toString(), req);
    return app.fetch(rewrittenReq);
  }
  return app.fetch(req);
});
