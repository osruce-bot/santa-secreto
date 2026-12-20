import React, { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut, User } from 'firebase/auth';
import { Eye, EyeOff, Lock, User as UserIcon } from 'lucide-react';
import { auth } from '../firebase';
import { Button } from './Button';

interface AuthGateProps {
  user: User | null;
  authReady: boolean;
  isAuthorized: boolean | null;
  checkingAuth: boolean;
  authError: string | null;
  hasAppAccess: boolean;
  onAppAccessGranted: () => void;
  onAppAccessRevoked: () => void;
  children: React.ReactNode;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  user,
  authReady,
  isAuthorized,
  checkingAuth,
  authError,
  hasAppAccess,
  onAppAccessGranted,
  onAppAccessRevoked,
  children,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verifyingCredentials, setVerifyingCredentials] = useState(false);
  const [credentialsError, setCredentialsError] = useState<string | null>(null);

  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingCredentials(true);
    setCredentialsError(null);
    try {
      const response = await fetch('/api/auth-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) {
        setCredentialsError(
          typeof data?.error === 'string' && data.error
            ? data.error
            : 'Usuario o contraseña incorrectos.'
        );
        return;
      }
      onAppAccessGranted();
    } catch {
      setCredentialsError('No se pudo validar el acceso. Intenta nuevamente.');
    } finally {
      setVerifyingCredentials(false);
    }
  };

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

  if (!hasAppAccess) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-christmas-green to-[#0f3d22] p-4 relative z-10">
        <div className="text-center mb-6">
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold text-christmas-cream drop-shadow-lg mb-2">
            Santa Secreto <span className="text-christmas-gold">AI</span>
          </h1>
          <p className="text-christmas-cream text-base sm:text-lg opacity-90">
            Intercambio de regalos mágico potenciado por IA
          </p>
        </div>

        <form
          onSubmit={handleCredentialsSubmit}
          className="bg-christmas-cream/95 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border-4 border-christmas-gold space-y-4"
        >
          <div className="text-center">
            <div className="text-4xl mb-2">🔐</div>
            <h2 className="text-2xl font-bold text-christmas-green">
              Iniciar Sesión
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 mt-1">
              Ingresa tu usuario y contraseña para acceder a la aplicación.
            </p>
          </div>

          {credentialsError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-christmas-red text-center">
              {credentialsError}
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Usuario
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ingresa tu usuario"
                className="w-full pl-9 pr-3 py-2.5 bg-white border border-gray-300 rounded-xl text-sm focus:border-christmas-green focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ingresa tu contraseña"
                className="w-full pl-9 pr-10 py-2.5 bg-white border border-gray-300 rounded-xl text-sm focus:border-christmas-green focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            fullWidth
            disabled={verifyingCredentials}
          >
            {verifyingCredentials ? 'Verificando...' : 'Ingresar'}
          </Button>
        </form>
      </div>
    );
  }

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
            Conecta tu cuenta de Google autorizada para sincronizar tus datos privados con Firebase.
          </p>

          {(localError || authError) && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-christmas-red text-left">
              {localError || authError}
            </div>
          )}

          <div className="space-y-2.5">
            <Button
              variant="primary"
              fullWidth
              onClick={handleGoogleSignIn}
              disabled={signingIn}
            >
              {signingIn ? 'Conectando...' : 'Iniciar sesión con Google'}
            </Button>
            <button
              type="button"
              onClick={onAppAccessRevoked}
              className="w-full py-2 text-xs font-bold text-gray-500 hover:text-gray-800"
            >
              Cambiar usuario
            </button>
          </div>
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
          <Button
            variant="danger"
            fullWidth
            onClick={() => {
              onAppAccessRevoked();
              void signOut(auth);
            }}
          >
            Cerrar sesión y usar otra cuenta
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
