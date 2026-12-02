// services/indianKanoonService.js
// ─────────────────────────────────────────────────────────────────────────────
// All Indian Kanoon API calls live here.
// Controller imports this — token never leaves the backend.
// ─────────────────────────────────────────────────────────────────────────────

import axios   from "axios";
import config  from "../config.js";
import { PDFDocument } from 'pdf-lib';
import { cache } from '../middleware/cache.js';

// ── Axios instance ─────────────────────────────────────────────────────────
const IK = axios.create({
  baseURL : config.indianKanoon.baseUrl,
  timeout : 30000,   // 30s — IK can be slow
  headers : {
    Authorization  : `Token ${config.indianKanoon.token}`,
    Accept         : "application/json",
    "Content-Type" : "application/x-www-form-urlencoded",
  },
});

// Log every request + response for debugging
IK.interceptors.request.use((req) => {
  console.log(`[IK REQ] ${req.method?.toUpperCase()} ${req.baseURL}${req.url}`);
  console.log(`[IK REQ] Token: ${config.indianKanoon.token?.slice(0,8)}...`);
  return req;
});

IK.interceptors.response.use(
  (res) => {
    console.log(`[IK RES] ${res.status} — keys: ${Object.keys(res.data || {}).join(', ')}`);
    return res;
  },
  (err) => {
    console.error(`[IK ERR] ${err.code} | status: ${err.response?.status} | msg: ${err.message}`);
    console.error(`[IK ERR] URL was: ${err.config?.url}`);
    throw err;
  }
);

// Court codes: https://api.indiankanoon.org/documentation/ (doctypes).
// Telangana: https://indiankanoon.org/advanced.html (High Courts checkbox).
const COURT_CODES = {
  "Supreme Court of India"       : "supremecourt",
  "Delhi High Court"             : "delhi",
  "Bombay High Court"            : "bombay",
  "Madras High Court"            : "chennai",
  "Calcutta High Court"          : "kolkata",
  "Allahabad High Court"         : "allahabad",
  "Karnataka High Court"         : "karnataka",
  "Gujarat High Court"           : "gujarat",
  "Punjab & Haryana High Court"  : "punjab",
  "Rajasthan High Court"         : "rajasthan",
  "Kerala High Court"            : "kerala",
  "Patna High Court"             : "patna",
  "Orissa High Court"            : "orissa",
  "Gauhati High Court"           : "gauhati",
  "Himachal Pradesh High Court"  : "himachal_pradesh",
  "Uttarakhand High Court"       : "uttaranchal",
  "Jharkhand High Court"         : "jharkhand",
  "Chhattisgarh High Court"      : "chattisgarh",
  "Madhya Pradesh High Court"    : "madhyapradesh",
  "Jammu & Kashmir High Court"   : "jammu",
  "Andhra Pradesh High Court"    : "andhra",
  "Telangana High Court"         : "telangana",
  "Sikkim High Court"            : "sikkim",
  "Meghalaya High Court"         : "meghalaya",
  "Tripura High Court"           : "tripura",
  "Manipur High Court"           : "manipur",
};

