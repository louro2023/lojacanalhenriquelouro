// Camada de dados da loja (Postgres Neon via rotas /api).
// Mantem os mesmos exports e assinaturas da antiga implementacao com Firebase,
// para nao exigir mudancas nos componentes. O nome do arquivo foi mantido
// propositalmente para nao tocar nos imports existentes.

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Data layer error:', operationType, path, message);
  throw new Error(message);
}

// Circuit breaker herdado: se a API sinalizar limite do banco, para de tentar gravar.
let isWriteQuotaExceeded = false;

function isQuotaError(err: unknown): boolean {
  const message = ((err as { message?: string })?.message || '').toLowerCase();
  return message.includes('quota') || message.includes('limite');
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `HTTP ${response.status} em ${url}`);
  }
  return (await response.json()) as T;
}

// Polling leve no lugar do tempo real: busca na montagem e a cada intervalo,
// pausando com a aba oculta e retomando ao voltar (economiza cota gratuita).
// Intervalo de 30 min alinhado ao cache de borda (s-maxage=1800): buscar
// antes disso so pegaria a mesma resposta cacheada. Ao voltar para a aba,
// so busca de novo se ja passou o intervalo desde a ultima busca -- trocar
// de aba toda hora nao gera leitura nova.
function poll<T>(
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  onFirstError: () => void,
  intervalMs = 1800000
) {
  let stopped = false;
  let succeeded = false;
  let lastRunAt = 0;
  const run = async () => {
    if (stopped || (typeof document !== 'undefined' && document.hidden)) return;
    lastRunAt = Date.now();
    try {
      const data = await fetcher();
      if (stopped) return;
      succeeded = true;
      onData(data);
    } catch {
      if (!stopped && !succeeded) onFirstError();
    }
  };
  void run();
  const timer = setInterval(() => void run(), intervalMs);
  const onVisible = () => {
    if (typeof document === 'undefined' || document.hidden) return;
    if (Date.now() - lastRunAt >= intervalMs) void run();
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    stopped = true;
    clearInterval(timer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}

// Teste de conexao com a API de dados (nome mantido por compatibilidade)
export async function testFirebaseConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await fetchJson('/api/settings');
    return true;
  } catch {
    return false;
  }
}

export interface PartnerCredit {
  name: string;
  url: string;
  channelHandle?: string;
}

export interface GameExtraLink {
  name: string;
  url: string;
  description?: string;
}

export interface GameItem {
  id: string;
  title: string;
  realName: string;
  platform: string;
  driveUrl: string;
  coverUrl: string;
  likes: number;
  downloads: number;
  developer?: string;
  description?: string;
  partnerCredit?: PartnerCredit;
  extraLinks?: GameExtraLink[];
  primaryDownloadLabel?: string;
  primaryDownloadNote?: string;
  instructions?: string;
  category?: 'game' | 'homebrew';
  genre?: string;
  isDeleted?: boolean;
  createdByAdmin?: boolean;
  priority?: number;
  createdAt?: string;
  updatedAt?: string;
}

export const GAME_GENRES = [
  'Ação',
  'Aventura',
  'RPG',
  'Soulslike',
  'Mundo Aberto',
  'Tiro / FPS',
  'Simulador',
  'Corrida',
  'Esporte',
  'Luta',
  'Plataforma',
  'Terror',
  'Estratégia',
  'Sobrevivência',
  'CRPG',
  'Turnos',
  'Outro',
] as const;

export const RAFAEL_PARTNER_CREDIT: PartnerCredit = {
  name: 'Rafael',
  url: 'https://youtube.com/@rafael27464?si=UkDmNsMOXMXCPKia',
  channelHandle: '@rafael27464',
};

export interface SupporterMessageItem {
  id: string;
  name: string;
  message: string;
  gameRequested?: string;
  createdAt?: string;
}

