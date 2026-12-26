/**
 * Browser installation and offline status. No diary or draft bytes ever enter
 * this module or its service worker. Only the static app shell is cached.
 */

const INSTALL_HELP = 'On Android or desktop, use the browser’s Install app/Add to home screen option when offered. On iPhone or iPad, open EatTrio in Safari and use Share → Add to Home Screen. If your browser does not offer installation, use the website normally.';
const STATUS_EVENT = 'eattrio:pwa-status';

let installedEvent = false;
let deferredPrompt = null;
let prompting = false;
let registration = null;
let started = null;
let registrationError = false;
let hooksRegistered = false;
let offlineReady = false;
let storagePersistent = null;
let cacheVersion = null;
let cacheProbe = 0;
const observedWorkers = new WeakSet();

function browserAvailable() {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined';
}

function secureWorkerAvailable() {
  return browserAvailable() && window.isSecureContext === true && !!navigator.serviceWorker;
}

function inStandalone() {
  if (!browserAvailable()) return false;
  try {
    return navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)')?.matches === true;
  } catch { return false; }
}

function stage() {
  if (!secureWorkerAvailable()) return browserAvailable() && !window.isSecureContext ? 'insecure' : 'unsupported';
  if (registrationError) return 'error';
  if (registration?.waiting && registration?.active) return 'update-waiting';
  if (registration?.installing) return 'installing';
  if (registration?.active) return 'active';
  return started ? 'registering' : 'not-registered';
}

function statusMessage(state) {
  if (state.updateReady) return 'An update is ready. Finish or save any open draft, then close all EatTrio tabs and open the app again. Your local diary is not cleared by shell updates.';
  if (state.registrationState === 'error') return 'Offline setup could not finish. The diary can still be used while this page is open. Reopen EatTrio while online and try again.';
  if (state.registrationState === 'insecure') return 'Offline setup requires a secure HTTPS connection (or a local development address).';
  if (!state.supported) return 'This browser may not support offline installation. Use the website and keep a backup of your local data.';
  if (state.offlineReady) return state.online
    ? 'Offline app shell is ready. Reopen EatTrio without a network connection for the local diary. Browser storage may still be cleared; keep a backup.'
    : 'Offline app shell is ready. Manual diary and local data remain available; online features require a network.';
  if (!state.online) return 'Offline app shell is not confirmed. Connect and open EatTrio once before relying on an offline restart.';
  return 'Preparing the offline app shell. Keep EatTrio open and connected until this check is complete.';
}

/** A snapshot; listen to eattrio:pwa-status for changes. */
export function installStatus() {
  const supported = secureWorkerAvailable();
  const installed = installedEvent || inStandalone();
  const state = {
    supported,
    installed,
    promptAvailable: !installed && !prompting && !!deferredPrompt,
    offlineReady: supported && offlineReady,
    controlled: supported && !!navigator.serviceWorker.controller,
    updateReady: !!(registration?.active && registration?.waiting),
    registrationState: stage(),
    online: browserAvailable() ? navigator.onLine !== false : false,
    storagePersistent,
    cacheVersion,
    installationHelp: INSTALL_HELP
  };
  return { ...state, message: statusMessage(state) };
}

function notify() {
  if (!browserAvailable() || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: installStatus() }));
}

function attachBrowserEvents() {
  if (!browserAvailable() || hooksRegistered) return;
  hooksRegistered = true;
  window.addEventListener('beforeinstallprompt', event => {
    // Only claim the browser event when it exposes the actual install API.
    if (typeof event.prompt !== 'function') return;
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installedEvent = true;
    deferredPrompt = null;
    notify();
  });
  try {
    const media = window.matchMedia?.('(display-mode: standalone)');
    media?.addEventListener?.('change', notify);
  } catch { /* old browser */ }
  window.addEventListener('online', () => { notify(); void refreshOfflineState(); });
  window.addEventListener('offline', () => { notify(); void refreshOfflineState(); });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void refreshOfflineState();
    });
  }
  if (secureWorkerAvailable()) navigator.serviceWorker.addEventListener('controllerchange', () => {
    void refreshOfflineState();
    notify();
  });
}

