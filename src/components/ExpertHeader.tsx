import type { ExpertSession } from '../auth';
import { EXPERT_TRACKS } from '../expertTracks';
import { avatarTone, initials } from '../utils/format';
import { Brand } from './Brand';
import { LogOut, Sparkles } from './Icons';

interface ExpertHeaderProps {
  session: ExpertSession;
  onHome: () => void;
  onSignOut: () => void;
}

export function ExpertHeader({ session, onHome, onSignOut }: ExpertHeaderProps) {
  const { model, track } = session;

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand onClick={onHome} label={`LoanFlow ${EXPERT_TRACKS[track].role} workspace`} />
        <div className="header-meta">
          <span className="model-chip" title="Model under review">
            <Sparkles size={13} />
            <span className="model-chip-name">{model.name}</span>
            <span className="model-chip-version">{model.version}</span>
          </span>
          <span className="env-badge">{model.environment}</span>
          <span className="header-divider" aria-hidden="true" />
          <div className="header-user">
            <span className={`avatar avatar-sm ${avatarTone(session.name)}`}>
              {initials(session.name)}
            </span>
            <div className="header-user-text">
              <span className="header-user-name">{session.name}</span>
              <span className="header-user-role">{EXPERT_TRACKS[track].role}</span>
            </div>
            <button type="button" className="signout-btn" onClick={onSignOut} title="Sign out">
              <LogOut size={15} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
