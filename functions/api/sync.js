import { getUser, json } from '../_lib/auth';

async function ensureUserDataTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS user_data (
      user_id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`
  ).run();
}

// GET /api/sync?since=<ms> → trae teams + replays + userdata en 1 sola petición.
// Si ?since=<ms> >= último updated_at en D1, responde { unchanged: true } sin reenviar blobs.
export const onRequestGet = async ({ request, env }) => {
  const user = await getUser(env, request);
  if (!user) return json({ error: 'unauthorized' }, { status: 401 });

  await ensureUserDataTable(env.DB);
  const since = Number(new URL(request.url).searchParams.get('since') || '0') || 0;

  const [teamsRes, replaysRow, userdataRow] = await Promise.all([
    env.DB.prepare('SELECT data, updated_at FROM teams WHERE user_id = ? ORDER BY updated_at DESC')
      .bind(user.id).all(),
    env.DB.prepare('SELECT data, updated_at FROM user_replays WHERE user_id = ?')
      .bind(user.id).first(),
    env.DB.prepare('SELECT data, updated_at FROM user_data WHERE user_id = ?')
      .bind(user.id).first(),
  ]);

  let updatedAt = 0;
  for (const r of teamsRes.results ?? []) {
    if (r.updated_at > updatedAt) updatedAt = r.updated_at;
  }
  if (replaysRow?.updated_at > updatedAt) updatedAt = replaysRow.updated_at;
  if (userdataRow?.updated_at > updatedAt) updatedAt = userdataRow.updated_at;

  if (since > 0 && updatedAt <= since) {
    return json({ unchanged: true, updatedAt });
  }

  const teams = (teamsRes.results ?? [])
    .map((r) => { try { return JSON.parse(r.data); } catch { return null; } })
    .filter(Boolean);

  let replays = null;
  if (replaysRow?.data) { try { replays = JSON.parse(replaysRow.data); } catch { replays = null; } }

  let userdata = null;
  if (userdataRow?.data) { try { userdata = JSON.parse(userdataRow.data); } catch { userdata = null; } }

  return json({ teams, replays, userdata, updatedAt });
};

// PUT /api/sync  body { teams?, replays?, userdata? } → guarda SOLO las secciones enviadas.
export const onRequestPut = async ({ request, env }) => {
  const user = await getUser(env, request);
  if (!user) return json({ error: 'unauthorized' }, { status: 401 });

  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, { status: 400 }); }
  if (!body || typeof body !== 'object') return json({ error: 'bad_request' }, { status: 400 });

  const now = Date.now();
  const tasks = [];

  if (body.teams !== undefined) {
    const teams = Array.isArray(body.teams) ? body.teams : [];
    if (teams.length > 100) return json({ error: 'too_many' }, { status: 400 });
    const stmts = [env.DB.prepare('DELETE FROM teams WHERE user_id = ?').bind(user.id)];
    for (const t of teams) {
      if (!t || typeof t.id !== 'string') continue;
      const data = JSON.stringify(t);
      if (data.length > 50_000) continue;
      stmts.push(
        env.DB.prepare('INSERT OR REPLACE INTO teams (id, user_id, name, data, updated_at) VALUES (?, ?, ?, ?, ?)')
          .bind(t.id, user.id, String(t.name ?? 'Equipo'), data, now),
      );
    }
    tasks.push(env.DB.batch(stmts));
  }

  if (body.replays !== undefined) {
    const data = JSON.stringify(body.replays ?? {});
    if (data.length > 2_000_000) return json({ error: 'too_large' }, { status: 400 });
    tasks.push(
      env.DB.prepare('INSERT OR REPLACE INTO user_replays (user_id, data, updated_at) VALUES (?, ?, ?)')
        .bind(user.id, data, now).run(),
    );
  }

  if (body.userdata !== undefined) {
    if (body.userdata != null && (typeof body.userdata !== 'object' || Array.isArray(body.userdata))) {
      return json({ error: 'bad_request' }, { status: 400 });
    }
    const data = JSON.stringify(body.userdata ?? {});
    if (data.length > 2_000_000) return json({ error: 'too_large' }, { status: 400 });
    await ensureUserDataTable(env.DB);
    tasks.push(
      env.DB.prepare('INSERT OR REPLACE INTO user_data (user_id, data, updated_at) VALUES (?, ?, ?)')
        .bind(user.id, data, now).run(),
    );
  }

  await Promise.all(tasks);
  return json({ ok: true, updatedAt: now });
};