// ─────────────────────────────────────────────────────────────────────────────
// searchJudgements({ formtext, pagenum, filters })
//   filters: { court, fromdate, todate, author }
//
// GET /search/?formInput=<query>&pagenum=<n>
// ─────────────────────────────────────────────────────────────────────────────
async function searchJudgements({ formtext = "", pagenum = 0, filters = {} }) {
  let query = formtext.trim();

  // ── Smart query building ──────────────────────────────────────────────────
  const isCaseName = /\bv\.?\s|\bvs\.?\s|\bversus\b/i.test(query);
  // Match the entire citation, never a reporter name inside a larger query.
  const citationQuery = query.replace(/([()[\]])/g, " $1 ").replace(/\s+/g, " ").trim()
    .replace(/([([])\s+/g, "$1").replace(/\s+([)\]])/g, "$1");
  const isCitation = [
    /^AIR\s+\d{4}\s+[A-Z.]+\s+\d+$/i,
    /^(?:\(\d{4}\)|\d{4})\s+(?:\d+\s+SCC|SCC\s+(?:\(\d+\)|\d+))\s+\d+$/i,
    /^(?:\[\d{4}\]|\(\d{4}\)|\d{4})\s+(?:\d+\s+SCR|SCR(?:\s+(?:\(\d+\)|\d+))?)\s+\d+$/i,
  ].some(pattern => pattern.test(citationQuery));
  const cleanName = query.replace(/\s*\(\d{4}\)\s*/g, "").trim();
  // Keep the legacy title shortcut only for plain case names. Explicit query
  // syntax and quoted phrases must reach IK without being wrapped or stripped.
  const hasQuerySyntax = /[":()]|\b(?:ANDD?|ORR?|NOTT?|AIR|SCC|SCR)\b/i.test(cleanName);

  let formattedQuery = query;

  if (isCaseName && !hasQuerySyntax) {
    // Use title: operator for better exact case matching
    formattedQuery = `title:"${cleanName}"`;
  } else if (isCitation) {
    // cite restricts matches to the document's own citations, unlike a text
    // phrase search (https://api.indiankanoon.org/documentation/). Keep
    // citation terms unquoted so reporter order/punctuation need not match.
    const ownCitationQuery = citationQuery.replace(/[()[\]]/g, "").toUpperCase()
      .replace(/^AIR (\d{4}) SC (\d+)$/, 'AIR $1 SUPREME COURT $2');
    formattedQuery = `cite: ${ownCitationQuery}`;
  }

  let parts = [formattedQuery].filter(Boolean);

  // Court filter
  const courtCode = COURT_CODES[filters.court];
  if (courtCode) parts.push(`doctypes:${courtCode}`);

  // Year filter
  if (filters.year) {
    parts.push(`fromdate:01-01-${filters.year}`);
    parts.push(`todate:31-12-${filters.year}`);
  }

  // Date range
  if (filters.fromdate) parts.push(`fromdate:${filters.fromdate}`);
  if (filters.todate)   parts.push(`todate:${filters.todate}`);

  // Author
  if (filters.author) parts.push(`author:${filters.author}`);

  // Fallback
  if (parts.length === 0) parts.push("doctypes:judgments");

  const formInput = parts.join(" ");
  console.log("[IK] search →", formInput, "page:", pagenum);

  // IK search = POST with query params in URL (not body)
  const { data } = await IK.post(
    `/search/?formInput=${encodeURIComponent(formInput)}&pagenum=${pagenum}`
  );

  return data; // raw IK response — controller calls normaliseSearchResult()
}

// ─────────────────────────────────────────────────────────────────────────────
// getDocument(docid)  — POST /doc/<docid>/
// Full judgement HTML + metadata
// ─────────────────────────────────────────────────────────────────────────────
async function getDocument(docid) {
  console.log("[IK] getDocument →", docid);
  const { data } = await IK.post(`/doc/${docid}/`);
  if (typeof data.courtcopy === 'boolean') cache.set(`courtcopy:${docid}`, data.courtcopy);
  return data;
}

async function getOriginalPdf(docid) {
  const unavailable = () => Object.assign(new Error('Original Court PDF is unavailable.'), { status: 404 });
  if (cache.get(`courtcopy:${docid}`) === false) throw unavailable();
  const { data } = await IK.post(`/origdoc/${docid}/`);
  if (data?.courtcopy === false) throw unavailable();
  if (data?.errmsg || !data || typeof data.doc !== 'string') {
    throw Object.assign(new Error('Could not retrieve the court original. Please retry.'), { status: 502 });
  }
  if (String(data['Content-Type']).split(';')[0].trim().toLowerCase() !== 'application/pdf') {
    throw Object.assign(new Error('The court original is not a PDF.'), { status: 415 });
  }
  const encoded = data.doc.replace(/\s/g, '');
  if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw Object.assign(new Error('The court original is not a valid PDF.'), { status: 415 });
  }
  const bytes = Buffer.from(encoded, 'base64');
  try {
    if (!bytes.subarray(0, 8).toString('ascii').match(/^%PDF-\d\.\d/)) throw new Error('header');
    const pdf = await PDFDocument.load(bytes);
    if (pdf.getPageCount() < 1) throw new Error('pages');
  } catch {
    throw Object.assign(new Error('The court original is not a valid PDF.'), { status: 415 });
  }
  return bytes;
}

// ─────────────────────────────────────────────────────────────────────────────
// getDocumentFragment(docid, query)  — POST /docfragment/<docid>/?formInput=<q>
// Highlighted excerpt — cheapest call (Rs 0.05)
// ─────────────────────────────────────────────────────────────────────────────
async function getDocumentFragment(docid, query = "") {
  console.log("[IK] getFragment →", docid, query);
  const { data } = await IK.post(`/docfragment/${docid}/`, null, {
    params: { formInput: query },
  });
  return data;
}

// ─────────────────────────────────────────────────────────────────────────────
// normaliseSearchResult(raw)
// Converts IK's raw search response to our clean shape
// ─────────────────────────────────────────────────────────────────────────────
function normaliseSearchResult(raw) {
  const docs  = raw?.docs  || [];
  const found = raw?.found || 0;

  return {
    total   : found,
    results : docs.map(normaliseDoc),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// normaliseDoc(doc)
// Single document → our shape
// Used by both search results and full document fetch
// ─────────────────────────────────────────────────────────────────────────────
function normaliseDoc(doc) {
  return {
    id       : doc.tid,
    ...(typeof doc.courtcopy === 'boolean' ? { courtcopy: doc.courtcopy } : {}),
    title    : doc.title     || "Untitled Judgement",
    // Only provider citation metadata or the legacy title fallback; never body/query text.
    citation : providerOwnCitation(doc) || extractCitation(doc.title || ""),
    court    : doc.docsource || "Unknown Court",
    date     : doc.publishdate || "",
    subject  : doc.categories?.[0] || "General",
    snippet  : doc.headline  || "",
    bench    : doc.author    || "",
    // Full text — only present when fetched via getDocument()
    fulltext : doc.doc       || "",
    // Related data
    acts     : doc.citedsections || [],
    cites    : doc.cites     || [],
    citedby  : doc.citedby   || [],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function providerOwnCitation(doc) {
  for (const value of [doc.citation, doc.citations]) {
    if (typeof value === 'string' && value.trim()) return value;
    if (Array.isArray(value) && value.length && value.every(item => typeof item === 'string')) {
      return value.filter(item => item.trim()).join('; ');
    }
  }
  return '';
}

function extractCitation(title = "") {
  const air = title.match(/AIR\s+\d{4}\s+\w+\s+\d+/i);
  const scc = title.match(/\(\d{4}\)\s+\d+\s+SCC\s+\d+/i);
  if (air) return air[0];
  if (scc) return scc[0];
  return "";
}

const ikService = {
  searchJudgements,
  getDocument,
  getOriginalPdf,
  getDocumentFragment,
  normaliseSearchResult,
  normaliseDoc,
  COURT_CODES,
};

export default ikService;