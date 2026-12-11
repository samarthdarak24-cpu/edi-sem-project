import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';

globalThis.IntersectionObserver = class { observe(){} unobserve(){} disconnect(){} };
globalThis.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
globalThis.matchMedia = () => ({ matches:false, media:'', onchange:null, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}, dispatchEvent(){return false;} });
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

const loc = { pathname:'/', search:'', hash:'', state:null };
globalThis.window = {
  history:{ pushState(){}, replaceState(){}, go(){}, back(){}, forward(){}, location: loc, length:1, scrollRestoration:'auto' },
  location: loc, addEventListener(){}, removeEventListener(){}, scrollTo(){},
  matchMedia: globalThis.matchMedia, document:{ documentElement:{ style:{} }, body:{}, getElementById(){return null;} },
  navigator:{ userAgent:'node' },
};
globalThis.history = globalThis.window.history;
globalThis.location = loc;
globalThis.document = globalThis.window.document;

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const mod = await vite.ssrLoadModule('/src/App.tsx');
  const App = mod.App || mod.default;
  const html = renderToString(React.createElement(App));
  console.log('APP_OK len=', html.length);
} catch (e) {
  console.error('APP_ERROR:\n', e && e.stack ? e.stack : e);
} finally {
  await vite.close();
}
