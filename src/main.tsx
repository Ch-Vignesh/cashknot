import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import { router } from './app/router';
import { AuthProvider } from './features/auth/AuthProvider';
import { ToastProvider } from './ui/ToastProvider';
// Listens for the browser's install event from the very first moment.
import './ui/installPrompt';
import './styles/tokens.css';
import './styles/base.css';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element in index.html');

createRoot(container).render(
  <StrictMode>
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthProvider>
  </StrictMode>,
);