export const INITIAL_GAMES: GameItem[] = [
  {
    id: 'download_manager',
    title: 'Download Manager Payload PS5 ELF',
    realName: 'Download Manager',
    platform: 'PS5',
    category: 'homebrew',
    driveUrl: 'https://github.com/jpemendonca/PS5-Download-Manager/releases/latest/download/PS5-Download-Manager.elf',
    coverUrl: '/covers/download_manager.jpg',
    likes: 290,
    downloads: 540,
    developer: 'Payload PS5 (.elf)',
    description: 'Payload Download Manager para PlayStation 5 em formato .elf para gerenciar e baixar arquivos diretamente no console.',
  },
  {
    id: 'pack_desbloqueio_ps5',
    title: 'PACOTE DE DESBLOQUEIO PS5 - DESBLOQUEIO DO ZERO',
    realName: 'PACOTE DE DESBLOQUEIO',
    platform: 'PS5',
    category: 'homebrew',
    driveUrl: 'https://drive.google.com/drive/folders/1Bl244-w2VxkE0_V4PuxJl0ghx1Q1C5xQ',
    coverUrl: 'https://i.postimg.cc/W1sXZCsM/pack-desbloqueio-ps5-capa.jpg',
    likes: 0,
    downloads: 0,
    developer: 'Canal Henrique Louro • PS5',
    description: 'Pack completo de desbloqueio do PS5 do zero, com todos os arquivos necessários: kstuff, ProsperoMgr, PS5 Download Manager e YouTube para os firmwares. Canal Henrique Louro.',
  },
  {
    id: 'dantes_inferno',
    title: "Dante's Inferno Dantes Inferno PS3 PS5",
    realName: "Dante's Inferno (PS3 => PS5)",
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/QrzNC0bN2H',
    coverUrl: '/covers/dantes_inferno.jpg',
    likes: 342,
    downloads: 625,
    developer: 'Visceral Games / EA • PS3 => PS5',
    description: 'Atravesse os Nove Círculos do Inferno com Dante armado com a Foice da Morte nesta clássica aventura de ação Hack and Slash convertida de PS3 para PS5.',
  },
  {
    id: 'pack_lojas_ps5',
    title: 'PACK LOJAS PS5 - ATUALIZADO',
    realName: 'PACK LOJAS PS5 - ATUALIZADO',
    platform: 'PS5',
    category: 'homebrew',
    driveUrl: 'https://vik1ngf1le.online/f/Sen3sX9DL6',
    coverUrl: '/covers/pack_lojas_ps5.jpg',
    likes: 320,
    downloads: 610,
    developer: 'Canal Henrique Louro • PS5',
    description: 'Orientação: Extrair os arquivos na raiz do pendrive!',
    instructions: 'Orientação: Extrair os arquivos na raiz do pendrive!',
  },
  {
    id: 'frame_gen_gta6',
    title: 'Frame Gen GTA6 GTA VI 60 FPS',
    realName: 'Frame Gen GTA6',
    platform: 'PS5',
    category: 'homebrew',
    driveUrl: 'https://vik1ngf1le.online/f/9NSLoBWX6r',
    coverUrl: '/covers/frame_gen_gta6.jpg',
    likes: 412,
    downloads: 830,
    developer: 'Rockstar Games / Mod 60 FPS',
    description: 'Patch Frame Gen para GTA VI no PS5 trazendo fluidez aprimorada e experiência suave em 60 FPS.',
  },
  {
    id: 'mario_kart_world',
    title: 'Mario Kart World Switch 2 60 FPS FFPKG PPSA99180',
    realName: 'Mario Kart World Switch 2 - 60 FPS FFPKG',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/JUVZ43SFQr#MKW',
    coverUrl: '/covers/mario_kart_world.jpg',
    likes: 486,
    downloads: 940,
    developer: 'Nintendo / Switch 2 • 60 FPS FFPKG',
    description: 'Corridas emocionantes em mundo aberto a 60 FPS (edição Switch 2) com opção principal instalável diretamente no PS5 através do Debug Settings.',
    primaryDownloadLabel: 'Opção Principal — Instalável no PS5 (Debug Settings)',
    primaryDownloadNote: 'Instalável diretamente no PS5 através do Debug Settings.',
    extraLinks: [
      {
        name: 'Opção 2 — Download Alternativo (60 FPS FFPKG)',
        url: 'https://vikingfile.com/f/ZnEQ8BIOpX',
      },
    ],
  },
  {
    id: 'zelda_ocarina_of_time',
    title: 'Zelda Ocarina of Time PPSA93339 PKG PT-BR',
    realName: 'Zelda Ocarina of Time',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/uExLf1jcOU#ZOOT',
    coverUrl: '/covers/zelda_oot.jpg',
    likes: 465,
    downloads: 910,
    developer: 'PPSA93339 • 34.68 GB • PKG',
    description: 'Áudio e Legendas em Português (PT-BR) • Ícones DualSense • Tempo de preparação de shaders na instalação reduzido de 1h30 para cerca de 26 minutos.',
    instructions: 'PPSA93339 • Áudio/Legendas: PT-BR • 34.68 GB (PKG) • Ícones DualSense • Shaders reduzidos para ~26 min.',
  },
  {
    id: 'starfox_ps5',
    title: 'StarFox Star Fox SFRC00002 PKG PT-BR',
    realName: 'StarFox',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/kRBbI1PZnN#STFX',
    coverUrl: '/covers/starfox.jpg',
    likes: 312,
    downloads: 580,
    developer: 'SFRC00002 • 30.92 GB • PKG',
    description: 'Áudio e Legendas em Português (PT-BR) • Formato PKG (30.92 GB) com ícones DualSense (❌⭕🔺🔳).',
    instructions: 'SFRC00002 • Áudio/Legendas: PT-BR • 30.92 GB (PKG) • Ícones DualSense.',
  },
  {
    id: 'donkey_kong_bananza',
    title: 'Donkey Kong Bananza PPSA99200 PKG PT-BR',
    realName: 'Donkey Kong Bananza',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/3uAz55CjXZ',
    coverUrl: '/covers/donkey_kong_bananza.jpg',
    likes: 358,
    downloads: 690,
    developer: 'PPSA99200 • 11.7 GB • PKG',
    description: 'Áudio em Inglês • Legendas em Português (PT-BR) • Formato PKG (11.7 GB) com ícones DualSense. Aviso: Não está 100%, trava um pouco para alguns.',
    instructions: 'PPSA99200 • Legendas PT-BR • 11.7 GB (PKG) • Aviso: Não está 100%, trava um pouco para alguns.',
  },
  {
    id: 'pokemon_pokopia',
    title: 'Pokémon Pokopia Pokemon Pokopia PPSA90006 PKG',
    realName: 'Pokémon Pokopia',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/nzlIBBX4e6#PKPK',
    coverUrl: '/covers/pokemon_pokopia.jpg',
    likes: 334,
    downloads: 645,
    developer: 'PPSA90006 • 17.59 GB • PKG',
    description: 'Áudio em Inglês • Legendas em Português (PT-BR), Inglês e Espanhol • Formato PKG (17.59 GB) com ícones DualSense (❌⭕🔺🔳).',
    instructions: 'PPSA90006 • Legendas: PT-BR, English, Spanish • 17.59 GB (PKG) • Ícones DualSense.',
  },
  {
    id: 'mario_tennis_fever',
    title: 'Mario Tennis Fever PPSA93222 PKG PT-BR',
    realName: 'Mario Tennis Fever',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/3IaazODifR#MTF',
    coverUrl: '/covers/mario_tennis_fever.jpg',
    likes: 298,
    downloads: 530,
    developer: 'PPSA93222 • 8.34 GB • PKG',
    description: 'Áudio e Legendas em Português (PT-BR) • Formato PKG (8.34 GB) com ícones DualSense (❌⭕🔺🔳).',
    instructions: 'PPSA93222 • Áudio/Legendas: PT-BR • 8.34 GB (PKG) • Ícones DualSense.',
  },
  {
    id: 'super_mario_maker_2',
    title: 'Super Mario Maker 2 PPSA99222 PKG',
    realName: 'Super Mario Maker 2',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/zfYPZ9VyCb#SMM2',
    coverUrl: '/covers/super_mario_maker_2.jpg',
    likes: 340,
    downloads: 670,
    developer: 'PPSA99222 • 2.73 GB • PKG',
    description: 'Áudio em Inglês • Legendas em Português (PT-BR) • Formato PKG (2.73 GB) com ícones DualSense (❌⭕🔺🔳).',
    instructions: 'PPSA99222 • Legendas: PT-BR • 2.73 GB (PKG) • Ícones DualSense.',
  },
  {
    id: 'super_mario_odyssey',
    title: 'Super Mario Odyssey PPSA99223 PKG',
    realName: 'Super Mario Odyssey',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/HkKZmk3VX0',
    coverUrl: '/covers/super_mario_odyssey.jpg',
    likes: 410,
    downloads: 820,
    developer: 'PPSA99223 • 5.13 GB • PKG',
    description: 'Áudio em Inglês • Legendas em Português (PT-BR) • Formato PKG (5.13 GB) com ícones DualSense (❌⭕🔺🔳).',
    instructions: 'PPSA99223 • Legendas: PT-BR • 5.13 GB (PKG) • Ícones DualSense.',
  },
  {
    id: 'gta_vi',
    title: 'Grand Theft Auto VI GTA 6',
    realName: 'Grand Theft Auto VI',
    platform: 'PS5',
    driveUrl: 'https://link-vault.org/c/Iu1bNOpz#DataNodes',
    coverUrl: '/covers/gta_vi.jpg',
    likes: 512,
    downloads: 1120,
    developer: 'Rockstar Games',
    description: 'Explore o vibrante estado de Leonida e as ruas ensolaradas de Vice City no maior mundo aberto da Rockstar Games, compatível com 4.xx a 13.60 e ZSTD no PS5.',
    extraLinks: [
      {
        name: 'Download Versão Corrigida (Recomendado)',
        url: 'https://vikingfile.com/f/wEhdGyM8oo#Grand',
        description:
          'Versão com os erros já corrigidos! Com esta versão não é necessário instalar o patch de correção.',
      },
      {
        name: 'Opção 1 — 4.xx a 13.60 (DataNodes)',
        url: 'https://link-vault.org/c/Iu1bNOpz#DataNodes',
      },
      {
        name: 'Opção 2 — 4.xx a 13.60 (AkiraBox)',
        url: 'https://link-vault.org/c/Iu1bNOpz#AkiraBox',
      },
      {
        name: 'Opção 3 — 4.xx a 13.60 (FileKeeper)',
        url: 'https://link-vault.org/c/Iu1bNOpz#FileKeeper',
      },
      {
        name: 'Opção 4 — 4.xx a 13.60 (VikingFile)',
        url: 'https://link-vault.org/c/Iu1bNOpz#VikingFile',
      },
      {
        name: 'Download Patch de Correção',
        url: 'https://vik1ngf1le.online/f/ywYrSzhQk3',
        description:
          'Patch de correção: ajusta o erro de fechar o jogo, ajusta o clima para chover e traz mais melhorias.',
      },
      {
        name: 'Download de Todas as DLCs — Opção 1 (Google Drive)',
        url: 'https://drive.google.com/drive/folders/12_74Es6KXJuXLVPNnwrLbi3bebPFPxUs?usp=sharing',
      },
      {
        name: 'Download de Todas as DLCs — Opção 2 (VikingFile)',
        url: 'https://vik1ngf1le.online/f/CvuoiWBG5g',
      },
    ],
  },
  {
    id: 'saros',
    title: 'Saros',
    realName: 'Saros PS5',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/S8MoppmdJ7',
    coverUrl: '/covers/saros.jpg',
    likes: 345,
    downloads: 680,
    developer: 'Housemarque / PlayStation Studios',
    description: 'Ação sci-fi intensa e shooter espacial em alta fidelidade com visuais deslumbrantes e combates eletrizantes 100% testado no console PS5.',
    primaryDownloadLabel: 'Download PKG',
  },
  {
    id: 'pragmata_deluxe',
    title: 'Pragmata Deluxe Edition',
    realName: 'PRAGMATA Deluxe Edition LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/1w1uP8UN6J',
    coverUrl: '/covers/pragmata.jpg',
    likes: 245,
    downloads: 512,
    developer: 'Capcom',
    description: 'Aventura de ficção científica distópica na Lua com astronauta em exoesqueleto pesado e a misteriosa andróide Diana no PS5 formato LZ4.',
  },
  {
    id: 'spiderman_2',
    title: "Marvel's Spider-Man 2",
    realName: "Marvel's Spider-Man 2",
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/nUgITevfZD',
    coverUrl: '/covers/spiderman_2.jpg',
    likes: 415,
    downloads: 920,
    developer: 'Insomniac Games / PlayStation Studios',
    description: 'Peter Parker e Miles Morales enfrentam a fúria do simbionte Venom e Kraven o Caçador em Nova York no PlayStation 5 (PKG + DLC).',
    primaryDownloadLabel: 'Download PKG',
    extraLinks: [
      {
        name: 'Download DLC',
        url: 'https://vikingfile.com/f/OveNzwOJEJ',
      },
    ],
  },
  {
    id: 'spiderman_miles_morales',
    title: "Marvel's Spider-Man: Miles Morales",
    realName: "Marvel's Spider-Man Miles Morales ZSTD",
    platform: 'PS5',
    driveUrl: "https://vikingfile.com/f/PJaCDIjqTp#Marvel's",
    coverUrl: '/covers/spiderman_miles_morales.jpg',
    likes: 368,
    downloads: 795,
    developer: 'Insomniac Games / PlayStation Studios',
    description: 'Acompanhe Miles Morales dominando novos poderes bioelétricos e camuflagem para proteger Nova York no formato ZSTD otimizado para o PS5.',
  },
  {
    id: 'astro_bot',
    title: 'Astro Bot',
    realName: 'Astro Bot LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/j8QaOtne1l#LIZARD',
    coverUrl: '/covers/astro_bot.jpg',
    likes: 388,
    downloads: 840,
    developer: 'Team Asobi / PlayStation Studios',
    description: 'O premiado jogo do ano no PS5! Mais de 50 galáxias repletas de ação, homenagens icônicas ao PlayStation e uso genial do DualSense formato LZ4.',
    extraLinks: [
      {
        name: 'Download Servidor 2 (Buzzheavier)',
        url: 'https://buzzheavier.com/qy09ev1q7kih',
      },
    ],
  },
  {
    id: 'ghost_of_yotei',
    title: 'Ghost of Yôtei Ghost of Yotei',
    realName: 'Ghost of Yotei',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/fYI5UMfS5l',
    coverUrl: '/covers/ghost_of_yotei.png',
    likes: 295,
    downloads: 580,
    developer: 'Sucker Punch Productions / PlayStation Studios',
    description: 'A aguardada sequência de Ghost of Tsushima! Acompanhe a jornada épica da guerreira Atsu nas terras selvagens do Monte Yôtei em 1603 (PKG + DLC).',
    primaryDownloadLabel: 'Download PKG',
    extraLinks: [
      {
        name: 'Download DLC',
        url: 'https://vikingfile.com/f/jMI2Ytnoaq',
      },
    ],
  },
  {
    id: 'ghost_of_tsushima',
    title: 'Ghost of Tsushima Ghost of Tishushima',
    realName: 'Ghost of Tsushima',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/D8Ih0l7nua',
    coverUrl: '/covers/ghost_of_tsushima.jpg',
    likes: 380,
    downloads: 810,
    developer: 'Sucker Punch Productions / PlayStation Studios',
    description: 'Viva a jornada épica do samurai Jin Sakai pela ilha de Tsushima com combates de katana cinematográficos e visuais deslumbrantes no PS5.',
  },
  {
    id: 'spiderman_remastered',
    title: "Marvel's Spider-Man Remastered",
    realName: "Marvel's Spider-Man Remasterizado ZSTD",
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/Ms9VvjacNM',
    coverUrl: '/covers/spiderman_remastered.jpg',
    likes: 324,
    downloads: 780,
    developer: 'Insomniac Games / PlayStation Studios',
    description: 'A aventura definitiva de Peter Parker totalmente remasterizada a 60 FPS com Ray Tracing e a DLC A Cidade que Nunca Dorme no formato ZSTD para PlayStation 5.',
  },
  {
    id: 'resident_evil_4_remake',
    title: 'Resident Evil 4 Remake',
    realName: 'Resident Evil 4 Remake LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/L7Y7Zb1JuR#LIZARD',
    coverUrl: '/covers/resident_evil_4_remake.jpg',
    likes: 189,
    downloads: 412,
    developer: 'Capcom',
    description: 'Sobrevivência visceral e terror eletrizante com Leon S. Kennedy totalmente remasterizado em alta fidelidade no PS5 no formato LZ4.',
  },
  {
    id: 'hogwarts_legacy',
    title: 'Hogwarts Legacy',
    realName: 'Hogwarts Legacy LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/KWWwzvGoU5#LIZARD',
    coverUrl: '/covers/hogwarts_legacy.png',
    likes: 215,
    downloads: 540,
    developer: 'Avalanche Software / Warner Bros.',
    description: 'Explore o mundo bruxo em Hogwarts no século XIX com feitiços, poções e aventuras de mundo aberto no PlayStation 5 formato LZ4.',
  },
  {
    id: 'resident_evil_requiem',
    title: 'Resident Evil Requiem',
    realName: 'Resident Evil Requiem LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/qf7HV7WiiK#LIZARD',
    coverUrl: '/covers/resident_evil_requiem.jpg',
    likes: 167,
    downloads: 328,
    developer: 'Capcom',
    description: 'O novo capítulo de horror e sobrevivência visceral no PlayStation 5 com atmosfera intensa e ameaças biológicas formato LZ4.',
  },
  {
    id: 'black_myth_wukong',
    title: 'Black Myth: Wukong',
    realName: 'Black Myth Wukong LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/5dwq5Jznsa#LIZARD',
    coverUrl: '/covers/black_myth_wukong.jpg',
    likes: 298,
    downloads: 680,
    developer: 'Game Science',
    description: 'Ação RPG espetacular no PS5 baseado na lenda de Sun Wukong e Jornada ao Oeste com combates fluidos e gráficos de ponta formato LZ4.',
  },
  {
    id: 'silenthill_townfall',
    title: 'Silent Hill: Townfall',
    realName: 'Silent.Hill.Townfall.exfat',
    platform: 'PS5',
    driveUrl: 'https://vault1.link-vault.org/c/K7J88S4_',
    coverUrl: '/images/silent_hill_townfall.jpg',
    likes: 135,
    downloads: 78,
    developer: 'Konami / Annapurna',
    description: 'Terror psicológico visceral e atmosfera densa na névoa enigmática. 100% testado e funcionando pronto para instalação no PS5.',
  },
  {
    id: 'wolverine',
    title: 'Wolverine',
    realName: "Marvel's Wolverine",
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/svfm94o2pzu2',
    coverUrl: 'https://upload.wikimedia.org/wikipedia/en/3/3d/Marvel%27s_Wolverine_cover_art.jpg',
    likes: 142,
    downloads: 389,
    developer: 'Insomniac Games',
    description: 'Ação visceral e narrativa profunda com garras de adamantium exclusivas no PlayStation 5.',
    extraLinks: [
      {
        name: 'Download Servidor Espelho (Link Vault)',
        url: 'https://vault14.link-vault.org/c/i45HTvlW',
      },
    ],
  },
  {
    id: '007',
    title: '007',
    realName: '007 First Light',
    platform: 'PS5',
    driveUrl: 'https://vault1.link-vault.org/c/4cKVAIvM',
    coverUrl: 'https://upload.wikimedia.org/wikipedia/en/2/2b/007_First_Light_%282026%29_cover.jpg',
    likes: 98,
    downloads: 247,
    developer: 'IO Interactive',
    description: 'A origem do espião James Bond no serviço secreto MI6 com espionagem de ponta.',
  },
  {
    id: 'onimusha',
    title: 'Onimusha: Way of the Sword',
    realName: 'Onimusha: Way of the Sword',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/1lk0eaynlsi2',
    coverUrl: '/covers/onimusha_way_of_the_sword.jpg',
    likes: 85,
    downloads: 194,
    developer: 'Capcom',
    description: 'Ação e combate samurai com Miyamoto Musashi e a manopla Oni demoníaca na era feudal de Kyoto.',
    extraLinks: [
      {
        name: 'Download Servidor Espelho (Link Vault)',
        url: 'https://vault15.link-vault.org/c/Ip8J0lL4',
      },
    ],
  },
  {
    id: 'tekken_8_ultimate',
    title: 'Tekken 8 Ultimate Edition',
    realName: 'Tekken 8 Ultimate Edition LZ4',
    platform: 'PS5',
    driveUrl: 'https://gofile.io/d/CZ8YcesH',
    coverUrl: '/covers/tekken_8.jpg',
    likes: 312,
    downloads: 580,
    developer: 'Bandai Namco Studios',
    description: 'Combate 3D de última geração com o motor gráfico Unreal Engine 5, novo sistema Heat e confrontos cinematográficos no PS5 formato LZ4.',
  },
  {
    id: 'star_wars_galactic_racer',
    title: 'Star Wars Galactic Racer',
    realName: 'Star Wars Galactic Racer LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/GIyaYXoPk4#STAR',
    coverUrl: '/covers/star_wars_galactic_racer.jpg',
    likes: 245,
    downloads: 410,
    developer: 'Lucasfilm Games / EA',
    description: 'Corridas intergalácticas em altíssima velocidade no universo Star Wars com naves customizáveis e pistas desafiadoras no PS5 formato LZ4.',
  },
  {
    id: 'hifi_rush_deluxe',
    title: 'Hi-Fi Rush Deluxe Edition',
    realName: 'Hi-Fi Rush Deluxe Edition LZ4',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/2BOC2dj8Li#Hi',
    coverUrl: '/covers/hifi_rush.jpg',
    likes: 280,
    downloads: 495,
    developer: 'Tango Gameworks / Bethesda',
    description: 'Ação e ritmo eletrizante onde cada ataque, esquiva e batida de combate sincronizam perfeitamente com a trilha sonora no PS5 formato LZ4.',
  },
  {
    id: 'hellraiser_revival_deluxe',
    title: "Clive Barker's Hellraiser Revival",
    realName: "Clive Barker's Hellraiser Revival Deluxe Edition LZ4",
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/ZZXDFWG3E6',
    coverUrl: '/covers/hellraiser_revival.jpg',
    likes: 220,
    downloads: 360,
    developer: 'Dimension / Seraphic Games',
    description: 'Terror e horror cósmico visceral inspirado no universo lendário de Pinhead e a Configuração do Lamento no PlayStation 5 formato LZ4.',
  },
  {
    id: 'ufc_6',
    title: 'UFC 6',
    realName: 'UFC 6 LZ4',
    platform: 'PS5',
    driveUrl: 'https://gofile.io/d/fFtb7FZq',
    coverUrl: '/covers/ufc_6.jpg',
    likes: 265,
    downloads: 520,
    developer: 'EA Sports',
    description: 'O ápice da luta no octógono com física realista de impacto, golpes devastadores e elenco completo dos maiores lutadores do mundo no PS5 formato LZ4.',
  },
  {
    id: 'street_fighter_6_fighters_edition',
    title: 'Street Fighter 6 + DLC Years 1-3',
    realName: 'Street Fighter 6 + DLC Years 1-3 Fighters Edition LZ4',
    platform: 'PS5',
    driveUrl: 'https://gofile.io/d/eIWOvYvF',
    coverUrl: '/covers/street_fighter_6.jpg',
    likes: 340,
    downloads: 690,
    developer: 'Capcom',
    description: 'A experiência definitiva de luta com elenco expandido, todos os lutadores das temporadas 1 a 3 e o modo World Tour completo no PS5 formato LZ4.',
  },
  {
    id: 'blasphemous_2_pfs',
    title: 'Blasphemous 2',
    realName: 'Blasphemous 2 PFS',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/JCt28wlupy',
    coverUrl: '/covers/blasphemous_2.jpg',
    likes: 230,
    downloads: 430,
    developer: 'The Game Kitchen / Team17',
    description: 'O retorno do Penitente em um mundo gótico não linear com combate implacável, relíquias profanas e chefes colossais no PS5 formato PFS.',
  },
  {
    id: 'returnal_pfs',
    title: 'Returnal',
    realName: 'Returnal PFS',
    platform: 'PS5',
    driveUrl: 'https://vik1ngf1le.online/f/sN01dJD3wv',
    coverUrl: '/covers/returnal.jpg',
    likes: 310,
    downloads: 560,
    developer: 'Housemarque / PlayStation Studios',
    description: 'Quebre o ciclo temporal em Atropos neste aclamado shooter roguelike com áudio 3D imersivo e resposta tátil DualSense no PS5 formato PFS.',
  },
  {
    id: 'gow_sons_of_sparta',
    title: 'God of War Sons of Sparta',
    realName: 'God of War: Sons of Sparta',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/4fxzqlwssyvj',
    coverUrl: '/covers/gow_sons_of_sparta.jpg',
    likes: 364,
    downloads: 710,
    developer: 'Santa Monica Studio / PlayStation',
    description: 'A lendária e brutal jornada espartana de Kratos com combates épicos e ação implacável no PlayStation 5.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'ea_sports_fc_27',
    title: 'EA Sports 27 FIFA FC 27 Ffpfsc',
    realName: 'EA SPORTS FC 27 (FIFA)',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/5RAHd8nZvo',
    coverUrl: '/covers/ea_sports_fc_27.jpg',
    likes: 420,
    downloads: 890,
    developer: 'EA Sports',
    description: 'A nova era do futebol virtual com narração e textos em português (PKG PT) e DLC de ativação inclusa.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
    primaryDownloadLabel: 'Download PKG PT',
    extraLinks: [
      {
        name: 'Download DLC Ativação',
        url: 'https://vikingfile.com/f/G2liZBImxf',
      },
    ],
  },
  {
    id: 'the_witcher_remastered',
    title: 'The Witcher Remastered',
    realName: 'The Witcher Remastered',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/jknlzg9ohtp3',
    coverUrl: '/covers/the_witcher_remastered.jpg',
    likes: 310,
    downloads: 640,
    developer: 'CD Projekt RED',
    description: 'Geralt de Rivia em visuais refeitos em alta fidelidade com combate aprimorado e mundo rico para explorar no PS5.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'castlevania_belmonts_curse',
    title: 'Castlevania Belmonts Curse',
    realName: 'Castlevania: Belmont’s Curse',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/jwxu4tnm1h4i',
    coverUrl: '/covers/castlevania_belmonts_curse.jpg',
    likes: 275,
    downloads: 530,
    developer: 'Konami',
    description: 'O chicote sagrado e o castelo de Drácula em uma atmosfera gótica clássica reimaginada para a nova geração.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'captain_tsubasa',
    title: 'Captain Tsubasa',
    realName: 'Captain Tsubasa: Rise of New Champions',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/ipon7oln283e',
    coverUrl: '/covers/captain_tsubasa.jpg',
    likes: 260,
    downloads: 480,
    developer: 'Tamsoft / Bandai Namco',
    description: 'Futebol de anime cinematográfico repleto de superchutes especiais e defesas espetaculares no PlayStation 5.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'mortal_shell_2',
    title: 'Mortal Shell 2',
    realName: 'Mortal Shell II',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/kzlevwkg46xh',
    coverUrl: '/covers/mortal_shell_2.jpg',
    likes: 215,
    downloads: 390,
    developer: 'Cold Symmetry / Playstack',
    description: 'RPG de ação implacável e sombrio onde possuir guerreiros derrotados e petrificar o corpo definem a sobrevivência.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'dragon_ball_sparking_zero',
    title: 'Dragon Ball Sparking Zero',
    realName: 'Dragon Ball: Sparking! ZERO',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/xvsckmt694nf',
    coverUrl: '/covers/dragon_ball_sparking_zero.jpg',
    likes: 450,
    downloads: 980,
    developer: 'Spike Chunsoft / Bandai Namco',
    description: 'Batalhas 3D colossais com transformações épicas e destruição de cenário massiva com guerreiros lendários.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'hollow_knight_silksong',
    title: 'Hollow Knight Silksong',
    realName: 'Hollow Knight: Silksong',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/4ea5kremvsl8',
    coverUrl: '/covers/hollow_knight_silksong.jpg',
    likes: 490,
    downloads: 1050,
    developer: 'Team Cherry',
    description: 'Descubra um reino governado por seda e música controlando a princesa caçadora Hornet nesta sequência aguardada.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'hollow_knight_voidheart',
    title: 'Hollow Knight Voidheart',
    realName: 'Hollow Knight: Voidheart Edition',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/wg2jwkb66m7h',
    coverUrl: '/covers/hollow_knight_voidheart.jpg',
    likes: 380,
    downloads: 720,
    developer: 'Team Cherry',
    description: 'A aclamada obra-prima de exploração e combate 2D em Hallownest com 4 grandes expansões de conteúdo inclusas.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'just_cause_3_4',
    title: 'Just Cause 3 e 4',
    realName: 'Just Cause 3 & 4 (PS4/PS5)',
    platform: 'PS4/PS5',
    driveUrl: 'https://buzzheavier.com/5ptr2vddfhby',
    coverUrl: '/covers/just_cause_3_4.jpg',
    likes: 290,
    downloads: 510,
    developer: 'Avalanche Studios / Square Enix',
    description: 'Pacote completo de ação e destruição explosiva com wingsuit, gancho retrátil e tempestades extremas.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
    extraLinks: [
      {
        name: 'Download Just Cause 3',
        url: 'https://buzzheavier.com/5ptr2vddfhby',
      },
      {
        name: 'Download Just Cause 4',
        url: 'https://buzzheavier.com/n4x0jul65etk',
      },
    ],
  },
  {
    id: 'battlefield_1',
    title: 'Battlefield 1',
    realName: 'Battlefield 1 (PS4/PS5)',
    platform: 'PS4/PS5',
    driveUrl: 'https://buzzheavier.com/bnoxzafxkhr5',
    coverUrl: '/covers/battlefield_1.jpg',
    likes: 320,
    downloads: 670,
    developer: 'DICE / EA',
    description: 'O ápice da guerra total histórica com veículos blindados, aviões biplanos e combates viscerais épicos.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'assassins_creed_4',
    title: "Assassin's Creed 4",
    realName: "Assassin's Creed IV: Black Flag (PS4/PS5)",
    platform: 'PS4/PS5',
    driveUrl: 'https://buzzheavier.com/7gbc7wiobnlw',
    coverUrl: '/covers/assassins_creed_4.jpg',
    likes: 335,
    downloads: 710,
    developer: 'Ubisoft',
    description: 'Navegue pelo Caribe dourado dos piratas comandando seu navio Gralha com combates navais inesquecíveis.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'final_fantasy_resonance',
    title: 'Final Fantasy Resonance',
    realName: 'Final Fantasy: Resonance',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/n7ye43gxjacs',
    coverUrl: '/covers/final_fantasy_resonance.jpg',
    likes: 285,
    downloads: 520,
    developer: 'Square Enix',
    description: 'Ação e magia cinematográfica em um universo deslumbrante com combates em tempo real e trilha épica.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'nba_27',
    title: 'NBA 27',
    realName: 'NBA 2K27',
    platform: 'PS5',
    driveUrl: 'https://vikingfile.com/f/mWmA9XErqL#NBA',
    coverUrl: '/covers/nba_27.jpg',
    likes: 270,
    downloads: 460,
    developer: 'Visual Concepts / 2K Sports',
    description: 'A simulação definitiva de basquete da NBA com fidelidade gráfica assombrosa e mecânica ProPLAY no PS5.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'valor_mortis',
    title: 'Valor Mortis',
    realName: 'Valor Mortis',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/ohi2hc8f478v',
    coverUrl: '/covers/valor_mortis.jpg',
    likes: 205,
    downloads: 340,
    developer: 'From-inspired Action RPG',
    description: 'Aventura sombria e desafiadora de fantasia medieval com chefes brutais e combate tático exigente.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'khazan',
    title: 'The First Berserker Khazan',
    realName: 'The First Berserker: Khazan',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/maae9fntv571',
    coverUrl: '/covers/khazan.jpg',
    likes: 315,
    downloads: 590,
    developer: 'Neople / Nexon',
    description: 'Ação implacável estilo anime cel-shading onde o general renegado Khazan desencadeia sua fúria contra o império.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'control_resonant',
    title: 'Control Resonant',
    realName: 'Control Resonant',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/t69ommmya4js',
    coverUrl: '/covers/control_resonant.jpg',
    likes: 265,
    downloads: 450,
    developer: 'Remedy Entertainment',
    description: 'Explore eventos sobrenaturais bizarros e anomalias dimensionais empunhando a Arma de Serviço e poderes telecinéticos.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
  {
    id: 'crimson_desert',
    title: 'Crimson Desert PT-BR',
    realName: 'Crimson Desert (PT-BR)',
    platform: 'PS5',
    driveUrl: 'https://buzzheavier.com/7kts074ah8o5',
    coverUrl: '/covers/crimson_desert.jpg',
    likes: 395,
    downloads: 810,
    developer: 'Pearl Abyss',
    description: 'Ação em mundo aberto monumental no continente devastado pela guerra de Pywel com dublagem completa em português.',
    partnerCredit: RAFAEL_PARTNER_CREDIT,
  },
];

export const PARTNER_GAME_IDS = new Set<string>([
  'gow_sons_of_sparta',
  'ea_sports_fc_27',
  'the_witcher_remastered',
  'castlevania_belmonts_curse',
  'captain_tsubasa',
  'mortal_shell_2',
  'dragon_ball_sparking_zero',
  'hollow_knight_silksong',
  'hollow_knight_voidheart',
  'just_cause_3_4',
  'battlefield_1',
  'assassins_creed_4',
  'final_fantasy_resonance',
  'nba_27',
  'valor_mortis',
  'khazan',
  'control_resonant',
  'crimson_desert',
]);

const REMOVED_GAME_IDS = new Set<string>(['ace_combat_8']);

// Prioridade na vitrine: inteiro 0-9999 (0 = normal, maior aparece primeiro).
export function normalizePriority(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(9999, Math.max(0, Math.floor(value)))
    : 0;
}

function mergeLiveGameOverride(initGame: GameItem, liveData: Record<string, any> | undefined, isPartner: boolean): GameItem {
  if (!liveData) {
    return {
      ...initGame,
      partnerCredit: isPartner ? RAFAEL_PARTNER_CREDIT : undefined,
    };
  }
  return {
    ...initGame,
    title: typeof liveData.title === 'string' && liveData.title ? liveData.title : initGame.title,
    realName: typeof liveData.realName === 'string' && liveData.realName ? liveData.realName : initGame.realName,
    platform: typeof liveData.platform === 'string' && liveData.platform ? liveData.platform : initGame.platform,
    category: liveData.category === 'homebrew' || liveData.category === 'game' ? liveData.category : initGame.category,
    genre: typeof liveData.genre === 'string' && liveData.genre ? liveData.genre : initGame.genre,
    driveUrl: typeof liveData.driveUrl === 'string' ? liveData.driveUrl : initGame.driveUrl,
    coverUrl: typeof liveData.coverUrl === 'string' && liveData.coverUrl ? liveData.coverUrl : initGame.coverUrl,
    developer: typeof liveData.developer === 'string' ? liveData.developer : initGame.developer,
    description: typeof liveData.description === 'string' ? liveData.description : initGame.description,
    instructions: typeof liveData.instructions === 'string' ? liveData.instructions : initGame.instructions,
    primaryDownloadLabel:
      typeof liveData.primaryDownloadLabel === 'string'
        ? liveData.primaryDownloadLabel
        : initGame.primaryDownloadLabel,
    primaryDownloadNote:
      typeof liveData.primaryDownloadNote === 'string'
        ? liveData.primaryDownloadNote
        : initGame.primaryDownloadNote,
    extraLinks: Array.isArray(liveData.extraLinks) ? liveData.extraLinks : initGame.extraLinks,
    likes: typeof liveData.likes === 'number' ? liveData.likes : initGame.likes,
    downloads: typeof liveData.downloads === 'number' ? liveData.downloads : initGame.downloads,
    isDeleted: liveData.isDeleted === true,
    createdByAdmin: liveData.createdByAdmin === true,
    priority: normalizePriority(liveData.priority ?? initGame.priority),
    createdAt: typeof liveData.createdAt === 'string' ? liveData.createdAt : initGame.createdAt,
    updatedAt: typeof liveData.updatedAt === 'string' ? liveData.updatedAt : initGame.updatedAt,
    partnerCredit: isPartner ? RAFAEL_PARTNER_CREDIT : undefined,
  };
}

// Mescla documentos vindos da API com os itens fixos (INITIAL_GAMES),
// mesmo comportamento de antes para catalogo completo e para homebrew.
function buildCatalogItems(
  games: Array<Record<string, any>>,
  initialItems: GameItem[],
  includeDeleted: boolean
): GameItem[] {
  const initialMap = new Map(initialItems.map((g) => [g.id, g]));
  const liveDataMap = new Map<string, any>();
  for (const doc of games) {
    if (doc && typeof doc.id === 'string') liveDataMap.set(doc.id, doc);
  }

  const baseGames: GameItem[] = initialItems.map((initGame) => {
    const liveData = liveDataMap.get(initGame.id);
    const isPartner = PARTNER_GAME_IDS.has(initGame.id);
    return mergeLiveGameOverride(initGame, liveData, isPartner);
  });

  const customAdminGames: GameItem[] = [];
  for (const data of games) {
    if (!data || typeof data.id !== 'string') continue;
    if (!initialMap.has(data.id) && !REMOVED_GAME_IDS.has(data.id)) {
      // Ignore likes-only stub docs that lack required catalog fields
      if (!data.realName || !data.coverUrl) continue;
      const isPartner = PARTNER_GAME_IDS.has(data.id);
      customAdminGames.push({
        id: data.id,
        title: data.title || data.realName,
        realName: data.realName,
        platform: data.platform || 'PS5',
        category: data.category === 'homebrew' ? 'homebrew' : 'game',
        genre: typeof data.genre === 'string' ? data.genre : '',
        driveUrl: data.driveUrl || '',
        coverUrl: data.coverUrl,
        likes: typeof data.likes === 'number' ? data.likes : 0,
        downloads: typeof data.downloads === 'number' ? data.downloads : 0,
        developer: data.developer || '',
        description: data.description || '',
        instructions: data.instructions || '',
        primaryDownloadLabel: data.primaryDownloadLabel || '',
        primaryDownloadNote: data.primaryDownloadNote || '',
        extraLinks: Array.isArray(data.extraLinks) ? data.extraLinks : [],
        isDeleted: data.isDeleted === true,
        createdByAdmin: data.createdByAdmin !== false,
        priority: normalizePriority(data.priority),
        createdAt: data.createdAt || '',
        updatedAt: data.updatedAt || '',
        partnerCredit: isPartner ? RAFAEL_PARTNER_CREDIT : undefined,
      });
    }
  }

  customAdminGames.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const merged = [...customAdminGames, ...baseGames];
  return includeDeleted ? merged : merged.filter((g) => !g.isDeleted);
}

// Catalogo: polling em /api/games (30 min), mesclando com INITIAL_GAMES
export function subscribeGames(
  callback: (games: GameItem[]) => void,
  options?: { includeDeleted?: boolean }
) {
  const includeDeleted = options?.includeDeleted === true;
  return poll<{ games: Array<Record<string, any>> }>(
    () => fetchJson('/api/games'),
    ({ games }) => {
      if (!games || games.length === 0) {
        callback(INITIAL_GAMES);
        return;
      }
      callback(buildCatalogItems(games, INITIAL_GAMES, includeDeleted));
    },
    () => callback(INITIAL_GAMES),
    60000 // catalogo local: atualizacao do admin aparece em ~1 min
  );
}

// Homebrew/Arquivo dos Videos: polling curto (5 min) em /api/homebrew, que
// le so os poucos itens category='homebrew'. Usado somente com a guia ativa,
// para homebrew novo dos videos aparecer rapido sem reler o catalogo inteiro
// (jogos continuam no polling/cache de 30 min). Em erro, nao chama callback:
// a tela mantem os itens que ja tinha.
export function subscribeHomebrew(callback: (items: GameItem[]) => void) {
  const initialHomebrew = INITIAL_GAMES.filter((g) => g.category === 'homebrew');
  return poll<{ games: Array<Record<string, any>> }>(
    () => fetchJson('/api/homebrew'),
    ({ games }) => {
      if (!Array.isArray(games)) return;
      const items = buildCatalogItems(games, initialHomebrew, false).filter(
        (g) => g.category === 'homebrew'
      );
      callback(items);
    },
    () => {},
    60000
  );
}

export function sanitizeSafeUrl(raw: string, allowRelativePath = false): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (allowRelativePath && (trimmed.startsWith('/covers/') || trimmed.startsWith('/uploads/') || trimmed.startsWith('/images/') || trimmed.startsWith('/assets/'))) {
    return trimmed.slice(0, 1000);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 1000);
    }
  } catch {
    // invalid URL
  }
  return '';
}

