import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './styles/marketplace.css';
import './styles/seller-public.css';
import './styles/auth-experience.css';
import '@tabler/icons-webfont/dist/tabler-icons.min.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
