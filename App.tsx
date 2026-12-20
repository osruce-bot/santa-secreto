import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth } from './firebase';
import {
  AppSettings,
  DirectoryParticipant,
  ExchangeRecord,
  ExchangeWithDetails,
  NavSection,
  ParticipantGroup,
} from './types';
import { DEFAULT_WHATSAPP_TEMPLATE, LIMA_TIMEZONE } from './utils/formatters';
import {
  checkUserAuthorized,
  getExchangeDetails,
  subscribeDirectoryParticipants,
  subscribeExchanges,
  subscribeParticipantGroups,
  subscribeSettings,
  syncOwnUserProfile,
} from './services/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { Navbar } from './components/Navbar';
import { DashboardView } from './components/DashboardView';
import { DirectoryView } from './components/DirectoryView';
import { ExchangeBuilderView } from './components/ExchangeBuilderView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { Button } from './components/Button';

export default function App() {
  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [hasAppAccess, setHasAppAccess] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem('santa_app_access') === '1';
    } catch {
      return false;
    }
  });

  const handleGrantAppAccess = () => {
    try {
      window.sessionStorage.setItem('santa_app_access', '1');
    } catch {
      // ignore storage errors
    }
    setHasAppAccess(true);
  };

  const handleRevokeAppAccess = () => {
    try {
      window.sessionStorage.removeItem('santa_app_access');
    } catch {
      // ignore storage errors
    }
    setHasAppAccess(false);
  };

  // App navigation & UI state
  const [activeSection, setActiveSection] = useState<NavSection>('inicio');
  const [privacyMode, setPrivacyMode] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Firestore synced state
  const [directoryParticipants, setDirectoryParticipants] = useState<DirectoryParticipant[]>([]);
  const [participantGroups, setParticipantGroups] = useState<ParticipantGroup[]>([]);
  const [exchanges, setExchanges] = useState<ExchangeRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    id: 'global',
    defaultCountryCode: '+51',
    defaultCurrency: 'S/',
    defaultMessageTemplate: DEFAULT_WHATSAPP_TEMPLATE,
    privacyModeDefault: false,
    timezone: LIMA_TIMEZONE,
    ownerUid: '',
  });

  // Active exchange in builder
  const [loadedExchange, setLoadedExchange] = useState<ExchangeWithDetails | null>(null);
  const [openWhatsAppOnLoad, setOpenWhatsAppOnLoad] = useState(false);
  const [currentExchangeSummary, setCurrentExchangeSummary] = useState<ExchangeRecord | null>(null);

  // Custom Modal States (preserved from original App.tsx)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
  }>({
    isOpen: false,
    title: '',
    message: '',
  });

  const showAlert = (message: string, title = 'Atención') => {
    setAlertModal({ isOpen: true, title, message });
  };

  const showConfirm = (title: string, message: string, onConfirm: () => void) => {
    setConfirmModal({ isOpen: true, title, message, onConfirm });
  };

  const notifySaved = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  // Warn before closing browser tab if unsaved changes exist
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges]);

  const verifiedUidRef = React.useRef<string | null>(null);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      setAuthError(null);

      if (!firebaseUser) {
        verifiedUidRef.current = null;
        setIsAuthorized(null);
        setCheckingAuth(false);
        return;
      }

      if (!firebaseUser.emailVerified) {
        verifiedUidRef.current = null;
        setIsAuthorized(false);
        setCheckingAuth(false);
        return;
      }

      const alreadyVerifiedSameUser = verifiedUidRef.current === firebaseUser.uid;
      if (!alreadyVerifiedSameUser) {
        setCheckingAuth(true);
      }

      try {
        await syncOwnUserProfile();
        const allowed = await checkUserAuthorized(firebaseUser.uid, firebaseUser.email);
        if (allowed) {
          verifiedUidRef.current = firebaseUser.uid;
        } else {
          verifiedUidRef.current = null;
        }
        setIsAuthorized(allowed);
      } catch (err) {
        if (!alreadyVerifiedSameUser) {
          setAuthError(err instanceof Error ? err.message : 'Error al verificar autorización.');
          setIsAuthorized(false);
        }
      } finally {
        setCheckingAuth(false);
      }
    });

    return () => unsub();
  }, []);

  // Subscribe to Firestore collections when authorized
  useEffect(() => {
    if (!authReady || !user || !isAuthorized) return;

    const unsubDir = subscribeDirectoryParticipants(
      (list) => setDirectoryParticipants(list),
      (err) => showAlert(err.message, 'Error de Firestore')
    );

    const unsubGroups = subscribeParticipantGroups(
      (list) => setParticipantGroups(list),
      (err) => showAlert(err.message, 'Error de Firestore')
    );

    const unsubEx = subscribeExchanges(
      (list) => setExchanges(list),
      (err) => showAlert(err.message, 'Error de Firestore')
    );

    const unsubSet = subscribeSettings(
      (s) => {
        setSettings(s);
        setPrivacyMode((prev) => prev || Boolean(s.privacyModeDefault));
      },
      (err) => showAlert(err.message, 'Error de Firestore')
    );

    return () => {
      unsubDir();
      unsubGroups();
      unsubEx();
      unsubSet();
    };
  }, [authReady, user, isAuthorized]);

  const navigateWithUnsavedCheck = (targetSection: NavSection, action?: () => void) => {
    if (hasUnsavedChanges && activeSection === 'nuevo' && targetSection !== 'nuevo') {
      showConfirm(
        'Cambios sin guardar',
        'Tienes cambios pendientes en el intercambio actual. ¿Deseas salir sin guardarlos?',
        () => {
          setHasUnsavedChanges(false);
          action?.();
          setActiveSection(targetSection);
        }
      );
      return;
    }
    action?.();
    setActiveSection(targetSection);
  };

  const handleStartNewExchange = () => {
    navigateWithUnsavedCheck('nuevo', () => {
      setLoadedExchange(null);
      setOpenWhatsAppOnLoad(false);
    });
  };

  const handleOpenExchangeById = async (exchangeId: string, openWhatsApp = false) => {
    try {
      const details = await getExchangeDetails(exchangeId);
      if (!details) {
        showAlert('No se encontró el intercambio en Firebase.');
        return;
      }
      navigateWithUnsavedCheck('nuevo', () => {
        setLoadedExchange(details);
        setOpenWhatsAppOnLoad(openWhatsApp);
      });
    } catch (err) {
      showAlert(err instanceof Error ? err.message : 'Error al abrir el intercambio.');
    }
  };

  const handleOpenExchangeDetails = (details: ExchangeWithDetails) => {
    navigateWithUnsavedCheck('nuevo', () => {
      setLoadedExchange(details);
      setOpenWhatsAppOnLoad(false);
    });
  };

  const renderAlertModal = () => {
    if (!alertModal.isOpen) return null;
    return (
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-fadeIn">
        <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border-4 border-christmas-gold text-center">
          <div className="text-4xl mb-3">🔔</div>
          <h3 className="text-xl font-bold text-christmas-green font-serif mb-2">
            {alertModal.title || 'Atención'}
          </h3>
          <p className="text-gray-600 mb-6 text-sm whitespace-pre-line">
            {alertModal.message}
          </p>
          <Button
            variant="primary"
            fullWidth
            onClick={() => setAlertModal({ isOpen: false, title: '', message: '' })}
          >
            Aceptar
          </Button>
        </div>
      </div>
    );
  };

  const renderConfirmModal = () => {
    if (!confirmModal.isOpen) return null;
    return (
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-fadeIn">
        <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border-4 border-christmas-gold text-center">
          <div className="text-4xl mb-3">🎄</div>
          <h3 className="text-xl font-bold text-christmas-green font-serif mb-2">
            {confirmModal.title}
          </h3>
          <p className="text-gray-600 mb-6 text-sm whitespace-pre-line">
            {confirmModal.message}
          </p>
          <div className="flex gap-3 justify-center">
            <Button
              variant="danger"
              onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
              className="flex-1"
            >
              Cancelar
            </Button>
            <Button
              variant="success"
              onClick={() => {
                const action = confirmModal.onConfirm;
                setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                action();
              }}
              className="flex-1"
            >
              Confirmar
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const renderHeader = () => (
    <header className="text-center py-3 sm:py-4 relative z-10">
      <h1 className="text-2xl sm:text-4xl md:text-5xl font-serif font-bold text-christmas-cream drop-shadow-lg mb-0.5">
        Santa Secreto <span className="text-christmas-gold">AI</span>
      </h1>
      <p className="text-christmas-cream text-xs sm:text-sm md:text-base font-light opacity-90">
        Intercambio de regalos mágico potenciado por IA
      </p>
    </header>
  );

  return (
    <ErrorBoundary>
      <AuthGate
        user={user}
        authReady={authReady}
        isAuthorized={isAuthorized}
        checkingAuth={checkingAuth}
        authError={authError}
        hasAppAccess={hasAppAccess}
        onAppAccessGranted={handleGrantAppAccess}
        onAppAccessRevoked={handleRevokeAppAccess}
      >
        <div className="min-h-screen flex flex-col pb-12 px-2 sm:px-4 lg:px-6 bg-gradient-to-b from-christmas-green to-[#0f3d22] overflow-x-hidden">
          {renderAlertModal()}
          {renderConfirmModal()}

          {toastMsg && (
            <div className="fixed bottom-12 right-4 z-50 bg-christmas-green text-white px-4 py-3 rounded-2xl shadow-2xl border-2 border-christmas-gold text-xs md:text-sm font-bold animate-fadeIn">
              ✅ {toastMsg}
            </div>
          )}

          {renderHeader()}

          <Navbar
            activeSection={activeSection}
            onNavigate={(sec) => navigateWithUnsavedCheck(sec)}
            privacyMode={privacyMode}
            onTogglePrivacy={() => setPrivacyMode((p) => !p)}
            hasUnsavedChanges={hasUnsavedChanges}
            isSaving={isSaving}
            userEmail={user?.email || ''}
            onSignOut={() => {
              handleRevokeAppAccess();
              void signOut(auth);
            }}
          />

          <main className="w-full flex-1">
            {activeSection === 'inicio' && (
              <DashboardView
                directoryParticipants={directoryParticipants}
                exchanges={exchanges}
                currentExchange={currentExchangeSummary}
                onNavigate={(sec) => navigateWithUnsavedCheck(sec)}
                onStartNewExchange={handleStartNewExchange}
                onOpenExchange={handleOpenExchangeById}
              />
            )}

            {activeSection === 'nuevo' && (
              <ExchangeBuilderView
                directoryParticipants={directoryParticipants}
                groups={participantGroups}
                allExchanges={exchanges}
                settings={settings}
                loadedExchange={loadedExchange}
                initialOpenWhatsApp={openWhatsAppOnLoad}
                privacyMode={privacyMode}
                onDirtyChange={setHasUnsavedChanges}
                onSavingChange={setIsSaving}
                onCurrentExchangeChange={setCurrentExchangeSummary}
                onAlert={showAlert}
                onConfirm={showConfirm}
                onNotifySaved={notifySaved}
              />
            )}

            {activeSection === 'directorio' && (
              <DirectoryView
                participants={directoryParticipants}
                groups={participantGroups}
                defaultCountryCode={settings.defaultCountryCode}
                onAlert={showAlert}
                onConfirm={showConfirm}
                onNotifySaved={notifySaved}
              />
            )}

            {activeSection === 'historial' && (
              <HistoryView
                exchanges={exchanges}
                privacyMode={privacyMode}
                onOpenExchange={handleOpenExchangeDetails}
                onAlert={showAlert}
                onConfirm={showConfirm}
                onNotifySaved={notifySaved}
              />
            )}

            {activeSection === 'configuracion' && (
              <SettingsView
                settings={settings}
                userEmail={user?.email || ''}
                userUid={user?.uid || ''}
                directoryParticipants={directoryParticipants}
                exchanges={exchanges}
                onAlert={showAlert}
                onConfirm={showConfirm}
                onNotifySaved={notifySaved}
              />
            )}
          </main>

          <footer className="fixed bottom-0 left-0 w-full p-4 text-center text-christmas-cream/60 text-xs z-0 pointer-events-none">
            Hecho con ❤️ y ❄️ para Navidad
          </footer>
        </div>
      </AuthGate>
    </ErrorBoundary>
  );
}