function slugifyGameId(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'jogo'}_${suffix}`;
}

export interface SaveAdminGameInput {
  id?: string;
  realName: string;
  title?: string;
  platform: string;
  category: 'game' | 'homebrew';
  genre?: string;
  driveUrl: string;
  coverUrl: string;
  developer?: string;
  description?: string;
  instructions?: string;
  primaryDownloadLabel?: string;
  primaryDownloadNote?: string;
  extraLinks?: GameExtraLink[];
  likes?: number;
  downloads?: number;
  createdAt?: string;
  createdByAdmin?: boolean;
  priority?: number;
}

async function writeAdminGame(token: string, id: string, game: Record<string, unknown>): Promise<{ success: boolean; id?: string; error?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch('/api/admin/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id, game }),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok && typeof result.error === 'string' && result.error.toLowerCase().includes('limite')) {
      isWriteQuotaExceeded = true;
    }
    return response.ok ? { success: true, id: result.id } : { success: false, error: result.error || 'Não foi possível salvar. Entre novamente se a sessão expirou.' };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return { success: false, error: 'O servidor demorou demais para responder ao salvar. Verifique sua conexão e tente novamente; se persistir, o banco de dados pode estar fora do ar ou sem quota.' };
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function saveAdminGame(
  input: SaveAdminGameInput,
  adminToken: string
): Promise<{ success: boolean; id?: string; error?: string }> {
  if (isWriteQuotaExceeded) {
    return { success: false, error: 'Limite diário de gravações do banco atingido.' };
  }

  const realName = input.realName.trim().slice(0, 150);
  const title = (input.title?.trim() || realName).slice(0, 200);
  const platform = (input.platform.trim() || 'PS5').slice(0, 30);
  const safeCoverUrl = sanitizeSafeUrl(input.coverUrl, true);
  const safeDriveUrl = input.driveUrl.trim() ? sanitizeSafeUrl(input.driveUrl, false) : '';

  if (!realName) {
    return { success: false, error: 'Informe o nome do jogo.' };
  }
  if (!safeCoverUrl) {
    return { success: false, error: 'Informe uma URL de capa válida ou envie uma imagem.' };
  }
  if (input.driveUrl.trim() && !safeDriveUrl) {
    return { success: false, error: 'O link do botão de download deve começar com https:// ou http://.' };
  }

  const safeExtraLinks: GameExtraLink[] = (input.extraLinks || [])
    .slice(0, 15)
    .map((item) => ({
      name: item.name.trim().slice(0, 150),
      url: sanitizeSafeUrl(item.url, false),
      ...(item.description?.trim() ? { description: item.description.trim().slice(0, 300) } : {}),
    }))
    .filter((item) => item.name && item.url);

  const gameId =
    input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id) ? input.id : slugifyGameId(realName);
  const nowIso = new Date().toISOString();

  const payload: Record<string, any> = {
    title,
    realName,
    platform,
    category: input.category === 'homebrew' ? 'homebrew' : 'game',
    genre: (input.genre || '').trim().slice(0, 40),
    driveUrl: safeDriveUrl,
    coverUrl: safeCoverUrl,
    developer: (input.developer || '').trim().slice(0, 150),
    description: (input.description || '').trim().slice(0, 1000),
    instructions: (input.instructions || '').trim().slice(0, 500),
    primaryDownloadLabel: (input.primaryDownloadLabel || '').trim().slice(0, 150),
    primaryDownloadNote: (input.primaryDownloadNote || '').trim().slice(0, 300),
    extraLinks: safeExtraLinks,
    likes: typeof input.likes === 'number' && input.likes >= 0 ? Math.floor(input.likes) : 0,
    downloads: typeof input.downloads === 'number' && input.downloads >= 0 ? Math.floor(input.downloads) : 0,
    isDeleted: false,
    createdByAdmin: input.createdByAdmin ?? !input.id,
    priority: normalizePriority(input.priority),
    createdAt: input.createdAt || nowIso,
    updatedAt: nowIso,
  };

  try {
    return await writeAdminGame(adminToken, gameId, payload);
  } catch (err) {
    if (isQuotaError(err)) {
      isWriteQuotaExceeded = true;
      return { success: false, error: 'Limite diário de gravações do banco atingido.' };
    }
    try {
      handleFirestoreError(err, OperationType.WRITE, `games/${gameId}`);
    } catch (wrapped) {
      return {
        success: false,
        error: wrapped instanceof Error ? wrapped.message : 'Erro ao salvar jogo no catálogo.',
      };
    }
  }
}

export async function setAdminGameDeleted(
  game: GameItem,
  isDeleted: boolean,
  adminToken: string
): Promise<{ success: boolean; error?: string }> {
  if (isWriteQuotaExceeded) {
    return { success: false, error: 'Limite diário de gravações do banco atingido.' };
  }
  const nowIso = new Date().toISOString();
  const safeExtraLinks: GameExtraLink[] = (game.extraLinks || [])
    .slice(0, 15)
    .map((item) => ({
      name: item.name.trim().slice(0, 150),
      url: sanitizeSafeUrl(item.url, false),
      ...(item.description?.trim() ? { description: item.description.trim().slice(0, 300) } : {}),
    }))
    .filter((item) => item.name && item.url);

  const payload: Record<string, any> = {
    title: (game.title || game.realName).slice(0, 200),
    realName: game.realName.slice(0, 150),
    platform: (game.platform || 'PS5').slice(0, 30),
    category: game.category === 'homebrew' ? 'homebrew' : 'game',
    genre: (game.genre || '').slice(0, 40),
    driveUrl: game.driveUrl || '',
    coverUrl: game.coverUrl,
    developer: (game.developer || '').slice(0, 150),
    description: (game.description || '').slice(0, 1000),
    instructions: (game.instructions || '').slice(0, 500),
    primaryDownloadLabel: (game.primaryDownloadLabel || '').slice(0, 150),
    primaryDownloadNote: (game.primaryDownloadNote || '').slice(0, 300),
    extraLinks: safeExtraLinks,
    likes: Math.max(0, Math.floor(game.likes || 0)),
    downloads: Math.max(0, Math.floor(game.downloads || 0)),
    isDeleted,
    createdByAdmin: game.createdByAdmin === true,
    priority: normalizePriority(game.priority),
    createdAt: game.createdAt || nowIso,
    updatedAt: nowIso,
  };

  try {
    return await writeAdminGame(adminToken, game.id, payload);
  } catch (err) {
    if (isQuotaError(err)) {
      isWriteQuotaExceeded = true;
      return { success: false, error: 'Limite diário de gravações do banco atingido.' };
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao atualizar visibilidade do jogo.',
    };
  }
}

// Increment likes via API publica (+1)
export async function likeGame(gameId: string) {
  if (isWriteQuotaExceeded) return;
  try {
    await fetchJson('/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: gameId }),
    });
  } catch (err) {
    if (isQuotaError(err)) isWriteQuotaExceeded = true;
    console.warn('likeGame skipped:', err);
  }
}

// Mantido sem escrita no banco para evitar consumo excessivo em cada download
export async function incrementDownload(_gameId: string) {
  return;
}

// Mensagens da comunidade (polling)
export function subscribeSupporterMessages(callback: (messages: SupporterMessageItem[]) => void) {
  return poll<{ messages: SupporterMessageItem[] }>(
    () => fetchJson('/api/supporter-messages'),
    ({ messages }) => callback(messages || []),
    () => callback([])
  );
}

// Add community game request message
export async function addSupporterMessage(name: string, message: string, gameRequested?: string) {
  if (isWriteQuotaExceeded) return false;
  try {
    await fetchJson('/api/supporter-messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        message: message.trim(),
        gameRequested: gameRequested ? gameRequested.trim() : message.trim(),
      }),
    });
    return true;
  } catch (err) {
    if (isQuotaError(err)) isWriteQuotaExceeded = true;
    console.warn('addSupporterMessage skipped:', err);
    return false;
  }
}

// System & License Settings
export interface SystemSettings {
  availableLicenses: number;
  noticeEnabled: boolean;
  customNoticeMessage?: string;
  updatedAt?: string;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  availableLicenses: 10,
  noticeEnabled: true,
  customNoticeMessage: '',
};

// Configuracoes do sistema (polling, somente leitura)
export function subscribeSystemSettings(callback: (settings: SystemSettings) => void) {
  return poll<{ settings: Partial<SystemSettings> }>(
    () => fetchJson('/api/settings'),
    ({ settings }) => {
      callback({
        availableLicenses: typeof settings?.availableLicenses === 'number' ? settings.availableLicenses : 10,
        noticeEnabled: settings?.noticeEnabled !== false,
        customNoticeMessage: settings?.customNoticeMessage || '',
        updatedAt: settings?.updatedAt,
      });
    },
    () => callback(DEFAULT_SYSTEM_SETTINGS),
    60000
  );
}

// Update system settings (requer token admin; sem chamadores atuais na UI)
export async function updateSystemSettings(
  updates: Partial<SystemSettings>,
  adminToken?: string
): Promise<{ success: boolean; error?: string }> {
  if (isWriteQuotaExceeded) {
    return { success: false, error: 'Limite diário de gravações do banco atingido. Tente novamente amanhã.' };
  }
  try {
    await fetchJson('/api/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(updates),
    });
    return { success: true };
  } catch (err: any) {
    if (isQuotaError(err)) isWriteQuotaExceeded = true;
    return { success: false, error: err.message || 'Erro ao salvar configurações.' };
  }
}

// ========================================================
// PEÇA SEU GAME AQUI!! - SISTEMA DE PEDIDOS, CURTIDAS E RANKING
// ========================================================

export interface GameRequestItem {
  id: string;
  gameTitle: string;
  userName: string;
  notes?: string;
  likes: number;
  status?: 'voting' | 'in_review' | 'testing' | 'added';
  createdAt?: string;
  timestamp?: any;
}

export const INITIAL_GAME_REQUESTS: GameRequestItem[] = [
  {
    id: 'req_gta_6',
    gameTitle: 'Grand Theft Auto VI (GTA 6)',
    userName: 'Pedro_GamerPS5',
    notes: 'O lançamento mais aguardado no PS5! Testado com gráficos em alta resolução.',
    likes: 428,
    status: 'voting',
    createdAt: 'Hoje',
  },
  {
    id: 'req_gow_rag',
    gameTitle: 'God of War Ragnarök (PT-BR)',
    userName: 'Carlos_Spartan',
    notes: 'Dublagem completa em português do Brasil e expansão Valhalla.',
    likes: 356,
    status: 'in_review',
    createdAt: 'Hoje',
  },
  {
    id: 'req_spiderman_2',
    gameTitle: "Marvel's Spider-Man 2",
    userName: 'Lucas_Teia',
    notes: 'Peter Parker e Miles Morales juntos com trajes e missões desbloqueadas! (Adicionado ao Catálogo!)',
    likes: 312,
    status: 'added',
    createdAt: 'Ontem',
  },
  {
    id: 'req_elden_ring',
    gameTitle: 'Elden Ring + Shadow of the Erdtree',
    userName: 'SoulsMaster_BR',
    notes: 'Com a expansão Shadow of the Erdtree testada funcionando no PS5.',
    likes: 245,
    status: 'voting',
    createdAt: 'Ontem',
  },
  {
    id: 'req_tlou_part1',
    gameTitle: 'The Last of Us Part I Remake',
    userName: 'Joel_Ellie_99',
    notes: 'Remake da obra-prima com fidelidade visual fantástica.',
    likes: 198,
    status: 'in_review',
    createdAt: '2 dias atrás',
  },
  {
    id: 'req_ff7_rebirth',
    gameTitle: 'Final Fantasy VII Rebirth',
    userName: 'Cloud_Strife',
    notes: 'A continuação grandiosa de Final Fantasy VII no PS5.',
    likes: 174,
    status: 'voting',
    createdAt: '3 dias atrás',
  },
  {
    id: 'req_cyberpunk',
    gameTitle: 'Cyberpunk 2077: Phantom Liberty',
    userName: 'V_NightCity',
    notes: 'DLC Phantom Liberty e atualização gráfica de última geração.',
    likes: 152,
    status: 'voting',
    createdAt: '4 dias atrás',
  },
  {
    id: 'req_demons_souls',
    gameTitle: "Demon's Souls Remake",
    userName: 'Boletaria_Knight',
    notes: 'Visual de cair o queixo da Bluepoint Games.',
    likes: 139,
    status: 'added',
    createdAt: '5 dias atrás',
  },
];

// Pedidos de jogos ("Peça seu Game Aqui!!") via polling
export function subscribeGameRequests(callback: (requests: GameRequestItem[]) => void) {
  return poll<{ requests: GameRequestItem[] }>(
    () => fetchJson('/api/game-requests'),
    ({ requests }) => {
      if (!requests || requests.length === 0) {
        callback(INITIAL_GAME_REQUESTS);
        return;
      }
      callback(requests);
    },
    () => callback(INITIAL_GAME_REQUESTS)
  );
}

// Adicionar um novo pedido de jogo
export async function addGameRequest(gameTitle: string, userName: string, notes?: string) {
  if (isWriteQuotaExceeded) {
    return {
      success: false,
      error: 'Limite diário de pedidos do servidor atingido hoje. Tente novamente amanhã!',
    };
  }
  try {
    const result = await fetchJson<{ success: boolean; id?: string }>('/api/game-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gameTitle: gameTitle.trim(),
        userName: userName.trim(),
        notes: notes?.trim() || '',
      }),
    });
    return { success: true, id: result.id };
  } catch (err: any) {
    if (isQuotaError(err)) isWriteQuotaExceeded = true;
    return { success: false, error: err.message };
  }
}

// Dar joinha / curtir (ou remover curtida) em um pedido de jogo
export async function likeGameRequest(requestId: string, delta: number = 1) {
  if (isWriteQuotaExceeded) return false;
  try {
    await fetchJson('/api/game-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'like', id: requestId, delta: delta < 0 ? -1 : 1 }),
    });
    return true;
  } catch (err) {
    if (isQuotaError(err)) isWriteQuotaExceeded = true;
    console.warn('likeGameRequest skipped:', err);
    return false;
  }
}
