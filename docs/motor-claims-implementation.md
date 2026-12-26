# Motor Accident and Claim: local implementation

## Source and import

The supplied DOCX is the only legal-text source. Its SHA-256 and per-template verification results are recorded in `data/motor-claim/verification.json`. Word renders the original as **31 pages**, agreeing with its stored page count. Nothing was truncated to the 30 pages stated in the request.

All 813 source body elements are accounted for: 812 elements are partitioned into the drafts below; the original final section properties are retained in each extracted document. Tables, blank paragraphs, numbering definitions, run/paragraph properties, fonts, margins, tabs, and explicit breaks are retained as native OOXML. Personal author metadata and the original email hyperlink destination are anonymized.

1. Application under Section 166, including verification and the application cover sheet
2. Affidavit of Legal Heirs
3. Vakalatnama
4. Application for Permission to Appoint Advocate
5. List of Documents
6. Photo Certificate
7. Affidavit cum Declaration
8. Memo of Address
9. Undertaking
10. Affidavit for Jurisdiction

The source-specific importer checks that restoring every exact source value reproduces every paragraph's original text. It also compares all protected XML structure after masking text nodes. No legal prose is generated or rewritten. Blank form slots receive editable fields.

Re-import with:

```powershell
python scripts/import-motor-claims.py 'C:\Users\hp\Downloads\VIJAY ADSUL ADV - FATAL.-icici lombard -walter coutinho.docx'
```

## Application behavior

The existing Available Templates area contains a matching **Motor Accident and Claim** card that expands to the ten templates. Existing templates and routes remain in place.

Source drafts use a case-field form and a native-document preview inside the existing editor route. The legal body is locked. Repeated occurrences of the same case field update together. Different meanings that happen to share a source value are separate: monthly income and the court-fee claim, for example, both originally read one lakh. Amounts in words are separately editable and flagged for review.

Source inconsistencies are disclosed in the editor: conflicting accident locations, deceased names/aliases, advocate names and addresses, injury/death references, pronouns, and source typos. Conflicting values remain separate fields. They are not silently reconciled.

The existing owner-scoped Save, revision, idempotency, My Drafts, reopening, and in-memory unsaved-recovery mechanisms are reused. Source drafts store validated field values in the existing content property, rather than a lossy HTML reconstruction. The server rejects attempts to replace a saved source draft's legal body with arbitrary HTML. Case content is not written to browser persistent storage.

Both editor Save locations now have a **Download** menu with Word and PDF options. Downloads snapshot current edits without saving. Native DOCX creation and source previews run in the browser from bundled anonymized source assets. Editing fields does not upload each keystroke to the server. PDF and existing HTML-draft conversions use the Node export endpoint, with temporary files removed afterward.

## Conversion requirement

This Windows machine has Microsoft Word; native and existing HTML conversions were tested with it. Other hosts need LibreOffice on PATH or an explicit `SOFFICE_PATH`. The LibreOffice branch is implemented but was not exercised on this machine. No conversion service was deployed.

Native Word styling and explicit breaks are retained. Different field lengths can naturally change wrapping and page count. The browser preview is not a pixel-identical Word renderer. Existing HTML drafts retain their supported inline formatting through the existing sanitizer; they do not have an original native Word package to preserve.

## Verification

- Import: complete source coverage, exact paragraph text restoration, and protected formatting-structure checks pass for all ten drafts.
- Automated tests cover every native DOCX package, repeated replacements, removal of original personal details (including hidden email targets), Unicode/XML escaping, field validation, unsaved download response, and save/reopen/update through the existing API with an in-memory repository.
- Word integration: real DOCX and PDF conversion passed for all ten source templates and an existing formatted HTML draft. Every resulting PDF was parsed and checked for the latest edited text. PDF page images and contact sheets were rendered locally for review.
- `npm run typecheck:drafting` passes: strict checks for native document/export utilities and compatible checks for the drafting React module and its dependencies.
- `npm run test:drafting` passes; the converter integration test is opt-in in ordinary test runs.
- Full Node regression suite: **327 passed, 0 failed, 1 opt-in converter test skipped**. The converter integration was also run separately and passed for all eleven documents described above.
- `npm run build` passes and bundles all ten anonymized DOCX assets. Build emits the existing large-bundle warning.
- Repository ESLint could not start because the existing configuration references an unavailable `reactHooks.configs.flat.recommended`; that unrelated configuration was not changed.
- Follow-up local verification used the isolated `talkntype_motor_review_20261226` MongoDB database. All ten source drafts passed real API save/reopen/update checks, repeated-field checks, unsaved Word/PDF exports, and direct database readback. Browser editing and saving were also checked for all ten templates, and the category auto-scroll fix was confirmed visually.
- Browser-downloaded Motor Accident Word/PDF files were checked for the latest unsaved claimant name. The existing-template browser download check was interrupted by a physical Escape stop and remains incomplete; existing HTML conversion had already passed the separate converter integration test.

Run the converter integration explicitly:

```powershell
$env:TEST_DRAFT_CONVERSION='1'
node --test tests/motor-claims.test.mjs
```

Temporary conversion files, copied source PDF, page images, test logs, and local verification scripts remain local and excluded from Git because the environment blocked automatic cleanup. The supplied original DOCX and the source-derived template assets are retained. The isolated local review database is retained for manual review. No production deployment was performed.
