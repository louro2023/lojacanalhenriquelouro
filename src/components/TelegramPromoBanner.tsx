import React, { useState } from 'react';
import { Send, QrCode, ExternalLink, X, Smartphone } from 'lucide-react';

export const TELEGRAM_GROUP_URL = 'https://t.me/+VLztuPp9D4BlM2Fh';
export const TELEGRAM_QR_IMAGE = '/assets/aistudio/image_4a358390.png';

export const TelegramPromoBanner: React.FC = () => {
  const [showQrModal, setShowQrModal] = useState(false);

  return (
    <>
      <section
        aria-label="Grupo de ofertas no Telegram"
        className="w-full rounded-2xl bg-[#121722] border border-white/10 p-6 sm:p-8"
      >
        <div className="flex flex-col lg:flex-row items-center justify-between gap-8">
          <div className="flex-1 text-center lg:text-left">
            <p className="text-xs font-semibold text-sky-400 mb-2">
              Grupo VIP no Telegram · Ofertas e Acessórios PS5
            </p>

            <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight mb-2 text-balance">
              Economize em acessórios para seu PlayStation 5 e apoie o canal
            </h3>

            <p className="text-sm text-slate-300 leading-relaxed max-w-2xl mb-5">
              Participe do nosso grupo de recomendações no Telegram. Postamos diariamente produtos com desconto para melhorar seu PS5, como pendrives, SSDs NVMe, cabos, controles e cases. Ao adquirir pelos links recomendados, você economiza e fortalece o projeto.
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3">
              <a
                href={TELEGRAM_GROUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-5 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] text-white font-semibold text-sm transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>Entrar no Grupo do Telegram</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
              </a>

              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="py-2.5 px-5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Escanear QR Code</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="w-44 p-3 rounded-xl bg-[#0a0d14] border border-white/10 hover:border-[#0070d1] flex flex-col items-center text-center cursor-pointer transition-colors shrink-0"
            title="Clique para ampliar o QR Code do Telegram"
          >
            <div className="w-36 h-44 rounded-lg overflow-hidden bg-black/60 mb-2">
              <img
                src={TELEGRAM_QR_IMAGE}
                alt="QR Code Grupo Telegram Canal Henrique Louro"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Smartphone className="w-3.5 h-3.5 text-sky-400" />
              <span>Aponte a Câmera</span>
            </div>
            <span className="text-[11px] text-slate-400">QR Code Oficial</span>
          </button>
        </div>
      </section>

      {showQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setShowQrModal(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
          />

          <div className="relative w-full max-w-sm rounded-2xl bg-[#121722] border border-white/15 p-6 z-10 text-center shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              aria-label="Fechar"
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <p className="text-xs font-semibold text-sky-400 mb-1">Grupo Telegram</p>
            <h4 className="text-lg font-bold text-white tracking-tight mb-1">
              Recomendações e Ofertas
            </h4>
            <p className="text-xs text-slate-300 mb-4">
              Aponte a câmera do celular para entrar no grupo e economizar nos melhores acessórios para PS5.
            </p>

            <div className="rounded-xl overflow-hidden border border-white/10 max-h-[55vh] flex items-center justify-center bg-black mb-4">
              <img
                src={TELEGRAM_QR_IMAGE}
                alt="QR Code do Grupo de Vendas Telegram"
                className="w-full h-auto max-h-[55vh] object-contain"
              />
            </div>

            <a
              href={TELEGRAM_GROUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 px-4 rounded-xl bg-[#0070d1] hover:bg-[#1a82dc] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>Abrir no Telegram</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}
    </>
  );
};
