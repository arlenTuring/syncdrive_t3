import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { App } from './App';
import { fetchSessionState } from './api/client';
import { i18n } from './i18n';
import { LoginPage } from './pages/LoginPage';
import './styles/installer.css';

/** 還沒登入先顯示首頁；登入狀態在更新器服務端，重新整理不用再登入 */
function Root() {
  const [state, setState] = useState<'loading' | 'login' | 'in'>('loading');
  const [loggedIn, setLoggedIn] = useState(false);
  useEffect(() => {
    void fetchSessionState()
      .then((s) => {
        setLoggedIn(s.requireLogin);
        setState(s.unlocked ? 'in' : 'login');
      })
      .catch(() => setState('login'));
  }, []);
  if (state === 'loading') return null;
  if (state === 'login') {
    return (
      <LoginPage
        onLoggedIn={() => {
          setLoggedIn(true);
          setState('in');
        }}
      />
    );
  }
  return <App loggedIn={loggedIn} />;
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <Root />
      </I18nextProvider>
    </StrictMode>,
  );
}
