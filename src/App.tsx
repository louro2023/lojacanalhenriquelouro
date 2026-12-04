import React, { useState, useEffect } from 'react';
import { GameCard } from './components/GameCard';
import { DownloadModal } from './components/DownloadModal';
import { SupportModal } from './components/SupportModal';
import { RealtimeSupporterBoard } from './components/RealtimeSupporterBoard';
import { SiteAccessGate } from './components/SiteAccessGate';
import { TelegramPromoBanner, TELEGRAM_GROUP_URL } from './components/TelegramPromoBanner';
import {
  Gamepad2,
  Sparkles,
  Heart,
  Send,
  Search,
  X,
} from 'lucide-react';
import {
  GameItem,
  INITIAL_GAMES,
  subscribeGames,
  testFirebaseConnection,
} from './lib/firebase';

export const LOGO_PATH = '/assets/aistudio/ChatGPT_Image_8_de_out._de_2026__16_49_15_9997978e.png';
const SUPPORT_GATE_KEY = 'hg_support_prompt_seen_v1';
const SUPPORT_GATE_TS_KEY = 'hg_support_prompt_ts_v1';
const PENDING_DOWNLOAD_KEY = 'hg_pending_download_game_v1';
const SUPPORT_GATE_TTL_MS = 12 * 60 * 60 * 1000;

