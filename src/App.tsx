import React, { useState, useEffect, useMemo, useRef } from 'react';
import { GameCard } from './components/GameCard';
import { DownloadModal } from './components/DownloadModal';
import { SupportModal } from './components/SupportModal';
import { RealtimeSupporterBoard } from './components/RealtimeSupporterBoard';
import { SiteAccessGate } from './components/SiteAccessGate';
import { AdminPanel } from './components/AdminPanel';
import { TelegramPromoBanner, TELEGRAM_GROUP_URL } from './components/TelegramPromoBanner';
import {
  Gamepad2,
  Wrench,
  Heart,
  Search,
  X,
  ArrowRight,
} from 'lucide-react';
import {
  GameItem,
  INITIAL_GAMES,
  subscribeGames,
  subscribeHomebrew,
  GAME_GENRES,
  testFirebaseConnection,
} from './lib/firebase';

export const LOGO_PATH = '/assets/aistudio/ChatGPT_Image_8_de_out._de_2026__16_49_15_9997978e.png';
const HERO_IMAGE_PATH = '/covers/ps_store_hero.jpg';
const SUPPORT_GATE_KEY = 'hg_support_prompt_seen_v1';
const SUPPORT_GATE_TS_KEY = 'hg_support_prompt_ts_v1';
const PENDING_DOWNLOAD_KEY = 'hg_pending_download_game_v1';
const SUPPORT_GATE_TTL_MS = 12 * 60 * 60 * 1000;

type StoreTab = 'games' | 'ps4' | 'homebrew';

const TAB_LABELS: Record<StoreTab, string> = {
  games: 'Jogos PS5',
  ps4: 'Jogos PS4',
  homebrew: 'Arquivo dos Vídeos',
};

const isPs4Game = (item: GameItem) =>
  item.category !== 'homebrew' && (item.platform || '').toUpperCase().includes('PS4');
const isPs5Game = (item: GameItem) =>
  item.category !== 'homebrew' && !((item.platform || '').toUpperCase() === 'PS4');

