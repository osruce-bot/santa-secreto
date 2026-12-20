import React, { useState } from 'react';
import { signInWithEmailAndPassword, signOut, User } from 'firebase/auth';
import { Eye, EyeOff, Lock, User as UserIcon } from 'lucide-react';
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
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setLocalError(null);
    const cleanUser = username.trim();

    try {
      const response = await fetch('/api/auth-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) {
        setLocalError(
          typeof data?.error === 'string' && data.error
            ? data.error
            : 'Usuario o contraseña incorrectos.'
        );
        return;
      }

      const mappedEmail = `${cleanUser.toLowerCase()}@santasecreto.app`;
      await signInWithEmailAndPassword(auth, mappedEmail, password);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión. Verifica tus credenciales.';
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

  if (!user || isAuthorized === false) {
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
          onSubmit={handleLoginSubmit}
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

          {(localError || authError) && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-christmas-red text-center">
              {localError || authError}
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
            disabled={signingIn}
          >
            {signingIn ? 'Ingresando...' : 'Ingresar'}
          </Button>

          {user && isAuthorized === false && (
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full py-1.5 text-xs font-bold text-gray-500 hover:text-christmas-red"
            >
              Cerrar sesión actual
            </button>
          )}
        </form>
      </div>
    );
  }

  return <>{children}</>;
};
