import { Panel } from '@/components/panel';
import { paintTheme } from '@/lib/theme';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './style.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element not found');
}

paintTheme();

createRoot(root).render(
  <StrictMode>
    <Panel />
  </StrictMode>
);
