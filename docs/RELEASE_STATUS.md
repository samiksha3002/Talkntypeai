# Release status

Recorded 3 December 2026 (IST). Production evidence below was supplied by the owner; this preparation did not inspect or change hosting.

## Live frontend and backend

- Live release: `cb28ffc` (`cb28ffc1fc3ce222e563f7da4d3ffa6313f10e4d`).
- Frontend: Vercel deployment `dpl_5rhnEBLbyDQ6tnrE7CWF5S1bSved` is Ready on `talkntype.pro`. The deployed commit `cb28ffc` comes from the CLI deployment report, not Vercel Git metadata.
- Backend: Render Node was deployed on `cb28ffc`.

## Confirmed production flows

The owner confirmed all four production flows working:

1. Exact citation search. The exact citation result was also observed in production.
2. Party-name search.
3. Recent Judgements.
4. Original Court PDF.

These production confirmations are distinct from the local regression checks used to prepare the synchronization branch.

## Main and the combined version

Comparison against fetched `origin/main` at `1368ab6c92c6a6c56e7aa14448428395267a371e`:

- Main already contains the full live production baseline `823117ee85303db9dd7d7a5b16d85d12ba6f977a`, the parent of `cb28ffc`.
- Main is missing the single Judgements patch `cb28ffc`, covering citation handling, party-name search, Recent Judgements, court filters and Original Court PDFs, with supporting tests.
- Main uniquely contains `1368ab6`, which returns HTTP 503 when secure-session creation fails during login, plus regression tests. This fix must be preserved.
- `a01e53402338548fa798a53096b36155b244a51a` combines the Judgements patch with main's login fix. Its diff against main is exactly the 14-file Judgements patch; `routes/auth.js` and `tests/login-session.test.mjs` are identical to main.

## Not deployed and out of scope

The combined version `a01e534` is not live yet. The local branch `sync/judgements-baseline` starts there and adds this status document for review. Neither this synchronization branch nor its documentation is claimed deployed.

All other local-only work is outside this synchronization scope and is not included or claimed deployed. Historical candidate documents are not evidence that their candidate work is live.

This preparation authorizes no push, merge, deployment or hosting-setting change.

## Local validation of the combined version

Run on `sync/judgements-baseline` on 3 December 2026 (IST):

- Focused Node tests: `indian-kanoon-query`, `party-search`, `recent-judgements`, `original-court-pdf` and `login-session`: 120 passed, 0 failed, 0 skipped.
- `node tests/citation-search-browser.verify.mjs`: passed using a mocked provider; one browser search request, zero background API requests and no runtime errors.
- `npm run build`: passed, including checksum-verified OCR model provisioning and English/Hindi/Marathi recognition prechecks. Vite reported its large-chunk warning.
- Git whitespace check passed. Main is an ancestor of the combined version; login implementation and login tests match main exactly.

Local validation does not deploy the combined version or replace the production confirmations above. Build outputs and local dependencies are excluded from the commit.
