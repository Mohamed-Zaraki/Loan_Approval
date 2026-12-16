// ======================================================================
// >>> TASK 6.1 — TRAINED AI MODELS PREDICTION FEED — START
// ======================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CONFIDENCE_BANDS,
  DOMAIN_MEANINGFULNESS_LABEL,
  PREDICTED_CLASS_LABEL,
  REVIEW_STATUS_LABEL,
  expertApi,
  getAllTrainedModelInfos,
} from '../api/expertApi';
import type {
  ConfidenceBand,
  PredictedClass,
  Prediction,
  ReviewStatus,
  TrainedModelInfo,
} from '../api/expertApi';
import type { ExpertSession } from '../auth';
import { formatDate, formatPercent, relativeTime } from '../utils/format';
import { PredictionDetail } from './PredictionDetail';
import { AlertTriangle, ChevronRight, Close, Search, TrendUp } from './Icons';
import { Toast, useToast } from './Toast';

type ClassFilter = 'all' | PredictedClass;
type BandFilter = 'all' | ConfidenceBand;
type ReviewFilter = 'all' | ReviewStatus;
type SortOption = 'newest' | 'oldest' | 'confidence-desc' | 'confidence-asc';

const PAGE_SIZE = 9;

const CLASS_FILTERS: { id: ClassFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'approved', label: 'Approved' },
  { id: 'denied', label: 'Denied' },
];

const REVIEW_FILTERS: ReviewFilter[] = ['all', 'pending', 'validated', 'flagged'];

function reviewStatusOf(prediction: Prediction): ReviewStatus {
  return prediction.review?.status ?? 'pending';
}

function pageRangeText(start: number, end: number, total: number): string {
  if (total === 0) return 'No predictions';
  return `Showing ${start + 1}–${end} of ${total}`;
}

