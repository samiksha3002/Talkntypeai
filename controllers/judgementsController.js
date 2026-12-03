// controllers/judgementsController.js

import ikService from "../services/indianKanoonService.js";
import { recentJudgementsRequest, isExcludedRecentDocument } from '../services/recentJudgements.js';

// ── GET /api/judgements/search ────────────────────────────────────────────────
async function search(req, res) {
  try {
    const {
      q      = "",
      page   = "0",
      court  = "",
      year   = "",      // ← added
      from   = "",
      to     = "",
      author = "",
    } = req.query;

    if (!q.trim()) {
      return res.status(400).json({ error: 'Query parameter "q" is required.' });
    }

    const raw  = await ikService.searchJudgements({
      formtext : q,
      pagenum  : parseInt(page, 10) || 0,
      filters  : { court, year, fromdate: from, todate: to, author },
    });

    const data = ikService.normaliseSearchResult(raw);
    return res.json(data);

  } catch (err) {
    console.error("[search] Error:", err.message);
    return res.status(502).json({ error: "Failed to fetch from Indian Kanoon." });
  }
}

// ── GET /api/judgements/latest ────────────────────────────────────────────────
async function getLatest(req, res) {
  try {
    const request = req.recentJudgements ?? recentJudgementsRequest(req.query?.page);
    const raw  = await ikService.searchJudgements({
      // Restrict at source before pagination; sorting individual pages locally
      // cannot produce a globally newest-first feed.
      formtext : request.formtext,
      pagenum  : request.page,
      filters  : {},
    });
    // Do not backfill or re-sort individual pages. Retain provider order and
    // its total (a global post-filter total cannot be inferred from one page).
    const data = ikService.normaliseSearchResult({
      ...raw, docs: (raw?.docs || []).filter(doc => !isExcludedRecentDocument(doc)),
    });
    return res.json(data);

  } catch (err) {
    console.error("[getLatest] Error:", err.message);
    return res.status(502).json({ error: "Failed to fetch latest judgements." });
  }
}

// ── GET /api/judgements/:docid ────────────────────────────────────────────────
async function getById(req, res) {
  try {
    const { docid } = req.params;

    if (!docid || isNaN(Number(docid))) {
      return res.status(400).json({ error: "Invalid document ID." });
    }

    const raw = await ikService.getDocument(docid);
    const doc = ikService.normaliseDoc(raw);
    doc.fulltext = raw.doc || "";

    return res.json(doc);

  } catch (err) {
    if (err.response?.status === 404) {
      return res.status(404).json({ error: "Document not found." });
    }
    console.error("[getById] Error:", err.message);
    return res.status(502).json({ error: "Failed to fetch document." });
  }
}

// ── GET /api/judgements/:docid/fragment ──────────────────────────────────────
async function getFragment(req, res) {
  try {
    const { docid } = req.params;
    const { q = "" } = req.query;

    const raw = await ikService.getDocumentFragment(docid, q);
    return res.json({ fragment: raw.fragment || raw });

  } catch (err) {
    console.error("[getFragment] Error:", err.message);
    return res.status(502).json({ error: "Failed to fetch fragment." });
  }
}

async function getOriginal(req, res) {
  const { docid } = req.params;
  if (!/^\d+$/.test(docid)) return res.status(400).json({ error: 'Invalid document ID.' });
  try {
    const bytes = await ikService.getOriginalPdf(docid);
    return res.set({ 'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="court-original-${docid}.pdf"`,
      'X-Content-Type-Options': 'nosniff' }).send(bytes);
  } catch (err) {
    const status = err.status || (err.response?.status === 404 ? 404 : 502);
    return res.status(status).json({ error: status === 404 ? 'Original Court PDF is unavailable.'
      : status === 415 ? err.message : 'Could not retrieve the court original. Please retry.' });
  }
}

export default { search, getById, getFragment, getLatest, getOriginal };
