import React, { useState } from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  Heart,
  X,
} from 'lucide-react';

export const PIX_5_REAIS_LINK = 'https://nubank.com.br/cobrar/3a4h2/6ac3a284-c7d1-419a-8d8c-17364a2251c7';
export const PIX_OUTRO_VALOR_LINK = 'https://nubank.com.br/cobrar/3a4h2/6ac1eb8d-5603-425a-9724-34655040d351';
export const PIX_CHAVE = '2aa7375c-45ab-4318-a3b6-0dad37288e55';
export const PIX_KEY_OR_LINK = PIX_CHAVE;

interface SupportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SupportModal: React.FC<SupportModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [copiedPix, setCopiedPix] = useState(false);

  if (!isOpen) return null;

  const handleCopyPix = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(PIX_KEY_OR_LINK);
      } else {
        const ta = document.createElement('textarea');
        ta.value = PIX_KEY_OR_LINK;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    } catch (err) {
      console.warn('Falha ao copiar:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
      />

      <div className="relative w-full max-w-lg rounded-2xl bg-[#121722] border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-6 sm:p-8 z-10 text-center max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          type="button"
          aria-label="Fechar"
          className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mx-auto mb-3 w-16 h-16">
          <img
            src="/assets/aistudio/ChatGPT_Image_8_de_out._de_2026__16_49_15_9997978e.png"
            alt="Logo Canal Henrique Louro"
            className="w-16 h-16 rounded-full border border-white/20 object-cover"
          />
        </div>

        <p className="text-xs font-semibold text-sky-400 mb-1">
          Apoie o Projeto · Canal Henrique Louro
        </p>

        <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight mb-2">
          Loja de Jogos Canal Henrique Louro
        </h2>

        <p className="text-xs sm:text-sm text-slate-300 mb-5 leading-relaxed">
          Para continuarmos trazendo novos jogos de <strong>PlayStation 5</strong> testados e funcionando prontos para instalação no console, pedimos o seu apoio voluntário para fortalecer o projeto.
        </p>

        <div className="p-5 rounded-xl bg-[#0a0d14] border border-white/10 text-center mb-5 space-y-4">
          <div>
            <span className="text-xs font-medium text-slate-400 block mb-1">
              Valor Sugerido de Apoio
            </span>
            <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums block">
              R$ 5,00
            </span>
            <span className="text-xs text-slate-400 block mt-0.5">
              ou doe qualquer outro valor de coração
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <a
              href={PIX_5_REAIS_LINK}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setTimeout(() => {
                  onClose();
                }, 50);
              }}
              className="py-3 px-4 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] active:scale-[0.98] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>Doar R$ 5,00 (PIX)</span>
            </a>

            <a
              href={PIX_OUTRO_VALOR_LINK}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setTimeout(() => {
                  onClose();
                }, 50);
              }}
              className="py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Heart className="w-4 h-4 shrink-0" />
              <span>Doar Outro Valor</span>
            </a>
          </div>

          <button
            type="button"
            onClick={handleCopyPix}
            className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {copiedPix ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">Chave PIX Copiada</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-300" />
                <span>Copiar Chave PIX</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white font-medium text-xs transition-all cursor-pointer"
        >
          Prefiro ser mão de vaca e não apoiar o canal
        </button>
      </div>
    </div>
  );
};
