/**
 * The three expert doors on the landing page.
 *
 * A track only changes how the workspace presents itself: the same model,
 * predictions and evaluation sit behind each door. The track is carried in the
 * URL (`?track=domain|ai|hybrid`) so a deep link or a refresh keeps the role
 * the visitor picked.
 */
export type ExpertTrack = 'domain' | 'ai' | 'hybrid';

export interface ExpertTrackDefinition {
  id: ExpertTrack;
  /** Role shown in the workspace header and in document titles. */
  role: string;
  /** Persona name attached to the demo session. */
  displayName: string;
  /** Label used by the sign-in screen. */
  accessLabel: string;
  /** Headline shown beside the sign-in form. */
  headline: string;
  /** One-line description of what this role reviews. */
  summary: string;
  /** Short bullets shown next to the sign-in form. */
  focus: string[];
}

export const EXPERT_TRACKS: Record<ExpertTrack, ExpertTrackDefinition> = {
  domain: {
    id: 'domain',
    role: 'Domain expert',
    displayName: 'Domain Expert',
    accessLabel: 'Domain expert access',
    headline: 'Good scores still need a business judgement.',
    summary:
      'Judge the model that scores loan applications against the lending policy you own.',
    focus: ['Lending policy fit', 'Application-level review', 'Model output interpretation'],
  },
  ai: {
    id: 'ai',
    role: 'AI expert',
    displayName: 'AI Expert',
    accessLabel: 'AI expert access',
    headline: 'A strong metric can still hide a weak model.',
    summary: 'Inspect how the scoring model behaves: its metrics, its errors and its stability.',
    focus: ['Evaluation metrics', 'Failure cases', 'Model behaviour over time'],
  },
  hybrid: {
    id: 'hybrid',
    role: 'Domain + AI expert',
    displayName: 'Domain + AI Expert',
    accessLabel: 'Domain + AI expert access',
    headline: 'Trust the model only after you have checked it.',
    summary: 'Bring business judgement and model evidence together in a single review.',
    focus: ['Business fit', 'Model evidence', 'Joint validation'],
  },
};

export const DEFAULT_EXPERT_TRACK: ExpertTrack = 'hybrid';

export type ExpertArea =
  | 'overview'
  | 'datasets'
  | 'training'
  | 'predictions'
  | 'evaluation'
  | 'rules';

/**
 * Frontend RBAC matrix for workspace areas. Pure role tracks only receive the
 * areas they are responsible for; the combined Domain + AI track can access
 * all evidence areas.
 */
export const TRACK_AREA_ACCESS: Record<ExpertTrack, ExpertArea[]> = {
  domain: ['overview', 'rules', 'predictions', 'evaluation'],
  ai: ['overview', 'datasets', 'training', 'evaluation'],
  hybrid: ['overview', 'datasets', 'training', 'predictions', 'evaluation', 'rules'],
};

export function isExpertTrack(value: string | null): value is ExpertTrack {
  return value === 'domain' || value === 'ai' || value === 'hybrid';
}

/** Reads the track from a `location.search` string, defaulting to the hybrid door. */
export function trackFromSearch(search: string): ExpertTrack {
  const value = new URLSearchParams(search).get('track');
  return isExpertTrack(value) ? value : DEFAULT_EXPERT_TRACK;
}

/** Query string that keeps the chosen track on every workspace URL. */
export function trackQuery(track: ExpertTrack): string {
  return `?track=${track}`;
}
