import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import Options from './Options';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

createRoot(rootElement).render(
  <StrictMode>
    <Options />
  </StrictMode>,
);
