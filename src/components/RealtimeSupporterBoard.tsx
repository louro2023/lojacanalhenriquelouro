import React, { useState, useEffect, useMemo } from 'react';
import {
  Gamepad2,
  Send,
  CheckCircle2,
  User,
  ThumbsUp,
  Trophy,
  Clock,
  Search,
  Check,
  TrendingUp,
  AlertCircle,
} from 'lucide-react';
import {
  GameRequestItem,
  subscribeGameRequests,
  addGameRequest,
  likeGameRequest,
} from '../lib/firebase';

const VOTED_STORAGE_KEY = 'hl_voted_game_requests_v1';

export const RealtimeSupporterBoard: React.FC = () => {
  const [requests, setRequests] = useState<GameRequestItem[]>([]);
  const [votedIds, setVotedIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(VOTED_STORAGE_KEY);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const [activeTab, setActiveTab] = useState<'ranking' | 'recent'>('ranking');
  const [searchTerm, setSearchTerm] = useState('');

  const [userName, setUserName] = useState('');
  const [gameTitle, setGameTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeGameRequests((liveRequests) => {
      setRequests(liveRequests);
    });
    return () => unsubscribe();
  }, []);

  const saveVotedIds = (newSet: Set<string>) => {
    setVotedIds(newSet);
    try {
      localStorage.setItem(VOTED_STORAGE_KEY, JSON.stringify(Array.from(newSet)));
    } catch {
      // ignore
    }
  };

  const handleToggleLike = async (item: GameRequestItem) => {
    const isVoted = votedIds.has(item.id);
    const newSet = new Set(votedIds);
    const delta = isVoted ? -1 : 1;

    if (isVoted) {
      newSet.delete(item.id);
    } else {
      newSet.add(item.id);
    }
    saveVotedIds(newSet);

    setRequests((prev) =>
      prev.map((req) => (req.id === item.id ? { ...req, likes: Math.max(0, (req.likes || 0) + delta) } : req))
    );

    await likeGameRequest(item.id, delta);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameTitle.trim() || !userName.trim() || submitting) return;

    const cleanQuery = gameTitle.trim().toLowerCase();
    const existing = requests.find((r) => r.gameTitle.toLowerCase().includes(cleanQuery));

    setSubmitting(true);
    const res = await addGameRequest(gameTitle, userName, notes);
    setSubmitting(false);

    if (res.success && res.id) {
      const newSet = new Set(votedIds);
      newSet.add(res.id);
      saveVotedIds(newSet);

      setGameTitle('');
      setNotes('');
      setFormFeedback({
        type: 'success',
        message: existing
          ? `Seu pedido foi enviado e já recebeu seu voto inicial. "${existing.gameTitle}" também está no ranking.`
          : 'Seu pedido foi registrado com sucesso e entrou no ranking.',
      });
      setTimeout(() => setFormFeedback(null), 5000);
    } else {
      setFormFeedback({
        type: 'error',
        message: res.error || 'Ocorreu um erro ao registrar seu pedido. Tente novamente.',
      });
      setTimeout(() => setFormFeedback(null), 4000);
    }
  };

  const processedList = useMemo(() => {
    let list = [...requests];

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(
        (r) =>
          r.gameTitle.toLowerCase().includes(q) ||
          r.userName.toLowerCase().includes(q) ||
          (r.notes && r.notes.toLowerCase().includes(q))
      );
    }

    if (activeTab === 'ranking') {
      list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    } else {
      list.sort((a, b) => {
        const timeA = a.timestamp?.seconds || 0;
        const timeB = b.timestamp?.seconds || 0;
        if (timeA && timeB) return timeB - timeA;
        return 0;
      });
    }

    return list;
  }, [requests, activeTab, searchTerm]);

  const totalVotes = useMemo(() => {
    return requests.reduce((acc, curr) => acc + (curr.likes || 0), 0);
  }, [requests]);

  return (
    <section
      id="peca-seu-game"
      className="w-full mt-12 p-6 sm:p-8 rounded-2xl bg-[#121722] border border-white/10 scroll-mt-20"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8 pb-6 border-b border-white/10">
        <div>
          <p className="text-xs font-semibold text-sky-400 mb-1.5">
            Votação da Comunidade · PlayStation 5
          </p>

          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Peça seu Game Aqui
          </h2>

          <p className="text-xs sm:text-sm text-slate-300 mt-2 max-w-2xl leading-relaxed">
            Vote nos jogos que você mais quer ver no catálogo. Os pedidos são ranqueados e os mais votados recebem prioridade para teste e inclusão no PS5.
          </p>
        </div>

        {/* Metrics */}
        <div className="flex items-center gap-4 shrink-0 tabular-nums">
          <div className="px-4 py-2.5 rounded-xl bg-[#0a0d14] border border-white/10 text-center">
            <span className="block text-[11px] text-slate-400">Pedidos</span>
            <span className="text-lg font-bold text-white">{requests.length}</span>
          </div>
          <div className="px-4 py-2.5 rounded-xl bg-[#0a0d14] border border-white/10 text-center">
            <span className="block text-[11px] text-slate-400">Votos Totais</span>
            <span className="text-lg font-bold text-sky-400">{totalVotes}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Request Form */}
        <div className="lg:col-span-5 bg-[#0a0d14] border border-white/10 rounded-2xl p-6 lg:sticky lg:top-20">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Gamepad2 className="w-4 h-4 text-sky-400" />
              <span>Pedir um Novo Jogo</span>
            </h3>
            <span className="text-xs text-slate-400">PS5</span>
          </div>

          <p className="text-xs text-slate-400 mb-4 leading-relaxed">
            Não encontrou o título na lista? Envie sua sugestão para que a comunidade possa votar.
          </p>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1.5">
                Nome do Jogo Desejado *
              </label>
              <div className="relative">
                <Gamepad2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Ex: GTA VI, God of War Ragnarök..."
                  value={gameTitle}
                  onChange={(e) => setGameTitle(e.target.value)}
                  maxLength={90}
                  required
                  className="w-full text-xs sm:text-sm pl-10 pr-3.5 py-2.5 rounded-xl bg-[#121722] border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-[#0070d1] transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1.5">
                Seu Nome ou Nick *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Ex: Pedro_PS5"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  maxLength={40}
                  required
                  className="w-full text-xs sm:text-sm pl-10 pr-3.5 py-2.5 rounded-xl bg-[#121722] border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-[#0070d1] transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1.5">
                Observações (Opcional)
              </label>
              <textarea
                placeholder="Ex: dublagem PT-BR, DLCs inclusas..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={200}
                rows={2}
                className="w-full text-xs sm:text-sm px-3.5 py-2.5 rounded-xl bg-[#121722] border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-[#0070d1] transition-colors resize-none"
              />
            </div>

            {formFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-medium flex items-start gap-2 ${
                  formFeedback.type === 'success'
                    ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
                    : 'bg-red-950/60 border border-red-500/40 text-red-200'
                }`}
              >
                {formFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                )}
                <span>{formFeedback.message}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] active:scale-[0.98] text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <span>Enviando pedido...</span>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Enviar Pedido e Votar</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-4 pt-4 border-t border-white/10 flex items-start gap-2 text-xs text-slate-400">
            <TrendingUp className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>Ao enviar um pedido, ele já entra no ranking com o seu voto inicial.</span>
          </div>
        </div>

        {/* Right Column: Ranking & Requests */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-2 rounded-xl bg-[#0a0d14] border border-white/10">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121722]">
              <button
                type="button"
                onClick={() => setActiveTab('ranking')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'ranking'
                    ? 'bg-[#0070d1] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>Mais Votados</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('recent')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'recent'
                    ? 'bg-[#0070d1] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Recentes</span>
              </button>
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar pedido..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs pl-8 pr-3 py-2 rounded-lg bg-[#121722] border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-[#0070d1] transition-colors"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 px-1 tabular-nums">
            <span className="font-medium">
              {activeTab === 'ranking' ? 'Ranking por Curtidas' : 'Pedidos Mais Recentes'}
            </span>
            <span>Exibindo {processedList.length} jogos</span>
          </div>

          <div className="flex flex-col gap-3 max-h-[560px] overflow-y-auto pr-1">
            {processedList.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-[#0a0d14] border border-white/10 text-slate-400 text-xs">
                Nenhum pedido encontrado. Seja o primeiro a pedir pelo formulário ao lado.
              </div>
            ) : (
              processedList.map((item, index) => {
                const rankNumber = index + 1;
                const isVoted = votedIds.has(item.id);
                const statusLabel =
                  item.status === 'added'
                    ? 'Adicionado ao catálogo'
                    : item.status === 'in_review'
                    ? 'Em análise PS5'
                    : item.status === 'testing'
                    ? 'Em testes'
                    : null;

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-[#0a0d14] border border-white/10 hover:border-[#0070d1]/60 transition-colors text-left"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#121722] border border-white/10 flex items-center justify-center font-bold text-xs text-slate-200 shrink-0 tabular-nums">
                          #{rankNumber}
                        </div>

                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                            {item.gameTitle}
                          </h4>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                            <span>{item.userName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.createdAt || 'Recentemente'}</span>
                            {statusLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-sky-400 font-medium">{statusLabel}</span>
                              </>
                            )}
                          </div>

                          {item.notes && (
                            <p className="text-xs text-slate-300 leading-snug line-clamp-2 mt-1.5">
                              {item.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleLike(item)}
                        title={isVoted ? 'Retirar voto' : 'Votar neste pedido'}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs transition-colors cursor-pointer shrink-0 tabular-nums ${
                          isVoted
                            ? 'bg-[#0070d1] text-white'
                            : 'bg-[#121722] hover:bg-white/10 text-slate-200 border border-white/10'
                        }`}
                      >
                        {isVoted ? (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ThumbsUp className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{item.likes || 0}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
