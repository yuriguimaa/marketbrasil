import { lazy as reactLazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './styles.css';
import { Layout } from './components/Layout';
import { startMarketData } from './services/marketData';
import { startSpotlight } from './lib/spotlight';
import { startMotion } from './lib/motion';
import { settingsRepo, useRepo } from './services/storage';
import { startAuth } from './services/auth';
import './services/portfolio';
import News from './pages/News';

/**
 * Depois de uma nova publicação, abas abertas podem pedir arquivos da versão anterior (já removidos).
 * Nesse caso recarrega a página uma vez para buscar a versão atual.
 */
function lazy<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return reactLazy(() => load().catch((e) => {
    let last = 0;
    try { last = Number(sessionStorage.getItem('mb:chunk-reload') ?? 0); } catch { /* sem storage */ }
    if (Date.now() - last > 30_000) {
      try { sessionStorage.setItem('mb:chunk-reload', String(Date.now())); } catch { /* sem storage */ }
      window.location.reload();
      return new Promise<never>(() => {});
    }
    throw e;
  }));
}

// Páginas carregadas sob demanda (Notícias, a tela principal, entra no pacote inicial).
const BrazilMarket = lazy(() => import('./pages/BrazilMarket'));
const USMarket = lazy(() => import('./pages/USMarket'));
const Crypto = lazy(() => import('./pages/Crypto'));
const FIIs = lazy(() => import('./pages/FIIs'));
const ETFs = lazy(() => import('./pages/ETFs'));
const Funds = lazy(() => import('./pages/Funds'));
const Rankings = lazy(() => import('./pages/Rankings'));
const Comparator = lazy(() => import('./pages/Comparator'));
const Cards = lazy(() => import('./pages/Cards'));
const Investments = lazy(() => import('./pages/Investments'));
const AssetPage = lazy(() => import('./pages/AssetPage'));
const Watchlist = lazy(() => import('./pages/Watchlist'));
const Portfolio = lazy(() => import('./pages/Portfolio'));
const Settings = lazy(() => import('./pages/Settings'));
const About = lazy(() => import('./pages/About'));
const Login = lazy(() => import('./pages/Login'));
const Calendar = lazy(() => import('./pages/Calendar'));
const NotFound = lazy(() => import('./pages/NotFound'));

const page = (el: React.ReactNode) => <Suspense fallback={<div className="page-loading" role="status" aria-label="Carregando página" />}>{el}</Suspense>;

/** A antiga "Análise de Ativos" virou o Comparador: links antigos continuam funcionando. */
function LegacyAnalysis() {
  const { search } = useLocation();
  return <Navigate to={'/comparador' + search} replace />;
}

/** Notícias é a tela principal: /noticias (com ?aba=carteira) e a antiga /visao-geral levam a ela. */
function LegacyNews() {
  const { search } = useLocation();
  return <Navigate to={'/' + search} replace />;
}

function App() {
  const [s] = useRepo(settingsRepo);
  useEffect(() => { startMarketData(s.refreshSec); }, [s.refreshSec]);
  useEffect(() => { document.documentElement.dataset.density = s.density; }, [s.density]);
  useEffect(() => startSpotlight(), []);
  useEffect(() => startMotion(), []);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<News />} />
        <Route path="/visao-geral" element={<LegacyNews />} />
        <Route path="/brasil" element={page(<BrazilMarket />)} />
        <Route path="/eua" element={page(<USMarket />)} />
        <Route path="/cripto" element={page(<Crypto />)} />
        <Route path="/fiis" element={page(<FIIs />)} />
        <Route path="/etfs" element={page(<ETFs />)} />
        <Route path="/fundos" element={page(<Funds />)} />
        <Route path="/rankings" element={page(<Rankings />)} />
        <Route path="/comparador" element={page(<Comparator />)} />
        <Route path="/investimentos" element={page(<Investments />)} />
        <Route path="/cartoes" element={page(<Cards />)} />
        <Route path="/analise" element={<LegacyAnalysis />} />
        <Route path="/ativo/:symbol" element={page(<AssetPage />)} />
        <Route path="/watchlist" element={page(<Watchlist />)} />
        <Route path="/carteira" element={page(<Portfolio />)} />
        <Route path="/noticias" element={<LegacyNews />} />
        <Route path="/calendario" element={page(<Calendar />)} />
        <Route path="/configuracoes" element={page(<Settings />)} />
        <Route path="/sobre" element={page(<About />)} />
        <Route path="/entrar" element={page(<Login />)} />
        <Route path="*" element={page(<NotFound />)} />
      </Route>
    </Routes>
  );
}

startAuth();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
