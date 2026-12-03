import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { useEffect, useState, lazy } from 'react';
import { TeamProvider } from './store/teamStore';
import { Layout } from './components/Layout';
import { Logo } from './components/Logo';
import { LanguageProvider, useLang } from './lib/i18n';
import { AuthProvider } from './lib/auth';
import { loadChampionsData, loadLearnsets } from './lib/championsData';
import { loadMetaBuilds } from './lib/metaBuilds';

// Loaders de cada vista (compartidos entre React.lazy y el prefetch inicial en paralelo).
const ROUTE_LOADERS = {
  '/': () => import('./views/TeamBuilder').then((m) => ({ default: m.TeamBuilder })),
  '/speed': () => import('./views/SpeedTier').then((m) => ({ default: m.SpeedTierView })),
  '/builds': () => import('./views/BuildsView').then((m) => ({ default: m.BuildsView })),
  '/sets': () => import('./views/SavedSetsView').then((m) => ({ default: m.SavedSetsView })),
  '/coverage': () => import('./views/CoverageView').then((m) => ({ default: m.CoverageView })),
  '/damage': () => import('./views/DamageCalcView').then((m) => ({ default: m.DamageCalcView })),
  '/analysis': () => import('./views/TeamAnalysisView').then((m) => ({ default: m.TeamAnalysisView })),
  '/replays': () => import('./views/ReplaysView').then((m) => ({ default: m.ReplaysView })),
  '/optimizer': () => import('./views/OptimizerView').then((m) => ({ default: m.OptimizerView })),
  '/tournament': () => import('./views/TournamentTeamsView').then((m) => ({ default: m.TournamentTeamsView })),
  '/dex': () => import('./views/PokedexView').then((m) => ({ default: m.PokedexView })),
};

// Arranca la carga de champions.json, el chunk de la ruta activa y builds.json
// EN PARALELO antes incluso de montar React (elimina la cascada JS -> datos -> vista).
const initialDataPromise = loadChampionsData();
if (typeof window !== 'undefined') {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  ROUTE_LOADERS[path]?.();
  if (/^\/(dex|speed|builds|damage|analysis|optimizer)/.test(path)) {
    loadMetaBuilds();
  }
}

const TeamBuilder = lazy(ROUTE_LOADERS['/']);
const SpeedTierView = lazy(ROUTE_LOADERS['/speed']);
const BuildsView = lazy(ROUTE_LOADERS['/builds']);
const SavedSetsView = lazy(ROUTE_LOADERS['/sets']);
const CoverageView = lazy(ROUTE_LOADERS['/coverage']);
const DamageCalcView = lazy(ROUTE_LOADERS['/damage']);
const TeamAnalysisView = lazy(ROUTE_LOADERS['/analysis']);
const ReplaysView = lazy(ROUTE_LOADERS['/replays']);
const OptimizerView = lazy(ROUTE_LOADERS['/optimizer']);
const TournamentTeamsView = lazy(ROUTE_LOADERS['/tournament']);
const PokedexView = lazy(ROUTE_LOADERS['/dex']);

function AppRoutes({ data }) {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<TeamBuilder data={data} />} />
        <Route path="speed" element={<SpeedTierView data={data} />} />
        <Route path="builds" element={<BuildsView data={data} />} />
        <Route path="sets" element={<SavedSetsView data={data} />} />
        <Route path="coverage" element={<CoverageView data={data} />} />
        <Route path="damage" element={<DamageCalcView data={data} />} />
        <Route path="analysis" element={<TeamAnalysisView data={data} />} />
        <Route path="replays" element={<ReplaysView data={data} />} />
        <Route path="optimizer" element={<OptimizerView data={data} />} />
        <Route path="tournament" element={<TournamentTeamsView data={data} />} />
        <Route path="dex" element={<PokedexView data={data} />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function NotFound() {
  const { t } = useLang();
  return (
    <div className="page-enter flex flex-col items-center justify-center text-center py-20">
      <Logo className="w-16 h-16 mb-6 opacity-60" />
      <p className="text-5xl font-bold text-poke-pink mb-2">404</p>
      <h2 className="text-xl font-semibold mb-2">{t('Página no encontrada')}</h2>
      <p className="text-gray-400 mb-6 max-w-sm">
        {t('La página que buscas no existe o se ha movido.')}
      </p>
      <Link to="/" className="btn-primary">{t('Volver al Constructor')}</Link>
    </div>
  );
}

function AppInner() {
  const { t } = useLang();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    initialDataPromise
      .then((loaded) => {
        setData(loaded);
        // Precarga silenciosa de learnsets en segundo plano tras el primer pintado.
        if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(() => loadLearnsets(), { timeout: 1500 });
        } else {
          setTimeout(() => loadLearnsets(), 600);
        }
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-poke-dark">
        <div className="panel p-8 text-center max-w-md">
          <p className="text-red-400 mb-4">{error}</p>
          <p className="text-sm text-gray-400">{t('Ejecuta: npm run generate-data')}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return <LoadingSkeleton message={t('Cargando datos de Champions...')} />;
  }

  return (
    <AuthProvider>
      <TeamProvider>
        <BrowserRouter>
          <AppRoutes data={data} />
        </BrowserRouter>
      </TeamProvider>
    </AuthProvider>
  );
}

/**
 * Pantalla de carga con skeleton: dibuja la silueta de la cabecera y de la
 * rejilla de 6 Pokémon para que la app se perciba más rápida al arrancar.
 */
function LoadingSkeleton({ message }) {
  return (
    <div className="min-h-screen flex flex-col bg-poke-dark" aria-busy="true" aria-label={message}>
      {/* Cabecera simulada */}
      <header className="bg-poke-panel border-b border-poke-accent/50">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center gap-3">
          <Logo className="w-8 h-8 shrink-0 animate-pulse" />
          <div className="skeleton h-6 w-56" />
          <div className="ml-auto hidden md:flex gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton h-9 w-20" />
            ))}
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 pb-3 flex items-center gap-2">
          <div className="skeleton h-8 w-44" />
          <div className="skeleton h-8 w-24" />
          <div className="skeleton h-8 w-24" />
        </div>
      </header>

      {/* Rejilla de 6 tarjetas simuladas */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-6">
        <div className="skeleton h-8 w-64 mb-6" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="panel p-3 flex flex-col items-center gap-2">
              <div className="skeleton w-16 h-16 rounded-full" />
              <div className="skeleton h-4 w-3/4" />
              <div className="skeleton h-3 w-1/2" />
            </div>
          ))}
        </div>
        <p className="text-center text-gray-500 text-sm mt-8">{message}</p>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppInner />
    </LanguageProvider>
  );
}
