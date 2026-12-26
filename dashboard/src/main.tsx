import { reactErrors } from './lib/sentry'; // first: it must see the errors of everything below
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import { LangProvider } from './lib/i18n';
import { DialogProvider } from './components/dialog';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!, reactErrors).render(
  <StrictMode>
    <LangProvider>
      <BrowserRouter>
        <AuthProvider>
          <DialogProvider>
            <App />
          </DialogProvider>
        </AuthProvider>
      </BrowserRouter>
    </LangProvider>
  </StrictMode>,
);
