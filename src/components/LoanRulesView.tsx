// ======================================================================
// >>> TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — START
// ======================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { RULE_CATEGORY_LABEL, rulesApi } from '../api/rulesApi';
import type { LoanEligibilityRule, RuleCategory, RuleSeverity } from '../api/rulesApi';
import { canManageLoanRules } from '../auth';
import type { ExpertSession } from '../auth';
import { formatDateTime } from '../utils/format';
import { summarizeRuleCondition } from '../utils/ruleConditionSummary';
import { Field, SelectInput, Switch, TextInput } from './Fields';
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
      show('Restored baseline LoanFlow eligibility policy.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Could not reset rules.');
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
          restricted to verified Domain Expert sessions.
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
