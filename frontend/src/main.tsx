import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';   // <-- important: now using your real App
import './style.css';

// Frontend entry point: mounts <App /> into #root, with the router (BrowserRouter) and React StrictMode around it.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
