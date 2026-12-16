import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Lock,
  LogOut,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Search,
  Upload,
  ExternalLink,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  X,
  Image as ImageIcon,
  Gamepad2,
  ShieldCheck,
} from 'lucide-react';
import {
  GameItem,
  GameExtraLink,
  INITIAL_GAMES,
  subscribeGames,
  subscribeSupporterMessages,
  subscribeGameRequests,
  saveAdminGame,
  setAdminGameDeleted,
  sanitizeSafeUrl,
} from '../lib/firebase';

interface AdminPanelProps {
  onBackToStore: () => void;
}

type AdminFilter = 'all' | 'games' | 'homebrew' | 'deleted';

interface GameFormState {
  id?: string;
  realName: string;
  title: string;
  platform: string;
  category: 'game' | 'homebrew';
  developer: string;
  description: string;
  instructions: string;
  coverUrl: string;
  driveUrl: string;
  primaryDownloadLabel: string;
  primaryDownloadNote: string;
  extraLinks: GameExtraLink[];
  likes: number;
  downloads: number;
  createdAt?: string;
  createdByAdmin?: boolean;
}

const EMPTY_FORM: GameFormState = {
  realName: '',
  title: '',
  platform: 'PS5',
  category: 'game',
  developer: '',
  description: '',
  instructions: '',
  coverUrl: '',
  driveUrl: '',
  primaryDownloadLabel: '',
  primaryDownloadNote: '',
  extraLinks: [],
  likes: 0,
  downloads: 0,
};

