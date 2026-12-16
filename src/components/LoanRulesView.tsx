// ======================================================================
// >>> TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — START
// ======================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  RULE_CATEGORY_LABEL,
  RULE_METRIC_DEFAULTS,
  RULE_METRIC_LABEL,
  rulesApi,
} from '../api/rulesApi';
import type {
  CreatableRuleMetricKey,
  CreateRuleInput,
  LoanEligibilityRule,
  RuleCategory,
  RuleSeverity,
} from '../api/rulesApi';
import { canManageLoanRules } from '../auth';
import type { ExpertSession } from '../auth';
import { formatDateTime } from '../utils/format';
import { summarizeRuleCondition } from '../utils/ruleConditionSummary';
import { Field, SelectInput, Switch, TextArea, TextInput } from './Fields';
import { AlertTriangle, Check, Lock, Search, ShieldCheck } from './Icons';
import { Toast, useToast } from './Toast';

type SeverityFilter = 'all' | RuleSeverity;
type StatusFilter = 'all' | 'active' | 'disabled';
type CategoryFilter = 'all' | RuleCategory;
type ViewMode = 'cards' | 'table';

function formatRuleValue(rule: LoanEligibilityRule): string {
  const formatted = rule.value.toLocaleString('en-IE');
  return rule.unit === '%' ? `${formatted}%` : `${formatted} ${rule.unit}`;
}

interface NewRuleDraft {
  code: string;
  name: string;
  description: string;
  category: RuleCategory;
  metricKey: CreatableRuleMetricKey;
  operator: 'lte' | 'gte';
  metricLabel: string;
  unit: string;
  value: string;
  minValue: string;
  maxValue: string;
  step: string;
  severity: RuleSeverity;
  active: boolean;
  auditNote: string;
}

function emptyNewRuleDraft(): NewRuleDraft {
  const meta = RULE_METRIC_DEFAULTS.debtRatio;
  return {
    code: '',
    name: '',
    description: '',
    category: meta.category,
    metricKey: 'debtRatio',
    operator: 'lte',
    metricLabel: meta.metricLabel,
    unit: meta.unit,
    value: '',
    minValue: String(meta.minValue),
    maxValue: String(meta.maxValue),
    step: String(meta.step),
    severity: 'required',
    active: true,
    auditNote: '',
  };
}

