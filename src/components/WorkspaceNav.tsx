import type { ComponentType } from 'react';
import { trackQuery } from '../expertTracks';
import type { ExpertTrack } from '../expertTracks';
import { FileText, Lock, ShieldCheck, Sparkles, TrendUp } from './Icons';

export type WorkspaceArea =
  | 'overview'
  | 'datasets'
  | 'training'
  | 'predictions'
  | 'evaluation'
  | 'rules';

export const AREA_PATHS: Record<WorkspaceArea, string> = {
  overview: '/expert',
  datasets: '/expert/datasets',
  training: '/expert/training',
  predictions: '/expert/predictions',
  evaluation: '/expert/evaluation',
  rules: '/expert/rules',
};

interface AreaDefinition {
  id: WorkspaceArea;
  label: string;
  icon: ComponentType<{ size?: number }>;
}

const AREAS: AreaDefinition[] = [
  { id: 'overview', label: 'Overview', icon: Sparkles },
  { id: 'datasets', label: 'Datasets & Preprocessing', icon: FileText },
  { id: 'training', label: 'Model Training', icon: TrendUp },
  { id: 'predictions', label: 'Predictions', icon: TrendUp },
  { id: 'evaluation', label: 'Evaluation', icon: ShieldCheck },
  { id: 'rules', label: 'Eligibility Rules', icon: Lock },
];

interface WorkspaceNavProps {
  active: WorkspaceArea;
  track: ExpertTrack;
  onNavigate: (area: WorkspaceArea) => void;
}

export function WorkspaceNav({ active, track, onNavigate }: WorkspaceNavProps) {
  return (
    <nav className="workspace-nav" aria-label="Expert workspace areas">
      <div className="container workspace-nav-inner">
        {AREAS.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={`${AREA_PATHS[id]}${trackQuery(track)}`}
            className={`workspace-nav-link ${active === id ? 'active' : ''}`}
            aria-current={active === id ? 'page' : undefined}
            onClick={(event) => {
              event.preventDefault();
              onNavigate(id);
            }}
          >
            <Icon size={15} />
            {label}
          </a>
        ))}
      </div>
    </nav>
  );
}
