import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';

if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
