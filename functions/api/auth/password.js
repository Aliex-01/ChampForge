import { getUser, hashPassword, json, verifyPassword } from '../../_lib/auth';

// POST /api/auth/password  body { currentPassword, newPassword } → cambia la contraseña del usuario actual.
export const onRequestPost = async ({ request, env }) => {
  const user = await getUser(env, request);
  if (!user) return json({ error: 'unauthorized' }, { status: 401 });

  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, { status: 400 }); }
  const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (!currentPassword || newPassword.length < 8) {
    return json({ error: 'weak_password' }, { status: 400 });
  }

  const row = await env.DB.prepare('SELECT pw_hash, pw_salt, pw_iters FROM users WHERE id = ?')
    .bind(user.id).first();
  if (!row) return json({ error: 'unauthorized' }, { status: 401 });

  const ok = await verifyPassword(currentPassword, env.SESSION_SECRET, row.pw_salt, row.pw_iters, row.pw_hash);
  if (!ok) return json({ error: 'wrong_password' }, { status: 400 });

  const { hash, salt, iters } = await hashPassword(newPassword, env.SESSION_SECRET);
  await env.DB.prepare('UPDATE users SET pw_hash = ?, pw_salt = ?, pw_iters = ? WHERE id = ?')
    .bind(hash, salt, iters, user.id).run();
  return json({ ok: true });
};