function readPendingGameId(): string | null {
  try {
    const hash = window.location.hash || '';
    if (hash.startsWith('#download=')) {
      const id = decodeURIComponent(hash.slice('#download='.length));
      if (id) return id;
    }
  } catch {
    // ignore
  }
  try {
    const raw =
      sessionStorage.getItem(PENDING_DOWNLOAD_KEY) ||
      localStorage.getItem(PENDING_DOWNLOAD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { id?: string; expiresAt?: number };
      if (parsed?.id && (!parsed.expiresAt || parsed.expiresAt > Date.now())) {
        return parsed.id;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function persistUnlockedState(hashTarget?: string) {
  try {
    sessionStorage.setItem(SUPPORT_GATE_KEY, 'true');
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(SUPPORT_GATE_TS_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  if (hashTarget) {
    try {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}${hashTarget}`
      );
    } catch {
      // ignore
    }
  }
}

function hasValidUnlockState(): boolean {
  try {
    const hash = window.location.hash || '';
    if (hash === '#loja' || hash.startsWith('#download=')) {
      return true;
    }
  } catch {
    // ignore
  }
  if (readPendingGameId()) {
    return true;
  }
  try {
    sessionStorage.removeItem('hg_site_unlocked');
    sessionStorage.removeItem('hg_channel_subscribed_v3');
    sessionStorage.removeItem('hg_mandatory_sub4unlock_v4');
    if (sessionStorage.getItem(SUPPORT_GATE_KEY) === 'true') {
      return true;
    }
  } catch {
    // ignore
  }
  try {
    const rawTs = localStorage.getItem(SUPPORT_GATE_TS_KEY);
    if (rawTs) {
      const ts = Number(rawTs);
      if (!Number.isNaN(ts) && Date.now() - ts < SUPPORT_GATE_TTL_MS) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`\-_:!.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function App() {
  const [games, setGames] = useState<GameItem[]>(INITIAL_GAMES);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGame, setSelectedGame] = useState<GameItem | null>(() => {
    const pendingId = readPendingGameId();
    if (!pendingId) return null;
    return INITIAL_GAMES.find((g) => g.id === pendingId) || null;
  });
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);

  // Exibe a tela inicial de pedido de apoio/doação uma vez antes de entrar no catálogo
  // e garante que o visitante nunca volte para o início ao retornar de um anúncio
  const [isSiteUnlocked, setIsSiteUnlocked] = useState<boolean>(() => hasValidUnlockState());

  // Escuta os jogos cadastrados no Firebase em tempo real
  useEffect(() => {
    testFirebaseConnection();
    const unsubscribe = subscribeGames((liveGames) => {
      setGames(liveGames);
      const pendingId = readPendingGameId();
      if (pendingId) {
        const matched = liveGames.find((g) => g.id === pendingId);
        if (matched) {
          setIsSiteUnlocked(true);
          setSelectedGame((prev) => (prev?.id === matched.id ? prev : matched));
        }
      }
    });
    return () => unsubscribe();
  }, []);

  // Restaura o modal do jogo se o navegador mobile/webview recarregar ou restaurar a guia via bfcache
  useEffect(() => {
    const syncPendingState = () => {
      const pendingId = readPendingGameId();
      if (pendingId) {
        setIsSiteUnlocked(true);
        const matched = games.find((g) => g.id === pendingId);
        if (matched) {
          setSelectedGame(matched);
        }
      } else if (hasValidUnlockState()) {
        setIsSiteUnlocked(true);
      }
    };

    window.addEventListener('pageshow', syncPendingState);
    window.addEventListener('hashchange', syncPendingState);
    return () => {
      window.removeEventListener('pageshow', syncPendingState);
      window.removeEventListener('hashchange', syncPendingState);
    };
  }, [games]);

  // Quando o visitante prosseguir pela tela de apoio/doação
  const handleUnlockSite = () => {
    persistUnlockedState('#loja');
    setIsSiteUnlocked(true);
    setIsSupportModalOpen(false);
  };

  // Exibe a tela de pedido de apoio/doação antes de liberar o catálogo
  if (!isSiteUnlocked) {
    return <SiteAccessGate onUnlock={handleUnlockSite} />;
  }

  // Ao clicar em qualquer jogo: salva o jogo pendente para nunca perder o modal ao voltar do anúncio
  const handleGameAction = (game: GameItem) => {
    const payload = JSON.stringify({
      id: game.id,
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
    try {
      sessionStorage.setItem(PENDING_DOWNLOAD_KEY, payload);
    } catch {
      // ignore
    }
    try {
      localStorage.setItem(PENDING_DOWNLOAD_KEY, payload);
    } catch {
      // ignore
    }
    persistUnlockedState(`#download=${encodeURIComponent(game.id)}`);
    setSelectedGame(game);
  };

  const handleCloseDownloadModal = () => {
    try {
      sessionStorage.removeItem(PENDING_DOWNLOAD_KEY);
    } catch {
      // ignore
    }
    try {
      localStorage.removeItem(PENDING_DOWNLOAD_KEY);
    } catch {
      // ignore
    }
    persistUnlockedState('#loja');
    setSelectedGame(null);
  };

  const normalizedQuery = normalizeSearchText(searchQuery);
  const filteredGames = normalizedQuery
    ? games.filter((game) => {
        const searchable = normalizeSearchText(
          `${game.realName} ${game.title} ${game.platform || ''}`
        );
        return searchable.includes(normalizedQuery);
      })
    : games;

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col font-sans selection:bg-cyan-400 selection:text-black">
      
      {/* Top Header */}
      <header className="w-full border-b border-cyan-500/20 bg-[#070c18]/90 backdrop-blur-md sticky top-0 z-30 shadow-[0_4px_25px_rgba(0,0,0,0.6)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          
          {/* Brand */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="relative group shrink-0">
              <div className="absolute -inset-1 rounded-full bg-cyan-400 opacity-60 blur-sm group-hover:opacity-100 transition-opacity" />
              <img
                src={LOGO_PATH}
                alt="Logo Canal Henrique Louro"
                className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 border-cyan-400 shadow-[0_0_15px_rgba(0,210,255,0.6)] object-cover shrink-0 hover:scale-105 transition-transform"
              />
            </div>
            <div className="flex flex-col">
              <span className="text-xs sm:text-sm md:text-base font-black tracking-tight text-white uppercase font-sans leading-tight whitespace-nowrap">
                LOJA DE JOGOS CANAL <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">HENRIQUE LOURO</span>
              </span>
            </div>

            {/* PS5 Brand Pill */}
            <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-full bg-white text-black font-black text-[10px] tracking-tight uppercase shrink-0 shadow-[0_0_10px_rgba(255,255,255,0.4)]">
              PS5™
            </span>
          </div>

          {/* Controls & Support Trigger */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Botão Grupo VIP Telegram */}
            <a
              href={TELEGRAM_GROUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3 sm:px-3.5 rounded-full bg-sky-500/15 hover:bg-sky-500/25 active:scale-95 text-sky-200 hover:text-white border border-sky-400/30 hover:border-sky-400/50 text-xs font-semibold tracking-wide shadow-[0_0_15px_rgba(14,165,233,0.15)] transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="hidden sm:inline">Grupo Telegram (Ofertas)</span>
              <span className="sm:hidden">Telegram</span>
            </a>

            {/* Botão de Apoiar o Projeto (PIX) */}
            <button
              type="button"
              onClick={() => setIsSupportModalOpen(true)}
              className="h-9 px-3.5 sm:px-4 rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600 hover:brightness-110 active:scale-95 text-white font-bold text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(0,210,255,0.35)] transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5 fill-white text-white shrink-0" />
              <span className="hidden sm:inline">Apoiar Canal (PIX)</span>
              <span className="sm:hidden">Apoiar (PIX)</span>
            </button>
          </div>

        </div>
      </header>

      {/* Notice Banner */}
      <div className="w-full bg-gradient-to-r from-slate-950 via-cyan-950/40 to-slate-950 border-b border-cyan-500/15 px-4 py-2.5">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left text-xs text-slate-300">
          <div className="flex items-center gap-2 justify-center sm:justify-start">
            <Sparkles className="w-4 h-4 text-cyan-400 shrink-0 animate-pulse" />
            <span>
              Catálogo de jogos liberado! Aproveite os lançamentos testados e funcionando no PS5.
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsSupportModalOpen(true)}
            className="text-cyan-400 hover:text-cyan-300 hover:underline font-bold text-xs cursor-pointer shrink-0"
          >
            Apoiar o Canal (R$ 5) →
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-12 relative overflow-hidden">
        
        {/* Ambient Glows */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[900px] h-[600px] bg-gradient-to-tr from-cyan-500/20 via-blue-600/20 to-indigo-600/10 rounded-full blur-[160px] pointer-events-none" />

        <div className="w-full max-w-6xl flex flex-col items-center text-center relative z-10">
          
          {/* Logo Showcase Header Banner */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 mb-8 p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-[#0c1427]/90 via-[#0a1122]/95 to-[#070c18]/90 border border-cyan-500/35 shadow-[0_10px_40px_rgba(0,0,0,0.8),0_0_30px_rgba(0,210,255,0.18)] max-w-2xl w-full">
            <div className="relative group">
              <div className="absolute -inset-1 rounded-full bg-cyan-400 opacity-60 blur-sm group-hover:opacity-100 transition-opacity" />
              <img
                src={LOGO_PATH}
                alt="Canal Henrique Louro Logo Oficial"
                className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-cyan-400 shadow-[0_0_25px_rgba(0,210,255,0.65)] object-cover shrink-0"
              />
            </div>
            <div className="text-center sm:text-left">
              <div className="inline-block px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-black uppercase tracking-wider text-cyan-300 mb-1">
                Canal Henrique Louro • Catálogo PS5
              </div>
              <h2 className="text-base sm:text-lg font-black text-white uppercase tracking-tight font-sans">
                Jogos Testados &amp; Prontos para PS5
              </h2>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Acesse os melhores jogos testados com suporte direto do Canal Henrique Louro!
              </p>
            </div>
          </div>

          {/* Tag & Section Header */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-xs font-semibold mb-4 text-cyan-200 shadow-[0_0_15px_rgba(0,210,255,0.15)]">
            <Gamepad2 className="w-4 h-4 text-cyan-400" />
            <span>LOJA DE JOGOS CANAL HENRIQUE LOURO</span>
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            <span className="text-white font-bold">PlayStation 5</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white uppercase tracking-tight font-sans drop-shadow-sm mb-3">
            Jogos <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500">PS5</span> Disponíveis
          </h1>
          
          <p className="text-xs sm:text-sm text-slate-300 max-w-xl mb-8 leading-relaxed">
            Confira abaixo os lançamentos disponíveis no catálogo da <strong>LOJA DE JOGOS CANAL HENRIQUE LOURO</strong>. Clique no jogo desejado para iniciar o download oficial.
          </p>

          {/* BANNER OFERTAS & ACESSÓRIOS TELEGRAM */}
          <TelegramPromoBanner />

          {/* ÁREA DE BUSCA NO CATÁLOGO */}
          <section aria-label="Buscar jogo no catálogo" className="w-full max-w-2xl mb-8">
            <label htmlFor="catalog-game-search" className="sr-only">
              Pesquisar jogo pelo nome no catálogo
            </label>
            <div className="relative flex items-center">
              <Search className="w-5 h-5 text-cyan-400 absolute left-4 pointer-events-none" />
              <input
                id="catalog-game-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar jogo pelo nome (ex: Spider-Man, God of War, Wolverine...)"
                autoComplete="off"
                className="w-full h-12 sm:h-13 pl-12 pr-12 rounded-2xl bg-[#0c1427]/95 border border-cyan-500/35 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 text-sm sm:text-base text-white placeholder:text-slate-400 shadow-[0_8px_25px_rgba(0,0,0,0.45)] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  title="Limpar busca"
                  className="absolute right-3 w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="mt-2.5 flex items-center justify-between px-1 text-xs text-slate-400 tabular-nums">
              <span>
                {normalizedQuery ? (
                  <>
                    Mostrando <strong className="text-cyan-300 font-bold">{filteredGames.length}</strong>{' '}
                    {filteredGames.length === 1 ? 'resultado' : 'resultados'} para &quot;{searchQuery.trim()}&quot;
                  </>
                ) : (
                  <>
                    <strong className="text-slate-200 font-semibold">{games.length}</strong> jogos disponíveis no catálogo
                  </>
                )}
              </span>
              {normalizedQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-cyan-400 hover:text-cyan-300 font-semibold hover:underline cursor-pointer"
                >
                  Mostrar todos
                </button>
              )}
            </div>
          </section>

          {/* GAMES SHOWCASE GRID */}
          {filteredGames.length > 0 ? (
            <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-stretch justify-items-center mb-6">
              {filteredGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  onDownload={handleGameAction}
                />
              ))}
            </div>
          ) : (
            <div className="w-full max-w-lg rounded-3xl bg-[#0c1427]/90 border border-cyan-500/25 p-8 text-center mb-8 shadow-[0_15px_40px_rgba(0,0,0,0.6)]">
              <Search className="w-10 h-10 text-cyan-400/80 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-white mb-1">
                Nenhum jogo encontrado
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 mb-5">
                Não encontramos nenhum título correspondente a &quot;{searchQuery.trim()}&quot; no catálogo.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 text-black font-black text-xs uppercase tracking-wider hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
              >
                Limpar Busca e Ver Todos
              </button>
            </div>
          )}

          {/* Real-time Community Board */}
          <RealtimeSupporterBoard />

        </div>

      </main>

      {/* Footer */}
      <footer className="w-full border-t border-cyan-500/15 py-6 bg-[#04060d] text-center text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={LOGO_PATH}
              alt="Logo"
              className="w-6 h-6 rounded-full border border-cyan-400/50 object-cover"
            />
            <span className="font-bold text-slate-300">LOJA DE JOGOS CANAL HENRIQUE LOURO</span>
            <span>•</span>
            <span className="text-cyan-400 font-semibold">Jogos para PlayStation 5</span>
          </div>
          <button
            type="button"
            onClick={() => setIsSupportModalOpen(true)}
            className="text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer transition-colors"
          >
            Apoie o Canal via PIX (R$ 5)
          </button>
        </div>
      </footer>

      {/* Modal de Solicitação de Apoio / Doação */}
      <SupportModal
        isOpen={isSupportModalOpen}
        onClose={() => setIsSupportModalOpen(false)}
      />

      {/* Modal de Download Direto (Abre diretamente ao clicar no jogo, sem senha!) */}
      {selectedGame && (() => {
        const activeGame = games.find((g) => g.id === selectedGame.id) || selectedGame;
        return (
          <DownloadModal
            key={activeGame.id}
            isOpen={!!selectedGame}
            onClose={handleCloseDownloadModal}
            targetGameName={activeGame.realName}
            targetGameId={activeGame.id}
            targetDriveUrl={activeGame.driveUrl}
            partnerCredit={activeGame.partnerCredit}
            extraLinks={activeGame.extraLinks}
            primaryDownloadLabel={activeGame.primaryDownloadLabel}
            primaryDownloadNote={activeGame.primaryDownloadNote}
            instructions={activeGame.instructions}
            onOpenSupport={() => setIsSupportModalOpen(true)}
          />
        );
      })()}

    </div>
  );
}
