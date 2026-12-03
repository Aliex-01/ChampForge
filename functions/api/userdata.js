import { getUser, json } from '../_lib/auth';

async function ensureTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS user_data (
      user_id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`
  ).run();
}

// GET /api/userdata → { data } (cálculos guardados, optimizador, favoritos de torneo y Speed Tier).
export const onRequestGet = async ({ request, env }) => {
  const user = await getUser(env, request);
  if (!user) return json({ error: 'unauthorized' }, { status: 401 });

  await ensureTable(env.DB);
  const row = await env.DB.prepare('SELECT data FROM user_data WHERE user_id = ?')
    .bind(user.id).first();
  let data = null;
  if (row) { try { data = JSON.parse(row.data); } catch { data = null; } }
  return json({ data });
};

// PUT /api/userdata  body { data } → guarda el blob de datos extra del usuario.
export const onRequestPut = async ({ request, env }) => {
  const user = await getUser(env, request);
  if (!user) return json({ error: 'unauthorized' }, { status: 401 });

  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, { status: 400 }); }
  if (body.data != null && (typeof body.data !== 'object' || Array.isArray(body.data))) {
    return json({ error: 'bad_request' }, { status: 400 });
  }
  const data = JSON.stringify(body.data ?? {});
  if (data.length > 2_000_000) return json({ error: 'too_large' }, { status: 400 });

  await ensureTable(env.DB);
  await env.DB.prepare('INSERT OR REPLACE INTO user_data (user_id, data, updated_at) VALUES (?, ?, ?)')
    .bind(user.id, data, Date.now()).run();
  return json({ ok: true });
};
