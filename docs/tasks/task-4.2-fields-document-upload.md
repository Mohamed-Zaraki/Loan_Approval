# Task 4.2 — Reusable field controls and drag-and-drop proof-of-income upload

**User story:** Display Loan Application Form
**Branch:** `Task-4.2-Implement-reusable-field-controls-and-the-drag-and-drop-proof-of-income-upload`

## Description

Shared inputs with consistent validation styling, plus an upload widget with drag-and-drop, type/size enforcement, compression and preview.

## Implementation files

- `src/components/Fields.tsx`
- `src/components/DocumentUpload.tsx`
- `src/utils/documents.ts`
- `src/config.ts`
- `src/styles.css`

## Acceptance criteria

- A client can attach a valid PDF/JPG/PNG by browsing or dropping it, sees a clear preview, gets an explicit error for an invalid type/size, and cannot submit without the document.

## Code

### `src/components/Fields.tsx` — lines 15–32

Field wrapper hint/error.

```tsx
export function Field({ label, htmlFor, hint, error, className = '', children }: FieldProps) {
  return (
    <div className={`field ${className}`}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <span className="field-error" id={`${htmlFor}-error`}>
          <AlertTriangle size={13} />
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint">{hint}</span>
      ) : null}
    </div>
  );
}
```

### `src/components/Fields.tsx` — lines 48–89

Money, select and textarea controls.

```tsx
interface MoneyInputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function MoneyInput({ invalid = false, className = '', ...props }: MoneyInputProps) {
  return (
    <div className={`money ${invalid ? 'invalid' : ''} ${className}`}>
      <span aria-hidden="true">{CURRENCY_SYMBOL}</span>
      <input {...props} inputMode="decimal" aria-invalid={invalid || undefined} />
    </div>
  );
}

interface SelectInputProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function SelectInput({ invalid = false, className = '', children, ...props }: SelectInputProps) {
  return (
    <select
      {...props}
      className={`select ${invalid ? 'invalid' : ''} ${className}`}
      aria-invalid={invalid || undefined}
    >
      {children}
    </select>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export function TextArea({ invalid = false, className = '', ...props }: TextAreaProps) {
  return (
    <textarea
      {...props}
      className={`textarea ${invalid ? 'invalid' : ''} ${className}`}
      aria-invalid={invalid || undefined}
    />
  );
}
```

### `src/components/DocumentUpload.tsx` — lines 35–57

File handling and drag-and-drop.

```tsx
  async function handleFile(file: File | undefined) {
    if (!file || busy) return;

    setBusy(true);
    setError(null);
    try {
      onChange(await prepareIncomeDocument(file));
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : 'Could not read the selected file.',
      );
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    void handleFile(event.dataTransfer.files?.[0]);
  }

```

### `src/components/DocumentUpload.tsx` — lines 110–150

Dropzone and upload error.

```tsx
  return (
    <div className="document-field">
      <label
        htmlFor={id}
        className={`dropzone ${dragging ? 'dragging' : ''} ${invalid || error ? 'invalid' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          className="dropzone-input"
          accept={DOCUMENT_ACCEPT}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            void handleFile(event.target.files?.[0])
          }
        />
        <span className="dropzone-icon">
          {busy ? <span className="spinner" /> : <Upload size={20} />}
        </span>
        <span className="dropzone-title">
          {busy ? 'Reading the document…' : 'Click to upload or drag a file here'}
        </span>
        <span className="dropzone-hint">{DOCUMENT_ACCEPT_LABEL}</span>
      </label>

      {(error || invalid) && (
        <span className="field-error">
          <AlertTriangle size={13} />
          {error ?? 'Upload a proof of income document.'}
        </span>
      )}

      <span className="field-hint">{guidance}</span>
    </div>
  );
```

### `src/utils/documents.ts` — lines 41–105

Compression, type/size validation, PDF cap.

```ts
async function compressImage(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  const original = await readAsDataUrl(file);
  const image = await loadImage(original);
  const longestEdge = Math.max(image.width, image.height);
  const scale =
    longestEdge > DOCUMENT_IMAGE_MAX_EDGE ? DOCUMENT_IMAGE_MAX_EDGE / longestEdge : 1;

  if (scale === 1 && original.length < 600_000) {
    return { dataUrl: original, mimeType: file.type };
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));

  const context = canvas.getContext('2d');
  if (!context) return { dataUrl: original, mimeType: file.type };

  // White background keeps transparent PNG scans readable once flattened to JPEG.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  return { dataUrl: canvas.toDataURL(JPEG, 0.75), mimeType: JPEG };
}

export async function prepareIncomeDocument(file: File): Promise<IncomeDocument> {
  const isPdf = file.type === PDF;
  const isImage = file.type === JPEG || file.type === PNG;

  if (!isPdf && !isImage) {
    throw new Error('Upload the document as a PDF, JPG or PNG file.');
  }

  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error(
      `The file is larger than ${formatFileSize(MAX_DOCUMENT_BYTES)}. Upload a smaller scan or photo.`,
    );
  }

  if (isPdf) {
    if (file.size > MAX_STORED_PDF_BYTES) {
      throw new Error(
        'For this browser demo, PDFs must be under 1.5 MB. Upload a compressed PDF or a photo of the document.',
      );
    }

    return {
      name: file.name,
      mimeType: PDF,
      size: file.size,
      uploadedAt: new Date().toISOString(),
      dataUrl: await readAsDataUrl(file),
    };
  }

  const image = await compressImage(file);
  return {
    name: file.name,
    mimeType: image.mimeType,
    size: file.size,
    uploadedAt: new Date().toISOString(),
    dataUrl: image.dataUrl,
  };
}
```

### `src/config.ts` — lines 16–23

Upload constants.

```ts
/** Largest file accepted from the applicant. */
export const MAX_DOCUMENT_BYTES = 3 * 1024 * 1024;

/** PDFs are stored inline in the browser demo, so keep the original small. */
export const MAX_STORED_PDF_BYTES = 1_500_000;

/** Longest edge used when compressing a photo or scan before storing it. */
export const DOCUMENT_IMAGE_MAX_EDGE = 1600;
```

### `src/styles.css` — lines 1057–1128

Dropzone styles.

```css
.document-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.dropzone {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 24px 18px;
  border: 1.5px dashed #d0d5dd;
  border-radius: 13px;
  background: #fcfcfd;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
}

.dropzone:hover,
.dropzone.dragging {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.dropzone:focus-within {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.13);
}

.dropzone.invalid {
  border-color: #f04438;
  background: var(--red-soft);
}

.dropzone.invalid:hover {
  border-color: #f04438;
}

.dropzone-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.dropzone-icon {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  background: #fff;
  border: 1px solid var(--line);
  color: var(--brand);
  margin-bottom: 4px;
}

.dropzone-title {
  font-size: 12.5px;
  font-weight: 800;
}

.dropzone-hint {
  font-size: 11px;
  color: var(--muted);
}
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
