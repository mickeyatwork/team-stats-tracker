import { useState, useEffect } from 'react';

const DISMISS_KEY = 'pwa_install_banner_dismissed';

let deferredPrompt = null;
let installedState = false;
let initialized = false;
const listeners = new Set();

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

function detectIos() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIosDevice = /iPad|iPhone|iPod/.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isIosDevice || isIpadOs;
}

function notify() {
  listeners.forEach((fn) => fn());
}

export function initPwaInstallListener() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installedState = detectStandalone();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedState = true;
    notify();
  });

  const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener('change', (e) => {
      if (e.matches) {
        installedState = true;
        deferredPrompt = null;
        notify();
      }
    });
  }
}

export function registerPwaServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    const baseUrl = import.meta.env.BASE_URL || '/';
    const swUrl = `${baseUrl}sw.js`;
    navigator.serviceWorker.register(swUrl, { scope: baseUrl }).catch(() => {
      // Service worker registration may fail in unsupported contexts (e.g. insecure HTTP)
    });
  });
}

export async function triggerPwaInstall() {
  if (!deferredPrompt) return { outcome: 'unavailable' };
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notify();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome === 'accepted') {
      installedState = true;
      notify();
    }
    return choice || { outcome: 'dismissed' };
  } catch {
    return { outcome: 'dismissed' };
  }
}

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [isBannerDismissed, setIsBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    initPwaInstallListener();
    const onChange = () => setTick((t) => t + 1);
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  }, []);

  const dismissBanner = () => {
    setIsBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      // ignore storage errors
    }
  };

  const isInstalled = installedState || detectStandalone();
  const isIos = detectIos();
  const canPromptInstall = Boolean(deferredPrompt) && !isInstalled;

  return {
    canPromptInstall,
    isInstalled,
    isIos,
    triggerInstall: triggerPwaInstall,
    isBannerDismissed,
    dismissBanner
  };
}
