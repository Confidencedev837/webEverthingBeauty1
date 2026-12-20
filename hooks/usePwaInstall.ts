import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

export type PwaPlatform =
  | 'ios-safari'
  | 'ios-other'
  | 'android-chrome'
  | 'desktop-chromium'
  | 'other';

const DISMISS_STORAGE_KEY = 'eb_pwa_install_dismissed_at';
export const PWA_DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000; // 3 days
export const OPEN_INSTALL_GUIDE_EVENT = 'eb:open-install-app';

// Module-level capture so we never miss an early `beforeinstallprompt` fired before React mounts
let capturedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptSubscribers = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

function notifyPromptSubscribers(ev: BeforeInstallPromptEvent | null) {
  capturedDeferredPrompt = ev;
  promptSubscribers.forEach((fn) => fn(ev));
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    notifyPromptSubscribers(e as BeforeInstallPromptEvent);
  });

  window.addEventListener('appinstalled', () => {
    notifyPromptSubscribers(null);
  });
}

export function openInstallAppSheet(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_INSTALL_GUIDE_EVENT));
}

export function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

export function detectPwaPlatform(): PwaPlatform {
  if (typeof window === 'undefined') return 'other';
  const ua = window.navigator.userAgent || '';
  const platform = window.navigator.platform || '';
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;

  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);

  if (isIos) {
    const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !isOtherIosBrowser;
    return isSafari ? 'ios-safari' : 'ios-other';
  }

  const isAndroid = /Android/i.test(ua);
  if (isAndroid) {
    return 'android-chrome';
  }

  if (/Chrome|Edg|Brave|SamsungBrowser|OPR/i.test(ua)) {
    return 'desktop-chromium';
  }

  return 'other';
}

export function isDismissCooldownActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    return Date.now() - ts < PWA_DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function recordInstallDismissal(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore restricted storage mode
  }
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => capturedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectIsStandalone());
  const [platform] = useState<PwaPlatform>(() => detectPwaPlatform());
  const [inCooldown, setInCooldown] = useState<boolean>(() => isDismissCooldownActive());

  useEffect(() => {
    const onPrompt = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
    };
    promptSubscribers.add(onPrompt);

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('appinstalled', onAppInstalled);

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsInstalled(true);
    };
    mq?.addEventListener?.('change', onDisplayModeChange);

    return () => {
      promptSubscribers.delete(onPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      mq?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const dismissForCooldown = useCallback(() => {
    recordInstallDismissal();
    setInCooldown(true);
  }, []);

  const triggerNativeInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredPrompt || capturedDeferredPrompt;
    if (!promptEvent) return 'unavailable';

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      notifyPromptSubscribers(null);
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        return 'accepted';
      }
      recordInstallDismissal();
      setInCooldown(true);
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  return {
    isInstalled,
    platform,
    canPromptNatively: Boolean(deferredPrompt),
    inCooldown,
    dismissForCooldown,
    triggerNativeInstall,
  };
}