export const AdminPanel: React.FC<AdminPanelProps> = ({ onBackToStore }) => {
  // Token mantido exclusivamente em memória React (nunca em localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [migrationResult, setMigrationResult] = useState<string | null>(null);
  const [migrationRunning, setMigrationRunning] = useState(false);
  const [adminUsername, setAdminUsername] = useState<string>('admin');
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [authStatusError, setAuthStatusError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [storageWritable, setStorageWritable] = useState(true);
  const [serverPlatform, setServerPlatform] = useState<'node' | 'vercel'>('node');
  const [vercelEnv, setVercelEnv] = useState('');
  const [hasAdminUsernameEnv, setHasAdminUsernameEnv] = useState(false);
  const [hasAdminPasswordEnv, setHasAdminPasswordEnv] = useState(false);

  // Login / First-run setup form
  const [loginUser, setLoginUser] = useState('admin');
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Catalog state (todos os jogos da página principal + novos adicionados)
  const [allGames, setAllGames] = useState<GameItem[]>(INITIAL_GAMES);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<AdminFilter>('all');

  // Add / Edit modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formState, setFormState] = useState<GameFormState>(EMPTY_FORM);
  const [savingGame, setSavingGame] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const safeFetchJson = async <T = any>(
    url: string,
    init?: RequestInit,
    retries = 2
  ): Promise<{ ok: boolean; status: number; data: T | null; errorText?: string }> => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, {
          credentials: 'same-origin',
          cache: 'no-store',
          ...init,
        });
        const contentType = res.headers.get('content-type') || '';
        const text = await res.text();
        let parsed: T | null = null;
        if (text && contentType.includes('application/json')) {
          try {
            parsed = JSON.parse(text) as T;
          } catch {
            parsed = null;
          }
        } else if (text.trim().startsWith('{')) {
          try {
            parsed = JSON.parse(text) as T;
          } catch {
            parsed = null;
          }
        }

        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < retries) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }

        if (!parsed) {
          return {
            ok: false,
            status: res.status,
            data: null,
            errorText:
              res.status >= 500
                ? `O servidor está iniciando ou indisponível no momento (HTTP ${res.status}).`
                : 'A rota de autenticação não respondeu em JSON. Recarregue a página ou acesse pelo link de preview.',
          };
        }

        return { ok: res.ok, status: res.status, data: parsed };
      } catch {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
        return {
          ok: false,
          status: 0,
          data: null,
          errorText:
            'Não foi possível conectar ao servidor. Verifique se o preview está ativo e tente novamente.',
        };
      }
    }
    return {
      ok: false,
      status: 0,
      data: null,
      errorText: 'Erro de conexão com o servidor.',
    };
  };

  const checkAdminStatus = async () => {
    setAuthStatusLoading(true);
    setAuthStatusError(null);
    const result = await safeFetchJson<{
      needsSetup?: boolean;
      storageWritable?: boolean;
      platform?: string;
      vercelEnv?: string;
      hasAdminUsernameEnv?: boolean;
      hasAdminPasswordEnv?: boolean;
      error?: string;
    }>(`/api/admin/status?t=${Date.now()}`);
    if (!result.ok || !result.data) {
      setAuthStatusError(
        result.errorText || 'Não foi possível verificar o servidor de autenticação.'
      );
      setAuthStatusLoading(false);
      return;
    }
    if (result.data.error) {
      setAuthStatusError(result.data.error);
      setAuthStatusLoading(false);
      return;
    }
    setNeedsSetup(result.data.needsSetup === true);
    setStorageWritable(result.data.storageWritable !== false);
    setServerPlatform(result.data.platform === 'vercel' ? 'vercel' : 'node');
    setVercelEnv(result.data.vercelEnv || '');
    setHasAdminUsernameEnv(result.data.hasAdminUsernameEnv === true);
    setHasAdminPasswordEnv(result.data.hasAdminPasswordEnv === true);
    setAuthStatusLoading(false);
  };

  useEffect(() => {
    void checkAdminStatus();
  }, []);

  useEffect(() => {
    if (!adminToken) return;
    const unsubscribe = subscribeGames(
      (liveGames) => {
        setAllGames(liveGames);
      },
      { includeDeleted: true }
    );
    return () => unsubscribe();
  }, [adminToken]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!loginUser.trim() || !loginPassword) {
      setAuthError('Preencha usuário e senha.');
      return;
    }

    if (needsSetup) {
      if (loginPassword.length < 6) {
        setAuthError('A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (loginPassword !== confirmPassword) {
        setAuthError('As senhas digitadas não conferem.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const result = await safeFetchJson<{
        token?: string;
        username?: string;
        needsSetup?: boolean;
        error?: string;
      }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUser.trim(),
          password: loginPassword,
        }),
      });

      if (!result.data) {
        setAuthError(result.errorText || 'Erro de conexão com o servidor.');
        return;
      }

      if (!result.ok) {
        if (result.data.needsSetup) {
          setNeedsSetup(true);
          setAuthError(
            'O servidor foi reiniciado e aguarda a definição inicial da senha. Confirme a senha abaixo para entrar.'
          );
          return;
        }
        setAuthError(result.data.error || 'Não foi possível autenticar.');
        return;
      }

      if (!result.data.token) {
        setAuthError('Resposta inválida do servidor.');
        return;
      }

      setAdminToken(result.data.token);
      setAdminUsername(result.data.username || loginUser.trim());
      setLoginPassword('');
      setConfirmPassword('');
      setNeedsSetup(false);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setLoginPassword('');
    setConfirmPassword('');
    setIsFormOpen(false);
  };

  // TEMPORARIO: dispara a copia unica Firebase -> Postgres (Neon).
  // Remover junto com api/admin/migrate-firebase.ts apos a migracao.
  const handleRunMigration = async () => {
    if (!adminToken || migrationRunning) return;
    setMigrationRunning(true);
    setMigrationResult('Migrando dados do Firebase para o Postgres...');
    try {
      const collect = <T,>(subscribe: (cb: (value: T) => void) => () => void): Promise<T> =>
        new Promise((resolve) => {
          let done = false;
          const finish = (value: T) => {
            if (done) return;
            done = true;
            unsubscribe();
            resolve(value);
          };
          const unsubscribe = subscribe(finish);
          setTimeout(() => finish([] as unknown as T), 15000);
        });
      const [games, supporterMessages, gameRequests] = await Promise.all([
        collect((cb) => subscribeGames(cb, { includeDeleted: true })),
        collect((cb) => subscribeSupporterMessages(cb)),
        collect((cb) => subscribeGameRequests(cb)),
      ]);
      const response = await fetch('/api/admin/migrate-firebase', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ games, supporterMessages, gameRequests }),
      });
      const body = await response.text();
      setMigrationResult(`HTTP ${response.status} ${body}`);
    } catch (error) {
      setMigrationResult(`Erro ao chamar a migracao: ${(error as Error).message}`);
    } finally {
      setMigrationRunning(false);
    }
  };

  const openCreateForm = () => {
    setFormError(null);
    setFormState(EMPTY_FORM);
    setIsFormOpen(true);
  };

  const openEditForm = (game: GameItem) => {
    setFormError(null);
    setFormState({
      id: game.id,
      realName: game.realName || '',
      title: game.title || game.realName || '',
      platform: game.platform || 'PS5',
      category: game.category === 'homebrew' ? 'homebrew' : 'game',
      developer: game.developer || '',
      description: game.description || '',
      instructions: game.instructions || '',
      coverUrl: game.coverUrl || '',
      driveUrl: game.driveUrl || '',
      primaryDownloadLabel: game.primaryDownloadLabel || '',
      primaryDownloadNote: game.primaryDownloadNote || '',
      extraLinks: Array.isArray(game.extraLinks) ? game.extraLinks.map((x) => ({ ...x })) : [],
      likes: game.likes || 0,
      downloads: game.downloads || 0,
      createdAt: game.createdAt,
      createdByAdmin: game.createdByAdmin,
    });
    setIsFormOpen(true);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !adminToken) return;
    setFormError(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFormError('Formato inválido. Envie uma imagem JPG, PNG ou WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('A imagem deve ter no máximo 5 MB.');
      return;
    }

    setUploadingCover(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
        reader.readAsDataURL(file);
      });

      const result = await safeFetchJson<{ coverUrl?: string; error?: string }>(
        '/api/admin/upload-cover',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type,
            dataBase64,
          }),
        },
        1
      );
      if (!result.data) {
        setFormError(result.errorText || 'Falha ao enviar a imagem para o servidor.');
        return;
      }
      if (!result.ok || !result.data.coverUrl) {
        if (result.status === 401) {
          setAdminToken(null);
        }
        setFormError(result.data.error || 'Erro ao enviar imagem de capa.');
        return;
      }
      setFormState((prev) => ({ ...prev, coverUrl: result.data!.coverUrl! }));
    } catch {
      setFormError('Falha ao ler a imagem selecionada.');
    } finally {
      setUploadingCover(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddExtraLink = () => {
    if (formState.extraLinks.length >= 15) return;
    setFormState((prev) => ({
      ...prev,
      extraLinks: [...prev.extraLinks, { name: '', url: '', description: '' }],
    }));
  };

  const handleUpdateExtraLink = (idx: number, field: keyof GameExtraLink, value: string) => {
    setFormState((prev) => {
      const next = [...prev.extraLinks];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, extraLinks: next };
    });
  };

  const handleRemoveExtraLink = (idx: number) => {
    setFormState((prev) => ({
      ...prev,
      extraLinks: prev.extraLinks.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formState.realName.trim()) {
      setFormError('Informe o nome do jogo.');
      return;
    }
    if (!sanitizeSafeUrl(formState.coverUrl, true)) {
      setFormError('Envie uma imagem de capa ou cole uma URL válida (https://... ou /covers/...).');
      return;
    }
    if (!formState.driveUrl.trim() && !formState.id) {
      setFormError('Informe o link do botão de download.');
      return;
    }
    if (formState.driveUrl.trim() && !sanitizeSafeUrl(formState.driveUrl, false)) {
      setFormError('O link de download deve começar com https:// ou http://.');
      return;
    }

    setSavingGame(true);
    let res;
    try {
      res = await saveAdminGame({
        id: formState.id,
        realName: formState.realName,
        title: formState.title,
        platform: formState.platform,
        category: formState.category,
        developer: formState.developer,
        description: formState.description,
        instructions: formState.instructions,
        coverUrl: formState.coverUrl,
        driveUrl: formState.driveUrl,
        primaryDownloadLabel: formState.primaryDownloadLabel,
        primaryDownloadNote: formState.primaryDownloadNote,
        extraLinks: formState.extraLinks,
        likes: formState.likes,
        downloads: formState.downloads,
        createdAt: formState.createdAt,
        createdByAdmin: formState.createdByAdmin,
      }, adminToken!);
    } catch {
      res = { success: false, error: 'Erro inesperado ao salvar. Tente novamente.' };
    } finally {
      setSavingGame(false);
    }

    if (!res.success) {
      setFormError(res.error || 'Não foi possível salvar o jogo.');
      return;
    }

    setIsFormOpen(false);
    setFeedback({
      type: 'success',
      text: formState.id
        ? `"${formState.realName}" atualizado com sucesso no catálogo.`
        : `"${formState.realName}" adicionado à loja com regra de afiliado ativa.`,
    });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleToggleDeleted = async (game: GameItem) => {
    const nextDeleted = !game.isDeleted;
    const res = await setAdminGameDeleted(game, nextDeleted, adminToken!);
    if (!res.success) {
      setFeedback({
        type: 'error',
        text: res.error || 'Erro ao alterar status do jogo.',
      });
    } else {
      setFeedback({
        type: 'success',
        text: nextDeleted
          ? `"${game.realName}" foi removido da vitrine pública.`
          : `"${game.realName}" foi restaurado na loja.`,
      });
    }
    setTimeout(() => setFeedback(null), 4000);
  };

  const metrics = useMemo(() => {
    const active = allGames.filter((g) => !g.isDeleted);
    const gamesCount = active.filter((g) => g.category !== 'homebrew').length;
    const homebrewCount = active.filter((g) => g.category === 'homebrew').length;
    const removedCount = allGames.filter((g) => g.isDeleted).length;
    return {
      totalActive: active.length,
      gamesCount,
      homebrewCount,
      removedCount,
    };
  }, [allGames]);

  const filteredList = useMemo(() => {
    let list = [...allGames];
    if (filterMode === 'deleted') {
      list = list.filter((g) => g.isDeleted);
    } else {
      list = list.filter((g) => !g.isDeleted);
      if (filterMode === 'games') {
        list = list.filter((g) => g.category !== 'homebrew');
      } else if (filterMode === 'homebrew') {
        list = list.filter((g) => g.category === 'homebrew');
      }
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((g) =>
        `${g.realName} ${g.title} ${g.developer || ''} ${g.platform || ''}`
          .toLowerCase()
          .includes(q)
      );
    }
    return list;
  }, [allGames, filterMode, searchQuery]);

  // Tela de Login / Configuração Inicial
  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#0a0d14] text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#121722] border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.75)] p-6 sm:p-8">
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar para a Loja</span>
            </button>
            <span className="text-xs font-semibold text-sky-400">Admin PS5 Store</span>
          </div>

          <div className="w-12 h-12 rounded-xl bg-[#0070d1]/20 border border-[#0070d1]/40 text-sky-400 flex items-center justify-center mb-4">
            <Lock className="w-6 h-6" />
          </div>

          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            {needsSetup ? 'Ativar Acesso Administrativo' : 'Área do Administrador'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1.5 mb-5 leading-relaxed">
            {needsSetup
              ? 'Defina o usuário e a senha de acesso administrativo na primeira execução para proteger o painel da loja.'
              : 'Entre com suas credenciais administrativas para gerenciar jogos, capas, informações e links de download.'}
          </p>

          {needsSetup && serverPlatform === 'vercel' && !authStatusLoading && !authStatusError && (
            <div className="p-3.5 mb-4 rounded-xl bg-sky-950/40 border border-sky-500/30 text-sky-200 text-xs leading-relaxed space-y-1.5">
              <p>
                Ambiente Vercel atual:{' '}
                <strong className="text-white">{vercelEnv || 'production'}</strong> ·{' '}
                <code className="text-white">ADMIN_USERNAME</code>:{' '}
                <strong>{hasAdminUsernameEnv ? 'ok' : 'ausente'}</strong> ·{' '}
                <code className="text-white">ADMIN_PASSWORD</code>:{' '}
                <strong>{hasAdminPasswordEnv ? 'ok' : 'ausente neste deploy'}</strong>.
              </p>
              <p>
                Na Vercel, confira se os nomes exatos estão em{' '}
                <strong className="text-white">Settings → Environment Variables</strong> com{' '}
                <strong className="text-white">Production</strong> marcado e faça um novo{' '}
                <strong className="text-white">Redeploy</strong> em{' '}
                <strong className="text-white">Deployments</strong> (sem reutilizar cache antigo).
              </p>
              <button
                type="button"
                onClick={() => void checkAdminStatus()}
                className="text-sky-300 hover:text-white font-semibold underline cursor-pointer"
              >
                Verificar novamente agora
              </button>
            </div>
          )}

          {authStatusLoading ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Verificando status de autenticação...
            </div>
          ) : authStatusError ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2.5 leading-relaxed">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{authStatusError}</span>
              </div>
              <button
                type="button"
                onClick={() => void checkAdminStatus()}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Tentar Reconectar
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-username"
                  className="text-xs font-medium text-slate-300 block mb-1.5"
                >
                  Usuário
                </label>
                <input
                  id="admin-username"
                  type="text"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  autoComplete="username"
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="text-xs font-medium text-slate-300 block mb-1.5"
                >
                  {needsSetup ? 'Definir Senha de Administrador' : 'Senha'}
                </label>
                <input
                  id="admin-password"
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                />
              </div>

              {needsSetup && (
                <div>
                  <label
                    htmlFor="admin-password-confirm"
                    className="text-xs font-medium text-slate-300 block mb-1.5"
                  >
                    Confirmar Senha
                  </label>
                  <input
                    id="admin-password-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    className="w-full h-11 px-3.5 rounded-xl bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                  />
                </div>
              )}

              {authError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 px-4 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] active:scale-[0.98] text-white font-semibold text-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {authSubmitting
                  ? 'Validando...'
                  : needsSetup
                  ? 'Salvar Acesso e Entrar'
                  : 'Entrar no Painel'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0d14] text-slate-100 flex flex-col">
      {/* Top Admin Header */}
      <header className="w-full h-16 border-b border-white/10 bg-[#0a0d14]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar à Loja</span>
            </button>
            <div className="flex items-center gap-2 text-sm font-bold text-white truncate">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="truncate">Painel Administrativo</span>
              <span className="hidden sm:inline text-slate-500 font-normal">·</span>
              <span className="hidden sm:inline text-xs font-medium text-slate-400">
                {adminUsername}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRunMigration}
              disabled={migrationRunning}
              className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{migrationRunning ? 'Migrando...' : 'Migrar dados para Postgres'}</span>
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              className="px-4 py-2 rounded-full bg-[#0070d1] hover:bg-[#1a82dc] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Adicionar Jogo</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Sair do painel"
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {migrationResult && (
          <pre className="p-4 rounded-xl bg-[#121722] border border-emerald-500/40 text-emerald-200 text-xs whitespace-pre-wrap break-all">{migrationResult}</pre>
        )}
        {/* Metrics Strip */}
        <section
          aria-label="Resumo do catálogo"
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums"
        >
          <div className="p-4 rounded-xl bg-[#121722] border border-white/10">
            <span className="text-xs text-slate-400 block">Ativos na Loja</span>
            <span className="text-2xl font-bold text-white mt-1 block">
              {metrics.totalActive}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[#121722] border border-white/10">
            <span className="text-xs text-slate-400 block">Jogos PS5</span>
            <span className="text-2xl font-bold text-sky-400 mt-1 block">
              {metrics.gamesCount}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[#121722] border border-white/10">
            <span className="text-xs text-slate-400 block">Homebrew e Payloads</span>
            <span className="text-2xl font-bold text-white mt-1 block">
              {metrics.homebrewCount}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[#121722] border border-white/10">
            <span className="text-xs text-slate-400 block">Ocultos / Removidos</span>
            <span className="text-2xl font-bold text-slate-400 mt-1 block">
              {metrics.removedCount}
            </span>
          </div>
        </section>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2.5 ${
              feedback.type === 'success'
                ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
                : 'bg-red-950/60 border border-red-500/40 text-red-200'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Toolbar: Filters & Search */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#121722] border border-white/10 self-start overflow-x-auto max-w-full">
            {(
              [
                ['all', 'Todos da Página Principal'],
                ['games', 'Jogos PS5'],
                ['homebrew', 'Homebrew e Payloads'],
                ['deleted', 'Removidos'],
              ] as [AdminFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  filterMode === key
                    ? 'bg-[#0070d1] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar jogos na administração..."
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-[#121722] border border-white/10 focus:border-[#0070d1] focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>

        {/* Catalog Table / List of ALL Storefront Games */}
        <section className="rounded-2xl bg-[#121722] border border-white/10 overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                Catálogo Completo da Loja
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Todos os jogos exibidos na página principal estão listados abaixo. Novos jogos seguem automaticamente a regra do link de afiliado do Mercado Livre.
              </p>
            </div>
            <span className="text-xs text-slate-400 tabular-nums shrink-0">
              {filteredList.length} itens
            </span>
          </div>

          {filteredList.length === 0 ? (
            <div className="p-10 text-center">
              <Gamepad2 className="w-8 h-8 text-slate-500 mx-auto mb-2" />
              <p className="text-sm font-semibold text-white">Nenhum item encontrado</p>
              <p className="text-xs text-slate-400 mt-1 mb-4">
                Ajuste o filtro acima ou adicione um novo jogo à loja.
              </p>
              <button
                type="button"
                onClick={openCreateForm}
                className="px-4 py-2 rounded-lg bg-[#0070d1] hover:bg-[#1a82dc] text-white text-xs font-semibold cursor-pointer"
              >
                Adicionar Novo Jogo
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {filteredList.map((game) => {
                const safeCoverUrl = sanitizeSafeUrl(game.coverUrl || '', true);
                const safeDriveUrl = sanitizeSafeUrl(game.driveUrl || '', false);
                return (
                <div
                  key={game.id}
                  className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    {safeCoverUrl ? (
                      <img
                        src={safeCoverUrl}
                        alt={game.realName}
                        referrerPolicy="no-referrer"
                        className="w-12 h-16 rounded-lg object-cover bg-[#0a0d14] border border-white/10 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-16 rounded-lg bg-[#0a0d14] border border-white/10 shrink-0 flex items-center justify-center">
                        <ImageIcon className="w-5 h-5 text-slate-500" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-white truncate">
                          {game.realName}
                        </h3>
                        {game.createdByAdmin && (
                          <span className="text-[11px] font-medium text-sky-400">
                            · Adicionado pelo Admin
                          </span>
                        )}
                        {game.isDeleted && (
                          <span className="text-[11px] font-medium text-rose-400">
                            · Removido da Vitrine
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {game.category === 'homebrew' ? 'Homebrew e Payloads' : 'Jogos PS5'} ·{' '}
                        {game.platform || 'PS5'}
                        {game.developer ? ` · ${game.developer}` : ''}
                      </p>

                      {safeDriveUrl ? (
                        <a
                          href={safeDriveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline mt-1 max-w-full truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{safeDriveUrl}</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-amber-400 block mt-1">
                          Sem link de download configurado
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 sm:justify-end">
                    <span className="text-xs text-slate-400 tabular-nums mr-2 hidden md:inline">
                      {game.likes || 0} curtidas
                    </span>

                    <button
                      type="button"
                      onClick={() => openEditForm(game)}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-sky-400" />
                      <span>Editar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleDeleted(game)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        game.isDeleted
                          ? 'bg-emerald-950/50 hover:bg-emerald-900/60 border-emerald-500/40 text-emerald-300'
                          : 'bg-rose-950/40 hover:bg-rose-900/50 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {game.isDeleted ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restaurar</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remover</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Modal Adicionar / Editar Jogo */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setIsFormOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />

          <div className="relative w-full max-w-2xl rounded-2xl bg-[#121722] border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.9)] p-6 sm:p-7 z-10 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              aria-label="Fechar"
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="text-xl font-bold text-white mb-1">
              {formState.id ? `Editar: ${formState.realName}` : 'Adicionar Novo Jogo à Loja'}
            </h2>
            <p className="text-xs text-slate-400 mb-5">
              Regra ativa: ao clicar na capa ou em Fazer Download, o visitante abrirá 1 link aleatório do Mercado Livre antes de acessar o link abaixo.
            </p>

            <form onSubmit={handleSaveGame} className="space-y-4">
              {/* Capa do Jogo: Upload + URL + Preview */}
              <div className="p-4 rounded-xl bg-[#0a0d14] border border-white/10 flex flex-col sm:flex-row gap-4 items-start">
                <div className="w-24 aspect-[3/4] rounded-lg bg-[#121722] border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                  {sanitizeSafeUrl(formState.coverUrl, true) ? (
                    <img
                      src={sanitizeSafeUrl(formState.coverUrl, true)}
                      alt="Prévia da capa"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-500" />
                  )}
                </div>

                <div className="flex-1 w-full space-y-2.5">
                  <label className="text-xs font-semibold text-white block">
                    Imagem da Capa *
                  </label>
                  {storageWritable ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleCoverUpload}
                        className="hidden"
                        id="admin-cover-upload"
                      />
                      <label
                        htmlFor="admin-cover-upload"
                        className="px-3.5 py-2 rounded-lg bg-[#0070d1] hover:bg-[#1a82dc] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingCover ? 'Enviando...' : 'Enviar Imagem do Dispositivo'}</span>
                      </label>
                      <span className="text-[11px] text-slate-400">JPG, PNG ou WEBP (até 5 MB)</span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      Na hospedagem Vercel, cole abaixo a URL pública da imagem de capa (ex: Imgur, Postimages ou <code className="text-slate-200">/covers/...</code>).
                    </p>
                  )}

                  <input
                    type="text"
                    value={formState.coverUrl}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, coverUrl: e.target.value }))
                    }
                    placeholder="Cole a URL da imagem (ex: https://... ou /covers/...)"
                    className="w-full h-10 px-3 rounded-lg bg-[#121722] border border-white/10 focus:border-[#0070d1] focus:outline-none text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">
                    Nome do Jogo *
                  </label>
                  <input
                    type="text"
                    value={formState.realName}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, realName: e.target.value }))
                    }
                    placeholder="Ex: Elden Ring Nightreign"
                    maxLength={150}
                    required
                    className="w-full h-10 px-3 rounded-lg bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">
                    Palavras-chave de Busca / Title ID
                  </label>
                  <input
                    type="text"
                    value={formState.title}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="Opcional (ex: PPSA12345 PKG)"
                    maxLength={200}
                    className="w-full h-10 px-3 rounded-lg bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">
                    Aba da Loja
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        category: e.target.value === 'homebrew' ? 'homebrew' : 'game',
                      }))
                    }
                    className="w-full h-10 px-3 rounded-lg bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                  >
                    <option value="game">Jogos PS5</option>
                    <option value="homebrew">
                      Homebrew e Payloads (arquivos mostrados nos vídeos)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">
                    Plataforma
                  </label>
                  <input
                    type="text"
                    value={formState.platform}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, platform: e.target.value }))
                    }
                    placeholder="PS5"
                    maxLength={30}
                    className="w-full h-10 px-3 rounded-lg bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">
                  Estúdio / Title ID / Tamanho / Formato
                </label>
                <input
                  type="text"
                  value={formState.developer}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, developer: e.target.value }))
                  }
                  placeholder="Ex: Bandai Namco · PPSA12345 · 32 GB · PKG"
                  maxLength={150}
                  className="w-full h-10 px-3 rounded-lg bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">
                  Descrição e Idiomas
                </label>
                <textarea
                  value={formState.description}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Ex: Áudio em Inglês • Legendas em Português (PT-BR) • Ícones DualSense..."
                  maxLength={1000}
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white resize-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">
                  Orientações / Avisos de Instalação (opcional)
                </label>
                <input
                  type="text"
                  value={formState.instructions}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, instructions: e.target.value }))
                  }
                  placeholder="Ex: Extrair os arquivos na raiz do pendrive"
                  maxLength={500}
                  className="w-full h-10 px-3 rounded-lg bg-[#0a0d14] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                />
              </div>

              <div className="p-4 rounded-xl bg-[#0a0d14] border border-white/10 space-y-3">
                <div>
                  <label className="text-xs font-semibold text-white block mb-1">
                    Link do Botão de Download Principal *
                  </label>
                  <input
                    type="url"
                    value={formState.driveUrl}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, driveUrl: e.target.value }))
                    }
                    placeholder="https://vikingfile.com/f/..."
                    maxLength={1000}
                    className="w-full h-10 px-3 rounded-lg bg-[#121722] border border-white/10 focus:border-[#0070d1] focus:outline-none text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-300 block mb-1">
                      Texto do Botão (opcional)
                    </label>
                    <input
                      type="text"
                      value={formState.primaryDownloadLabel}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          primaryDownloadLabel: e.target.value,
                        }))
                      }
                      placeholder="Ex: Download PKG"
                      maxLength={150}
                      className="w-full h-9 px-3 rounded-lg bg-[#121722] border border-white/10 focus:border-[#0070d1] focus:outline-none text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-300 block mb-1">
                      Nota abaixo do Botão (opcional)
                    </label>
                    <input
                      type="text"
                      value={formState.primaryDownloadNote}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          primaryDownloadNote: e.target.value,
                        }))
                      }
                      placeholder="Ex: Compatível com Debug Settings"
                      maxLength={300}
                      className="w-full h-9 px-3 rounded-lg bg-[#121722] border border-white/10 focus:border-[#0070d1] focus:outline-none text-xs text-white"
                    />
                  </div>
                </div>

                {/* Extra Links (DLC / Patch / Mirror) */}
                <div className="pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Links Adicionais (DLC, Patch ou Espelho)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddExtraLink}
                      className="text-xs font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Link Extra</span>
                    </button>
                  </div>

                  {formState.extraLinks.length > 0 && (
                    <div className="space-y-2">
                      {formState.extraLinks.map((extra, idx) => (
                        <div key={idx} className="flex flex-col sm:flex-row gap-2 items-start">
                          <input
                            type="text"
                            value={extra.name}
                            onChange={(e) =>
                              handleUpdateExtraLink(idx, 'name', e.target.value)
                            }
                            placeholder="Nome (ex: Download DLC)"
                            className="w-full sm:w-44 h-9 px-2.5 rounded-lg bg-[#121722] border border-white/10 text-xs text-white"
                          />
                          <input
                            type="url"
                            value={extra.url}
                            onChange={(e) =>
                              handleUpdateExtraLink(idx, 'url', e.target.value)
                            }
                            placeholder="https://..."
                            className="w-full flex-1 h-9 px-2.5 rounded-lg bg-[#121722] border border-white/10 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveExtraLink(idx)}
                            aria-label="Remover link"
                            className="p-2 rounded-lg bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingGame || uploadingCover}
                  className="px-5 py-2.5 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingGame ? 'Salvando...' : formState.id ? 'Salvar Alterações' : 'Publicar na Loja'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
