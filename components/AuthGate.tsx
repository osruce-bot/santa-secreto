import React, { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth } from '../firebase';
import { Button } from './Button';

interface AuthGateProps {
  user: User | null;
  authReady: boolean;
  isAuthorized: boolean | null;
  checkingAuth: boolean;
  authError: string | null;
  children: React.ReactNode;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  user,
  authReady,
  isAuthorized,
  checkingAuth,
  authError,
  children,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setLocalError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo completar el inicio de sesión con Google.';
      setLocalError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady || (user && checkingAuth)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-christmas-green to-[#0f3d22] p-4">
        <div className="w-16 h-16 border-4 border-christmas-gold border-t-christmas-red rounded-full animate-spin mb-4"></div>
        <p className="text-christmas-cream font-bold text-lg">
          Verificando sesión y conexión con Firebase...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-christmas-green to-[#0f3d22] p-4 relative z-10">
        <div className="text-center mb-8">
          <h1 className="text-5xl md:text-6xl font-bold text-christmas-cream drop-shadow-lg mb-2">
            Santa Secreto <span className="text-christmas-gold">AI</span>
          </h1>
          <p className="text-christmas-cream text-lg opacity-90">
            Intercambio de regalos mágico potenciado por IA
          </p>
        </div>

        <div className="bg-christmas-cream/95 rounded-3xl p-8 max-w-md w-full shadow-2xl border-4 border-christmas-gold text-center">
          <div className="text-5xl mb-4">🔐</div>
          <h2 className="text-2xl font-bold text-christmas-green mb-2">
            Acceso de Administrador
          </h2>
          <p className="text-sm text-gray-600 mb-6">
            Inicia sesión con tu cuenta de Google autorizada para acceder al directorio permanente, sorteos, historial y envíos de WhatsApp.
          </p>

          {(localError || authError) && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-christmas-red text-left">
              {localError || authError}
            </div>
          )}

          <Button
            variant="primary"
            fullWidth
            onClick={handleGoogleSignIn}
            disabled={signingIn}
          >
            {signingIn ? 'Conectando...' : 'Iniciar sesión con Google'}
          </Button>
        </div>
      </div>
    );
  }

  if (!user.emailVerified || isAuthorized === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-christmas-green to-[#0f3d22] p-4 relative z-10">
        <div className="bg-christmas-cream rounded-3xl p-8 max-w-lg w-full shadow-2xl border-4 border-christmas-gold text-center">
          <div className="text-5xl mb-4">⛔</div>
          <h2 className="text-2xl font-bold text-christmas-red mb-2">
            Cuenta no autorizada
          </h2>
          <p className="text-sm text-gray-700 mb-4">
            La cuenta <strong>{user.email}</strong> no tiene permisos de administrador para acceder a los datos privados de esta aplicación.
          </p>
          <div className="bg-white rounded-xl p-3 border border-gray-200 text-xs text-gray-600 mb-6 break-all">
            <div className="font-bold text-gray-800 mb-1">ID de usuario (UID):</div>
            <code>{user.uid}</code>
          </div>
          <p className="text-xs text-gray-500 mb-6">
            Si necesitas acceso, solicita al administrador principal que registre tu UID en la sección de Configuración.
          </p>
          <Button variant="danger" fullWidth onClick={() => signOut(auth)}>
            Cerrar sesión y usar otra cuenta
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
