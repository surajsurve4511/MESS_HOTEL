# Data Transfers: Safe Imports, Opening Balances and Formula-Neutralized Exports

**Scope:** IMP-06 / PLT-10 / INT-06 / ACC-08 / ACC-30 / DEC-13  
**Authority:** Migration `048_data_imports_and_exports.sql`, `commit_member_import_batch()`, `record_export_download()`, `data_import_batches`, `data_import_rows`, `data_export_jobs`, `data_export_audit`.

---

## 1. Architectural Scope

HospitalityOS provides strict, auditable, and bounded data transfers for both ingestion and extraction:
- **Roster & Opening Balance Ingestion (PLT-10 / DEC-13 / ACC-08)**: Preview-first staging, row-level validation, duplicate detection, owner-approved financial cutover date, atomic commit RPC, and idempotent replay without duplicating records or debt.
- **Audited Dataset Extraction (INT-06 / ACC-30)**: Role-gated export requests, expiring capability download tokens, stable cursor pagination beyond page boundaries, immutable audit logs, and spreadsheet formula-injection neutralization across all cells.

---

## 2. Spreadsheet Formula Injection Neutralization (INT-06 / ACC-30)

Spreadsheet applications (Microsoft Excel, LibreOffice Calc, Google Sheets) execute Dynamic Data Exchange (DDE) commands or formulas when cells begin with trigger characters:
```
=   +   -   @   \t   \r   \n   %
```

### Neutralization Standard (`sanitizeCsvCell`):
1. **Trigger Prefixing**: Any value beginning with a trigger character is prefixed with a single quote (`'`), instructing spreadsheet parsers to treat the content strictly as literal text.
2. **RFC 4180 Quoting**: Cells containing commas (`,`), double quotes (`"`), carriage returns (`\r`), or newlines (`\n`) are enclosed in double quotes with internal quotes escaped as `""`.
3. **Stream Safety**: Cell sanitization is applied dynamically to every emitted cell in `formatCsvRow()` before output is flushed to the network stream.

### Malicious Variants Neutralized:
- `=cmd|' /C calc'!A0` → `"'=cmd|' /C calc'!A0"`
- `@SUM(A1:A10)` → `'@SUM(A1:A10)`
- `+1+2` → `'+1+2`
- `-100` → `'-100`
- `\tmalicious` → `'\tmalicious`
- `\rmalicious` → `"'\\rmalicious"`
- `\nmalicious` → `"'\\nmalicious"`
- `%DDE_COMMAND` → `'%DDE_COMMAND`

---

## 3. Safe Import Lifecycle (PLT-10 / DEC-13 / ACC-08)

### Ingestion State Machine:
```
[ CSV Upload ] ──(preview)──> [ previewed ] ──(commit with cutover date)──> [ committed ]
                                     │                                              │
                                     └──(validation failure)──> [ failed ]         └──(retry with same key)──> [ replayed: true ]
```

### A. Size & Row Bounds
- Uploads are capped at **2 MB** (`MAX_IMPORT_BYTES = 2097152`).
- Batches are capped at **2,000 rows** (`MAX_IMPORT_ROWS = 2000`).
- Oversized or malformed files fail immediately during initial parse with explicit error responses.

### B. Preview Staging
- The upload parses headers and staged rows into `public.data_import_batches` and `public.data_import_rows` with `status = 'previewed'`.
- Row validation checks for required fields, phone number structure (10–15 digits), and non-negative opening balance amounts.
- Duplicate candidates are matched against existing location subscribers by phone or email and flagged with `validation_status = 'duplicate'` and `duplicate_of_id`.
- **Zero side-effects during preview**: No subscribers, profiles, or opening balance invoices are created during the preview phase.

### C. DEC-13 Financial Cutover & Owner Approval
- Committing an import requires explicit organization owner authority (`requireLocationOwner` & DB lock on `organizations.owner_id`) and recent MFA assurance (`requireRecentMfa`).
- Requires an approved financial cutover date (`cutoverDate: YYYY-MM-DD`). Opening balances are recorded as cutover liabilities in `invoices` with amount and status `'unpaid'`, tagged with provenance metadata.
- **No Automatic Customer Messaging (PLT-10)**: Committing a batch does NOT dispatch SMS, email, or WhatsApp alerts to imported contacts.

### D. Idempotent Replay (ACC-08)
- Every commit request requires a client-generated UUID `requestKey`.
- Repeating a commit with the same key returns the existing stored receipt with `replayed: true`.
- The database RPC prevents duplicate insertion of subscribers or invoices across repeat or concurrent attempts.

---

## 4. Audited, Expiring CSV Exports (INT-06 / ACC-30)

### A. Two-Phase Tokenized Flow
1. **Request Phase (`POST /api/data-transfers/export`)**:
   - Authorized actor requests an export for an active location (`members`, `attendance`, `dues`, `audit`).
   - Sensitive financial dues and audit exports require manager, admin, or owner role.
   - Inserts record into `public.data_export_jobs` with a random UUID `download_token` and a 1-hour expiration timestamp (`expires_at = clock_timestamp() + interval '1 hour'`).
   - Appends an audit row to `public.data_export_audit` with `action = 'requested'`.
2. **Download Phase (`GET /api/data-transfers/exports/download/:token`)**:
   - The token is verified by database RPC `record_export_download()`.
   - If expired, marks job `expired` and returns HTTP 410 `EXPORT_EXPIRED`.
   - If valid, logs `action = 'downloaded'` in `public.data_export_audit` and marks job `completed`.
   - Streams CSV with headers `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename=...`, and `Cache-Control: no-store, private`.

### B. Stable Cursor Pagination
- To export datasets beyond single-page limits without duplicating or dropping rows, queries use deterministic cursor pagination: `ORDER BY id ASC LIMIT 500`.
- The stream chunks data continuously until exhaustion and updates the finalized `row_count` on the job record.

### C. Immutable Audit Log
- The `public.data_export_audit` table has trigger `immutable_export_audit` executing `reject_export_audit_mutation()`.
- Any attempt to update or delete audit records raises `DATA_EXPORT_AUDIT_IMMUTABLE`.

---

## 5. Verification Evidence

1. **Native PostgreSQL Integration Suite:**
   - Command: `npm run test:data-transfers-db` (`scripts/test-data-transfers-db.mjs`)
   - Assertions: **28 assertions** verifying preview staging, owner-only authorization, inactive location denial, atomic commit with DEC-13 opening balances, duplicate skipping, idempotent replay (ACC-08), conflicting key rejection, export job download token validation, audit immutability, and token expiration.
2. **API Unit & Route Suite:**
   - Command: `npx vitest run src/tests/dataTransfers.unit.test.js`
   - Assertions: **18 tests** verifying formula neutralization variants, bounded CSV parser, preview validation, MFA enforcement, idempotency, role-gating for financial exports, and expired token handling.
3. **Workspace Component Suite:**
   - Command: `npx vitest run src/platform/dataTransfers/DataTransferControls.unit.test.tsx`
   - Assertions: **5 tests** verifying export dataset controls, import preview summary display, duplicate resolution controls, and schema validation.
