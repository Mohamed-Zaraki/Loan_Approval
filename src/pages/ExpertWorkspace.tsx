import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useExpertSession } from '../components/ExpertSessionContext';
import { ExpertHeader } from '../components/ExpertHeader';
import { AREA_PATHS, WorkspaceNav } from '../components/WorkspaceNav';
import type { WorkspaceArea } from '../components/WorkspaceNav';
import { ArrowRight, ShieldCheck, Sparkles, TrendUp } from '../components/Icons';
import type { ExpertSession } from '../auth';

function areaFromPath(): WorkspaceArea {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === AREA_PATHS.predictions) return 'predictions';
  if (path === AREA_PATHS.evaluation) return 'evaluation';
  return 'overview';
}

export function ExpertWorkspace() {
  const { session, signOut } = useExpertSession();
  const [area, setArea] = useState<WorkspaceArea>(areaFromPath);

  useEffect(() => {
    const onPopState = () => setArea(areaFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(next: WorkspaceArea) {
    setArea(next);
    if (window.location.pathname !== AREA_PATHS[next]) {
      window.history.pushState(null, '', AREA_PATHS[next]);
    }
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="expert-shell">
      <ExpertHeader
        session={session}
        onHome={() => navigate('overview')}
        onSignOut={() => {
          void signOut();
        }}
      />
      <WorkspaceNav active={area} onNavigate={navigate} />

      <main className="container expert-main">
        {area === 'overview' && <OverviewPanel session={session} onNavigate={navigate} />}
        {area === 'predictions' && (
          <AreaPlaceholder
            icon={<TrendUp size={24} />}
            title="Predictions"
            body="The prediction feed for this model version is not connected yet. Once it is, the scored applications, their confidence and their review status will load here."
            onBack={() => navigate('overview')}
          />
        )}
        {area === 'evaluation' && (
          <AreaPlaceholder
            icon={<ShieldCheck size={24} />}
            title="Evaluation"
            body="The evaluation evidence for this model version is not connected yet. Once it is, the metrics, the confusion matrix and the dataset context will load here."
            onBack={() => navigate('overview')}
          />
        )}
      </main>
    </div>
  );
}

function OverviewPanel({
  session,
  onNavigate,
}: {
  session: ExpertSession;
  onNavigate: (area: WorkspaceArea) => void;
}) {
  const { model } = session;

  return (
    <section className="expert-overview">
      <div className="panel expert-hero">
        <span className="eyebrow">Model under review</span>
        <h1>
          {model.name} <span className="expert-version">{model.version}</span>
        </h1>
        <p className="expert-lede">
          Signed in as {session.name}. You are reviewing the model that scores loan applications in
          the {model.environment} environment. Open an area to inspect its evidence.
        </p>

        <dl className="expert-facts">
          <div>
            <dt>Model</dt>
            <dd>{model.name}</dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>{model.version}</dd>
          </div>
          <div>
            <dt>Environment</dt>
            <dd>{model.environment}</dd>
          </div>
          <div>
            <dt>Signed in as</dt>
            <dd>{session.email}</dd>
          </div>
        </dl>
      </div>

      <div className="expert-cards">
        <button type="button" className="expert-card" onClick={() => onNavigate('predictions')}>
          <span className="expert-card-icon">
            <TrendUp size={20} />
          </span>
          <span className="expert-card-kicker">Evidence</span>
          <h2>Predictions</h2>
          <p>
            Open the scored applications, narrow the list and inspect how each result was produced.
          </p>
          <span className="expert-card-action">
            Open predictions <ArrowRight size={15} />
          </span>
        </button>

        <button type="button" className="expert-card" onClick={() => onNavigate('evaluation')}>
          <span className="expert-card-icon">
            <ShieldCheck size={20} />
          </span>
          <span className="expert-card-kicker">Model health</span>
          <h2>Evaluation</h2>
          <p>Read the metrics, the confusion matrix and the dataset context behind this version.</p>
          <span className="expert-card-action">
            Open evaluation <ArrowRight size={15} />
          </span>
        </button>
      </div>

      <div className="expert-note">
        <Sparkles size={15} />
        <span>
          This workspace is evidence-only: it never edits an application and never records a lending
          decision.
        </span>
      </div>
    </section>
  );
}

function AreaPlaceholder({
  icon,
  title,
  body,
  onBack,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  onBack: () => void;
}) {
  return (
    <section className="panel empty-state expert-empty">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{body}</p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
        Back to overview
      </button>
    </section>
  );
}
