import { useEffect, useRef, useState } from 'react';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePwa() {
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [updating, setUpdating] = useState(false);
  const [reloadRequired, setReloadRequired] = useState(false);
  const accepted = useRef(false);
  useEffect(() => {
    const onInstall = (event: Event) => { event.preventDefault(); setInstall(event as InstallEvent); };
    const onInstalled = () => setInstall(null);
    window.addEventListener('beforeinstallprompt', onInstall);
    window.addEventListener('appinstalled', onInstalled);
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    let watching: ServiceWorker | null = null;
    let waitingWorkerSeen = false;
    const onState = () => {
      if (!disposed && registration?.waiting && navigator.serviceWorker.controller) {
        waitingWorkerSeen = true;
        setWaiting(registration.waiting);
      }
    };
    const onUpdate = () => {
      watching?.removeEventListener('statechange', onState);
      watching = registration?.installing ?? null;
      watching?.addEventListener('statechange', onState);
      onState();
    };
    const onController = () => {
      if (accepted.current) location.reload();
      else if (registration && waitingWorkerSeen) { setWaiting(null); setReloadRequired(true); }
    };
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onController);
      navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' }).then(result => {
        if (disposed) return;
        registration = result;
        registration.addEventListener('updatefound', onUpdate);
        onUpdate();
      }).catch(() => { /* Normal web experience remains available. */ });
    }
    return () => {
      disposed = true;
      window.removeEventListener('beforeinstallprompt', onInstall);
      window.removeEventListener('appinstalled', onInstalled);
      registration?.removeEventListener('updatefound', onUpdate);
      watching?.removeEventListener('statechange', onState);
      if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('controllerchange', onController);
    };
  }, []);
  return {
    canInstall: !!install,
    hasUpdate: !!waiting || reloadRequired,
    updating,
    install: async () => {
      if (!install) return;
      try { await install.prompt(); await install.userChoice; } catch { /* Browser controls installation availability. */ }
      finally { setInstall(null); }
    },
    update: () => {
      if (updating) return;
      if (reloadRequired) { location.reload(); return; }
      if (!waiting) return;
      accepted.current = true;
      setUpdating(true);
      if (waiting.state === 'redundant') { location.reload(); return; }
      waiting.postMessage({ type: 'SKIP_WAITING' });
    },
  };
}