export function LoanRulesView({ session }: { session: ExpertSession }) {
  const [rules, setRules] = useState<LoanEligibilityRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [draftSeverity, setDraftSeverity] = useState<RuleSeverity>('required');
  const [draftActive, setDraftActive] = useState(true);
  const [draftNote, setDraftNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [newRule, setNewRule] = useState<NewRuleDraft>(() => emptyNewRuleDraft());
  const [createError, setCreateError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { toast, show, dismiss } = useToast();
  const authorized = canManageLoanRules(session);

  const load = useCallback(async () => {
    if (!authorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await rulesApi.listRules(session);
      setRules(loaded);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load eligibility rules.');
    } finally {
      setLoading(false);
    }
  }, [authorized, session]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rules.filter((rule) => {
      if (severityFilter !== 'all' && rule.severity !== severityFilter) return false;
      if (statusFilter === 'active' && !rule.active) return false;
      if (statusFilter === 'disabled' && rule.active) return false;
      if (categoryFilter !== 'all' && rule.category !== categoryFilter) return false;
      if (needle) {
        const haystack = `${rule.code} ${rule.name} ${rule.description} ${rule.auditNote}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [rules, query, severityFilter, statusFilter, categoryFilter]);

  function startEdit(rule: LoanEligibilityRule) {
    setEditingId(rule.id);
    setDraftValue(String(rule.value));
    setDraftSeverity(rule.severity);
    setDraftActive(rule.active);
    setDraftNote(rule.auditNote);
    setFormError(null);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>, rule: LoanEligibilityRule) {
    event.preventDefault();
    const numeric = Number(draftValue);
    if (!Number.isFinite(numeric) || numeric < rule.minValue || numeric > rule.maxValue) {
      setFormError(
        `Enter a value between ${rule.minValue} and ${rule.maxValue} ${rule.unit}.`,
      );
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      const updated = await rulesApi.updateRule(session, rule.id, {
        value: numeric,
        severity: draftSeverity,
        active: draftActive,
        auditNote: draftNote,
      });
      setRules(updated);
      setEditingId(null);
      show(`Updated ${rule.code} (${rule.name}).`);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save rule.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setSaving(true);
    try {
      const reset = await rulesApi.resetRules(session);
      setRules(reset);
      setEditingId(null);
      setCreating(false);
      show('Restored baseline LoanFlow eligibility policy.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Could not reset rules.');
    } finally {
      setSaving(false);
    }
  }

  function changeMetric(metricKey: CreatableRuleMetricKey) {
    const meta = RULE_METRIC_DEFAULTS[metricKey];
    setNewRule((current) => ({
      ...current,
      metricKey,
      category: meta.category,
      metricLabel: meta.metricLabel,
      unit: meta.unit,
      minValue: String(meta.minValue),
      maxValue: String(meta.maxValue),
      step: String(meta.step),
      value: '',
    }));
    setCreateError(null);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setCreateError(null);
    const numericFields = [newRule.value, newRule.minValue, newRule.maxValue, newRule.step];
    if (numericFields.some((value) => value.trim() === '')) {
      setCreateError('Complete the threshold, minimum, maximum and step values.');
      return;
    }
    const input: CreateRuleInput = {
      code: newRule.code,
      name: newRule.name,
      description: newRule.description,
      category: newRule.category,
      metricKey: newRule.metricKey,
      operator: newRule.operator,
      metricLabel: newRule.metricLabel,
      unit: newRule.unit,
      value: Number(newRule.value),
      minValue: Number(newRule.minValue),
      maxValue: Number(newRule.maxValue),
      step: Number(newRule.step),
      severity: newRule.severity,
      active: newRule.active,
      auditNote: newRule.auditNote,
    };
    if (Number.isNaN(input.value) || Number.isNaN(input.minValue) || Number.isNaN(input.maxValue)) {
      setCreateError('Enter valid numeric values for the rule.');
      return;
    }
    setSaving(true);
    try {
      const updated = await rulesApi.createRule(session, input);
      setRules(updated);
      setCreating(false);
      setNewRule(emptyNewRuleDraft());
      show(`Created ${input.code.trim().toUpperCase()} (${input.name.trim()}).`);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Could not create rule.');
    } finally {
      setSaving(false);
    }
  }

  if (!authorized) {
    return (
      <section className="panel empty-state expert-empty" role="alert">
        <span className="empty-icon">
          <Lock size={24} />
        </span>
        <h3>Access restricted — Domain Expert credentials required</h3>
        <p>
          Unauthorized users cannot access the loan eligibility rules management interface.
        </p>
      </section>
    );
  }

  return (
    <section className="expert-area">
      <header className="panel expert-area-head">
        <span className="eyebrow">
          Domain Policy · Verified as {session.name} ({session.email})
        </span>
        <h1>Loan eligibility rules</h1>
        <p className="expert-lede">
          Configure LoanFlow’s lending thresholds, rule severity, and policy status. Access is
          restricted to verified Domain Expert sessions. Active rules are applied dynamically to
          applicant and reviewer assessments and to prediction-policy comparisons.
        </p>
        <dl className="expert-facts">
          <div>
            <dt>Total rules</dt>
            <dd>{rules.length || '—'}</dd>
          </div>
          <div>
            <dt>Active required</dt>
            <dd>{rules.filter((rule) => rule.active && rule.severity === 'required').length}</dd>
          </div>
          <div>
            <dt>Active advisory</dt>
            <dd>{rules.filter((rule) => rule.active && rule.severity === 'advisory').length}</dd>
          </div>
          <div>
            <dt>Access level</dt>
            <dd>Domain Expert</dd>
          </div>
        </dl>
      </header>

      {creating && (
        <form
          className="panel rule-edit-form create-rule-form"
          onSubmit={(event) => void handleCreate(event)}
          noValidate
        >
          <div className="drawer-section-head">
            <div>
              <h2>Create eligibility rule</h2>
              <p className="workbench-desc">
                New active rules are immediately included in LoanFlow eligibility assessments.
              </p>
            </div>
            <span className="pill">Dynamic policy</span>
          </div>

          <div className="detail-grid">
            <Field label="Rule code" htmlFor="new-rule-code" hint="Unique code, e.g. POL-10.">
              <TextInput
                id="new-rule-code"
                placeholder="POL-10"
                value={newRule.code}
                onChange={(event) => {
                  setNewRule((current) => ({ ...current, code: event.target.value }));
                  setCreateError(null);
                }}
              />
            </Field>

            <Field label="Rule name" htmlFor="new-rule-name">
              <TextInput
                id="new-rule-name"
                placeholder="e.g. Maximum debt-to-income ratio"
                value={newRule.name}
                onChange={(event) => {
                  setNewRule((current) => ({ ...current, name: event.target.value }));
                  setCreateError(null);
                }}
              />
            </Field>

            <Field label="Category" htmlFor="new-rule-category">
              <SelectInput
                id="new-rule-category"
                value={newRule.category}
                onChange={(event) =>
                  setNewRule((current) => ({
                    ...current,
                    category: event.target.value as RuleCategory,
                  }))
                }
              >
                {(Object.keys(RULE_CATEGORY_LABEL) as RuleCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {RULE_CATEGORY_LABEL[cat]}
                  </option>
                ))}
              </SelectInput>
            </Field>

            <Field
              label="Evaluated metric"
              htmlFor="new-rule-metric"
              hint="Determines how the rule is computed during eligibility checks."
            >
              <SelectInput
                id="new-rule-metric"
                value={newRule.metricKey}
                onChange={(event) => changeMetric(event.target.value as CreatableRuleMetricKey)}
              >
                {(Object.keys(RULE_METRIC_LABEL) as CreatableRuleMetricKey[]).map((metric) => (
                  <option key={metric} value={metric}>
                    {RULE_METRIC_LABEL[metric]}
                  </option>
                ))}
              </SelectInput>
            </Field>

            <Field label="Comparison" htmlFor="new-rule-operator">
              <SelectInput
                id="new-rule-operator"
                value={newRule.operator}
                onChange={(event) =>
                  setNewRule((current) => ({
                    ...current,
                    operator: event.target.value as 'lte' | 'gte',
                  }))
                }
              >
                <option value="lte">≤ Maximum (value must not exceed threshold)</option>
                <option value="gte">≥ Minimum (value must reach threshold)</option>
              </SelectInput>
            </Field>

            <Field label="Threshold value" htmlFor="new-rule-value">
              <TextInput
                id="new-rule-value"
                type="number"
                step="any"
                value={newRule.value}
                onChange={(event) => {
                  setNewRule((current) => ({ ...current, value: event.target.value }));
                  setCreateError(null);
                }}
              />
            </Field>

            <Field label="Minimum allowed threshold" htmlFor="new-rule-min">
              <TextInput
                id="new-rule-min"
                type="number"
                step="any"
                value={newRule.minValue}
                onChange={(event) => {
                  setNewRule((current) => ({ ...current, minValue: event.target.value }));
                  setCreateError(null);
                }}
              />
            </Field>

            <Field label="Maximum allowed threshold" htmlFor="new-rule-max">
              <TextInput
                id="new-rule-max"
                type="number"
                step="any"
                value={newRule.maxValue}
                onChange={(event) => {
                  setNewRule((current) => ({ ...current, maxValue: event.target.value }));
                  setCreateError(null);
                }}
              />
            </Field>

            <Field label="Step" htmlFor="new-rule-step">
              <TextInput
                id="new-rule-step"
                type="number"
                step="any"
                min="0"
                value={newRule.step}
                onChange={(event) => setNewRule((current) => ({ ...current, step: event.target.value }))}
              />
            </Field>

            <Field label="Metric label" htmlFor="new-rule-metric-label">
              <TextInput
                id="new-rule-metric-label"
                value={newRule.metricLabel}
                onChange={(event) =>
                  setNewRule((current) => ({ ...current, metricLabel: event.target.value }))
                }
              />
            </Field>

            <Field label="Unit" htmlFor="new-rule-unit">
              <TextInput
                id="new-rule-unit"
                value={newRule.unit}
                onChange={(event) =>
                  setNewRule((current) => ({ ...current, unit: event.target.value }))
                }
              />
            </Field>

            <Field label="Severity" htmlFor="new-rule-severity">
              <SelectInput
                id="new-rule-severity"
                value={newRule.severity}
                onChange={(event) =>
                  setNewRule((current) => ({
                    ...current,
                    severity: event.target.value as RuleSeverity,
                  }))
                }
              >
                <option value="required">Required (hard eligibility check)</option>
                <option value="advisory">Advisory (manual review flag)</option>
              </SelectInput>
            </Field>
          </div>

          <Field label="Rule description" htmlFor="new-rule-description">
            <TextArea
              id="new-rule-description"
              rows={2}
              value={newRule.description}
              placeholder="Explain what this rule checks and why it matters."
              onChange={(event) =>
                setNewRule((current) => ({ ...current, description: event.target.value }))
              }
            />
          </Field>

          <Field label="Policy audit note" htmlFor="new-rule-note">
            <TextInput
              id="new-rule-note"
              value={newRule.auditNote}
              placeholder="Reason for introducing this rule."
              onChange={(event) =>
                setNewRule((current) => ({ ...current, auditNote: event.target.value }))
              }
            />
          </Field>

          <Switch
            id="new-rule-active"
            checked={newRule.active}
            onChange={(checked) => setNewRule((current) => ({ ...current, active: checked }))}
            label="Rule active in eligibility engine"
            description="Active rules are evaluated immediately across the frontend assessments."
          />

          {createError && (
            <p className="form-error" role="alert">
              <AlertTriangle size={15} />
              {createError}
            </p>
          )}

          <div className="review-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setCreating(false);
                setCreateError(null);
                setNewRule(emptyNewRuleDraft());
              }}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? <span className="spinner" /> : <Check size={14} />}
              {saving ? 'Creating…' : 'Create rule'}
            </button>
          </div>
        </form>
      )}

      <div className="panel toolbar expert-toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search rule code, name or note…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search eligibility rules"
          />
        </div>

        <div className="filter-tabs" role="group" aria-label="Filter by severity">
          {(['all', 'required', 'advisory'] as const).map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={severityFilter === level}
              className={`filter-tab ${severityFilter === level ? 'active' : ''}`}
              onClick={() => setSeverityFilter(level)}
            >
              {level === 'all' ? 'All severities' : level === 'required' ? 'Required' : 'Advisory'}
            </button>
          ))}
        </div>

        <label className="sort-select">
          Status
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            aria-label="Filter by activation status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="disabled">Disabled only</option>
          </select>
        </label>

        <label className="sort-select">
          Category
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value as CategoryFilter)}
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {(Object.keys(RULE_CATEGORY_LABEL) as RuleCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {RULE_CATEGORY_LABEL[cat]}
              </option>
            ))}
          </select>
        </label>

        <div className="filter-tabs" role="group" aria-label="View mode">
          <button
            type="button"
            aria-pressed={viewMode === 'cards'}
            className={`filter-tab ${viewMode === 'cards' ? 'active' : ''}`}
            onClick={() => setViewMode('cards')}
          >
            Cards
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'table'}
            className={`filter-tab ${viewMode === 'table' ? 'active' : ''}`}
            onClick={() => setViewMode('table')}
          >
            Table
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            setCreating(true);
            setEditingId(null);
            setCreateError(null);
          }}
          disabled={saving}
        >
          New rule
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void handleReset()}
          disabled={saving}
        >
          Reset to baseline
        </button>
      </div>

      {loading ? (
        <div className="panel loading-panel">
          <span className="spinner" /> Loading eligibility rules…
        </div>
      ) : loadError ? (
        <div className="panel empty-state">
          <div className="empty-icon">
            <AlertTriangle size={24} />
          </div>
          <h3>Could not load eligibility rules</h3>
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
          <h3>No eligibility rules match these filters</h3>
          <p>Widen the severity, status or category filter, or clear the search.</p>
        </div>
      ) : viewMode === 'table' ? (
        <div className="table-wrap">
          <table className="apps-table">
            <thead>
              <tr>
                <th scope="col">Rule</th>
                <th scope="col">Description</th>
                <th scope="col">Current value</th>
                <th scope="col">Severity</th>
                <th scope="col">Activation status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((rule) => (
                <tr key={rule.id}>
                  <td>
                    <strong className="record-ref">{rule.name}</strong>
                    <span className="cell-sub">
                      {rule.code} · {RULE_CATEGORY_LABEL[rule.category]}
                    </span>
                  </td>
                  <td>{rule.description}</td>
                  <td className="mono">
                    <strong>{formatRuleValue(rule)}</strong>
                  </td>
                  <td>
                    <span
                      className={`review-status ${
                        rule.severity === 'required' ? 'flagged' : 'pending'
                      }`}
                    >
                      {rule.severity}
                    </span>
                  </td>
                  <td>
                    <span className={`review-status ${rule.active ? 'validated' : 'pending'}`}>
                      {rule.active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rules-list">
          {filtered.map((rule) => {
            const isEditing = editingId === rule.id;
            const condition = summarizeRuleCondition(rule);
            return (
              <article key={rule.id} className={`panel rule-card ${rule.active ? '' : 'inactive'}`}>
                <div className="rule-card-head">
                  <div>
                    <div className="rule-title-row">
                      <span className="model-version-tag">{rule.code}</span>
                      <span className="pill">{RULE_CATEGORY_LABEL[rule.category]}</span>
                      {condition.isModified && (
                        <span className="rule-modified-tag">Modified</span>
                      )}
                      <h2>{rule.name}</h2>
                    </div>
                    <p className="workbench-desc">{rule.description}</p>
                  </div>
                  <div className="rule-badges">
                    <span
                      className={`review-status ${
                        rule.severity === 'required' ? 'flagged' : 'pending'
                      }`}
                    >
                      {rule.severity}
                    </span>
                    <span className={`review-status ${rule.active ? 'validated' : 'pending'}`}>
                      {rule.active ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                </div>

                <div className="rule-condition-box">
                  <div className="rule-condition-top">
                    <code className="rule-formula">{condition.formula}</code>
                    <span className="cell-muted">{condition.baselineText}</span>
                  </div>
                  <p className="rule-effect">{condition.evaluationEffect}</p>
                </div>

                {isEditing ? (
                  <form
                    className="rule-edit-form"
                    onSubmit={(event) => void handleSave(event, rule)}
                    noValidate
                  >
                    <div className="detail-grid">
                      <Field
                        label={`${rule.metricLabel} (${rule.unit})`}
                        htmlFor={`rule-val-${rule.id}`}
                        hint={`Allowed: ${rule.minValue}–${rule.maxValue} ${rule.unit}`}
                      >
                        <TextInput
                          id={`rule-val-${rule.id}`}
                          type="number"
                          min={rule.minValue}
                          max={rule.maxValue}
                          step={rule.step}
                          value={draftValue}
                          onChange={(event) => {
                            setDraftValue(event.target.value);
                            setFormError(null);
                          }}
                        />
                      </Field>

                      <Field label="Rule severity" htmlFor={`rule-sev-${rule.id}`}>
                        <SelectInput
                          id={`rule-sev-${rule.id}`}
                          value={draftSeverity}
                          onChange={(event) => setDraftSeverity(event.target.value as RuleSeverity)}
                        >
                          <option value="required">Required (hard eligibility check)</option>
                          <option value="advisory">Advisory (manual review flag)</option>
                        </SelectInput>
                      </Field>
                    </div>

                    <Field label="Policy audit note" htmlFor={`rule-note-${rule.id}`}>
                      <TextInput
                        id={`rule-note-${rule.id}`}
                        value={draftNote}
                        onChange={(event) => setDraftNote(event.target.value)}
                      />
                    </Field>

                    <Switch
                      id={`rule-active-${rule.id}`}
                      checked={draftActive}
                      onChange={setDraftActive}
                      label="Rule active in eligibility engine"
                      description="Disabled rules are skipped during automated eligibility checks."
                    />

                    {formError && (
                      <p className="form-error" role="alert">
                        <AlertTriangle size={15} />
                        {formError}
                      </p>
                    )}

                    <div className="review-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEditingId(null)}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                        {saving ? <span className="spinner" /> : <Check size={14} />}
                        {saving ? 'Saving…' : 'Save rule'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="rule-card-foot">
                    <div className="rule-meta">
                      <span>
                        <strong>
                          {rule.metricLabel}: {rule.value} {rule.unit}
                        </strong>
                      </span>
                      <span>{rule.auditNote}</span>
                      <span className="cell-muted">
                        Updated by {rule.updatedBy} · {formatDateTime(rule.updatedAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => startEdit(rule)}
                    >
                      Edit rule
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="expert-note">
        <ShieldCheck size={15} />
        <span>
          Identity verified for {session.email}. Changes are saved to your Domain Expert policy
          workspace and audited with your name and timestamp.
        </span>
      </div>

      <Toast toast={toast} onClose={dismiss} />
    </section>
  );
}

// <<< TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — END
