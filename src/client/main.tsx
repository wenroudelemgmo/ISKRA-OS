import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from '@client/App';
import '@client/styles/desktop.css';

const icon=document.createElement('link');
icon.rel='icon';
icon.href='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="4" fill="#141923"/><path d="M18 2 6 18h8l-1 12 13-18h-9z" fill="#f87171"/></svg>');
document.head.append(icon);
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
