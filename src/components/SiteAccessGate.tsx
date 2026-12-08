import React, { useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Gamepad2,
  Heart,
  Copy,
  Check,
} from 'lucide-react';

interface SiteAccessGateProps {
  onUnlock: () => void;
}

export const LOGO_PATH = '/assets/aistudio/ChatGPT_Image_8_de_out._de_2026__16_49_15_9997978e.png';
const HERO_BACKDROP_PATH = '/covers/ps_store_hero.jpg';
export const PIX_5_REAIS_LINK = 'https://nubank.com.br/cobrar/3a4h2/6ac3a284-c7d1-419a-8d8c-17364a2251c7';
export const PIX_OUTRO_VALOR_LINK = 'https://nubank.com.br/cobrar/3a4h2/6ac1eb8d-5603-425a-9724-34655040d351';
export const PIX_CHAVE = '2aa7375c-45ab-4318-a3b6-0dad37288e55';

export const SiteAccessGate: React.FC<SiteAccessGateProps> = ({ onUnlock }) => {
  const [copiedPix, setCopiedPix] = useState(false);

  const handleCopyPix = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(PIX_CHAVE);
      } else {
        const ta = document.createElement('textarea');
        ta.value = PIX_CHAVE;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    } catch (err) {
      console.warn('Falha ao copiar chave pix:', err);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0d14] text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* PlayStation Store subtle ambient backdrop */}
      <img
        src={HERO_BACKDROP_PATH}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-25 pointer-events-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#0a0d14]/85 via-[#0a0d14]/90 to-[#0a0d14] pointer-events-none" />

      <div className="w-full max-w-lg relative z-10">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src={LOGO_PATH}
            alt="Logo Oficial Canal Henrique Louro"
            className="w-24 h-24 rounded-full border border-white/20 object-cover mb-4 shadow-xl"
          />

          <p className="text-xs font-semibold text-sky-400 mb-1">
            PlayStation 5 · Henrique Louro Store
          </p>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight text-balance">
            Loja de Jogos Canal Henrique Louro
          </h1>

          <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed max-w-md">
            Para continuarmos trazendo novos jogos de <strong>PlayStation 5</strong> testados e funcionando prontos para instalação no console, pedimos o seu apoio voluntário para fortalecer o projeto!
          </p>
        </div>

        <div className="rounded-2xl bg-[#121722]/95 backdrop-blur-md border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-6 sm:p-8 text-center">
          <p className="text-xs font-semibold text-sky-400 mb-1">
            Fortaleça o Projeto
          </p>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight mb-4">
            Pedido de Apoio ao Canal
          </h2>

          <div className="p-5 rounded-xl bg-[#0a0d14] border border-white/10 text-center mb-5 space-y-4">
            <div>
              <span className="text-xs font-medium text-slate-400 block mb-1">
                Valor Sugerido de Apoio
              </span>
              <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums block">
                R$ 5,00
              </span>
              <span className="text-xs text-slate-400 block mt-0.5">
                (ou doe qualquer outro valor de coração!)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <a
                href={PIX_5_REAIS_LINK}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onUnlock}
                className="py-3 px-4 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] active:scale-[0.98] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>Doar R$ 5,00 (PIX)</span>
              </a>

              <a
                href={PIX_OUTRO_VALOR_LINK}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onUnlock}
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
            onClick={onUnlock}
            className="w-full py-3.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white font-semibold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
          >
            <span>Prefiro ser mão de vaca e não apoiar o canal</span>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>

        <div className="text-center text-xs text-slate-400 mt-6 flex items-center justify-center gap-2">
          <Gamepad2 className="w-4 h-4 text-sky-400" />
          <span>Loja de Jogos Canal Henrique Louro · PlayStation 5</span>
        </div>
      </div>
    </div>
  );
};
