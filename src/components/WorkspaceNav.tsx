import type { ComponentType } from 'react';
import { ShieldCheck, Sparkles, TrendUp } from './Icons';

export type WorkspaceArea = 'overview' | 'predictions' | 'evaluation';

export const AREA_PATHS: Record<WorkspaceArea, string> = {
  overview: '/expert',
  predictions: '/expert/predictions',
  evaluation: '/expert/evaluation',
};

interface AreaDefinition {
  id: WorkspaceArea;
  label: string;
  icon: ComponentType<{ size?: number }>;
}

const AREAS: AreaDefinition[] = [
  { id: 'overview', label: 'Overview', icon: Sparkles },
  { id: 'predictions', label: 'Predictions', icon: TrendUp },
  { id: 'evaluation', label: 'Evaluation', icon: ShieldCheck },
];

interface WorkspaceNavProps {
  active: WorkspaceArea;
  onNavigate: (area: WorkspaceArea) => void;
}

export function WorkspaceNav({ active, onNavigate }: WorkspaceNavProps) {
  return (
    <nav className="workspace-nav" aria-label="Expert workspace areas">
      <div className="container workspace-nav-inner">
        {AREAS.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={AREA_PATHS[id]}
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
