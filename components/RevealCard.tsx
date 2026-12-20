import React, { useState } from 'react';
import { Participant, WhatsAppLaunchMode } from '../types';
import { WHATSAPP_WEB_WINDOW_NAME } from '../utils/whatsappLauncher';
import { Button } from './Button';

interface RevealCardProps {
  gifter: Participant;
  receiver: Participant;
  aiMessage?: string;
  privacyMode?: boolean;
  whatsappMode?: WhatsAppLaunchMode;
  onWhatsAppOpened?: () => void;
  onSendWhatsAppOverride?: () => void;
}

export const RevealCard: React.FC<RevealCardProps> = ({
  gifter,
  receiver,
  aiMessage,
  privacyMode = false,
  whatsappMode = 'web',
  onWhatsAppOpened,
  onSendWhatsAppOverride,
}) => {
  const [isFlipped, setIsFlipped] = useState(false);

  const handleWhatsAppShare = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent card flip
    if (!aiMessage) return;

    if (onSendWhatsAppOverride) {
      onSendWhatsAppOverride();
      return;
    }

    const encodedMessage = encodeURIComponent(aiMessage);
    const cleanPhone = gifter.phoneNumber.replace(/\D/g, '');

    const url =
      whatsappMode === 'desktop'
        ? cleanPhone
          ? `whatsapp://send?phone=${cleanPhone}&text=${encodedMessage}`
          : `whatsapp://send?text=${encodedMessage}`
        : whatsappMode === 'web' || whatsappMode === 'web_single_tab'
        ? cleanPhone
          ? `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encodedMessage}`
          : `https://web.whatsapp.com/send?text=${encodedMessage}`
        : cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodedMessage}`
        : `https://wa.me/?text=${encodedMessage}`;

    if (whatsappMode === 'desktop') {
      const link = document.createElement('a');
      link.href = url;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (whatsappMode === 'web' || whatsappMode === 'web_single_tab') {
      const win = window.open(url, WHATSAPP_WEB_WINDOW_NAME);
      try {
        win?.focus();
      } catch {
        // ignore focus restriction
      }
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }

    onWhatsAppOpened?.();
  };

  return (
    <div
      className="w-full max-w-md mx-auto perspective-1000 h-[28rem] cursor-pointer group"
      onClick={() => setIsFlipped(!isFlipped)}
    >
      <div
        className={`relative w-full h-full transition-transform duration-700 transform-style-3d ${
          isFlipped ? 'rotate-y-180' : ''
        }`}
      >
        {/* Front of Card */}
        <div className="absolute w-full h-full backface-hidden rounded-2xl shadow-xl overflow-hidden bg-white border-8 border-christmas-gold">
          <div className="h-full w-full flex flex-col items-center justify-center p-8 text-center bg-christmas-red">
            <div className="text-6xl mb-6">🎁</div>
            <h3 className="text-2xl text-white font-serif mb-2">Turno de</h3>
            <h2 className="text-4xl text-christmas-gold font-bold font-serif">
              {gifter.name}
            </h2>
            <p className="text-white mt-8 opacity-90 text-sm animate-pulse">
              Toca la tarjeta para ver el resultado
            </p>
          </div>
        </div>

        {/* Back of Card */}
        <div className="absolute w-full h-full backface-hidden rotate-y-180 rounded-2xl shadow-xl overflow-hidden bg-christmas-cream border-8 border-christmas-green">
          <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center">
            <div className="text-christmas-darkRed font-bold text-lg mb-2">
              ¡Le regala a...!
            </div>

            <div className="w-20 h-20 bg-christmas-green rounded-full flex items-center justify-center text-3xl text-white mb-3 shadow-lg">
              {privacyMode ? '🔒' : receiver.name.charAt(0).toUpperCase()}
            </div>

            <h2 className="text-3xl text-christmas-green font-bold font-serif mb-4">
              {privacyMode ? '••••••••' : receiver.name}
            </h2>

            {privacyMode ? (
              <div className="bg-amber-50 p-3 rounded border border-amber-200 text-xs text-amber-800 w-full mb-4">
                Modo Privacidad activo. Desactívalo arriba para revelar el nombre y mensaje.
              </div>
            ) : aiMessage ? (
              <div className="bg-green-50 p-3 rounded border border-green-200 text-xs italic text-gray-700 w-full overflow-y-auto max-h-32 mb-4 text-left whitespace-pre-line">
                {aiMessage}
              </div>
            ) : (
              <div className="text-xs text-gray-400 mb-4">
                Generando mensaje mágico...
              </div>
            )}

            <Button
              variant="success"
              fullWidth
              onClick={handleWhatsAppShare}
              disabled={!aiMessage}
              className="mt-auto text-sm"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.592 2.654-.696c1.003.575 1.973.95 3.067.95 3.18 0 5.768-2.587 5.768-5.766.001-3.182-2.586-5.769-5.766-5.769l-1.263.636zm.257-2.172c4.408 0 8 3.592 8 8s-3.592 8-8 8c-1.397 0-2.731-.354-3.92-1.01l-4.368 1.146 1.171-4.253c-.739-1.275-1.129-2.716-1.131-4.133 0-4.408 3.592-8 7.992-8H12.288z" />
              </svg>
              Enviar por WhatsApp
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};