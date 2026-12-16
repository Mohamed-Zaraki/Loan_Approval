import type { ClientSession } from '../auth';
import { initials } from '../utils/format';
import { LogOut, User } from './Icons';
import { Brand } from './Brand';

interface ClientHeaderProps {
  client: ClientSession | null;
  onHome: () => void;
  onSignOut: () => void;
}

export function ClientHeader({ client, onHome, onSignOut }: ClientHeaderProps) {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand onClick={onHome} label="LoanFlow client portal" />
        <div className="header-meta">
          {client ? (
            <>
              <span className="header-divider" aria-hidden="true" />
              <div className="header-user">
                <span className="avatar avatar-sm tone-1">{initials(client.name)}</span>
                <div className="header-user-text">
                  <span className="header-user-name">{client.name}</span>
                  <span className="header-user-role">Applicant</span>
                </div>
                <button
                  type="button"
                  className="signout-btn"
                  onClick={onSignOut}
                  title="Sign out"
                >
                  <LogOut size={15} />
                  <span>Sign out</span>
                </button>
              </div>
            </>
          ) : (
            <span className="portal-tag">
              <User size={13} /> Client portal
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
