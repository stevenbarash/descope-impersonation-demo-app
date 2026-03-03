import React from 'react';
import ReactDOM from 'react-dom/client';
import { AuthProvider } from '@descope/react-sdk';
import App from './App.jsx';
import './index.css';

if (!import.meta.env.VITE_DESCOPE_PROJECT_ID) {
  throw new Error(
    'VITE_DESCOPE_PROJECT_ID is not set. Copy frontend/.env.example to frontend/.env and fill in your Descope project ID.'
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider projectId={import.meta.env.VITE_DESCOPE_PROJECT_ID}>
      <App />
    </AuthProvider>
  </React.StrictMode>,
);
