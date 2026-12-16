// ======================================================================
// >>> TASK 12.1 — ROLE REGISTRY AND DEDICATED ROLE SELECTION PAGE — START
// ======================================================================

import type { View } from '../App';
import { ROLE_DEFINITIONS, storeSelectedRole } from '../roles';
import type { UserRole } from '../roles';
import { ArrowRight, Lock, ShieldCheck, Sparkles, TrendUp, User } from './Icons';

const ROLE_ORDER: UserRole[] = ['user', 'manager', 'domain', 'ai', 'hybrid'];

const ROLE_ICONS = {
  user: User,
  manager: Lock,
  domain: ShieldCheck,
  ai: TrendUp,
  hybrid: Sparkles,
} as const;

export function RoleSelectionPage({
  onNavigate,
}: {
  onNavigate: (view: View, path?: string) => void;
}) {
  function choose(role: UserRole) {
    storeSelectedRole(role);

    if (role === 'user') {
      onNavigate('client');
      return;
    }
    if (role === 'manager') {
      onNavigate('manager');
      return;
    }

    // Expert roles open the dedicated expert workspace for the selected track.
    onNavigate('expert', `/expert?track=${role}`);
  }

  return (
    <main className="roles-page">
      <section className="container roles-shell">
        <header className="roles-head">
          <span className="eyebrow">Role selection</span>
          <h1>Choose how you want to use LoanFlow</h1>
          <p className="lede">
            Select the workspace that matches your responsibilities. Your choice is remembered for
            this browser session, and you can switch role at any time. Each role opens its own
            sign-in page with a demo account ready to use.
          </p>
        </header>

        <div className="roles-grid">
          {ROLE_ORDER.map((id) => {
            const definition = ROLE_DEFINITIONS[id];
            const Icon = ROLE_ICONS[id];
            return (
              <button key={id} type="button" className="role-choice" onClick={() => choose(id)}>
                <span className="role-choice-icon">
                  <Icon size={22} />
                </span>
                <span className="role-choice-body">
                  <span className="role-kicker">
                    {definition.isExpert ? 'Expert workspace' : 'Portal'}
                  </span>
                  <h2>{definition.label}</h2>
                  <p>{definition.description}</p>
                  <span className="role-choice-tags">
                    {definition.isExpert && <span className="role-tag">Predictions</span>}
                    {definition.canManageRules && <span className="role-tag">Rules</span>}
                    {definition.canAccessWorkspace && <span className="role-tag">AI workspace</span>}
                    {!definition.isExpert && <span className="role-tag">Portal only</span>}
                  </span>
                </span>
                <span className="role-choice-action">
                  Continue <ArrowRight size={15} />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}

// <<< TASK 12.1 — ROLE REGISTRY AND DEDICATED ROLE SELECTION PAGE — END
