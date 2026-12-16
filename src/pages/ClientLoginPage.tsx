import { useState } from 'react';
import type { FormEvent } from 'react';
import { signInClient } from '../auth';
import type { ClientSession } from '../auth';
import { DEMO_ACCOUNTS } from '../demoAccounts';
import { DemoCredentials } from '../components/DemoCredentials';
import { Field, TextInput } from '../components/Fields';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ShieldCheck,
  User,
} from '../components/Icons';

export function ClientLoginPage({
  onSignIn,
}: {
  onSignIn: (session: ClientSession) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const session = await signInClient(email, password);
      onSignIn(session);
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : 'Could not sign in.');
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="container login-grid">
        <aside className="login-aside">
          <span className="login-aside-kicker">
            <User size={15} /> Applicant portal access
          </span>
          <h2>
            Apply with confidence.
            <br />
            Track every step.
          </h2>
          <p>
            Sign in to prepare a loan application, share your profile and finances, then follow
            the evaluation result from the bank.
          </p>

          <ul className="login-points">
            <li>
              <Check size={14} /> Guided three-step application form
            </li>
            <li>
              <Check size={14} /> Live affordability estimate before you submit
            </li>
            <li>
              <Check size={14} /> Follow submitted requests and their final outcome
            </li>
          </ul>

          <div className="login-aside-note">
            <ShieldCheck size={16} />
            <span>Demo applicant data is stored locally in this browser.</span>
          </div>
        </aside>

        <section className="panel login-card">
          <span className="eyebrow">Applicant portal</span>
          <h1>Sign in</h1>
          <p className="login-sub">Prepare and track your loan application.</p>

          <DemoCredentials
            account={DEMO_ACCOUNTS.applicant}
            onFill={() => {
              setEmail(DEMO_ACCOUNTS.applicant.email);
              setPassword(DEMO_ACCOUNTS.applicant.password);
              setError(null);
            }}
          />

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <Field label="Email" htmlFor="clientEmail">
              <TextInput
                id="clientEmail"
                type="email"
                autoComplete="username"
                placeholder="applicant@loanflow.ai"
                value={email}
                invalid={Boolean(error)}
                autoFocus
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error) setError(null);
                }}
              />
            </Field>

            <Field label="Password" htmlFor="clientPassword">
              <div className="password-wrap">
                <TextInput
                  id="clientPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  invalid={Boolean(error)}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError(null);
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

            {error && (
              <div className="error-box" role="alert">
                <AlertTriangle size={15} />
                <span>{error}</span>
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
            <ShieldCheck size={13} /> Applicant demo account works without a running backend.
          </p>

          <a className="login-back" href="/">
            Back to LoanFlow
          </a>
        </section>
      </div>
    </main>
  );
}
