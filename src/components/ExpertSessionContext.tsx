import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ExpertSession } from '../auth';

export interface ExpertSessionValue {
  session: ExpertSession;
  signOut: () => Promise<void>;
  /** Returns true when the error was an expired session and was handled. */
  handleApiError: (error: unknown) => boolean;
}

const ExpertSessionContext = createContext<ExpertSessionValue | null>(null);

export function ExpertSessionProvider({
  value,
  children,
}: {
  value: ExpertSessionValue;
  children: ReactNode;
}) {
  return <ExpertSessionContext.Provider value={value}>{children}</ExpertSessionContext.Provider>;
}

export function useExpertSession(): ExpertSessionValue {
  const value = useContext(ExpertSessionContext);
  if (!value) throw new Error('useExpertSession must be used inside ExpertSessionProvider.');
  return value;
}
