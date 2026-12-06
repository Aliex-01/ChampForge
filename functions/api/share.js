import { json } from '../_lib/auth';

async function ensureTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS shared_teams (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`
  ).run();
}

// Genera un ID corto determinista (8 caracteres alfanuméricos) a partir del payload:
// compartir el mismo equipo devuelve el mismo enlace sin duplicar filas en D1.
async function shortIdFor(payload) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const bytes = new Uint8Array(hash);
  let num = 0n;
  for (let i = 0; i < 6; i += 1) num = (num << 8n) | BigInt(bytes[i]);
  return num.toString(36).padStart(8, '0').slice(0, 8);
}

// GET /api/share?id=abc12345 → { payload }
export const onRequestGet = async ({ request, env }) => {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[a-z0-9]{6,12}$/.test(id)) return json({ error: 'bad_id' }, { status: 400 });

  await ensureTable(env.DB);
  const row = await env.DB.prepare('SELECT payload FROM shared_teams WHERE id = ?')
    .bind(id).first();
  if (!row) return json({ error: 'not_found' }, { status: 404 });
  return json({ payload: row.payload });
};

// POST /api/share  body { payload } → { id }
export const onRequestPost = async ({ request, env }) => {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, { status: 400 }); }
  const payload = typeof body?.payload === 'string' ? body.payload.trim() : '';
  if (!payload || payload.length > 8000) return json({ error: 'bad_payload' }, { status: 400 });

  await ensureTable(env.DB);
  const id = await shortIdFor(payload);
  await env.DB.prepare('INSERT OR IGNORE INTO shared_teams (id, payload, created_at) VALUES (?, ?, ?)')
    .bind(id, payload, Date.now()).run();
  return json({ id });
};
