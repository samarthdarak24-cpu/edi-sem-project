import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

globalThis.IntersectionObserver = class { observe(){} unobserve(){} disconnect(){} };
globalThis.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
globalThis.matchMedia = () => ({ matches:false, media:'', onchange:null, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}, dispatchEvent(){return false;} });
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { HomePage } = await vite.ssrLoadModule('/src/pages/HomePage.tsx');
  const { AppProvider } = await vite.ssrLoadModule('/src/context/AppContext.tsx');
  const html = renderToString(
    React.createElement(AppProvider, null,
      React.createElement(MemoryRouter, null, React.createElement(HomePage))
    )
  ); 
  console.log('HOME_OK len=', html.length);
} catch (e) {
  console.error('HOME_ERROR:\n', e && e.stack ? e.stack : e);
} finally {
  await vite.close();
}