export function PredictionsView({ session }: { session: ExpertSession }) {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [models, setModels] = useState<TrainedModelInfo[]>(() => getAllTrainedModelInfos());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [classFilter, setClassFilter] = useState<ClassFilter>('all');
  const [bandFilter, setBandFilter] = useState<BandFilter>('all');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [sort, setSort] = useState<SortOption>('newest');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { toast, show, dismiss } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await expertApi.listPredictions('all');
      setPredictions(loaded);
      setModels(getAllTrainedModelInfos());
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : 'The prediction feed could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [query, modelFilter, classFilter, bandFilter, reviewFilter, sort]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const result = predictions.filter((prediction) => {
      if (modelFilter !== 'all' && prediction.modelId !== modelFilter) return false;
      if (classFilter !== 'all' && prediction.predictedClass !== classFilter) return false;
      if (bandFilter !== 'all' && prediction.confidenceBand !== bandFilter) return false;
      if (reviewFilter !== 'all' && reviewStatusOf(prediction) !== reviewFilter) return false;
      if (needle) {
        const haystack =
          `${prediction.id} ${prediction.applicationRef} ${prediction.input.applicantName} ${prediction.input.purpose} ${prediction.modelName} ${prediction.modelVersion} ${prediction.modelFamily}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });

    return result.sort((a, b) => {
      if (sort === 'oldest') return Date.parse(a.scoredAt) - Date.parse(b.scoredAt);
      if (sort === 'confidence-desc') return b.confidence - a.confidence;
      if (sort === 'confidence-asc') return a.confidence - b.confidence;
      return Date.parse(b.scoredAt) - Date.parse(a.scoredAt);
    });
  }, [predictions, query, modelFilter, classFilter, bandFilter, reviewFilter, sort]);

  const selectedModelInfo =
    modelFilter !== 'all' ? models.find((model) => model.id === modelFilter) : undefined;
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);
  const selected = predictions.find((prediction) => prediction.id === selectedId) ?? null;

  const pendingCount = predictions.filter(
    (prediction) => reviewStatusOf(prediction) === 'pending',
  ).length;
  const flaggedCount = predictions.filter(
    (prediction) => reviewStatusOf(prediction) === 'flagged',
  ).length;

  function countForClass(filter: ClassFilter): number {
    if (filter === 'all') return predictions.length;
    return predictions.filter((prediction) => prediction.predictedClass === filter).length;
  }

  function clearFilters() {
    setQuery('');
    setModelFilter('all');
    setClassFilter('all');
    setBandFilter('all');
    setReviewFilter('all');
    setSort('newest');
  }

  function handleSaved(updated: Prediction) {
    setPredictions((current) =>
      current.map((prediction) => (prediction.id === updated.id ? updated : prediction)),
    );
    show(`Prediction ${updated.id} saved as ${REVIEW_STATUS_LABEL[updated.review?.status ?? 'pending'].toLowerCase()}.`);
  }

  return (
    <section className="expert-area">
      <header className="panel expert-area-head">
        <span className="eyebrow">
          Predictions · {models.length} trained AI models
        </span>
        <h1>AI model predictions</h1>
        <p className="expert-lede">
          Review predictions generated by trained AI models, inspect the predicted loan
          classification and the responsible model, and open any record to examine its relevance to
          loan approval.
        </p>
        <dl className="expert-facts">
          <div>
            <dt>Predictions</dt>
            <dd>{predictions.length || '—'}</dd>
          </div>
          <div>
            <dt>Trained models</dt>
            <dd>{models.length}</dd>
          </div>
          <div>
            <dt>Awaiting review</dt>
            <dd>{pendingCount}</dd>
          </div>
          <div>
            <dt>Flagged</dt>
            <dd>{flaggedCount}</dd>
          </div>
        </dl>
      </header>

      <div className="panel toolbar expert-toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search record, applicant or model…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search predictions"
          />
          {query && (
            <button
              type="button"
              className="search-clear"
              onClick={() => setQuery('')}
              aria-label="Clear search"
            >
              <Close size={13} />
            </button>
          )}
        </div>

        <div className="filter-tabs" role="group" aria-label="Filter by predicted class">
          {CLASS_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              aria-pressed={classFilter === filter.id}
              className={`filter-tab ${classFilter === filter.id ? 'active' : ''}`}
              onClick={() => setClassFilter(filter.id)}
            >
              {filter.label}
              <span className="count">{countForClass(filter.id)}</span>
            </button>
          ))}
        </div>

        <label className="sort-select">
          AI Model
          <select
            value={modelFilter}
            onChange={(event) => setModelFilter(event.target.value)}
            aria-label="Filter by trained AI model"
          >
            <option value="all">All trained models ({predictions.length})</option>
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name} {model.version}
              </option>
            ))}
          </select>
        </label>

        <label className="sort-select">
          Confidence
          <select
            value={bandFilter}
            onChange={(event) => setBandFilter(event.target.value as BandFilter)}
          >
            <option value="all">All bands</option>
            {CONFIDENCE_BANDS.map((band) => (
              <option key={band.id} value={band.id}>
                {band.label} ({band.hint.replace(' confidence', '')})
              </option>
            ))}
          </select>
        </label>

        <label className="sort-select">
          Review
          <select
            value={reviewFilter}
            onChange={(event) => setReviewFilter(event.target.value as ReviewFilter)}
          >
            {REVIEW_FILTERS.map((filter) => (
              <option key={filter} value={filter}>
                {filter === 'all' ? 'All statuses' : REVIEW_STATUS_LABEL[filter]}
              </option>
            ))}
          </select>
        </label>

        <label className="sort-select">
          Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value as SortOption)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="confidence-desc">Confidence high → low</option>
            <option value="confidence-asc">Confidence low → high</option>
          </select>
        </label>
      </div>

      {selectedModelInfo && (
        <div className="panel model-context-banner">
          <div className="model-context-head">
            <div>
              <span className="eyebrow">
                Model information · {selectedModelInfo.family}
              </span>
              <h2>
                {selectedModelInfo.name}{' '}
                <span className="model-version-tag">{selectedModelInfo.version}</span>
              </h2>
            </div>
            <span className="pill">
              Threshold {Math.round(selectedModelInfo.threshold * 100)}%
            </span>
          </div>
          <p className="model-context-summary">{selectedModelInfo.summary}</p>
          <div className="model-context-meta">
            <span>
              <strong>Training set:</strong> {selectedModelInfo.trainingSet}
            </span>
            <span>
              <strong>Intended use:</strong> {selectedModelInfo.intendedUse}
            </span>
            <span>
              <strong>Key features:</strong> {selectedModelInfo.keyFeatures.join(' · ')}
            </span>
          </div>
        </div>
      )}

      {loading ? (
        <div className="panel loading-panel">
          <span className="spinner" /> Loading predictions…
        </div>
      ) : loadError ? (
        <div className="panel empty-state">
          <div className="empty-icon">
            <AlertTriangle size={24} />
          </div>
          <h3>Could not load the prediction feed</h3>
          <p>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="panel empty-state">
          <div className="empty-icon">
            <Search size={24} />
          </div>
          <h3>No predictions match these filters</h3>
          <p>Widen the class, confidence or review filter, or clear the search.</p>
          <button type="button" className="btn btn-ghost" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div className="table-wrap desktop-table">
            <table className="apps-table predictions-table">
              <thead>
                <tr>
                  <th scope="col">Record</th>
                  <th scope="col">Responsible model</th>
                  <th scope="col">Scored</th>
                  <th scope="col">Predicted classification</th>
                  <th scope="col">Confidence</th>
                  <th scope="col">Ground truth</th>
                  <th scope="col">Review</th>
                  <th scope="col">
                    <span className="sr-only">Open detail</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((prediction) => {
                  const reviewStatus = reviewStatusOf(prediction);
                  return (
                    <tr
                      key={prediction.id}
                      tabIndex={0}
                      onClick={() => setSelectedId(prediction.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedId(prediction.id);
                        }
                      }}
                    >
                      <td>
                        <strong className="mono record-ref">{prediction.id}</strong>
                        <span className="cell-sub">
                          {prediction.applicationRef} · {prediction.input.applicantName}
                        </span>
                      </td>
                      <td>
                        <span className="model-cell-name">
                          <strong>{prediction.modelName}</strong>
                          <span className="model-version-tag">{prediction.modelVersion}</span>
                        </span>
                        <span className="cell-sub">{prediction.modelFamily}</span>
                      </td>
                      <td>
                        <span>{formatDate(prediction.scoredAt)}</span>
                        <span className="cell-sub">{relativeTime(prediction.scoredAt)}</span>
                      </td>
                      <td>
                        <span className={`prediction-pill ${prediction.predictedClass}`}>
                          {PREDICTED_CLASS_LABEL[prediction.predictedClass]}
                        </span>
                      </td>
                      <td>
                        <div className="confidence-cell">
                          <span className="confidence-track">
                            <span
                              className={`confidence-fill ${prediction.confidenceBand}`}
                              style={{ width: `${Math.round(prediction.confidence * 100)}%` }}
                            />
                          </span>
                          <span className="mono">{formatPercent(prediction.confidence)}</span>
                        </div>
                      </td>
                      <td>
                        {prediction.groundTruth ? (
                          <span className={`class-pill ${prediction.groundTruth}`}>
                            {PREDICTED_CLASS_LABEL[prediction.groundTruth]}
                          </span>
                        ) : (
                          <span className="cell-muted">Not labelled</span>
                        )}
                      </td>
                      <td>
                        <span className={`review-status ${reviewStatus}`}>
                          {REVIEW_STATUS_LABEL[reviewStatus]}
                        </span>
                        {prediction.review?.domainMeaningfulness && (
                          <span className="cell-sub">
                            {DOMAIN_MEANINGFULNESS_LABEL[prediction.review.domainMeaningfulness]}
                          </span>
                        )}
                        {prediction.review?.note && (
                          <span className="cell-sub remark-preview" title={prediction.review.note}>
                            “{prediction.review.note}”
                          </span>
                        )}
                      </td>
                      <td className="row-chevron">
                        <ChevronRight size={16} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mobile-list">
            {pageRows.map((prediction) => {
              const reviewStatus = reviewStatusOf(prediction);
              return (
                <button
                  key={prediction.id}
                  type="button"
                  className="panel pred-card"
                  onClick={() => setSelectedId(prediction.id)}
                >
                  <span className="pred-card-top">
                    <span className="mono record-ref">{prediction.id}</span>
                    <span className={`prediction-pill ${prediction.predictedClass}`}>
                      {PREDICTED_CLASS_LABEL[prediction.predictedClass]}
                    </span>
                  </span>
                  <span className="pred-card-person">
                    {prediction.input.applicantName} · {prediction.input.purpose}
                  </span>
                  <span className="pred-card-model">
                    {prediction.modelName} <span className="model-version-tag">{prediction.modelVersion}</span>
                  </span>
                  <span className="pred-card-meta">
                    <span>{formatPercent(prediction.confidence)} confidence</span>
                    <span className={`review-status ${reviewStatus}`}>
                      {REVIEW_STATUS_LABEL[reviewStatus]}
                    </span>
                  </span>
                  <span className="confidence-track">
                    <span
                      className={`confidence-fill ${prediction.confidenceBand}`}
                      style={{ width: `${Math.round(prediction.confidence * 100)}%` }}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pagination">
            <span>{pageRangeText(start, Math.min(start + PAGE_SIZE, filtered.length), filtered.length)}</span>
            {pageCount > 1 && (
              <div className="pagination-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </button>
                <span className="pagination-page">
                  Page {safePage} of {pageCount}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={safePage >= pageCount}
                  onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      )}

      <div className="expert-note">
        <TrendUp size={15} />
        <span>
          A prediction is model evidence, not a lending decision. Reviews recorded here are kept
          with the model version and never change an application status.
        </span>
      </div>

      {selected && (
        <PredictionDetail
          prediction={selected}
          reviewer={session.name}
          onClose={() => setSelectedId(null)}
          onSaved={handleSaved}
        />
      )}

      <Toast toast={toast} onClose={dismiss} />
    </section>
  );
}

// <<< TASK 6.1 — TRAINED AI MODELS PREDICTION FEED — END
