import { useEffect, useState } from 'react';
import type { ClientSession, ManagerSession } from './auth';
import {
  getClientSession,
  getManagerSession,
  signOutClient,
  signOutManager,
} from './auth';
import { PublicHeader } from './components/PublicHeader';
import { ClientHeader } from './components/ClientHeader';
import { ManagerHeader } from './components/ManagerHeader';
import { ExpertRoute } from './components/ExpertRoute';
import { RoleSelectionPage } from './components/RoleSelectionPage';
import { LandingPage } from './pages/LandingPage';
import { ClientLoginPage } from './pages/ClientLoginPage';
import { ClientPage } from './pages/ClientPage';
import { AdminPage } from './pages/AdminPage';
import { ManagerLoginPage } from './pages/ManagerLoginPage';

export type View = 'landing' | 'client' | 'manager' | 'expert' | 'roles';

const PATHS: Record<View, string> = {
  landing: '/',
  client: '/client',
  manager: '/manager',
  expert: '/expert',
  roles: '/roles',
};

const TITLES: Record<View, string> = {
  landing: 'LoanFlow — Loan approval platform',
  client: 'Apply for a loan · LoanFlow',
  manager: 'Manager console · LoanFlow',
  expert: 'Expert workspace · LoanFlow',
  roles: 'Choose your role · LoanFlow',
};

function viewFromPath(): View {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/client') return 'client';
  if (path === '/manager' || path === '/admin') return 'manager';
  if (path === '/expert' || path.startsWith('/expert/')) return 'expert';
  if (path === '/roles') return 'roles';
  return 'landing';
}

export default function App() {
  const [view, setView] = useState<View>(viewFromPath);
  const [client, setClient] = useState<ClientSession | null>(null);
  const [clientLoading, setClientLoading] = useState(true);
  const [manager, setManager] = useState<ManagerSession | null>(null);
  const [managerLoading, setManagerLoading] = useState(true);

  useEffect(() => {
    document.title = TITLES[view];
  }, [view]);

  useEffect(() => {
    // Keep old hash links working and redirect /admin to /manager.
    const legacyHash = window.location.hash.replace('#', '');
    if (legacyHash === 'client' || legacyHash === 'admin') {
      const next: View = legacyHash === 'client' ? 'client' : 'manager';
      window.history.replaceState(null, '', PATHS[next]);
      setView(next);
    } else if (window.location.pathname.replace(/\/+$/, '') === '/admin') {
      window.history.replaceState(null, '', PATHS.manager);
      setView('manager');
    }

    const onPopState = () => setView(viewFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    void getManagerSession().then((session) => {
      if (!active) return;
      setManager(session);
      setManagerLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getClientSession().then((session) => {
      if (!active) return;
      setClient(session);
      setClientLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  function navigate(next: View, path: string = PATHS[next]) {
    setView(next);
    if (`${window.location.pathname}${window.location.search}` !== path) {
      window.history.pushState(null, '', path);
    }
    window.scrollTo({ top: 0 });
  }

  function handleSignIn(session: ManagerSession) {
    setManager(session);
    navigate('manager');
  }

  function handleClientSignIn(session: ClientSession) {
    setClient(session);
    navigate('client');
  }

  async function handleClientSignOut() {
    try {
      await signOutClient();
    } catch {
      // Clear the local view even if storage is unavailable.
    } finally {
      setClient(null);
      navigate('client');
    }
  }

  async function handleSignOut() {
    try {
      await signOutManager();
    } catch {
      // Clear the local view even if the API is temporarily unavailable.
    } finally {
      setManager(null);
      navigate('manager');
    }
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <div id="main-content" tabIndex={-1}>
        {view === 'landing' && (
          <>
            <PublicHeader onHome={() => navigate('landing')} />
            <LandingPage onNavigate={navigate} />
          </>
        )}

        {view === 'client' && (
          <>
            <ClientHeader
              client={client}
              onHome={() => navigate('client')}
              onSignOut={() => {
                void handleClientSignOut();
              }}
            />
            {clientLoading ? (
              <main className="page">
                <div className="container loading-panel">
                  <span className="spinner" /> Checking applicant session…
                </div>
              </main>
            ) : client ? (
              <ClientPage />
            ) : (
              <ClientLoginPage onSignIn={handleClientSignIn} />
            )}
          </>
        )}

        {view === 'roles' && (
          <>
            <PublicHeader onHome={() => navigate('landing')} />
            <RoleSelectionPage onNavigate={navigate} />
          </>
        )}

        {view === 'expert' && <ExpertRoute />}

        {view === 'manager' && (
          <>
            <ManagerHeader
              manager={manager}
              onHome={() => navigate('manager')}
              onSignOut={handleSignOut}
            />
            {managerLoading ? (
              <main className="page">
                <div className="container loading-panel">
                  <span className="spinner" /> Checking manager session…
                </div>
              </main>
            ) : manager ? (
              <AdminPage />
            ) : (
              <ManagerLoginPage onSignIn={handleSignIn} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