function observeWorker(worker) {
  if (!worker || observedWorkers.has(worker)) return;
  observedWorkers.add(worker);
  worker.addEventListener?.('statechange', () => {
    if (worker.state === 'redundant' && !registration?.active && !registration?.installing) {
      registrationError = true;
    }
    observeWorker(registration?.installing);
    observeWorker(registration?.waiting);
    notify();
    void refreshOfflineState();
  });
}

async function refreshStorageState() {
  try {
    if (browserAvailable() && typeof navigator.storage?.persisted === 'function') {
      storagePersistent = !!await navigator.storage.persisted();
    }
  } catch { storagePersistent = null; }
  notify();
}

async function queryShell(worker) {
  if (!worker || typeof MessageChannel !== 'function') return { ready: false, version: null };
  return new Promise(resolve => {
    const channel = new MessageChannel();
    let finished = false;
    let timer;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      channel.port1.close();
      resolve(result);
    };
    channel.port1.onmessage = event => {
      const data = event.data;
      if (data?.type !== 'EATTRIO_CACHE_STATE') return;
      finish({
        ready: data.ready === true,
        version: typeof data.version === 'string' ? data.version : null
      });
    };
    timer = setTimeout(() => finish({ ready: false, version: null }), 3000);
    try {
      worker.postMessage({ type: 'EATTRIO_CHECK_CACHE' }, [channel.port2]);
    } catch {
      channel.port2.close();
      finish({ ready: false, version: null });
    }
  });
}

async function refreshOfflineState() {
  const probe = ++cacheProbe;
  const worker = registration?.active;
  if (!worker) {
    offlineReady = false;
    cacheVersion = null;
    notify();
    return;
  }
  const result = await queryShell(worker);
  if (probe !== cacheProbe || worker !== registration?.active) return;
  offlineReady = result.ready;
  cacheVersion = result.version;
  if (offlineReady) registrationError = false;
  notify();
}

/**
 * Call at app startup. The returned status is a snapshot; registration and
 * later activation/update state are reported through STATUS_EVENT.
 */
export function registerPWA() {
  attachBrowserEvents();
  if (started) return started;
  if (!secureWorkerAvailable()) {
    started = refreshStorageState().then(installStatus);
    return started;
  }
  started = (async () => {
    notify();
    try {
      const swURL = new URL('../sw.js', import.meta.url);
      const scope = new URL('../', import.meta.url).pathname;
      registration = await navigator.serviceWorker.register(swURL.href, { scope, updateViaCache: 'none' });
      registration.addEventListener('updatefound', () => {
        registrationError = false;
        observeWorker(registration.installing);
        notify();
      });
      observeWorker(registration.installing);
      observeWorker(registration.waiting);
      await Promise.all([refreshOfflineState(), refreshStorageState()]);
    } catch {
      registrationError = true;
      offlineReady = false;
      notify();
    }
    return installStatus();
  })();
  return started;
}

/** Must be invoked directly by a user gesture. Acceptance is not install proof. */
export async function requestInstall() {
  attachBrowserEvents();
  if (installedEvent || inStandalone()) {
    return { outcome: 'already-installed', message: 'EatTrio is already running as an app or the browser has reported installation.' };
  }
  if (prompting) {
    return { outcome: 'unavailable', message: 'The install dialog is already opening.' };
  }
  const event = deferredPrompt;
  if (!event) return { outcome: 'unavailable', message: INSTALL_HELP };
  deferredPrompt = null; // Browser prompt objects are one-shot.
  prompting = true;
  notify();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice?.outcome === 'accepted') {
      return { outcome: 'accepted', message: 'Your browser accepted the installation request. Open EatTrio from the home screen or app list to verify it.' };
    }
    return { outcome: 'dismissed', message: 'Installation was not completed. You can keep using EatTrio in the browser.' };
  } catch {
    return { outcome: 'error', message: 'The browser could not open its install dialog. ' + INSTALL_HELP };
  } finally {
    prompting = false;
    notify();
  }
}

/** Optional explicit Settings action; not a claim of permanent storage. */
export async function requestPersistentStorage() {
  if (!browserAvailable() || typeof navigator.storage?.persist !== 'function') return null;
  try {
    storagePersistent = !!await navigator.storage.persist();
  } catch { storagePersistent = null; }
  notify();
  return storagePersistent;
}

// Catch the one-shot browser prompt as soon as the module loads.
attachBrowserEvents();
