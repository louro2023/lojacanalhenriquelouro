import React, { useState, useEffect } from 'react';
import {
  X,
  Download,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
  Heart,
  Send,
  Youtube,
} from 'lucide-react';
import {
  incrementDownload,
  PartnerCredit,
  GameExtraLink,
  PARTNER_GAME_IDS,
  RAFAEL_PARTNER_CREDIT,
  sanitizeSafeUrl,
} from '../lib/firebase';

interface DownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetGameName: string;
  targetGameId: string;
  targetDriveUrl: string;
  onOpenSupport?: () => void;
  partnerCredit?: PartnerCredit;
  extraLinks?: GameExtraLink[];
  primaryDownloadLabel?: string;
  primaryDownloadNote?: string;
  instructions?: string;
}

export const DownloadModal: React.FC<DownloadModalProps> = ({
  isOpen,
  onClose,
  targetGameName,
  targetGameId,
  targetDriveUrl,
  onOpenSupport,
  partnerCredit,
  extraLinks,
  primaryDownloadLabel,
  primaryDownloadNote,
  instructions,
}) => {
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDownloadStarted(false);
      setCopied(false);
    }
  }, [isOpen, targetGameId]);

  if (!isOpen) return null;

  const effectivePartnerCredit =
    partnerCredit || (PARTNER_GAME_IDS.has(targetGameId) ? RAFAEL_PARTNER_CREDIT : undefined);
  const safePrimaryDriveUrl = sanitizeSafeUrl(targetDriveUrl || '', false);
  const safePartnerUrl = effectivePartnerCredit?.url
    ? sanitizeSafeUrl(effectivePartnerCredit.url, false)
    : '';
  const safeExtraLinks = (extraLinks || [])
    .map((extra) => ({
      ...extra,
      url: sanitizeSafeUrl(extra.url || '', false),
    }))
    .filter((extra) => !!extra.url);

  const handleDownloadClick = () => {
    setDownloadStarted(true);
    incrementDownload(targetGameId).catch(console.error);
  };

  const handleCopyLink = async () => {
    if (!safePrimaryDriveUrl) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(safePrimaryDriveUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = safePrimaryDriveUrl;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.warn('Erro ao copiar:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
      />

      <div className="relative w-full max-w-md rounded-2xl bg-[#121722] border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-6 sm:p-7 z-10 text-center max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          type="button"
          aria-label="Fechar"
          className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-12 h-12 rounded-xl bg-[#0070d1]/20 border border-[#0070d1]/40 text-sky-400 flex items-center justify-center mx-auto mb-3">
          <Download className="w-6 h-6" />
        </div>

        <p className="text-xs font-semibold text-sky-400 mb-1">
          {targetGameName}
        </p>

        <h3 className="text-xl font-bold text-white tracking-tight">
          Download Liberado
        </h3>

        <p className="text-xs text-slate-300 mt-1.5 mb-5 leading-relaxed">
          Oferta parceira aberta em nova guia. Clique abaixo para prosseguir diretamente para o download oficial.
        </p>

        {instructions && (
          <div className="p-3.5 mb-4 rounded-xl bg-amber-500/15 border border-amber-400/40 text-center">
            <p className="text-xs sm:text-sm font-semibold text-amber-200 leading-snug">
              {instructions}
            </p>
          </div>
        )}

        <div className="p-3 mb-4 rounded-xl bg-[#0a0d14] border border-white/10 text-center">
          <p className="text-xs text-slate-300">
            Senha para descompactar:{' '}
            <strong className="text-white">
              &quot;SuperPSX&quot;, &quot;DLPSGAME.COM&quot; ou &quot;[DLPSGAME.COM]&quot;
            </strong>
          </p>
        </div>

        {effectivePartnerCredit && safePartnerUrl && (
          <div className="p-3.5 mb-4 rounded-xl bg-[#0a0d14] border border-red-500/35 text-center">
            <div className="flex items-center justify-center gap-1.5 text-rose-300 font-semibold text-xs mb-1">
              <Youtube className="w-4 h-4 text-red-500 fill-red-500 shrink-0" />
              <span>Fornecido por Canal Parceiro</span>
            </div>
            <p className="text-xs text-slate-300 mb-2.5 leading-relaxed">
              Este título foi fornecido pelo canal parceiro{' '}
              <strong className="text-white">{effectivePartnerCredit.name}</strong>.
            </p>
            <a
              href={safePartnerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs transition-colors cursor-pointer flex items-center justify-center gap-2 touch-manipulation"
            >
              <Youtube className="w-4 h-4 fill-white shrink-0" />
              <span>Visitar Canal Rafael no YouTube</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
            </a>
          </div>
        )}

        {downloadStarted && (
          <div className="p-3 mb-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-medium flex flex-col items-center justify-center gap-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Link aberto em nova guia</span>
            </div>
            <span className="text-[11px] text-emerald-400/90">
              Seu download deve iniciar pelo servidor do arquivo.
            </span>
          </div>
        )}

        <div className="w-full space-y-2.5">
          {safePrimaryDriveUrl ? (
            <a
              href={safePrimaryDriveUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleDownloadClick}
              className="w-full py-3.5 px-4 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] active:scale-[0.98] text-white transition-all flex flex-col items-center justify-center gap-1 cursor-pointer touch-manipulation select-none"
            >
              <span className="font-semibold text-sm flex items-center justify-center gap-2">
                <Download className="w-4 h-4 shrink-0" />
                <span>{primaryDownloadLabel || 'Prosseguir para Download'}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
              </span>
              {primaryDownloadNote && (
                <span className="text-[11px] text-sky-100 leading-snug text-center">
                  {primaryDownloadNote}
                </span>
              )}
            </a>
          ) : (
            <div className="w-full py-3.5 px-4 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 select-none">
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Link de Download em Breve</span>
            </div>
          )}

          {safeExtraLinks.length > 0 && (
            <div className="space-y-2 pt-1 pb-1">
              <span className="text-xs font-semibold text-slate-300 block text-left">
                Opções e Arquivos Adicionais
              </span>
              {safeExtraLinks.map((extra, idx) => (
                <a
                  key={idx}
                  href={extra.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleDownloadClick}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#0a0d14] hover:bg-white/5 border border-white/15 hover:border-[#0070d1] text-slate-100 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer touch-manipulation"
                >
                  <span className="font-semibold text-xs flex items-center justify-center gap-2">
                    <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>{extra.name}</span>
                    <ExternalLink className="w-3 h-3 opacity-75 shrink-0" />
                  </span>
                  {extra.description && (
                    <span className="text-[11px] text-slate-400 leading-snug text-center">
                      {extra.description}
                    </span>
                  )}
                </a>
              ))}
            </div>
          )}

          {safePrimaryDriveUrl && (
            <button
              type="button"
              onClick={handleCopyLink}
              className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Link Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copiar Link de Download</span>
                </>
              )}
            </button>
          )}

          {onOpenSupport && (
            <div className="mt-4 p-3.5 rounded-xl bg-[#0a0d14] border border-white/10 text-center">
              <div className="flex items-center justify-center gap-1.5 text-white font-semibold text-xs mb-1">
                <Heart className="w-3.5 h-3.5 fill-sky-400 text-sky-400" />
                <span>Gostou do catálogo?</span>
              </div>
              <p className="text-[11px] text-slate-400 mb-2.5">
                Ajude o canal Henrique Louro com uma contribuição voluntária no PIX.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSupport();
                }}
                className="py-2 px-4 rounded-lg bg-[#0070d1] hover:bg-[#1a82dc] text-white font-semibold text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <span>Apoiar o Projeto (PIX)</span>
              </button>
            </div>
          )}

          <div className="mt-3 p-3.5 rounded-xl bg-[#0a0d14] border border-white/10 text-center">
            <div className="flex items-center justify-center gap-1.5 text-sky-400 font-semibold text-xs mb-1">
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>Acessórios e Ofertas PS5</span>
            </div>
            <p className="text-[11px] text-slate-400 mb-2.5 leading-relaxed">
              Entre no nosso grupo do Telegram para ofertas com desconto para o seu PS5.
            </p>
            <a
              href="https://t.me/+VLztuPp9D4BlM2Fh"
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <Send className="w-3 h-3" />
              <span>Entrar no Grupo Telegram</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
