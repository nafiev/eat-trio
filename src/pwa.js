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
const UPDATE_INTERVAL_MS = 5 * 60 * 1000;
const UPDATE_THROTTLE_MS = 2 * 60 * 1000;
let lastUpdateCheck = 0;
let updateCheck = null;
let applyingUpdate = false;
let updateFeedback = '';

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
  if (state.updateReady) return 'An update is ready. Keep or finish any open draft, then tap Update app. Close any other EatTrio windows first; your diary stays on this device.';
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
    updateBusy: applyingUpdate,
    updateFeedback,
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
  window.addEventListener('online', () => { notify(); void refreshOfflineState(); void checkForUpdate(); });
  window.addEventListener('offline', () => { notify(); void refreshOfflineState(); });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { void refreshOfflineState(); void checkForUpdate(); }
    });
  }
  if (typeof document !== 'undefined') {
    // No inference/network payloads: one ordinary browser SW update check.
    // The foreground/online/periodic triggers share a throttle and in-flight guard.
    window.addEventListener('pageshow', () => { void checkForUpdate(); });
    window.setInterval(() => { void checkForUpdate(); }, UPDATE_INTERVAL_MS);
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
        version: typeof data.version === 'string' ? data.version : null,
        applyLeaseVersion: data.applyLeaseVersion === 1 ? 1 : null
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
      lastUpdateCheck = Date.now();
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

/** Read-only browser SW update check; foreground/online/periodic events are throttled. */
export function checkForUpdate() {
  if (!registration || typeof registration.update !== 'function' || !browserAvailable() ||
      navigator.onLine === false || (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
      registration.installing || registration.waiting || applyingUpdate) return Promise.resolve(false);
  if (updateCheck) return updateCheck;
  const now = Date.now();
  if (now - lastUpdateCheck < UPDATE_THROTTLE_MS) return Promise.resolve(false);
  lastUpdateCheck = now;
  updateCheck = Promise.resolve().then(() => registration.update()).then(() => true, () => false)
    .finally(() => { updateCheck = null; notify(); });
  return updateCheck;
}

const updateMessages = {
  blocked: 'Keep or finish your open draft or recording, then update from Today. Your diary is safe.',
  'other-clients': 'Close other EatTrio tabs and app windows, then tap Update app again. No need to clear data.',
  'incomplete-cache': 'The new app files are not ready. Stay online and try again later.',
  offline: 'Connect to the internet to check the update.',
  unavailable: 'Update not ready. Keep your draft, close all EatTrio windows, then reopen the app.',
  expired: 'Update request expired. Try again. Your saved diary is safe.',
  activation: 'Update did not finish. Keep your draft, close all EatTrio windows, then reopen. Do not clear data.',
  reloading: 'Updating app… your saved diary stays here.'
};

function askActivation(worker, version) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    let finished = false;
    let timer;
    const done = result => {
      if (finished) return;
      finished = true; clearTimeout(timer); channel.port1.close(); resolve(result);
    };
    channel.port1.onmessage = e => {
      const x = e.data;
      if (x?.type !== 'EATTRIO_UPDATE_RESULT' || x.version !== version) return;
      done(x.accepted === true ? 'accepted' : Object.hasOwn(updateMessages, x.reason) ? x.reason : 'activation');
    };
    // The worker's activation authorization ends before the client can
    // unlock. The extra ACK time allows normal dispatch/activation latency.
    const expiresAt = Date.now() + 4000;
    timer = setTimeout(() => done('ack-timeout'), 6000);
    try { worker.postMessage({type:'EATTRIO_APPLY_UPDATE',version,expiresAt}, [channel.port2]); }
    catch { channel.port2.close(); done('activation'); }
  });
}

async function exactController(worker, version, timeoutMs=8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (navigator.serviceWorker.controller === worker) {
      const state = await queryShell(worker);
      return state.ready && state.version === version;
    }
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  return false;
}

/**
 * Explicit Update app button only. Caller must safely flush and freeze its
 * editor, then give an unlock callback. Waiting worker independently refuses
 * takeover if another scoped window exists. No unregister, storage deletion,
 * unconditional skipWaiting or automatic reload.
 */
