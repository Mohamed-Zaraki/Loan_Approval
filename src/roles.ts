/**
 * ======================================================================
 * >>> TASK 12.1 — ROLE REGISTRY AND DEDICATED ROLE SELECTION PAGE — START
 * ======================================================================
 *
 * Central registry of all available user roles and their workspace configurations.
 * The role selected by the user is stored in sessionStorage and preserved across
 * workspace navigation, deep links, and refresh.
 */

/** All available roles in the system. */
export type UserRole = 'user' | 'manager' | 'domain' | 'ai' | 'hybrid';

export interface RoleDefinition {
  id: UserRole;
  /** Label shown in the UI and sign-in screen. */
  label: string;
  /** URL path (relative to /expert) the role navigates to. */
  path: UserRole;
  /** Description shown beneath the role label. */
  description: string;
  /** Icon name shown in the UI. */
  icon: string;
  /** Whether the role has access to the eligibility rules management interface. */
  canManageRules: boolean;
  /** Whether the role can access the AI workspace (datasets, training, evaluation). */
  canAccessWorkspace: boolean;
  /** Whether the role is an expert role (has specialized review capabilities). */
  isExpert: boolean;
}

/** Role definitions keyed by id. */
export const ROLE_DEFINITIONS: Record<UserRole, RoleDefinition> = {
  user: {
    id: 'user',
    label: 'Applicant',
    path: 'user',
    description: 'Submit and track loan applications as an applicant.',
    icon: 'User',
    canManageRules: false,
    canAccessWorkspace: false,
    isExpert: false,
  },
  manager: {
    id: 'manager',
    label: 'Administrator',
    path: 'manager',
    description: 'Review submitted applications, applicant details and loan decisions.',
    icon: 'Lock',
    canManageRules: false,
    canAccessWorkspace: false,
    isExpert: false,
  },
  domain: {
    id: 'domain',
    label: 'Domain Expert',
    path: 'domain',
    description: 'Review loan applications against lending policy and manage eligibility rules.',
    icon: 'ShieldCheck',
    canManageRules: true,
    canAccessWorkspace: true,
    isExpert: true,
  },
  ai: {
    id: 'ai',
    label: 'AI Expert',
    path: 'ai',
    description: 'Inspect datasets, train models, and evaluate model performance.',
    icon: 'TrendUp',
    canManageRules: false,
    canAccessWorkspace: true,
    isExpert: true,
  },
  hybrid: {
    id: 'hybrid',
    label: 'Domain AI Expert',
    path: 'hybrid',
    description: 'Review AI predictions, compare them with policy rules and validate before integration.',
    icon: 'Sparkles',
    canManageRules: true,
    canAccessWorkspace: true,
    isExpert: true,
  },
};

/** Reads the selected role from sessionStorage, if any. */
export function readSelectedRole(): UserRole | null {
  try {
    const raw = window.sessionStorage.getItem('loanflow.selected-role');
    if (!raw) return null;
    const role = JSON.parse(raw) as { role: UserRole; timestamp: number };
    // Session role expires after 8 hours (same TTL as expert auth)
    if (Date.now() - role.timestamp > 8 * 60 * 60 * 1000) {
      window.sessionStorage.removeItem('loanflow.selected-role');
      return null;
    }
    return role.role;
  } catch {
    return null;
  }
}

/** Stores the selected role in sessionStorage with a fresh 8-hour TTL. */
export function storeSelectedRole(role: UserRole): void {
  const stored = JSON.stringify({
    role,
    timestamp: Date.now(),
  });
  window.sessionStorage.setItem('loanflow.selected-role', stored);
}

/** Clears the selected role (used when changing roles). */
export function clearSelectedRole(): void {
  window.sessionStorage.removeItem('loanflow.selected-role');
}

/** Navigates the user to the expert workspace for their selected role. */
export function navigateToExpertWorkspace(role: UserRole): void {
  storeSelectedRole(role);
  const trackQuery = `?track=${role}`;
  const url = `/expert${trackQuery}`;
  if (`${window.location.pathname}${window.location.search}` !== url) {
    window.history.pushState(null, '', url);
  }
  window.scrollTo({ top: 0 });
}

// Default role when none is selected (falls back to hybrid expert)
export const DEFAULT_SELECTED_ROLE: UserRole = 'hybrid';

// ---------------------------------------------------------------------------
// Role-to-expert-track mapping for the expert workspace.
// ---------------------------------------------------------------------------
/** Maps a user role to the expert track used by the workspace backend.
//  - 'user'    → no expert session (client portal)
//  - 'manager' → no expert session (manager portal)
//  - 'domain'  → 'domain'
//  - 'ai'      → 'ai'
//  - 'hybrid'  → 'hybrid' */
export function roleToExpertTrack(role: UserRole): string | null {
  switch (role) {
    case 'domain':
      return 'domain';
    case 'ai':
      return 'ai';
    case 'hybrid':
      return 'hybrid';
    case 'user':
    case 'manager':
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Quick helpers
// ---------------------------------------------------------------------------

/** Returns true if the given role is an expert role (can review predictions). */
export function isExpertRole(role: UserRole): boolean {
  return ['domain', 'ai', 'hybrid'].includes(role);
}

/** Returns true if the given role can manage eligibility rules. */
export function canManageRulesRole(role: UserRole): boolean {
  return ['domain', 'hybrid'].includes(role);
}

/** Returns true if the given role can access the AI workspace (datasets, training). */
export function canAccessWorkspaceRole(role: UserRole): boolean {
  return ['domain', 'ai', 'hybrid'].includes(role);
}

// <<< TASK 12.1 — ROLE REGISTRY AND DEDICATED ROLE SELECTION PAGE — END
