import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { getExpertDemoAccount } from '../api/expertAuth';
import { expertIdentity } from '../api/expertAuth';
import { signInExpert, validateExpertLogin } from '../auth';
import { DemoCredentials } from '../components/DemoCredentials';
import type { ExpertLoginErrors, ExpertSession } from '../auth';
import { EXPERT_TRACKS } from '../expertTracks';
import type { ExpertTrack } from '../expertTracks';
import { Field, TextInput } from '../components/Fields';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Info,
  Lock,
  ShieldCheck,
  Sparkles,
} from '../components/Icons';
import { initials } from '../utils/format';

interface ExpertLoginPageProps {
  track: ExpertTrack;
  onSignIn: (session: ExpertSession) => void;
  notice?: string | null;
}

export function ExpertLoginPage({ track, onSignIn, notice }: ExpertLoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ExpertLoginErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { model } = expertIdentity;
  const definition = EXPERT_TRACKS[track];
  const demoAccount = getExpertDemoAccount(track);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const errors = validateExpertLogin(email, password);
    setFieldErrors(errors);
    if (errors.email) {
      document.getElementById('expertEmail')?.focus();
      return;
    }
    if (errors.password) {
      document.getElementById('expertPassword')?.focus();
      return;
    }

    setFormError(null);
    setSubmitting(true);

    try {
      const session = await signInExpert(email, password, track);
      onSignIn(session);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setFormError('Incorrect email or password.');
      } else if (error instanceof ApiError && error.status !== 0) {
        setFormError(error.message);
      } else {
        setFormError('Could not sign in. Check your connection and try again.');
      }
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="container login-grid">
        <aside className="login-aside">
          <span className="login-aside-kicker">
            <Sparkles size={15} /> {definition.accessLabel}
          </span>
          <h2>{definition.headline}</h2>
          <p>
            {definition.summary} Sign in to review, interpret and validate the results for the model
            that scores loan applications.
          </p>

          <ul className="login-points">
            {definition.focus.map((point) => (
              <li key={point}>
                <Check size={14} /> {point}
              </li>
            ))}
            <li>
              <Check size={14} /> Expert-only access, separate from client and manager accounts
            </li>
          </ul>

          <div className="login-preview" aria-hidden="true">
            <div className="login-preview-head">
              <span>Model under review</span>
              <span className="login-preview-live">
                <i /> {model.environment}
              </span>
            </div>
            <div className="login-preview-row">
              <span className="login-preview-avatar">{initials(model.name)}</span>
              <span className="login-preview-body">
                <strong>{model.name}</strong>
                <small>Version {model.version}</small>
              </span>
              <span className="login-preview-badge approved">{model.version}</span>
            </div>
          </div>

          <div className="login-aside-note">
            <ShieldCheck size={16} />
            <span>
              The workspace is read-only evidence: it never edits an application and never records
              a lending decision.
            </span>
          </div>
        </aside>

        <section className="panel login-card">
          <span className="eyebrow">{definition.role} workspace</span>
          <h1>Sign in</h1>
          <p className="login-sub">{definition.summary}</p>

          {notice && (
            <div className="notice-box" role="status">
              <Info size={15} />
              <span>{notice}</span>
            </div>
          )}

          <DemoCredentials
            account={demoAccount}
            onFill={() => {
              setEmail(demoAccount.email);
              setPassword(demoAccount.password);
              setFieldErrors({});
              setFormError(null);
            }}
          />

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <Field label="Work email" htmlFor="expertEmail" error={fieldErrors.email}>
              <TextInput
                id="expertEmail"
                type="email"
                autoComplete="username"
                placeholder="expert@loanflow.ai"
                value={email}
                invalid={Boolean(fieldErrors.email)}
                autoFocus
                onChange={(event) => {
                  setEmail(event.target.value);
                  setFieldErrors((current) => ({ ...current, email: undefined }));
                  setFormError(null);
                }}
              />
            </Field>

            <Field label="Password" htmlFor="expertPassword" error={fieldErrors.password}>
              <div className="password-wrap">
                <TextInput
                  id="expertPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  invalid={Boolean(fieldErrors.password)}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setFieldErrors((current) => ({ ...current, password: undefined }));
                    setFormError(null);
                  }}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </Field>

            {formError && (
              <div className="error-box" role="alert">
                <AlertTriangle size={15} />
                <span>{formError}</span>
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? (
                <>
                  <span className="spinner" /> Signing in…
                </>
              ) : (
                <>
                  Sign in <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          <p className="login-footnote">
            <Lock size={13} /> Demo access works locally for this role. Client and administrator
            accounts are refused at this door.
          </p>

          <a className="login-back" href="/">
            <ArrowLeft size={14} /> Back to LoanFlow
          </a>
        </section>
      </div>
    </main>
  );
}
