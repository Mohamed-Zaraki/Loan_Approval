import type { DemoAccount } from '../demoAccounts';
import { Check, Info } from './Icons';

interface DemoCredentialsProps {
  account: DemoAccount;
  onFill: () => void;
}

/**
 * Shows the frontend-only demo account for a role and lets the visitor fill
 * the sign-in form in one click. Credentials are public demo data only.
 */
export function DemoCredentials({ account, onFill }: DemoCredentialsProps) {
  return (
    <div className="demo-credentials" role="note">
      <div className="demo-credentials-head">
        <span className="demo-credentials-title">
          <Info size={14} /> Demo account · {account.label}
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onFill}>
          <Check size={13} /> Fill credentials
        </button>
      </div>
      <dl className="demo-credentials-list">
        <div>
          <dt>Email</dt>
          <dd>
            <code>{account.email}</code>
          </dd>
        </div>
        <div>
          <dt>Password</dt>
          <dd>
            <code>{account.password}</code>
          </dd>
        </div>
      </dl>
    </div>
  );
}
