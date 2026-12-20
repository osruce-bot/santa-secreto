import { WhatsAppLaunchMode } from '../types';
import { buildWhatsAppUrl } from './formatters';

export const WHATSAPP_WEB_WINDOW_NAME = 'santa_secreto_whatsapp_web';

let sharedWhatsAppWindow: Window | null = null;

export interface WhatsAppOpenResult {
  opened: boolean;
  reusedReference: boolean;
  blockedByBrowser: boolean;
  url: string;
}

/**
 * Opens WhatsApp Web once as a single persistent workspace tab (no ?phone= navigation).
 */
export function openWhatsAppWebWorkspace(): WhatsAppOpenResult {
  const url = 'https://web.whatsapp.com/';
  if (typeof window === 'undefined') {
    return { opened: false, reusedReference: false, blockedByBrowser: false, url };
  }

  if (sharedWhatsAppWindow) {
    try {
      if (!sharedWhatsAppWindow.closed) {
        sharedWhatsAppWindow.focus();
        return { opened: true, reusedReference: true, blockedByBrowser: false, url };
      }
    } catch {
      // Cross-origin COOP restriction; open a fresh workspace tab below
    }
  }

  try {
    const win = window.open(url, WHATSAPP_WEB_WINDOW_NAME);
    if (!win) {
      return { opened: false, reusedReference: false, blockedByBrowser: true, url };
    }
    try {
      if (win.closed) {
        return { opened: false, reusedReference: false, blockedByBrowser: true, url };
      }
    } catch {
      // ignore cross-origin check
    }
    sharedWhatsAppWindow = win;
    try {
      win.focus();
    } catch {
      // ignore focus restriction
    }
    return { opened: true, reusedReference: false, blockedByBrowser: false, url };
  } catch {
    return { opened: false, reusedReference: false, blockedByBrowser: true, url };
  }
}

/**
 * Launches a whatsapp:// custom protocol link without spawning an empty browser tab.
 */
function triggerDesktopProtocol(url: string): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const link = document.createElement('a');
    link.href = url;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens or reuses a WhatsApp conversation:
 * - desktop: triggers whatsapp:// inside the single WhatsApp Desktop window (0 browser tabs)
 * - web: opens https://web.whatsapp.com/send?... (tries named tab reuse when browser allows)
 * - web_single_tab: handled via single-tab clipboard workflow in WhatsAppSerialPanel
 * - mobile: opens https://wa.me/...
 */
export function openWhatsAppConversation(params: {
  phoneNumber: string;
  countryCode: string;
  message: string;
  mode?: WhatsAppLaunchMode;
  preferReuseExisting?: boolean;
}): WhatsAppOpenResult {
  const mode: WhatsAppLaunchMode = params.mode || 'web';
  const url = buildWhatsAppUrl(
    params.phoneNumber,
    params.countryCode,
    params.message,
    mode
  );

  if (typeof window === 'undefined') {
    return { opened: false, reusedReference: false, blockedByBrowser: false, url };
  }

  if (mode === 'desktop') {
    const triggered = triggerDesktopProtocol(url);
    return {
      opened: triggered,
      reusedReference: triggered,
      blockedByBrowser: !triggered,
      url,
    };
  }

  // Secondary mobile/universal wa.me mode
  if (mode === 'mobile') {
    try {
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        return { opened: false, reusedReference: false, blockedByBrowser: true, url };
      }
      try {
        win.focus();
      } catch {
        // ignore focus restriction
      }
      return { opened: true, reusedReference: false, blockedByBrowser: false, url };
    } catch {
      return { opened: false, reusedReference: false, blockedByBrowser: true, url };
    }
  }

  // Primary WhatsApp Web mode (Laptop):
  // 1) Try navigating the existing live WindowProxy reference first
  if (params.preferReuseExisting !== false && sharedWhatsAppWindow) {
    try {
      if (!sharedWhatsAppWindow.closed) {
        sharedWhatsAppWindow.location.href = url;
        sharedWhatsAppWindow.focus();
        return { opened: true, reusedReference: true, blockedByBrowser: false, url };
      }
    } catch {
      // Cross-origin or COOP policy restricted access; fall through to named window.open
    }
  }

  // 2) Open or target the persistent named tab (omit noopener/noreferrer so reuse works)
  try {
    const win = window.open(url, WHATSAPP_WEB_WINDOW_NAME);
    if (!win) {
      return { opened: false, reusedReference: false, blockedByBrowser: true, url };
    }
    try {
      if (win.closed) {
        return { opened: false, reusedReference: false, blockedByBrowser: true, url };
      }
    } catch {
      // ignore cross-origin read errors
    }
    sharedWhatsAppWindow = win;
    try {
      win.focus();
    } catch {
      // ignore browser focus restriction
    }
    return { opened: true, reusedReference: false, blockedByBrowser: false, url };
  } catch {
    return { opened: false, reusedReference: false, blockedByBrowser: true, url };
  }
}

export function hasActiveWhatsAppWebTab(): boolean {
  if (!sharedWhatsAppWindow) return false;
  try {
    return !sharedWhatsAppWindow.closed;
  } catch {
    return false;
  }
}
