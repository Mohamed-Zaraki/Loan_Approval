// ======================================================================
// >>> TASK 8.1 — AI WORKSPACE: DATASETS, ANALYSIS & PREPROCESSING — START
// ======================================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { aiWorkbenchApi } from '../api/aiWorkbenchApi';
import type {
  DatasetInfo,
  EncodingMethod,
  ImputationStrategy,
  ScalingMethod,
} from '../api/aiWorkbenchApi';
import { formatPercent } from '../utils/format';
import { DatasetInspector } from './DatasetInspector';
import { Field, SelectInput, Switch } from './Fields';
import { AlertTriangle, Check, ShieldCheck, TrendUp, Upload } from './Icons';
import { Toast, useToast } from './Toast';

const SAMPLE_UPLOAD_CSV = [
  'application_ref,monthly_income,debt_ratio,missed_payments,employment_type,approved',
  'LF-2026-3001,3200,0.29,0,Permanent contract,true',
  'LF-2026-3002,,0.46,2,Fixed-term contract,false',
  'LF-2026-3003,4500,0.22,0,Civil servant,true',
  'LF-2026-3004,1900,0.54,3,Freelance,false',
  'LF-2026-3005,2750,,1,Permanent contract,true',
].join('\n');

export function DatasetWorkbenchView() {
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [inspectTab, setInspectTab] = useState<'structure' | 'analysis'>('structure');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [imputation, setImputation] = useState<ImputationStrategy>('median');
  const [scaling, setScaling] = useState<ScalingMethod>('robust');
  const [encoding, setEncoding] = useState<EncodingMethod>('one-hot');
  const [clipOutliers, setClipOutliers] = useState(true);
  const [trainSplitPercent, setTrainSplitPercent] = useState(80);
  const [running, setRunning] = useState(false);
  const { toast, show, dismiss } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await aiWorkbenchApi.listDatasets();
      setDatasets(items);
      setSelectedId((prev) => prev || items[0]?.id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load datasets.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = datasets.find((item) => item.id === selectedId) ?? datasets[0];

  async function handleCsvText(fileName: string, csvText: string) {
    setUploading(true);
    try {
      const created = await aiWorkbenchApi.uploadDataset(fileName, csvText);
      setDatasets((current) => [created, ...current]);
      setSelectedId(created.id);
      setInspectTab('structure');
      show(`Uploaded ${created.name} (${created.rows} rows × ${created.columns.length} cols).`);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Could not parse uploaded CSV.');
    } finally {
      setUploading(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const text = await file.text();
    await handleCsvText(file.name, text);
  }

  async function handlePreprocess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setRunning(true);
    try {
      const updated = await aiWorkbenchApi.runPreprocessing({
        datasetId: selected.id,
        imputation,
        scaling,
        encoding,
        clipOutliers,
        trainSplitPercent,
      });
      setDatasets((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      show(`Preprocessed ${updated.name} (${updated.version}). Ready for model training.`);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Preprocessing failed.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="expert-area">
      <header className="panel expert-area-head">
        <span className="eyebrow">AI Workbench · Datasets & Preprocessing</span>
        <h1>Dataset analysis & preprocessing</h1>
        <p className="expert-lede">
          Inspect feature distributions, missing values, and approval class balance, then configure
          and run a preprocessing pipeline before training ML models.
        </p>
        <dl className="expert-facts">
          <div>
            <dt>Datasets</dt>
            <dd>{datasets.length || '—'}</dd>
          </div>
          <div>
            <dt>Preprocessed</dt>
            <dd>{datasets.filter((item) => item.preprocessed).length}</dd>
          </div>
          <div>
            <dt>Selected rows</dt>
            <dd>{selected ? selected.rows.toLocaleString('en-IE') : '—'}</dd>
          </div>
          <div>
            <dt>Missing rate</dt>
            <dd>{selected ? formatPercent(selected.missingRate) : '—'}</dd>
          </div>
        </dl>
      </header>

      {loading ? (
        <div className="panel loading-panel">
          <span className="spinner" /> Loading datasets…
        </div>
      ) : error ? (
        <div className="panel empty-state">
          <div className="empty-icon">
            <AlertTriangle size={24} />
          </div>
          <h3>Could not load datasets</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : (
        <div className="workbench-grid">
          <div className="panel workbench-panel">
            <div className="drawer-section-head">
              <h2>1. Dataset inspection & analysis</h2>
              <div className="upload-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(event) => void handleFileChange(event)}
                  aria-label="Upload CSV dataset"
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={uploading}
                  onClick={() => void handleCsvText('sample_loan_intake.csv', SAMPLE_UPLOAD_CSV)}
                >
                  Load sample CSV
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} />
                  {uploading ? 'Inspecting…' : 'Upload CSV'}
                </button>
              </div>
            </div>

            <div className="dataset-tabs" role="tablist" aria-label="Select dataset">
              {datasets.map((dataset) => (
                <button
                  key={dataset.id}
                  type="button"
                  role="tab"
                  aria-selected={selected?.id === dataset.id}
                  className={`dataset-tab ${selected?.id === dataset.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(dataset.id)}
                >
                  <strong>{dataset.name}</strong>
                  <span>
                    {dataset.version} · {dataset.rows.toLocaleString('en-IE')} rows
                  </span>
                </button>
              ))}
            </div>

            {selected && (
              <>
                <p className="workbench-desc">{selected.description}</p>

                <div className="class-balance-box">
                  <div className="score-meta">
                    <span>Approval class balance</span>
                    <strong className="mono">
                      {formatPercent(selected.approvedRate, 0)} Approved /{' '}
                      {formatPercent(1 - selected.approvedRate, 0)} Denied
                    </strong>
                  </div>
                  <div className="score-track">
                    <span
                      className="score-fill approved"
                      style={{ width: `${Math.round(selected.approvedRate * 100)}%` }}
                    />
                  </div>
                </div>

                {selected.lastPipelineSummary && (
                  <p className="pipeline-note">
                    <ShieldCheck size={14} /> Last pipeline: {selected.lastPipelineSummary}
                  </p>
                )}

                <div className="filter-tabs" role="tablist" aria-label="Inspection view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inspectTab === 'structure'}
                    className={`filter-tab ${inspectTab === 'structure' ? 'active' : ''}`}
                    onClick={() => setInspectTab('structure')}
                  >
                    Structure & Preview
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inspectTab === 'analysis'}
                    className={`filter-tab ${inspectTab === 'analysis' ? 'active' : ''}`}
                    onClick={() => setInspectTab('analysis')}
                  >
                    Feature Analysis
                  </button>
                </div>

                {inspectTab === 'structure' ? (
                  <DatasetInspector dataset={selected} />
                ) : (
                  <div className="table-wrap">
                    <table className="apps-table">
                      <thead>
                        <tr>
                          <th scope="col">Feature</th>
                          <th scope="col">Type</th>
                          <th scope="col">Missing</th>
                          <th scope="col">Distribution</th>
                          <th scope="col">Corr.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selected.features.map((feature) => (
                          <tr key={feature.name}>
                            <td>
                              <strong className="mono">{feature.name}</strong>
                            </td>
                            <td>{feature.type}</td>
                            <td className="mono">{formatPercent(feature.missingRate)}</td>
                            <td>{feature.summary}</td>
                            <td className="mono">
                              {feature.correlationWithApproval > 0 ? '+' : ''}
                              {feature.correlationWithApproval.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>

          <form className="panel workbench-panel" onSubmit={(event) => void handlePreprocess(event)}>
            <div className="drawer-section-head">
              <h2>2. Preprocessing pipeline</h2>
              <span className="pill">
                <TrendUp size={12} /> Ready for training
              </span>
            </div>

            <Field label="Missing value imputation" htmlFor="prep-imputation">
              <SelectInput
                id="prep-imputation"
                value={imputation}
                onChange={(event) => setImputation(event.target.value as ImputationStrategy)}
              >
                <option value="median">Median (numeric) / Mode (categorical)</option>
                <option value="mean">Mean (numeric) / Mode (categorical)</option>
                <option value="drop-rows">Drop incomplete rows</option>
              </SelectInput>
            </Field>

            <Field label="Numeric feature scaling" htmlFor="prep-scaling">
              <SelectInput
                id="prep-scaling"
                value={scaling}
                onChange={(event) => setScaling(event.target.value as ScalingMethod)}
              >
                <option value="robust">RobustScaler (IQR-based)</option>
                <option value="standard">StandardScaler (z-score)</option>
                <option value="minmax">MinMaxScaler (0–1)</option>
              </SelectInput>
            </Field>

            <Field label="Categorical encoding" htmlFor="prep-encoding">
              <SelectInput
                id="prep-encoding"
                value={encoding}
                onChange={(event) => setEncoding(event.target.value as EncodingMethod)}
              >
                <option value="one-hot">One-hot encoding</option>
                <option value="target-encoded">Smoothed target encoding</option>
              </SelectInput>
            </Field>

            <Field
              label={`Train / validation split (${trainSplitPercent}% / ${100 - trainSplitPercent}%)`}
              htmlFor="prep-split"
            >
              <input
                id="prep-split"
                type="range"
                min={60}
                max={90}
                step={5}
                value={trainSplitPercent}
                onChange={(event) => setTrainSplitPercent(Number(event.target.value))}
                className="range-slider"
              />
            </Field>

            <Switch
              id="prep-outliers"
              checked={clipOutliers}
              onChange={setClipOutliers}
              label="Clip extreme outliers (99th percentile)"
              description="Caps extreme debt-ratio and loan-amount values before model fitting."
            />

            <div className="review-actions">
              <button type="submit" className="btn btn-primary" disabled={running || !selected}>
                {running ? <span className="spinner" /> : <Check size={15} />}
                {running ? 'Running pipeline…' : 'Run preprocessing'}
              </button>
            </div>
          </form>
        </div>
      )}

      <Toast toast={toast} onClose={dismiss} />
    </section>
  );
}

// <<< TASK 8.1 — AI WORKSPACE: DATASETS, ANALYSIS & PREPROCESSING — END
