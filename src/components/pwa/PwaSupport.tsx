'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'vasantham_install_dismissed_at';
const DISMISS_DAYS = 14;

/**
 * Registers the service worker (production only, so it never caches dev builds)
 * and offers an "Install app" banner on phones when the browser allows it.
 */
export default function PwaSupport() {
  const pathname = usePathname() || '/';
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      // Remove a worker left over from a production run on localhost
      navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister()));
      return;
    }
    const register = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }, []);

  useEffect(() => {
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Keep the banner out of the way where people are paying or working in admin
  if (!installEvent || pathname.startsWith('/admin') || pathname.startsWith('/checkout')) return null;

  const install = async () => {
    await installEvent.prompt();
    await installEvent.userChoice.catch(() => null);
    setInstallEvent(null);
  };

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setInstallEvent(null);
  };

  return (
    <div
      role="dialog"
      aria-label="Install the Vasantham Online app"
      className="md:hidden fixed inset-x-3 bottom-[calc(64px+env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-2xl bg-neutral-950 text-white p-3 shadow-2xl border border-gold-500/30 animate-fade-in"
    >
      <img src="/icons/icon-192.png" alt="" className="w-10 h-10 rounded-xl flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold leading-tight">Get the Vasantham app</p>
        <p className="text-xs text-neutral-400 leading-tight">Faster shopping, works offline</p>
      </div>
      <button
        type="button"
        onClick={install}
        className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-gold-500 text-neutral-950 text-xs font-bold"
      >
        <Download className="w-4 h-4" /> Install
      </button>
      <button type="button" onClick={dismiss} aria-label="Not now" className="p-2 -mr-1 text-neutral-400">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
