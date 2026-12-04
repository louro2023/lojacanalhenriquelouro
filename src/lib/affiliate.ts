// Gerenciador Aleatório de Links de Afiliado (Mercado Livre)
// Exibe somente 1 link aleatório por clique de download, evitando repetir o mesmo imediatamente

export const AFFILIATE_LINKS: string[] = [
  'https://meli.la/1c4RCcZ',
  'https://meli.la/31TmwNN',
  'https://meli.la/21DaS3d',
  'https://meli.la/1F4VMFq',
  'https://meli.la/2JhDFA2',
];

export const MELI_AFFILIATE_LINKS = AFFILIATE_LINKS;

const STORAGE_KEY = 'hg_affiliate_random_index_v4';
const listeners = new Set<() => void>();

function pickRandomIndex(excludeIndex?: number): number {
  const total = AFFILIATE_LINKS.length;
  if (total <= 1) return 0;
  let next = Math.floor(Math.random() * total);
  if (excludeIndex !== undefined && next === excludeIndex) {
    next = (next + 1 + Math.floor(Math.random() * (total - 1))) % total;
  }
  return next;
}

let inMemoryIndex = pickRandomIndex();

function readIndex(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed = parseInt(raw, 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed < AFFILIATE_LINKS.length) {
        inMemoryIndex = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback em memória se localStorage estiver bloqueado
  }
  return inMemoryIndex;
}

function writeIndex(nextIndex: number): void {
  const safeIndex = ((nextIndex % AFFILIATE_LINKS.length) + AFFILIATE_LINKS.length) % AFFILIATE_LINKS.length;
  inMemoryIndex = safeIndex;
  try {
    localStorage.setItem(STORAGE_KEY, String(safeIndex));
  } catch {
    // Ignora falha de escrita em modo privado/iframe restrito
  }
  listeners.forEach((listener) => listener());
}

/**
 * Inscreve componentes para atualizar o link atual quando um novo link aleatório for sorteado
 */
export function subscribeAffiliateIndex(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Consulta o link de afiliado atual sem sortear o próximo
 */
export function getCurrentAffiliateLink(): string {
  const index = readIndex();
  return AFFILIATE_LINKS[index];
}

/**
 * Retorna o link atual e sorteia aleatoriamente um novo link diferente para o próximo clique
 */
export function advanceAffiliateLink(): string {
  const currentIndex = readIndex();
  const currentUrl = AFFILIATE_LINKS[currentIndex];
  writeIndex(pickRandomIndex(currentIndex));
  return currentUrl;
}
