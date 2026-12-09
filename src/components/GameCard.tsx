import React, { useState, useEffect } from 'react';
import { Download, Heart, Sparkles } from 'lucide-react';
import { GameItem, likeGame, PARTNER_GAME_IDS, RAFAEL_PARTNER_CREDIT, sanitizeSafeUrl } from '../lib/firebase';
import {
  getCurrentAffiliateLink,
  advanceAffiliateLink,
  subscribeAffiliateIndex,
} from '../lib/affiliate';

interface GameCardProps {
  game: GameItem;
  onDownload: (game: GameItem) => void;
}

export const GameCard: React.FC<GameCardProps> = ({ game, onDownload }) => {
  const [imgError, setImgError] = useState(false);
  const [hasLiked, setHasLiked] = useState(false);
  const [affiliateUrl, setAffiliateUrl] = useState<string>(() => getCurrentAffiliateLink());

  useEffect(() => {
    setAffiliateUrl(getCurrentAffiliateLink());
    return subscribeAffiliateIndex(() => {
      setAffiliateUrl(getCurrentAffiliateLink());
    });
  }, []);

  const isPartnerGame = !!game.partnerCredit || PARTNER_GAME_IDS.has(game.id);
  const partnerCredit = game.partnerCredit || (isPartnerGame ? RAFAEL_PARTNER_CREDIT : undefined);
  const isHomebrew = game.category === 'homebrew';

  // Abre somente 1 página com link de afiliado aleatório em nova guia,
  // registra/abre imediatamente o modal de download e atualiza o próximo link aleatório
  const handleDownloadTrigger = () => {
    onDownload(game);
    setTimeout(() => {
      advanceAffiliateLink();
    }, 150);
  };

  const handleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!hasLiked) {
      likeGame(game.id);
      setHasLiked(true);
    }
  };

  const safeCoverUrl = sanitizeSafeUrl(game.coverUrl || '', true);

  return (
    <article className="group w-full rounded-xl sm:rounded-2xl bg-[#121722] border border-white/10 hover:border-[#0070d1] hover:-translate-y-0.5 transition-all duration-200 flex flex-col overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
      {/* Cover Art Area (65-75% visual focus, clean unobstructed artwork) */}
      <a
        href={affiliateUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleDownloadTrigger}
        className="relative block w-full aspect-[3/4] bg-[#0a0d14] overflow-hidden cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070d1]"
        title={`Baixar ${game.realName}`}
      >
        {!imgError && safeCoverUrl ? (
          <img
            src={safeCoverUrl}
            alt={game.realName}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            loading="lazy"
            className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-5 bg-gradient-to-b from-[#151c2c] to-[#0a0d14] text-center">
            <Sparkles className="w-8 h-8 text-[#3b9aff] mb-2.5" />
            <span className="text-sm font-bold text-white leading-snug">{game.realName}</span>
            <span className="text-xs text-slate-400 mt-1">
              {isHomebrew ? 'Homebrew · PS5' : 'Edição PS5'}
            </span>
          </div>
        )}

        {/* Measured bottom scrim for legibility */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#121722] via-transparent to-transparent opacity-60 pointer-events-none" />

        {/* Hover Download Overlay */}
        <div className="absolute inset-0 bg-[#070b13]/70 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center p-4">
          <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0070d1] text-white font-semibold text-xs tracking-wide shadow-lg">
            <Download className="w-4 h-4 shrink-0" />
            <span>Fazer Download</span>
          </span>
        </div>
      </a>

      {/* Card Body */}
      <div className="p-2 sm:p-4 flex-1 flex flex-col justify-between gap-2 sm:gap-3 text-left">
        <div>
          {/* Clean Unboxed Metadata Line + Likes */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1.5">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className="font-semibold text-slate-200 shrink-0">
                {isHomebrew ? 'Homebrew' : game.platform || 'PS5'}
              </span>
              {game.developer && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{game.developer}</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleLike}
              title="Curtir"
              aria-label={`Curtir ${game.realName}`}
              className={`inline-flex items-center gap-1 shrink-0 tabular-nums transition-colors cursor-pointer ${
                hasLiked ? 'text-rose-400 font-semibold' : 'text-slate-400 hover:text-rose-400'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${hasLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
              <span>{game.likes + (hasLiked ? 1 : 0)}</span>
            </button>
          </div>

          {/* Title */}
          <h3 className="text-xs sm:text-base font-bold"font-bold text-white leading-snug line-clamp-2">
            {game.realName}
          </h3>

          {/* Partner Attribution (Quiet inline text when applicable) */}
          {partnerCredit && (
            <p className="text-[11px] font-medium text-sky-400 mt-1">
              Parceiro · Canal {partnerCredit.name}
            </p>
          )}

          {/* Description */}
          {game.description && (
            <p className="hidden sm:block text-xs text-slate-400 mt-1.5 leading-relaxed line-clamp-2">
              {game.description}
            </p>
          )}
        </div>

        <div className="pt-1.5 sm:pt-2 border-t border-white/10 space-y-2 sm:space-y-2.5">
          {/* Quiet Password / Install Hint */}
          <p className="hidden sm:block text-[11px] text-slate-400 leading-snug truncate" title="A senha para descompactar podem ser SuperPSX ou DLPSGAME.COM OU [DLPSGAME.COM]">
            {isHomebrew && game.instructions
              ? game.instructions
              : 'Senha: SuperPSX / DLPSGAME.COM'}
          </p>

          {/* Primary PlayStation Store CTA */}
          <a
            href={affiliateUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleDownloadTrigger}
            className="w-full py-2 sm:py-2.5 px-2 sm:px-4 rounded-lg sm:rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] active:scale-[0.98] text-white font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer touch-manipulation select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="sm:hidden">Baixar</span><span className="hidden sm:inline">Fazer Download</span>
          </a>
        </div>
      </div>
    </article>
  );
};
