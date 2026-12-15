import { useState } from 'react';
import { useAuth, authErrorMessage } from '../lib/auth';
import { useLang } from '../lib/i18n';
import { Modal } from './Modal';
import { Icon } from './Icons';

export function AccountMenu() {
  const {
    user,
    loading,
    syncStatus,
    pendingGuestMerge,
    login,
    register,
    logout,
    pushTeams,
    pullTeams,
    changePassword,
    acceptGuestMerge,
    declineGuestMerge,
  } = useAuth();
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [merging, setMerging] = useState(false);
  const [note, setNote] = useState(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');

  if (loading) return null;

  const submit = async (e) => {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      if (mode === 'login') await login(loginId.trim(), password);
      else await register(email.trim(), username.trim(), password);
      setOpen(false); setPassword('');
    } catch (err) {
      setError(t(authErrorMessage(err instanceof Error ? err.message : '')));
    } finally { setBusy(false); }
  };

  const doPush = async () => {
    setBusy(true); setNote(null); setError(null);
    try { await pushTeams(); setNote(t('Sincronizado en la nube.')); }
    catch { setError(t('No se pudo guardar en la nube.')); }
    finally { setBusy(false); }
  };

  const doPull = async () => {
    setBusy(true); setNote(null); setError(null);
    try { await pullTeams(); setNote(t('Datos actualizados desde la nube.')); }
    catch { setError(t('No se pudo cargar de la nube.')); }
    finally { setBusy(false); }
  };

  const handleAcceptMerge = async () => {
    setMerging(true);
    try { await acceptGuestMerge(); }
    finally { setMerging(false); }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError(null); setNote(null);
    if (newPw.length < 8) { setError(t('La contraseña debe tener al menos 8 caracteres.')); return; }
    if (newPw !== newPw2) { setError(t('Las contraseñas nuevas no coinciden.')); return; }
    setBusy(true);
    try {
      await changePassword(curPw, newPw);
      setCurPw(''); setNewPw(''); setNewPw2(''); setPwOpen(false);
      setNote(t('Contraseña actualizada correctamente.'));
    } catch (err) {
      setError(t(authErrorMessage(err instanceof Error ? err.message : '')));
    } finally { setBusy(false); }
  };

  const statusDot = syncStatus === 'saving'
    ? 'bg-amber-400 animate-pulse'
    : syncStatus === 'error'
      ? 'bg-red-400'
      : 'bg-emerald-400';

  const statusText = syncStatus === 'saving'
    ? t('Guardando cambios…')
    : syncStatus === 'error'
      ? t('Error al sincronizar (se reintentará).')
      : t('Sincronizado automáticamente en la nube.');

  const guestSummaryParts = pendingGuestMerge ? [
    pendingGuestMerge.teamCount > 0 && `${pendingGuestMerge.teamCount} ${pendingGuestMerge.teamCount === 1 ? t('equipo') : t('equipos')}`,
    pendingGuestMerge.setCount > 0 && `${pendingGuestMerge.setCount} ${pendingGuestMerge.setCount === 1 ? 'set' : 'sets'}`,
    pendingGuestMerge.replayCount > 0 && `${pendingGuestMerge.replayCount} ${pendingGuestMerge.replayCount === 1 ? t('partida') : t('partidas')}`,
  ].filter(Boolean) : [];

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setError(null); setNote(null); }}
        className="w-full px-3 py-2 rounded-lg text-sm font-medium border border-poke-accent text-gray-200 hover:bg-poke-accent/40 hover:border-poke-pink/60 transition-all duration-150 active:scale-95 inline-flex items-center justify-center gap-2 truncate"
        title={user ? `${user.email} — ${statusText}` : t('Iniciar sesión')}
      >
        {user && <span aria-hidden className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} />}
        <span className="truncate">{user ? (user.username ?? user.email.split('@')[0]) : t('Entrar')}</span>
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={user ? t('Mi cuenta') : mode === 'login' ? t('Iniciar sesión') : t('Crear cuenta')}>
        {user ? (
          <div className="space-y-3">
            <p className="text-sm text-gray-300">{t('Sesión iniciada como')} <span className="text-poke-pink">{user.username ?? user.email}</span></p>
            {user.username && <p className="text-xs text-gray-400 -mt-2">{user.email}</p>}

            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-poke-dark/60 border border-poke-accent/40 text-xs text-gray-300">
              <span aria-hidden className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} />
              <span>{statusText}</span>
            </div>

            <p className="text-xs text-gray-400">
              {t('Tus cambios en equipos, Mis Sets, repeticiones, cálculos y optimizador se guardan solos y se sincronizan entre tus dispositivos.')}
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={doPush} disabled={busy} className="btn-primary py-2 text-xs disabled:opacity-50 inline-flex items-center justify-center gap-1.5">
                <Icon name="cloudUp" className="w-4 h-4" />
                {t('Guardar ahora')}
              </button>
              <button type="button" onClick={doPull} disabled={busy} className="btn-secondary py-2 text-xs disabled:opacity-50 inline-flex items-center justify-center gap-1.5">
                <Icon name="cloudDown" className="w-4 h-4" />
                {t('Actualizar')}
              </button>
            </div>
            {note && <p className="text-sm text-green-400">{note}</p>}
            {error && <p className="text-sm text-red-400">{error}</p>}

            <div className="pt-2 border-t border-poke-accent/30 space-y-2">
              <button
                type="button"
                onClick={() => { setPwOpen((v) => !v); setError(null); setNote(null); }}
                className="w-full flex items-center justify-between text-xs text-gray-300 hover:text-white py-1 transition-colors"
              >
                <span>{t('Cambiar contraseña')}</span>
                <span className={`text-[10px] text-gray-400 transition-transform ${pwOpen ? 'rotate-180' : ''}`}>▾</span>
              </button>
              {pwOpen && (
                <form onSubmit={handleChangePassword} className="space-y-2 pt-1 animate-fade-in-up">
                  <input
                    type="password"
                    required
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    placeholder={t('Contraseña actual')}
                    className="input-field text-xs py-1.5"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder={t('Nueva contraseña (mín. 8 caracteres)')}
                    className="input-field text-xs py-1.5"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPw2}
                    onChange={(e) => setNewPw2(e.target.value)}
                    placeholder={t('Repite la nueva contraseña')}
                    className="input-field text-xs py-1.5"
                  />
                  <button type="submit" disabled={busy} className="btn-primary w-full py-1.5 text-xs disabled:opacity-50">
                    {busy ? t('Guardando cambios…') : t('Actualizar contraseña')}
                  </button>
                </form>
              )}
            </div>

            <button type="button" onClick={async () => { await logout(); setOpen(false); setPwOpen(false); }} className="w-full py-2 rounded-lg border border-red-700/50 text-red-400 text-sm hover:bg-red-900/30 transition-colors">
              {t('Cerrar sesión')}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {mode === 'register' ? (
              <>
                <label className="block">
                  <span className="text-xs text-gray-400 uppercase">{t('Nombre de usuario')}</span>
                  <input type="text" autoFocus required minLength={3} maxLength={20} pattern="[a-zA-Z0-9_-]{3,20}" className="input-field mt-1" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="usuario" />
                </label>
                <label className="block">
                  <span className="text-xs text-gray-400 uppercase">{t('Correo')}</span>
                  <input type="email" required className="input-field mt-1" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" />
                </label>
              </>
            ) : (
              <label className="block">
                <span className="text-xs text-gray-400 uppercase">{t('Usuario o correo')}</span>
                <input type="text" autoFocus required className="input-field mt-1" value={loginId} onChange={(e) => setLoginId(e.target.value)} placeholder={t('usuario o tu@correo.com')} />
              </label>
            )}
            <label className="block">
              <span className="text-xs text-gray-400 uppercase">{t('Contraseña')}</span>
              <input type="password" required minLength={8} className="input-field mt-1" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </label>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <button type="submit" disabled={busy} className="btn-primary w-full py-2 disabled:opacity-50">
              {busy ? t('Cargando…') : mode === 'login' ? t('Iniciar sesión') : t('Crear cuenta')}
            </button>
            <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }} className="w-full text-xs text-gray-400 hover:text-poke-pink transition-colors">
              {mode === 'login' ? t('¿No tienes cuenta? Regístrate') : t('¿Ya tienes cuenta? Inicia sesión')}
            </button>
          </form>
        )}
      </Modal>

      {/* Modal mixto al iniciar sesión si había datos locales de invitado */}
      <Modal
        open={Boolean(pendingGuestMerge)}
        onClose={declineGuestMerge}
        title={t('Datos locales encontrados')}
        widthClass="max-w-md"
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-200">
            {t('Tienes datos guardados como invitado en este navegador:')}
            {' '}
            <strong className="text-poke-pink">{guestSummaryParts.join(', ')}</strong>.
          </p>
          <p className="text-xs text-gray-400 leading-relaxed">
            {t('¿Quieres añadirlos a tu cuenta en la nube? Si eliges «No», se quedarán guardados en este navegador para cuando cierres sesión.')}
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-poke-accent/30">
            <button
              type="button"
              disabled={merging}
              onClick={declineGuestMerge}
              className="btn-secondary text-xs px-3 py-2"
            >
              {t('No, dejar en local')}
            </button>
            <button
              type="button"
              disabled={merging}
              onClick={handleAcceptMerge}
              className="btn-primary text-xs px-3.5 py-2 disabled:opacity-50"
            >
              {merging ? t('Guardando cambios…') : t('Sí, añadir a mi cuenta')}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
