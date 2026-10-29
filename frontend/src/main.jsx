import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { ToastProvider } from './components/Toast';
import App from './App';
import './index.css';

// Forward browser diagnostics only during development. Normal builds keep
// console output local instead of adding requests to the startup queue.
if (import.meta.env.DEV) {
const originalWarn = console.warn;
const originalError = console.error;
const originalLog = console.log;

const sendLogToServer = (type, args) => {
  const message = args.map(arg => {
    try {
      return typeof arg === 'object' ? JSON.stringify(arg) : String(arg);
    } catch (e) {
      return String(arg);
    }
  }).join(' ');
  
  let stack = undefined;
  if (message.includes('[AppContext Debug]') || message.includes('trace') || type === 'ERROR') {
    stack = new Error().stack;
  }
  
  const apiBase = import.meta.env.VITE_API_URL || '/api';
  fetch(`${apiBase}/logs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, message, stack })
  }).catch(() => {});
};

console.warn = (...args) => {
  originalWarn(...args);
  sendLogToServer('WARN', args);
};

console.error = (...args) => {
  originalError(...args);
  sendLogToServer('ERROR', args);
};

console.log = (...args) => {
  originalLog(...args);
  sendLogToServer('LOG', args);
};
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppProvider>
      <ToastProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ToastProvider>
    </AppProvider>
  </React.StrictMode>
);
