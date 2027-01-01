import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { Oops } from './components/Oops';
import { watchNewVersion } from './newVersion';
import { watchServerCalls } from './problems';

watchServerCalls();
watchNewVersion();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Oops>
      <App />
    </Oops>
  </StrictMode>,
);
