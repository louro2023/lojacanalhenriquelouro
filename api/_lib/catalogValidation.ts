export function validateGame(id: unknown, input: unknown): Record<string, unknown> {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Identificador de jogo invalido.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Jogo invalido.');
  const game = input as Record<string, unknown>;
  const text = (key: string, max: number, required = false): string => {
    const value = game[key] ?? '';
    if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error(`Campo invalido: ${key}.`);
    return value.trim();
  };
  const safeUrl = (value: string, relative = false): boolean => {
    if (relative && /^\/(covers|uploads|images|assets)\//.test(value) && !value.includes('..') && !value.includes('\\')) return true;
    try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
  };
  const coverUrl = text('coverUrl', 1000, true);
  const driveUrl = text('driveUrl', 1000);
  if (!safeUrl(coverUrl, true) || (driveUrl && !safeUrl(driveUrl))) throw new Error('URL de capa ou download invalida.');
  if (!['game', 'homebrew'].includes(String(game.category))) throw new Error('Categoria invalida.');
  if (typeof game.isDeleted !== 'boolean') throw new Error('Visibilidade invalida.');
  const links = game.extraLinks ?? [];
  if (!Array.isArray(links) || links.length > 15) throw new Error('Lista de links invalida.');
  const extraLinks = links.map(link => {
    if (!link || typeof link.name !== 'string' || !link.name.trim() || link.name.length > 150 ||
        typeof link.url !== 'string' || link.url.length > 1000 || !safeUrl(link.url) ||
        (link.description !== undefined && (typeof link.description !== 'string' || link.description.length > 300))) throw new Error('Link alternativo invalido.');
    return { name: link.name.trim(), url: link.url.trim(), ...(link.description ? { description: link.description } : {}) };
  });
  const priorityValue = game.priority ?? 0;
  if (typeof priorityValue !== 'number' || !Number.isSafeInteger(priorityValue) || priorityValue < 0 || priorityValue > 9999) throw new Error('Campo invalido: priority.');
  const count = (key: string): number => {
    const value = game[key] ?? 0;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(`Contador invalido: ${key}.`);
    return value;
  };
  return {
    title: text('title', 200, true), realName: text('realName', 150, true), platform: text('platform', 30, true),
    category: game.category, genre: text('genre', 40), coverUrl, driveUrl, extraLinks,
    developer: text('developer', 150), description: text('description', 1000), instructions: text('instructions', 500),
    primaryDownloadLabel: text('primaryDownloadLabel', 150), primaryDownloadNote: text('primaryDownloadNote', 300),
    likes: count('likes'), downloads: count('downloads'), isDeleted: game.isDeleted,
    createdByAdmin: game.createdByAdmin === true, priority: priorityValue,
  };
}
