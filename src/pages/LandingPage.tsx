import type { ComponentType } from 'react';
import type { View } from '../App';
import {
  ArrowRight,
  Briefcase,
  Check,
  Cpu,
  FileText,
  Layers,
  ShieldCheck,
  User,
  Wallet,
} from '../components/Icons';

interface WorkspaceLink {
  /** Literal door label used across the platform. */
  code: string;
  hint: string;
  tone: 'indigo' | 'teal' | 'amber' | 'violet' | 'blue';
  icon: ComponentType<{ size?: number }>;
  view: View;
  path?: string;
}

const WORKSPACES: WorkspaceLink[] = [
  {
    code: 'APPLICANT',
    hint: 'Apply for a loan and track the decision',
    tone: 'teal',
    icon: User,
    view: 'client',
  },
  {
    code: 'ADMINISTRATOR',
    hint: 'Review applications and record decisions',
    tone: 'amber',
    icon: ShieldCheck,
    view: 'manager',
  },
  {
    code: 'DOMAIN-EXPERT',
    hint: 'Review applications against policy and manage eligibility rules',
    tone: 'indigo',
    icon: Briefcase,
    view: 'expert',
    path: '/expert?track=domain',
  },
  {
    code: 'AI-EXPERT',
    hint: 'Explore datasets, train and evaluate models',
    tone: 'violet',
    icon: Cpu,
    view: 'expert',
    path: '/expert?track=ai',
  },
  {
    code: 'DOMAIN-AI-EXPERT',
    hint: 'Review predictions, compare with policy rules and validate',
    tone: 'blue',
    icon: Layers,
    view: 'expert',
    path: '/expert?track=hybrid',
  },
];

export function LandingPage({
  onNavigate,
}: {
  onNavigate: (view: View, path?: string) => void;
}) {
  return (
    <main className="landing">
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">Loan origination platform</span>
            <h1>
              Lending decisions, <em>made clear.</em>
            </h1>
            <p className="lede">
              One workspace where applicants submit loan requests and bank managers review,
              score, and decide — with every step on record.
            </p>

            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => onNavigate('client')}
              >
                Start an application <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-lg"
                onClick={() => onNavigate('roles')}
              >
                Choose your role
              </button>
            </div>

            <div className="hero-points">
              <span className="hero-point">
                <Check size={15} /> Guided applications
              </span>
              <span className="hero-point">
                <ShieldCheck size={15} /> Policy-based scoring
              </span>
              <span className="hero-point">
                <FileText size={15} /> Decision audit trail
              </span>
            </div>
          </div>

          <div className="role-picker">
            <div className="role-picker-head">
              <span className="role-kicker">Choose your workspace</span>
              <h2>Five doors, one platform.</h2>
              <p>Every role opens the view built for it.</p>
            </div>

            <div className="role-cards">
              {WORKSPACES.map(({ code, hint, tone, icon: Icon, view, path }) => (
                <button
                  key={code}
                  type="button"
                  className="role-card"
                  onClick={() => onNavigate(view, path)}
                >
                  <span className={`role-icon tone-${tone}`}>
                    <Icon size={19} />
                  </span>
                  <span className="role-body">
                    <span className="role-code">{code}</span>
                    <span className="role-name">{hint}</span>
                  </span>
                  <span className="role-arrow">
                    <ArrowRight size={15} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="container feature-strip" aria-label="Platform capabilities">
        <div className="feature">
          <span className="feature-icon">
            <FileText size={18} />
          </span>
          <div>
            <h3>Structured intake</h3>
            <p>Applicant, income and loan data captured in one guided flow.</p>
          </div>
        </div>
        <div className="feature">
          <span className="feature-icon">
            <ShieldCheck size={18} />
          </span>
          <div>
            <h3>Transparent scoring</h3>
            <p>Debt ratio, repayment history and stability checks shown up front.</p>
          </div>
        </div>
        <div className="feature">
          <span className="feature-icon">
            <Wallet size={18} />
          </span>
          <div>
            <h3>Documented decisions</h3>
            <p>Every approval or denial keeps a reason, manager and timestamp.</p>
          </div>
        </div>
      </section>

      <footer className="container landing-foot">
        <span>
          <span className="brand-dot" /> LoanFlow — loan origination platform
        </span>
        <span className="landing-foot-links">
          <span>Every decision recorded with a reason and timestamp</span>
          <button
            type="button"
            className="link-btn"
            onClick={() => onNavigate('expert', '/expert?track=hybrid')}
          >
            Domain AI Expert workspace
          </button>
        </span>
      </footer>
    </main>
  );
}
