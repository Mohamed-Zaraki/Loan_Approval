import { useEffect, useState } from 'react';
import { useExpertSession } from '../components/ExpertSessionContext';
import { ExpertHeader } from '../components/ExpertHeader';
import { AREA_LABEL, AREA_PATHS, WorkspaceNav } from '../components/WorkspaceNav';
import type { WorkspaceArea } from '../components/WorkspaceNav';
import { ArrowRight, FileText, Lock, ShieldCheck, Sparkles, TrendUp } from '../components/Icons';
import { EXPERT_TRACKS, trackQuery } from '../expertTracks';
import {
  canAccessExpertArea,
  canManageLoanRules,
  canValidateModelIntegration,
} from '../auth';
import type { ExpertSession } from '../auth';
import { DatasetWorkbenchView } from '../components/DatasetWorkbenchView';
import { EvaluationView } from '../components/EvaluationView';
import { LoanRulesView } from '../components/LoanRulesView';
import { ModelTrainingView } from '../components/ModelTrainingView';
import { PredictionsView } from '../components/PredictionsView';

function areaFromPath(): WorkspaceArea {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === AREA_PATHS.datasets) return 'datasets';
  if (path === AREA_PATHS.training) return 'training';
  if (path === AREA_PATHS.predictions) return 'predictions';
  if (path === AREA_PATHS.evaluation) return 'evaluation';
  if (path === AREA_PATHS.rules) return 'rules';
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
    const url = `${AREA_PATHS[next]}${trackQuery(session.track)}`;
    if (`${window.location.pathname}${window.location.search}` !== url) {
      window.history.pushState(null, '', url);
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
      <WorkspaceNav active={area} track={session.track} onNavigate={navigate} />

      <main className="container expert-main">
        {area === 'overview' && <OverviewPanel session={session} onNavigate={navigate} />}
        {area === 'datasets' &&
          (canAccessExpertArea(session, 'datasets') ? (
            <DatasetWorkbenchView />
          ) : (
            <AreaAccessDenied
              session={session}
              area="datasets"
              onBack={() => navigate('overview')}
              onSignOut={() => {
                void signOut();
              }}
            />
          ))}
        {area === 'training' &&
          (canAccessExpertArea(session, 'training') ? (
            <ModelTrainingView />
          ) : (
            <AreaAccessDenied
              session={session}
              area="training"
              onBack={() => navigate('overview')}
              onSignOut={() => {
                void signOut();
              }}
            />
          ))}
        {area === 'predictions' &&
          (canAccessExpertArea(session, 'predictions') ? (
            <PredictionsView session={session} />
          ) : (
            <AreaAccessDenied
              session={session}
              area="predictions"
              onBack={() => navigate('overview')}
              onSignOut={() => {
                void signOut();
              }}
            />
          ))}
        {area === 'evaluation' &&
          (canAccessExpertArea(session, 'evaluation') ? (
            <EvaluationView session={session} />
          ) : (
            <AreaAccessDenied
              session={session}
              area="evaluation"
              onBack={() => navigate('overview')}
              onSignOut={() => {
                void signOut();
              }}
            />
          ))}
        {area === 'rules' &&
          (canManageLoanRules(session) ? (
            <LoanRulesView session={session} />
          ) : (
            <AreaAccessDenied
              session={session}
              area="rules"
              onBack={() => navigate('overview')}
              onSignOut={() => {
                void signOut();
              }}
            />
          ))}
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
  const definition = EXPERT_TRACKS[session.track];

  return (
    <section className="expert-overview">
      <div className="panel expert-hero">
        <span className="eyebrow">{definition.role} · model under review</span>
        <h1>
          {model.name} <span className="expert-version">{model.version}</span>
        </h1>
        <p className="expert-lede">
          Signed in as {session.name}. {definition.summary} You are reviewing the model in the{' '}
          {model.environment} environment — open an area to inspect its evidence.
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
        {canAccessExpertArea(session, 'datasets') && (
          <button type="button" className="expert-card" onClick={() => onNavigate('datasets')}>
            <span className="expert-card-icon">
              <FileText size={20} />
            </span>
            <span className="expert-card-kicker">Data management</span>
            <h2>Datasets & Preprocessing</h2>
            <p>
              Analyze feature distributions, missing values, and class balance, then run preprocessing pipelines.
            </p>
            <span className="expert-card-action">
              Open datasets <ArrowRight size={15} />
            </span>
          </button>
        )}

        {canAccessExpertArea(session, 'training') && (
          <button type="button" className="expert-card" onClick={() => onNavigate('training')}>
            <span className="expert-card-icon">
              <TrendUp size={20} />
            </span>
            <span className="expert-card-kicker">Model lifecycle</span>
            <h2>Model Training</h2>
            <p>
              Configure algorithms, thresholds, and hyperparameters to train and compare candidate ML models.
            </p>
            <span className="expert-card-action">
              Open training <ArrowRight size={15} />
            </span>
          </button>
        )}

        {canAccessExpertArea(session, 'predictions') && (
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
        )}

        {canAccessExpertArea(session, 'evaluation') && (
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
        )}

        {canAccessExpertArea(session, 'rules') && (
          <button type="button" className="expert-card" onClick={() => onNavigate('rules')}>
            <span className="expert-card-icon">
              <Lock size={20} />
            </span>
            <span className="expert-card-kicker">Domain policy</span>
            <h2>Eligibility Rules</h2>
            <p>
              Manage LoanFlow lending thresholds, severity levels, and policy rules in a protected
              workspace.
            </p>
            <span className="expert-card-action">
              {canManageLoanRules(session) ? 'Manage rules' : 'View access policy'}{' '}
              <ArrowRight size={15} />
            </span>
          </button>
        )}
      </div>

      <div className="expert-note">
        <Sparkles size={15} />
        <span>
          Signed in with the {definition.role} role. Your workspace only exposes the areas granted
          to this role; {canValidateModelIntegration(session)
            ? 'you can run the final validation gate before model integration.'
            : 'model integration sign-off belongs to the Domain AI Expert.'}
        </span>
      </div>
    </section>
  );
}

function AreaAccessDenied({
  session,
  area,
  onBack,
  onSignOut,
}: {
  session: ExpertSession;
  area: WorkspaceArea;
  onBack: () => void;
  onSignOut: () => void;
}) {
  const role = EXPERT_TRACKS[session.track].role;
  const isRules = area === 'rules';
  return (
    <section className="panel empty-state expert-empty" role="alert">
      <span className="empty-icon">
        <Lock size={24} />
      </span>
      <h3>
        {isRules
          ? 'Access restricted — Domain Expert credentials required'
          : `Access restricted — ${AREA_LABEL[area]} is not available to this role`}
      </h3>
      <p>
        Your current session ({role}) is not authorized to open the {AREA_LABEL[area]} area. Sign in
        through the role door that owns this capability to use it.
      </p>
      <div className="review-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          Back to overview
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={onSignOut}>
          Sign out & switch role
        </button>
      </div>
    </section>
  );
}

