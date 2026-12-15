// ======================================================================
// >>> TASK 11.1 — DATASET UPLOAD PARSER & STRUCTURE SCHEMA — START
// ======================================================================

export type ColumnDataType = 'integer' | 'float' | 'boolean' | 'date' | 'categorical';

export interface DatasetColumnInfo {
  name: string;
  dataType: ColumnDataType;
  missingCount: number;
  missingRate: number;
  uniqueCount: number;
  sampleValues: string[];
  qualityIssues: string[];
}

export type DatasetRecord = Record<string, string | number | boolean | null>;

export interface ParsedDatasetInspection {
  rows: number;
  columnsCount: number;
  missingRate: number;
  columns: DatasetColumnInfo[];
  previewRecords: DatasetRecord[];
  qualityWarnings: string[];
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function inferDataType(values: string[]): ColumnDataType {
  if (values.length === 0) return 'categorical';
  if (values.every((val) => /^(true|false|yes|no)$/i.test(val))) return 'boolean';
  if (values.every((val) => /^-?\d+$/.test(val))) return 'integer';
  if (values.every((val) => /^-?\d+(\.\d+)?$/.test(val))) return 'float';
  if (values.every((val) => /^\d{4}-\d{2}-\d{2}/.test(val))) return 'date';
  return 'categorical';
}

function parseCellValue(raw: string, dataType: ColumnDataType): string | number | boolean | null {
  if (!raw || raw.toLowerCase() === 'null' || raw.toLowerCase() === 'na' || raw === '—') {
    return null;
  }
  if (dataType === 'integer' || dataType === 'float') {
    const num = Number(raw);
    return Number.isFinite(num) ? num : raw;
  }
  if (dataType === 'boolean') {
    return /^(true|yes)$/i.test(raw);
  }
  return raw;
}

/**
 * Parses CSV text in the browser and extracts dataset dimensions, column
 * metadata, inferred data types, data quality warnings, and record previews.
 */
export function parseCsvDataset(csvText: string): ParsedDatasetInspection {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    throw new Error('The uploaded CSV must include a header row and at least one data record.');
  }

  const headers = splitCsvLine(lines[0]).map((header, index) => header || `column_${index + 1}`);
  const rawRows = lines.slice(1).map(splitCsvLine);
  const rowCount = rawRows.length;
  const colCount = headers.length;

  let totalMissingCells = 0;
  const qualityWarnings: string[] = [];

  const columns: DatasetColumnInfo[] = headers.map((name, colIdx) => {
    const rawValues = rawRows.map((row) => row[colIdx] ?? '');
    const nonEmpty = rawValues.filter(
      (val) => val.length > 0 && val.toLowerCase() !== 'null' && val.toLowerCase() !== 'na',
    );
    const missingCount = rowCount - nonEmpty.length;
    totalMissingCells += missingCount;
    const missingRate = rowCount > 0 ? missingCount / rowCount : 0;
    const dataType = inferDataType(nonEmpty);
    const uniqueValues = Array.from(new Set(nonEmpty));
    const qualityIssues: string[] = [];

    if (missingCount > 0) {
      qualityIssues.push(`${missingCount} missing value${missingCount === 1 ? '' : 's'}`);
    }
    if (uniqueValues.length === 1 && rowCount > 1) {
      qualityIssues.push('Constant column (zero variance)');
    }
    if (dataType === 'categorical' && uniqueValues.length > Math.max(10, rowCount * 0.8)) {
      qualityIssues.push('High cardinality / identifier-like');
    }

    if (qualityIssues.length > 0) {
      qualityWarnings.push(`${name}: ${qualityIssues.join(', ')}`);
    }

    return {
      name,
      dataType,
      missingCount,
      missingRate,
      uniqueCount: uniqueValues.length,
      sampleValues: uniqueValues.slice(0, 3),
      qualityIssues,
    };
  });

  const previewRecords: DatasetRecord[] = rawRows.slice(0, 12).map((row) => {
    const record: DatasetRecord = {};
    headers.forEach((header, idx) => {
      record[header] = parseCellValue(row[idx] ?? '', columns[idx].dataType);
    });
    return record;
  });

  const totalCells = rowCount * colCount;
  return {
    rows: rowCount,
    columnsCount: colCount,
    missingRate: totalCells > 0 ? totalMissingCells / totalCells : 0,
    columns,
    previewRecords,
    qualityWarnings,
  };
}

// <<< TASK 11.1 — DATASET UPLOAD PARSER & STRUCTURE SCHEMA — END