// Prioridade na vitrine: maior aparece primeiro; empate mantem a ordem atual
// (ordenacao estavel). Sem prioridade (0) = ordem normal do catalogo.
const sortByPriority = (items: GameItem[]): GameItem[] =>
  items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (b.item.priority || 0) - (a.item.priority || 0) || a.index - b.index)
    .map(({ item }) => item);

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
  const [selectedGenre, setSelectedGenre] = useState('');
  const [catalogPage, setCatalogPage] = useState(1);
  const [selectedGame, setSelectedGame] = useState<GameItem | null>(() => {
    const pendingId = readPendingGameId();
    if (!pendingId) return null;
    return INITIAL_GAMES.find((g) => g.id === pendingId) || null;
  });
  const [activeTab, setActiveTab] = useState<StoreTab>(() => {
    const pendingId = readPendingGameId();
    const pendingItem = pendingId ? INITIAL_GAMES.find((g) => g.id === pendingId) : null;
    if (!pendingItem) return 'homebrew';
    if (pendingItem.category === 'homebrew') return 'homebrew';
    return isPs4Game(pendingItem) && !isPs5Game(pendingItem) ? 'ps4' : 'games';
  });
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);
  const [isSiteUnlocked, setIsSiteUnlocked] = useState<boolean>(() => hasValidUnlockState());
  const [isAdminView, setIsAdminView] = useState<boolean>(() => {
    try {
      return window.location.hash === '#admin';
    } catch {
      return false;
    }
  });

  // Homebrew tem leitura propria e mais fresca (5 min) que o catalogo
  // (30 min): depois que a guia Arquivo dos Videos foi aberta, o polling do
  // catalogo nao sobrescreve os itens homebrew ja atualizados.
  const homebrewFreshRef = useRef(false);

  useEffect(() => {
    testFirebaseConnection();
    const unsubscribe = subscribeGames((liveGames) => {
      setGames((prev) =>
        homebrewFreshRef.current
          ? [
              ...liveGames.filter((g) => g.category !== 'homebrew'),
              ...prev.filter((g) => g.category === 'homebrew'),
            ]
          : liveGames
      );
      const pendingId = readPendingGameId();
      if (pendingId) {
        const matched = liveGames.find((g) => g.id === pendingId);
        if (matched) {
          setIsSiteUnlocked(true);
          if (matched.category === 'homebrew') {
            setActiveTab('homebrew');
          }
          setSelectedGame((prev) => (prev?.id === matched.id ? prev : matched));
        }
      }
    });
    return () => unsubscribe();
  }, []);

  // Guia Arquivo dos Videos ativa: busca so homebrew a cada 5 min (aba
  // visivel; o poll pausa oculta) e substitui esse subconjunto no estado,
  // sem reler o catalogo inteiro. Nas outras guias, nada e buscado.
  useEffect(() => {
    if (activeTab !== 'homebrew') return;
    const unsubscribe = subscribeHomebrew((items) => {
      homebrewFreshRef.current = true;
      setGames((prev) => [
        ...prev.filter((g) => g.category !== 'homebrew'),
        ...items,
      ]);
    });
    return () => unsubscribe();
  }, [activeTab]);

  // Restaura o modal do item se o navegador mobile/webview recarregar ou restaurar a guia via bfcache
  useEffect(() => {
    const syncPendingState = () => {
      try {
        if (window.location.hash === '#admin') {
          setIsAdminView(true);
          return;
        }
      } catch {
        // ignore
      }

      setIsAdminView(false);
      const pendingId = readPendingGameId();
      if (pendingId) {
        setIsSiteUnlocked(true);
        const matched = games.find((g) => g.id === pendingId);
        if (matched) {
          if (matched.category === 'homebrew') {
            setActiveTab('homebrew');
          }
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

  const gameCatalog = useMemo(() => sortByPriority(games.filter(isPs5Game)), [games]);

  const ps4Catalog = useMemo(() => sortByPriority(games.filter(isPs4Game)), [games]);

  const homebrewCatalog = useMemo(
    () => sortByPriority(games.filter((item) => item.category === 'homebrew')),
    [games]
  );

  const tabCatalogs: Record<StoreTab, GameItem[]> = {
    games: gameCatalog,
    ps4: ps4Catalog,
    homebrew: homebrewCatalog,
  };

  const normalizedQuery = normalizeSearchText(searchQuery);

  const filteredGames = useMemo(() => {
    let baseList = tabCatalogs[activeTab];
    if (selectedGenre) {
      baseList = baseList.filter((item) => item.genre === selectedGenre);
    }
    if (!normalizedQuery) return baseList;
    return baseList.filter((item) => {
      const searchable = normalizeSearchText(
        `${item.realName} ${item.title} ${item.platform || ''} ${item.developer || ''} ${item.genre || ''}`
      );
      return searchable.includes(normalizedQuery);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, gameCatalog, ps4Catalog, homebrewCatalog, normalizedQuery, selectedGenre]);

  const availableGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of tabCatalogs[activeTab]) {
      if (item.genre) counts.set(item.genre, (counts.get(item.genre) || 0) + 1);
    }
    return GAME_GENRES.filter((genre) => counts.has(genre)).map((genre) => ({
      genre,
      count: counts.get(genre) || 0,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, gameCatalog, ps4Catalog, homebrewCatalog]);

  // 24 por pagina (antes 40): menos capas carregadas/renderizadas por vez.
  // E so exibicao: o catalogo inteiro ja vem da API (busca/filtro/contagens
  // das guias dependem da lista completa), entao isso nao muda a leitura
  // do banco -- quem economiza cota e o cache de borda + polling espacado.
  const GAMES_PER_PAGE = 24;
  const totalPages = Math.max(1, Math.ceil(filteredGames.length / GAMES_PER_PAGE));
  const safePage = Math.min(catalogPage, totalPages);
  const pagedGames = filteredGames.slice(
    (safePage - 1) * GAMES_PER_PAGE,
    safePage * GAMES_PER_PAGE
  );

  useEffect(() => {
    setCatalogPage(1);
  }, [activeTab, searchQuery, selectedGenre]);

  useEffect(() => {
    setSelectedGenre('');
  }, [activeTab]);

  const goToPage = (page: number) => {
    setCatalogPage(Math.min(Math.max(1, page), totalPages));
    const catalogEl = document.getElementById('store-catalog');
    if (catalogEl) {
      catalogEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const otherTabMatchCount = useMemo(() => {
    if (!normalizedQuery) return 0;
    const otherList = (Object.keys(tabCatalogs) as StoreTab[])
      .filter((tab) => tab !== activeTab)
      .flatMap((tab) => tabCatalogs[tab]);
    return otherList.filter((item) => {
      const searchable = normalizeSearchText(
        `${item.realName} ${item.title} ${item.platform || ''} ${item.developer || ''} ${item.genre || ''}`
      );
      return searchable.includes(normalizedQuery);
    }).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, gameCatalog, ps4Catalog, homebrewCatalog, normalizedQuery]);

  const exitAdminView = () => {
    persistUnlockedState('#loja');
    setIsAdminView(false);
    setIsSiteUnlocked(true);
  };

  const handleUnlockSite = () => {
    persistUnlockedState('#loja');
    setIsSiteUnlocked(true);
    setIsSupportModalOpen(false);
  };

  if (isAdminView) {
    return <AdminPanel onBackToStore={exitAdminView} />;
  }

  if (!isSiteUnlocked) {
    return <SiteAccessGate onUnlock={handleUnlockSite} />;
  }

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

  const switchTabAndScroll = (tab: StoreTab) => {
    setActiveTab(tab);
    const catalogEl = document.getElementById('store-catalog');
    if (catalogEl) {
      catalogEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0d14] text-slate-100 flex flex-col">
      {/* PlayStation Store Top Bar (3-Zone Contract) */}
      <header className="w-full h-16 border-b border-white/10 bg-[#0a0d14]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-full flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Single-line Brand */}
          <a
            href="#loja"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('homebrew');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2 sm:gap-3 whitespace-nowrap shrink-0 group min-w-0"
          >
            <img
              src={LOGO_PATH}
              alt="Logo Canal Henrique Louro"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-white/20 object-cover shrink-0"
            />
            <span className="text-xs sm:text-base font-bold tracking-tight text-white">
              Henrique Louro<span className="hidden sm:inline"> Store</span>
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            <button
              type="button"
              onClick={() => switchTabAndScroll('homebrew')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'homebrew'
                  ? 'text-white border-[#0070d1]'
                  : 'text-slate-400 border-transparent hover:text-white'
              }`}
            >
              Arquivo dos Vídeos
            </button>
            <button
              type="button"
              onClick={() => switchTabAndScroll('games')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'games'
                  ? 'text-white border-[#0070d1]'
                  : 'text-slate-400 border-transparent hover:text-white'
              }`}
            >
              Jogos PS5
            </button>
            <button
              type="button"
              onClick={() => switchTabAndScroll('ps4')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'ps4'
                  ? 'text-white border-[#0070d1]'
                  : 'text-slate-400 border-transparent hover:text-white'
              }`}
            >
              Jogos PS4
            </button>
            <a
              href="#peca-seu-game"
              className="whitespace-nowrap shrink-0 py-1 text-slate-400 hover:text-white transition-colors"
            >
              Pedir Jogo
            </a>
            <a
              href={TELEGRAM_GROUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap shrink-0 py-1 text-slate-400 hover:text-white transition-colors"
            >
              Telegram
            </a>
          </nav>

          {/* Zone 3: Primary CTA */}
          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSupportModalOpen(true)}
              className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-full bg-[#0070d1] hover:bg-[#1a82dc] active:scale-[0.98] text-white font-semibold text-xs sm:text-sm transition-all inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5 fill-white shrink-0" />
              <span>Apoiar (PIX)</span>
            </button>
            <a href="#admin" className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-full border border-white/20 hover:border-white/40 hover:bg-white/5 text-slate-200 font-semibold text-xs sm:text-sm transition-all inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0">Área Administração</a>
          </div>
        </div>
      </header>

      {/* Main Storefront */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* PlayStation Store Spotlight Hero */}
        <section
          aria-label="Destaque da Loja"
          className="relative w-full rounded-2xl overflow-hidden bg-[#121722] border border-white/10 mb-8 min-h-[240px] sm:min-h-[280px] flex items-center"
        >
          <img
            src={HERO_IMAGE_PATH}
            alt="PlayStation 5 e controle DualSense na vitrine da loja"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0a0d14] via-[#0a0d14]/90 to-[#0a0d14]/25 pointer-events-none" />

          <div className="relative z-10 p-6 sm:p-10 max-w-2xl">
            <p className="text-xs font-medium text-sky-400 mb-2">
              PlayStation 5 · Canal Henrique Louro
            </p>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight text-balance">
              Catálogo oficial de jogos e utilitários para PS5
            </h1>
            <p className="text-sm sm:text-base text-slate-300 mt-3 leading-relaxed max-w-xl">
              Explore lançamentos verificados, pacotes atualizados, payloads e ferramentas organizadas em uma vitrine inspirada na PlayStation Store.
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-5">
              <button
                type="button"
                onClick={() => switchTabAndScroll('homebrew')}
                className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <span>
                  Arquivo dos Vídeos ({homebrewCatalog.length})
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => switchTabAndScroll('games')}
                className="px-5 py-2.5 rounded-full bg-[#0070d1] hover:bg-[#1a82dc] text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Explorar Jogos ({gameCatalog.length})
              </button>
            </div>
          </div>
        </section>

        {/* Storefront Category Tabs & Search Toolbar */}
        <section
          id="store-catalog"
          aria-label="Navegação e busca no catálogo"
          className="mb-7 space-y-4 scroll-mt-20"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Segmented Store Tabs */}
            <div
              role="tablist"
              aria-label="Categorias da loja"
              className="inline-flex items-center gap-1.5 p-1.5 rounded-xl bg-[#121722] border border-white/10 self-start overflow-x-auto max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'homebrew'}
                onClick={() => setActiveTab('homebrew')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeTab === 'homebrew'
                    ? 'bg-[#0070d1] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Wrench className="w-4 h-4 shrink-0" />
                <span>Arquivo dos Vídeos</span>
                <span
                  className={`text-xs ${
                    activeTab === 'homebrew' ? 'text-sky-100' : 'text-slate-500'
                  }`}
                >
                  {homebrewCatalog.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'games'}
                onClick={() => setActiveTab('games')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeTab === 'games'
                    ? 'bg-[#0070d1] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Gamepad2 className="w-4 h-4 shrink-0" />
                <span>Jogos PS5</span>
                <span
                  className={`text-xs ${
                    activeTab === 'games' ? 'text-sky-100' : 'text-slate-500'
                  }`}
                >
                  {gameCatalog.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'ps4'}
                onClick={() => setActiveTab('ps4')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeTab === 'ps4'
                    ? 'bg-[#0070d1] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Gamepad2 className="w-4 h-4 shrink-0" />
                <span>Jogos PS4</span>
                <span
                  className={`text-xs ${
                    activeTab === 'ps4' ? 'text-sky-100' : 'text-slate-500'
                  }`}
                >
                  {ps4Catalog.length}
                </span>
              </button>

            </div>

            {/* Search Input */}
            <div className="relative w-full lg:max-w-md">
              <label htmlFor="catalog-game-search" className="sr-only">
                Pesquisar jogo ou homebrew pelo nome
              </label>
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="catalog-game-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'homebrew'
                    ? 'Buscar payload, pack ou utilitário...'
                    : 'Buscar jogo por nome ou Title ID (ex: Zelda, Spider-Man...)'
                }
                autoComplete="off"
                className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#121722] border border-white/10 focus:border-[#0070d1] focus:outline-none focus:ring-2 focus:ring-[#0070d1]/30 text-sm text-white placeholder:text-slate-500 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  title="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Genre Filter */}
          {activeTab !== 'homebrew' && availableGenres.length > 0 && (
            <div
              aria-label="Filtrar por gênero"
              className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
            >
              <button
                type="button"
                onClick={() => setSelectedGenre('')}
                className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  !selectedGenre
                    ? 'bg-[#0070d1] text-white'
                    : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                Todos
              </button>
              {availableGenres.map(({ genre, count }) => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => setSelectedGenre(selectedGenre === genre ? '' : genre)}
                  className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
                    selectedGenre === genre
                      ? 'bg-[#0070d1] text-white'
                      : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {genre} <span className="opacity-70">{count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Section Title & Result Count */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-b border-white/10 pb-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                {activeTab === 'homebrew'
                  ? 'Arquivo dos Vídeos'
                  : activeTab === 'ps4'
                    ? 'Jogos Disponíveis para PS4'
                    : 'Jogos Disponíveis para PS5'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                {activeTab === 'homebrew'
                  ? 'Utilitários essenciais, gerenciador de downloads, pack de lojas e patches de desempenho.'
                  : 'Clique na capa ou no botão de download para liberar os links oficiais do título.'}
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-400 tabular-nums">
              {normalizedQuery ? (
                <>
                  <span>
                    <strong className="text-white font-semibold">{filteredGames.length}</strong>{' '}
                    {filteredGames.length === 1 ? 'resultado' : 'resultados'} nesta aba
                  </span>
                  {otherTabMatchCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTab(activeTab === 'games' ? 'ps4' : 'games')
                      }
                      className="text-sky-400 hover:text-sky-300 font-semibold hover:underline cursor-pointer"
                    >
                      Ver {otherTabMatchCount} nas outras abas{' '}
                      →
                    </button>
                  )}
                </>
              ) : (
                <span>
                  <strong className="text-white font-semibold">{filteredGames.length}</strong>{' '}
                  {filteredGames.length === 1 ? 'item disponível' : 'itens disponíveis'}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* PlayStation Store Catalog Grid */}
        {filteredGames.length > 0 ? (
          <>
            <div className="w-full grid grid-cols-3 gap-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4 items-stretch">
              {pagedGames.map((game) => (
                <GameCard key={game.id} game={game} onDownload={handleGameAction} />
              ))}
            </div>
            {totalPages > 1 && (
              <nav
                aria-label="Paginação do catálogo"
                className="flex flex-wrap items-center justify-center gap-2 mt-10"
              >
                <button
                  type="button"
                  onClick={() => goToPage(safePage - 1)}
                  disabled={safePage === 1}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  ← Anterior
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => goToPage(page)}
                    aria-current={page === safePage ? 'page' : undefined}
                    className={
                      page === safePage
                        ? 'min-w-10 px-3 py-2.5 rounded-xl bg-[#0070d1] text-white font-bold text-xs sm:text-sm cursor-pointer'
                        : 'min-w-10 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer'
                    }
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => goToPage(safePage + 1)}
                  disabled={safePage === totalPages}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Próxima →
                </button>
                <span className="w-full text-center text-xs text-slate-400 mt-1">
                  Página {safePage} de {totalPages} · {filteredGames.length} itens
                </span>
              </nav>
            )}
          </>
        ) : (
          <div className="w-full max-w-lg mx-auto rounded-2xl bg-[#121722] border border-white/10 p-8 text-center my-8">
            <Search className="w-9 h-9 text-slate-400 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-white mb-1">
              Nenhum item encontrado nesta aba
            </h3>
            <p className="text-sm text-slate-400 mb-5">
              Não encontramos correspondência para &quot;{searchQuery.trim()}&quot; em{' '}
              {TAB_LABELS[activeTab]}.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {otherTabMatchCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab(activeTab === 'games' ? 'ps4' : 'games')
                  }
                  className="px-4 py-2.5 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Ver {otherTabMatchCount} nas outras abas
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Limpar Busca
              </button>
            </div>
          </div>
        )}

        {/* Telegram Offers & Accessories Banner */}
        <div className="mt-14">
          <TelegramPromoBanner />
        </div>

        {/* Community Game Request Board */}
        <RealtimeSupporterBoard />
      </main>

      {/* PlayStation Store Minimal Footer */}
      <footer className="w-full border-t border-white/10 py-6 bg-[#070a10] text-xs text-slate-400 mt-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={LOGO_PATH}
              alt="Logo"
              className="w-6 h-6 rounded-full border border-white/20 object-cover"
            />
            <span className="font-semibold text-slate-200">
              Loja de Jogos Canal Henrique Louro
            </span>
            <span aria-hidden="true">·</span>
            <span>PlayStation 5</span>
          </div>
          <a href="#admin" className="text-slate-400 hover:text-white transition-colors">Administrador</a>
          <button
            type="button"
            onClick={() => setIsSupportModalOpen(true)}
            className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer transition-colors"
          >
            Apoiar o Canal via PIX (R$ 5)
          </button>
        </div>
      </footer>

      <SupportModal
        isOpen={isSupportModalOpen}
        onClose={() => setIsSupportModalOpen(false)}
      />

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
