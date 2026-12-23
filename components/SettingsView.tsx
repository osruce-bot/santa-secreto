import React, { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Save, Shield, Trash2, Upload, UserPlus } from 'lucide-react';
import {
  AppSettings,
  Currency,
  DirectoryParticipant,
  ExchangeRecord,
  UserProfile,
} from '../types';
import {
  DEFAULT_WHATSAPP_TEMPLATE,
  LIMA_TIMEZONE,
  buildWhatsAppMessage,
  getDefaultExchangeDate,
  getLimaCurrentYear,
} from '../utils/formatters';
import { BackupPayload, downloadBackupJson } from '../utils/exportUtils';
import {
  ROOT_ADMIN_EMAIL,
  deleteAuthorizedUser,
  exportFullBackupData,
  restoreFullBackupData,
  saveAuthorizedUser,
  saveSettings,
  subscribeAuthorizedUsers,
} from '../services/firestoreService';
import { Button } from './Button';

interface SettingsViewProps {
  settings: AppSettings;
  userEmail: string;
  userUid: string;
  directoryParticipants: DirectoryParticipant[];
  exchanges: ExchangeRecord[];
  onAlert: (message: string, title?: string) => void;
  onConfirm: (title: string, message: string, onConfirm: () => void) => void;
  onNotifySaved: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  userEmail,
  userUid,
  directoryParticipants,
  exchanges,
  onAlert,
  onConfirm,
  onNotifySaved,
}) => {
  const [defaultCountryCode, setDefaultCountryCode] = useState(
    settings.defaultCountryCode || '+51'
  );
  const [defaultCurrency, setDefaultCurrency] = useState<Currency>(
    settings.defaultCurrency || 'S/'
  );
  const [privacyModeDefault, setPrivacyModeDefault] = useState<boolean>(
    settings.privacyModeDefault
  );
  const [template, setTemplate] = useState<string>(
    settings.defaultMessageTemplate || DEFAULT_WHATSAPP_TEMPLATE
  );

  const [authorizedUsers, setAuthorizedUsers] = useState<UserProfile[]>([]);
  const [newUserUid, setNewUserUid] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [showSecurityAdvanced, setShowSecurityAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);

  const backupInputRef = useRef<HTMLInputElement>(null);
  const isRoot = userEmail.toLowerCase() === ROOT_ADMIN_EMAIL;

  useEffect(() => {
    setDefaultCountryCode(settings.defaultCountryCode || '+51');
    setDefaultCurrency(settings.defaultCurrency || 'S/');
    setPrivacyModeDefault(Boolean(settings.privacyModeDefault));
    setTemplate(settings.defaultMessageTemplate || DEFAULT_WHATSAPP_TEMPLATE);
  }, [settings]);

  useEffect(() => {
    if (!isRoot) return;
    const unsub = subscribeAuthorizedUsers(
      (list) => setAuthorizedUsers(list),
      (err) => console.error(err)
    );
    return () => unsub();
  }, [isRoot]);

  const samplePreview = buildWhatsAppMessage(template, {
    year: getLimaCurrentYear(),
    participantFirstName: 'Carlos',
    assignedFullName: 'María Fernández',
    exchangeDate: getDefaultExchangeDate(getLimaCurrentYear()),
    minimumBudget: 100,
    currency: defaultCurrency,
    participantPhone: '+51 987654321',
  });

  const handleSaveSettings = async () => {
    if (!template.trim()) {
      onAlert('La plantilla del mensaje no puede estar vacía.');
      return;
    }
    setBusy(true);
    try {
      await saveSettings({
        defaultCountryCode: defaultCountryCode.trim() || '+51',
        defaultCurrency,
        defaultMessageTemplate: template,
        privacyModeDefault,
        timezone: LIMA_TIMEZONE,
      });
      onNotifySaved('Configuración y plantilla guardadas en Firebase.');
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al guardar configuración.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreDefaultTemplate = () => {
    onConfirm(
      '¿Restaurar plantilla original?',
      'Se reemplazará el texto actual por la plantilla oficial de WhatsApp.',
      () => {
        setTemplate(DEFAULT_WHATSAPP_TEMPLATE);
      }
    );
  };

  const handleAddAuthorizedUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserUid.trim() || !newUserEmail.trim()) {
      onAlert('Ingresa el UID y el correo Google del usuario.');
      return;
    }
    setBusy(true);
    try {
      await saveAuthorizedUser({
        uid: newUserUid.trim(),
        email: newUserEmail.trim(),
        displayName: newUserName.trim() || newUserEmail.trim(),
        role: 'admin',
        active: true,
      });
      setNewUserUid('');
      setNewUserEmail('');
      setNewUserName('');
      onNotifySaved('Usuario administrador autorizado en Firebase.');
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al autorizar usuario.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setBusy(true);
    try {
      const payload = await exportFullBackupData(directoryParticipants, exchanges, settings);
      downloadBackupJson(payload);
      onNotifySaved('Respaldo JSON descargado correctamente.');
    } catch (err) {
      onAlert(err instanceof Error ? err.message : 'Error al generar el respaldo.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (
        !parsed ||
        !Array.isArray(parsed.participants) ||
        !Array.isArray(parsed.exchanges)
      ) {
        onAlert('El archivo de respaldo no tiene el formato válido.');
        return;
      }

      onConfirm(
        'Confirmar restauración de respaldo',
        `Se restaurarán ${parsed.participants.length} participantes y ${parsed.exchanges.length} intercambios en Firebase (los registros con el mismo ID se actualizarán sin borrar otros existentes). ¿Continuar?`,
        async () => {
          setBusy(true);
          try {
            const res = await restoreFullBackupData(parsed);
            onNotifySaved(
              `Respaldo restaurado: ${res.participantsRestored} participantes y ${res.exchangesRestored} intercambios.`
            );
          } catch (err) {
            onAlert(err instanceof Error ? err.message : 'Error al restaurar respaldo.');
          } finally {
            setBusy(false);
          }
        }
      );
    } catch {
      onAlert('No se pudo leer el archivo JSON de respaldo.');
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  return (
    <div className="w-full mx-auto space-y-6">
      {/* General Settings & Official WhatsApp Template */}
      <div className="bg-christmas-cream/95 backdrop-blur rounded-3xl p-6 md:p-8 shadow-2xl border-4 border-christmas-gold space-y-6">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="text-2xl font-bold text-christmas-green">Configuración</h2>
            <p className="text-xs text-gray-600">
              Preferencias predeterminadas, personalización de plantilla de WhatsApp y respaldos.
            </p>
          </div>
          <Button variant="success" disabled={busy} onClick={handleSaveSettings}>
            <Save className="w-4 h-4" />
            <span>{busy ? 'Guardando...' : 'Guardar en Firebase'}</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white p-4 rounded-2xl border border-gray-200">
          <div>
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Moneda predeterminada
            </label>
            <select
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value as Currency)}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
            >
              <option value="S/">Soles (S/)</option>
              <option value="US$">Dólares (US$)</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-gray-600 uppercase block mb-1">
              Código país predeterminado
            </label>
            <input
              type="text"
              value={defaultCountryCode}
              onChange={(e) => setDefaultCountryCode(e.target.value)}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 pt-5">
            <input
              type="checkbox"
              checked={privacyModeDefault}
              onChange={(e) => setPrivacyModeDefault(e.target.checked)}
              className="w-4 h-4 accent-christmas-green"
            />
            <span>Iniciar con Modo Privacidad activo</span>
          </label>
        </div>

        {/* WhatsApp Template Editor + Live Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-gray-200 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-christmas-green">
                Plantilla general del mensaje de WhatsApp
              </h3>
              <button
                type="button"
                onClick={handleRestoreDefaultTemplate}
                className="text-xs font-bold text-christmas-red hover:underline flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar original</span>
              </button>
            </div>
            <p className="text-[11px] text-gray-500">
              Variables disponibles:{' '}
              <code>[AÑO]</code>, <code>[NOMBRE DEL PARTICIPANTE]</code>,{' '}
              <code>[NOMBRE COMPLETO DE LA PERSONA ASIGNADA]</code>,{' '}
              <code>[FECHA DEL INTERCAMBIO]</code>, <code>[PRESUPUESTO]</code>,{' '}
              <code>[NÚMERO DE CELULAR]</code>.
            </p>
            <textarea
              rows={13}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              className="w-full border border-gray-300 rounded-xl p-3 text-xs font-mono focus:border-christmas-green focus:outline-none"
            />
            {!template.includes('[PRESUPUESTO]') && (
              <div className="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg p-2">
                Advertencia: La plantilla no contiene la variable <code>[PRESUPUESTO]</code>; si colocas un monto fijo, no cambiará automáticamente entre intercambios.
              </div>
            )}
          </div>

          <div className="bg-white p-4 rounded-2xl border border-gray-200 space-y-2">
            <h3 className="text-sm font-bold text-christmas-green">
              Vista previa de WhatsApp (ejemplo dinámico)
            </h3>
            <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-sm text-gray-800 whitespace-pre-line min-h-[260px]">
              {samplePreview}
            </div>
          </div>
        </div>
      </div>

      {/* Backup & Restore */}
      <div className="bg-christmas-cream/95 backdrop-blur rounded-3xl p-6 md:p-8 shadow-2xl border-4 border-christmas-gold space-y-4">
        <h3 className="text-xl font-bold text-christmas-green">
          Respaldo y recuperación de información
        </h3>
        <p className="text-xs text-gray-600">
          Descarga una copia completa en JSON de participantes, intercambios y configuraciones, o restaura un respaldo previo con confirmación expresa.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" disabled={busy} onClick={handleExportBackup}>
            <Download className="w-4 h-4" />
            <span>Generar respaldo completo (JSON)</span>
          </Button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleRestoreFile}
          />
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => backupInputRef.current?.click()}
          >
            <Upload className="w-4 h-4" />
            <span>Restaurar respaldo (JSON)</span>
          </Button>
        </div>
      </div>

      {/* Security & Authorized Users (Collapsible) */}
      <div className="bg-christmas-cream/95 backdrop-blur rounded-3xl p-5 md:p-6 shadow-2xl border-4 border-christmas-gold space-y-3">
        <button
          type="button"
          onClick={() => setShowSecurityAdvanced((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-christmas-green" />
            <h3 className="text-lg font-bold text-christmas-green">
              Seguridad y sesión ({userEmail})
            </h3>
          </div>
          <span className="text-xs font-bold text-christmas-red">
            {showSecurityAdvanced ? 'Ocultar ▲' : 'Ver detalles ▼'}
          </span>
        </button>

        {showSecurityAdvanced && (
          <div className="space-y-4 pt-2 border-t border-gray-200">
            <div className="bg-white p-3 rounded-xl border border-gray-200 text-xs text-gray-700">
              Sesión actual: <strong>{userEmail}</strong> | UID: <code>{userUid}</code>
            </div>

            {isRoot ? (
          <>
            <form
              onSubmit={handleAddAuthorizedUser}
              className="grid grid-cols-1 md:grid-cols-4 gap-2 bg-white p-4 rounded-2xl border border-gray-200"
            >
              <input
                type="text"
                value={newUserUid}
                onChange={(e) => setNewUserUid(e.target.value)}
                placeholder="UID de Firebase del usuario"
                className="border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="email"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="Correo de Google"
                className="border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Nombre (opcional)"
                className="border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
              <Button type="submit" variant="success" disabled={busy} className="text-xs px-3 py-2">
                <UserPlus className="w-4 h-4" />
                <span>Autorizar admin</span>
              </Button>
            </form>

            <div className="space-y-2">
              {authorizedUsers.map((u) => (
                <div
                  key={u.uid}
                  className="bg-white p-3 rounded-xl border border-gray-200 flex flex-wrap justify-between items-center gap-2 text-xs"
                >
                  <div>
                    <strong>{u.displayName || u.email}</strong> ({u.email}) —{' '}
                    <span className={u.active ? 'text-green-700 font-bold' : 'text-gray-500'}>
                      {u.active ? 'Activo' : 'Inactivo'}
                    </span>
                    <div className="text-[11px] text-gray-400">UID: {u.uid}</div>
                  </div>
                  {u.email.toLowerCase() !== ROOT_ADMIN_EMAIL && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          saveAuthorizedUser({
                            uid: u.uid,
                            email: u.email,
                            displayName: u.displayName,
                            role: u.active ? 'blocked' : 'admin',
                            active: !u.active,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 font-bold"
                      >
                        {u.active ? 'Revocar' : 'Activar'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onConfirm(
                            '¿Eliminar usuario?',
                            `Se quitará el acceso de ${u.email}.`,
                            () => deleteAuthorizedUser(u.uid)
                          )
                        }
                        className="p-1.5 rounded-lg text-christmas-red hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-xs text-gray-600">
            Acceso activo con credenciales de administrador.
          </p>
        )}
          </div>
        )}
      </div>
    </div>
  );
};
