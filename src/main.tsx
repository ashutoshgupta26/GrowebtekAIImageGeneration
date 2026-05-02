/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Fix for "Cannot set property fetch of #<Window> which has only a getter"
// This occurs in some iframe/sandbox environments when libraries try to polyfill fetch.
if (typeof window !== 'undefined') {
  try {
    const originalFetch = window.fetch;
    Object.defineProperty(window, 'fetch', {
      value: originalFetch,
      writable: true,
      configurable: true
    });
  } catch (e) {
    // If it's not configurable, we at least tried to make it writable.
    // Some browsers/environments might still throw here.
    console.warn('Growebtek AI: Could not make window.fetch writable, ignoring.');
  }
}

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
