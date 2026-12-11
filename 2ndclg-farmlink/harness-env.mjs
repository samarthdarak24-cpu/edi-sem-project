// Shared SSR harness environment: fake IndexedDB, a DOM stub good enough for
// GSAP, and browser globals. Imported by ssr-smoke.mjs and seed-verify.mjs so
// both boot the app the same way.
// Render-level smoke test for the FPO + Buyer dashboards and every screen they
// route to. Boots the real store (Dexie -> fake-indexeddb), seeds it, then
// server-renders each component the way the router does, so a crash or an empty
// render shows up here instead of in the browser.
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

await import('fake-indexeddb/auto');

globalThis.IntersectionObserver = class { observe(){} unobserve(){} disconnect(){} };
globalThis.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
globalThis.matchMedia = () => ({ matches:false, media:'', onchange:null, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}, dispatchEvent(){return false;} });
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

// Minimal DOM. GSAP's CSSPlugin touches document at import time, so the element
// factory has to exist before any module is loaded.
function makeEl(tag = 'div') {
  const el = {
    tagName: String(tag).toUpperCase(),
    nodeType: 1,
    style: {},
    dataset: {},
    classList: { add(){}, remove(){}, toggle(){}, contains(){ return false; } },
    children: [], childNodes: [],
    attributes: {},
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] ?? null; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { return c; },
    insertBefore(c) { this.children.push(c); return c; },
    addEventListener(){}, removeEventListener(){},
    getBoundingClientRect(){ return { x:0, y:0, width:0, height:0, top:0, left:0, right:0, bottom:0 }; },
    querySelector(){ return null; },
    querySelectorAll(){ return []; },
    getElementsByTagName(){ return []; },
    contains(){ return false; },
    cloneNode(){ return makeEl(this.tagName); },
  };
  Object.defineProperty(el, 'ownerDocument', { get() { return doc; } });
  return el;
}

const doc = {
  nodeType: 9,
  documentElement: makeEl('html'),
  head: makeEl('head'),
  body: makeEl('body'),
  createElement: (t) => makeEl(t),
  createElementNS: (_ns, t) => makeEl(t),
  createTextNode: (t) => ({ nodeType: 3, textContent: t }),
  createDocumentFragment: () => makeEl('fragment'),
  getElementById: () => null,
  getElementsByTagName: () => [],
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener(){}, removeEventListener(){},
  readyState: 'complete',
  visibilityState: 'visible',
};
doc.documentElement.appendChild(doc.head);
doc.documentElement.appendChild(doc.body);

const loc = { pathname:'/buyer/dashboard', search:'', hash:'', state:null, href:'http://localhost/buyer/dashboard', origin:'http://localhost', protocol:'http:', host:'localhost' };
globalThis.window = {
  history:{ pushState(){}, replaceState(){}, go(){}, back(){}, forward(){}, location: loc, length:1, scrollRestoration:'auto', state:null },
  location: loc, addEventListener(){}, removeEventListener(){}, scrollTo(){}, scrollBy(){},
  matchMedia: globalThis.matchMedia,
  document: doc,
  navigator:{ userAgent:'node' },
  localStorage:{ getItem(){return null;}, setItem(){}, removeItem(){}, clear(){}, key(){return null;}, length:0 },
  sessionStorage:{ getItem(){return null;}, setItem(){}, removeItem(){}, clear(){}, key(){return null;}, length:0 },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1,
  setTimeout, clearTimeout, setInterval, clearInterval,
  performance: globalThis.performance,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
};
globalThis.window.window = globalThis.window;
globalThis.window.self = globalThis.window;
globalThis.history = globalThis.window.history;
globalThis.location = loc;
globalThis.document = doc;
globalThis.localStorage = globalThis.window.localStorage;
globalThis.sessionStorage = globalThis.window.sessionStorage;
globalThis.getComputedStyle = globalThis.window.getComputedStyle;

process.on('unhandledRejection', () => {});
