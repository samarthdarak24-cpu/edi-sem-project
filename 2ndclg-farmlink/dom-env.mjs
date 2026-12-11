// Real-DOM test environment (jsdom + fake-indexeddb).
//
// The SSR harness can only see the first paint, so every screen that loads its
// data in an effect renders as "Loading..." and tells us nothing. This file
// boots a real DOM so components can mount, run their effects, resolve the
// fallback data layer and settle — then the test can assert on what is
// actually on screen.
import { JSDOM } from 'jsdom';
import { webcrypto } from 'node:crypto';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});

const { window } = dom;

// jsdom has no layout engine; charts and observers just need to not crash.
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
window.ResizeObserver = NoopObserver;
window.IntersectionObserver = NoopObserver;
window.matchMedia = () => ({
  matches: false, media: '', onchange: null,
  addListener() {}, removeListener() {},
  addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; },
});
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollIntoView = () => {};

// `toast` in the dashboard UI kit falls back to window.alert() when no
// <ToastProvider> is mounted, which is exactly the case when a screen is
// mounted standalone here. jsdom does not implement alert, so calling it threw
// and aborted the click handler *before* its own state cleanup ran — turning a
// working feature into a reported failure. Record the calls instead.
window.__alerts = [];
window.alert = (...args) => { window.__alerts.push(args.join(' ')); };
window.confirm = () => true;
window.prompt = () => null;

// Vite SSR-loads the app's modules, so their free-variable `alert` resolves
// against the Node global rather than the jsdom window. Define it on both.
setGlobalNow('alert', window.alert);
setGlobalNow('confirm', window.confirm);
setGlobalNow('prompt', window.prompt);

function setGlobalNow(key, value) {
  Object.defineProperty(globalThis, key, {
    value, writable: true, configurable: true, enumerable: true,
  });
}

// GSAP/plot libs ask for these during import.
window.getComputedStyle = window.getComputedStyle.bind(window);

// Some of these are getter-only on modern Node (navigator, crypto, location),
// so assign through defineProperty or the assignment throws.
function setGlobal(key, value) {
  Object.defineProperty(globalThis, key, {
    value, writable: true, configurable: true, enumerable: true,
  });
}

setGlobal('window', window);
setGlobal('document', window.document);
setGlobal('navigator', window.navigator);
setGlobal('location', window.location);
setGlobal('history', window.history);
setGlobal('localStorage', window.localStorage);
setGlobal('sessionStorage', window.sessionStorage);
setGlobal('getComputedStyle', window.getComputedStyle.bind(window));
setGlobal('requestAnimationFrame', window.requestAnimationFrame.bind(window));
setGlobal('cancelAnimationFrame', window.cancelAnimationFrame.bind(window));
setGlobal('matchMedia', window.matchMedia);
setGlobal('ResizeObserver', NoopObserver);
setGlobal('IntersectionObserver', NoopObserver);
setGlobal('Event', window.Event);
setGlobal('CustomEvent', window.CustomEvent);
setGlobal('MouseEvent', window.MouseEvent);
setGlobal('KeyboardEvent', window.KeyboardEvent);
setGlobal('Node', window.Node);
setGlobal('Element', window.Element);
setGlobal('HTMLElement', window.HTMLElement);
setGlobal('HTMLInputElement', window.HTMLInputElement);
setGlobal('HTMLCanvasElement', window.HTMLCanvasElement);
setGlobal('SVGElement', window.SVGElement);
setGlobal('DOMParser', window.DOMParser);
setGlobal('XMLHttpRequest', window.XMLHttpRequest);
setGlobal('crypto', globalThis.crypto ?? webcrypto);
setGlobal('self', window);
setGlobal('IS_REACT_ACT_ENVIRONMENT', true);

if (!globalThis.fetch) {
  // The app is expected to hit a backend; without one every request must flow
  // through http.ts's fallback dispatcher. Rejecting is what exercises it.
  globalThis.fetch = () => Promise.reject(new Error('no backend in test'));
}

await import('fake-indexeddb/auto');

// fake-indexeddb/auto installs onto whichever global object it finds first, and
// because we point `self` at the jsdom window it lands there — while Dexie
// resolves IndexedDB off `globalThis`. Mirror the shim both ways.
const IDB_KEYS = [
  'indexedDB', 'IDBCursor', 'IDBCursorWithValue', 'IDBDatabase', 'IDBFactory',
  'IDBIndex', 'IDBKeyRange', 'IDBObjectStore', 'IDBOpenDBRequest', 'IDBRequest',
  'IDBTransaction', 'IDBVersionChangeEvent',
];
for (const key of IDB_KEYS) {
  try {
    if (globalThis[key] && !window[key]) window[key] = globalThis[key];
    else if (!globalThis[key] && window[key]) setGlobal(key, window[key]);
  } catch { /* read-only accessor */ }
}

process.on('unhandledRejection', () => {});

export { dom, window };
