// ======================================================================
// >>> TASK 11.2 — DATASET INSPECTOR: DIMENSIONS, COLUMNS & PREVIEW — START
// ======================================================================

import type { DatasetInfo } from '../api/aiWorkbenchApi';
import { formatPercent } from '../utils/format';
import { AlertTriangle, Check } from './Icons';

function formatCellValue(value: string | number | boolean | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

export function DatasetInspector({ dataset }: { dataset: DatasetInfo }) {
  const columnNames = dataset.columns.map((col) => col.name);

  return (
    <div className="inspector-stack">
      <div className="inspector-dimensions">
        <div className="tile">
          <span>Dimensions</span>
          <strong className="mono">
            {dataset.rows.toLocaleString('en-IE')} rows × {dataset.columns.length} cols
          </strong>
        </div>
        <div className="tile">
          <span>Total cells</span>
          <strong className="mono">
            {(dataset.rows * dataset.columns.length).toLocaleString('en-IE')}
          </strong>
        </div>
        <div className="tile">
          <span>Missing rate</span>
          <strong className="mono">{formatPercent(dataset.missingRate)}</strong>
        </div>
        <div className="tile">
          <span>Source</span>
          <strong>{dataset.source === 'uploaded' ? 'Uploaded CSV' : 'Catalog dataset'}</strong>
        </div>
      </div>

      {dataset.qualityWarnings.length > 0 ? (
        <div className="quality-warnings" role="status">
          <div className="quality-warnings-head">
            <AlertTriangle size={15} />
            <strong>
              {dataset.qualityWarnings.length} potential data quality issue
              {dataset.qualityWarnings.length === 1 ? '' : 's'} detected
            </strong>
          </div>
          <ul>
            {dataset.qualityWarnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="pipeline-note">
          <Check size={14} /> No missing-value or structural quality warnings detected in this dataset.
        </p>
      )}

      <div className="inspector-section">
        <h3>Column schema & data types</h3>
        <div className="table-wrap">
          <table className="apps-table">
            <thead>
              <tr>
                <th scope="col">Column</th>
                <th scope="col">Data type</th>
                <th scope="col">Missing</th>
                <th scope="col">Unique</th>
                <th scope="col">Samples</th>
                <th scope="col">Quality check</th>
              </tr>
            </thead>
            <tbody>
              {dataset.columns.map((col) => (
                <tr key={col.name}>
                  <td>
                    <strong className="mono">{col.name}</strong>
                  </td>
                  <td>
                    <span className="dtype-pill">{col.dataType}</span>
                  </td>
                  <td className="mono">
                    {col.missingCount} ({formatPercent(col.missingRate)})
                  </td>
                  <td className="mono">{col.uniqueCount.toLocaleString('en-IE')}</td>
                  <td className="cell-muted">{col.sampleValues.join(', ') || '—'}</td>
                  <td>
                    {col.qualityIssues.length > 0 ? (
                      <span className="review-status pending">{col.qualityIssues.join('; ')}</span>
                    ) : (
                      <span className="review-status validated">Clean</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="inspector-section">
        <h3>Record preview ({dataset.previewRecords.length} rows)</h3>
        <div className="table-wrap">
          <table className="apps-table preview-table">
            <thead>
              <tr>
                {columnNames.map((name) => (
                  <th key={name} scope="col" className="mono">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dataset.previewRecords.map((record, rowIdx) => (
                <tr key={rowIdx}>
                  {columnNames.map((name) => {
                    const value = record[name] ?? null;
                    return (
                      <td key={name} className={value === null ? 'null-cell mono' : 'mono'}>
                        {formatCellValue(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// <<< TASK 11.2 — DATASET INSPECTOR: DIMENSIONS, COLUMNS & PREVIEW — END
