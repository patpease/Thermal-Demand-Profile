import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiPage } from './ui/ApiPage';
import './ui/styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('No #root element — developers.html is wrong.');

createRoot(root).render(
  <StrictMode>
    <ApiPage />
  </StrictMode>,
);