export async function requestAppUpdate({beforeActivate, reload = () => window.location.reload()} = {}) {
  if (applyingUpdate) return {outcome:'busy',message:updateMessages.reloading};
  let release = null, reloading = false;
  const result = outcome => {
    if (outcome === 'reloading') reloading = true;
    updateFeedback = updateMessages[outcome] || updateMessages.activation;
    return {outcome,message:updateFeedback};
  };
  applyingUpdate = true; updateFeedback = ''; notify();
  try {
    if (!browserAvailable() || navigator.onLine === false) return result('offline');
    const worker = registration?.waiting;
    if (!worker || !navigator.serviceWorker.controller || typeof MessageChannel !== 'function') return result('unavailable');
    if (typeof beforeActivate !== 'function') return result('blocked');
    const lock = await beforeActivate();
    if (lock?.allowed !== true || typeof lock.release !== 'function') return result('blocked');
    release = lock.release;
    // Verify the exact waiting build after the editor has been frozen.
    if (registration.waiting !== worker) return result('unavailable');
    const target = await queryShell(worker);
    if (!target.ready || !/^[a-f0-9]{20}$/.test(target.version || '')) return result('incomplete-cache');
    // An older waiting worker cannot prove it honors a bounded lease. Use
    // the ordinary close/reopen update lifecycle instead of sending APPLY.
    if (target.applyLeaseVersion !== 1) return result('unavailable');
    const accepted = await askActivation(worker,target.version);
    if (accepted !== 'accepted' && accepted !== 'ack-timeout') return result(accepted);
    // ACK can be lost after a valid explicit request. Hold the editor lock
    // through bounded grace and reload only after the exact target controls
    // this page, with a verified version/cache; never on a different target.
    if (!await exactController(worker,target.version,accepted==='ack-timeout'?4000:8000)) return result('activation');
    const ok = result('reloading');
    try { reload(); } catch { reloading = false; return result('activation'); }
    return ok;
  } catch { return result('activation'); }
  finally {
    const unlock = () => { try { release?.(); } finally { applyingUpdate=false; notify(); } };
    if (reloading) {
      // A real browser normally unloads immediately. If navigation is
      // prevented, don't leave the app permanently locked.
      const t=setTimeout(()=>{updateFeedback='Update installed. Reopen EatTrio if the screen did not refresh.';unlock();},2500);t.unref?.();
    } else unlock();
  }
}

/** Render only actionable status and build identity. No form or diary mutation. */
export function syncUpdateUi(app, status, beforeActivate) {
  if (!app || !status || typeof document === 'undefined') return;
  const page=app.querySelector('.page,.capture-screen'); if (!page) return;
  page.querySelector('[data-pwa-update-banner]')?.remove();
  page.querySelector('[data-pwa-build]')?.remove();
  if (status.updateReady || status.updateBusy || status.updateFeedback) {
    const box=document.createElement('aside');box.className='pwa-update-banner';box.dataset.pwaUpdateBanner='';
    const message=document.createElement('p');message.setAttribute('role','status');
    message.textContent=status.updateFeedback || (status.updateBusy ? updateMessages.reloading : 'New app update available.');
    box.append(message);
    if (status.updateReady && !status.updateBusy) {
      const button=document.createElement('button');button.type='button';button.className='btn btn-primary';button.dataset.pwaUpdate='';
      button.textContent='Update app';
      button.addEventListener('click',()=>{void requestAppUpdate({beforeActivate});});
      box.append(button);
    }
    const header=page.querySelector(':scope > .masthead,:scope > .row');
    if (header && header.parentElement===page) header.after(box);else page.prepend(box);
  }
  if (page.matches('.page-settings,.page-install')) {
    const version=document.createElement('small');version.className='pwa-build';version.dataset.pwaBuild='';
    version.textContent='App shell: '+(/^[a-f0-9]{20}$/.test(status.cacheVersion||'')?status.cacheVersion:'not verified yet');
    const nav=page.querySelector(':scope > .bottom-nav');if(nav)nav.before(version);else page.append(version);
  }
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
