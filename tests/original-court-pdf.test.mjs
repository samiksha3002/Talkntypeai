import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import express from 'express';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';

test('Original Court PDF uses mocked provider JSON and authenticated click endpoint', async t => {
  let response, failure;
  const requests = [];
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  t.mock.method(axios, 'create', () => ({
    interceptors: { request: { use() {} }, response: { use() {} } },
    async post(url) { requests.push(url); if (failure) throw failure; return { data: response }; },
  }));
  const { default: service } = await import('../services/indianKanoonService.js');
  const { createJudgementsRouter } = await import('../routes/judgements.js');
  const { cache } = await import('../middleware/cache.js');
  cache.flushAll();
  const app = express();
  app.use('/api/judgements', createJudgementsRouter({
    auth: (req, res, next) => req.headers.authorization === 'Bearer mock' ? next() : res.sendStatus(401),
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const fetchOriginal = (id = '123', auth = true) => fetch(`${origin}/api/judgements/${id}/original`, {
    headers: auth ? { Authorization: 'Bearer mock' } : {},
  });
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = Buffer.from(await pdf.save());
  try {
    await t.test('nothing fetched on import; auth and invalid IDs block provider access', async () => {
      assert.equal(requests.length, 0);
      assert.equal((await fetchOriginal('123', false)).status, 401);
      assert.equal((await fetchOriginal('bad')).status, 400);
      assert.equal(requests.length, 0);
    });
    await t.test('decodes base64 doc, validates PDF and serves selected original only', async () => {
      response = { doc: bytes.toString('base64'), 'Content-Type': 'application/pdf' };
      const res = await fetchOriginal();
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'application/pdf');
      assert.match(res.headers.get('content-disposition'), /court-original-123.pdf/);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
      assert.deepEqual(requests, ['/origdoc/123/']);
    });
    await t.test('courtcopy=false in detail prevents an original call', async () => {
      response = { tid: 124, courtcopy: false };
      await service.getDocument('124');
      assert.equal(service.normaliseDoc(response).courtcopy, false);
      const before = requests.length;
      assert.equal((await fetchOriginal('124')).status, 404);
      assert.equal(requests.length, before);
    });
    for (const [name, payload, status] of [
      ['explicit unavailable', { courtcopy: false }, 404],
      ['HTML original', { doc: Buffer.from('<html>original</html>').toString('base64'), 'Content-Type': 'text/html' }, 415],
      ['HTML disguised as PDF', { doc: Buffer.from('<html>error</html>').toString('base64'), 'Content-Type': 'application/pdf' }, 415],
      ['malformed base64', { doc: '!!invalid!!', 'Content-Type': 'application/pdf' }, 415],
      ['truncated PDF', { doc: Buffer.from('%PDF-1.7\ninvalid').toString('base64'), 'Content-Type': 'application/pdf' }, 415],
      ['provider JSON error', { errmsg: 'Temporary upstream failure' }, 502],
      ['malformed JSON payload', {}, 502],
    ]) await t.test(name, async () => {
      response = payload;
      const res = await fetchOriginal();
      assert.equal(res.status, status);
      assert.match(res.headers.get('content-type'), /application\/json/);
      assert.ok((await res.json()).error);
    });
    for (const status of [404, 429, 503]) await t.test(`provider HTTP ${status}`, async () => {
      failure = { response: { status } };
      assert.equal((await fetchOriginal()).status, status === 404 ? 404 : 502);
      failure = null;
    });
    await t.test('timeout stays a retryable error', async () => {
      failure = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
      const res = await fetchOriginal();
      assert.equal(res.status, 502);
      assert.match((await res.json()).error, /retry/);
      failure = null;
    });
    await t.test('UI only requests originals inside click handler and honors availability', async () => {
      const source = await readFile(new URL('../src/components/OriginalCourtPdf.jsx', import.meta.url), 'utf8');
      assert.match(source, /async function download\(\)[\s\S]*await getOriginalCourtPdf\(doc.id\)/);
      assert.match(source, /onClick=\{download\}/);
      assert.match(source, /disabled=\{busy \|\| doc.courtcopy === false\}/);
      assert.equal((source.match(/await getOriginalCourtPdf/g) || []).length, 1);
    });
  } finally {
    cache.flushAll();
    await new Promise(resolve => server.close(resolve));
  }
});


test('original PDF uses existing session auth and frontend transport with mocked persistence', async t => {
  const { createDraftAuth, tokenHash } = await import('../middleware/draftAuth.js');
  const { createJudgementsRouter } = await import('../routes/judgements.js');
  const customer = 'a'.repeat(64), admin = 'b'.repeat(64), expired = 'c'.repeat(64);
  let active = true, outage = false, calls = 0, session = customer;
  const auth = createDraftAuth({
    sessions: { async findOne(query) {
      if (outage) throw Error('synthetic persistence failure');
      const ownerId = query.tokenHash === tokenHash(customer) ? 'customer'
        : query.tokenHash === tokenHash(admin) ? 'admin' : null;
      return ownerId ? { ownerId } : null;
    } },
    users: { async findById(id) { return { _id: id, role: id === 'admin' ? 'admin' : 'user', subscription: { isActive: active } }; } },
  });
  const wire = [];
  let release;
  const app = express();
  app.use((req, res, next) => { wire.push({ url: req.url, auth: req.headers.authorization }); next(); });
  app.use('/api/judgements', createJudgementsRouter({ auth, controller: {
    getLatest: (_req, res) => res.json({ results: [], total: 0 }),
    search: (_req, res) => res.json({ results: [], total: 0 }),
    getById: (_req, res) => res.json({ id: 123 }),
    getFragment: (_req, res) => res.json({ snippet: '' }),
    getOriginal: async (req, res) => {
      calls++;
      if (req.params.docid === '302') return res.redirect('/capture');
      if (req.params.docid === '404') return res.status(404).json({ error: 'Original unavailable for test.' });
      if (req.params.docid === '999') await new Promise(resolve => { release = resolve; });
      res.type('pdf').send(Buffer.from('%PDF-1.7 synthetic transport bytes'));
    },
  } }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const nativeFetch = globalThis.fetch, previousStorage = globalThis.sessionStorage;
  globalThis.sessionStorage = { getItem: () => session };
  t.mock.method(globalThis, 'fetch', (url, options) => url === '/config.json'
    ? Promise.resolve({ ok: true, json: async () => ({ API_URL: origin }) })
    : nativeFetch(url, options));
  const { getOriginalCourtPdf } = await import('../src/components/services/api.js');
  const request = token => nativeFetch(origin + '/api/judgements/123/original', {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  try {
    await t.test('missing, malformed and unrecognized/expired sessions deny access before work', async () => {
      for (const token of [null, 'bad', expired]) assert.equal((await request(token)).status, 401);
      assert.equal(calls, 0);
    });
    await t.test('inactive account and persistence outage deny access before work', async () => {
      active = false;
      assert.equal((await request(customer)).status, 403);
      outage = true;
      assert.equal((await request(customer)).status, 503);
      outage = false;
      assert.equal(calls, 0);
      assert.equal((await request(admin)).status, 200);
      active = true;
    });
    await t.test('frontend sends bearer only in header and returns PDF blob', async () => {
      const blob = await getOriginalCourtPdf('123');
      assert.ok(blob instanceof Blob);
      assert.match(await blob.text(), /^%PDF/);
      assert.equal(wire.at(-1).auth, 'Bearer ' + customer);
      assert.equal(wire.at(-1).url, '/api/judgements/123/original');
      assert.equal((await request(customer)).headers.get('cache-control'), 'no-store');
    });
    await t.test('no session fails locally; JSON blob errors and redirects are handled', async () => {
      session = null;
      const before = wire.length;
      await assert.rejects(getOriginalCourtPdf('123'), /Sign in again/);
      assert.equal(wire.length, before);
      session = customer;
      await assert.rejects(getOriginalCourtPdf('404'), /Original unavailable for test/);
      await assert.rejects(getOriginalCourtPdf('302'));
      assert.ok(!wire.some(item => item.url === '/capture'));
    });
    await t.test('account switch rejects an in-flight original PDF', async () => {
      const pending = getOriginalCourtPdf('999');
      const rejected = assert.rejects(pending, /session changed/);
      while (!release) await new Promise(resolve => setTimeout(resolve, 5));
      session = admin;
      release();
      await rejected;
    });
    await t.test('base public search/detail behavior remains unchanged', async () => {
      for (const path of ['/latest', '/search?q=synthetic', '/123', '/123/fragment?q=synthetic']) {
        assert.equal((await nativeFetch(origin + '/api/judgements' + path)).status, 200);
      }
    });
  } finally {
    globalThis.sessionStorage = previousStorage;
    await new Promise(resolve => server.close(resolve));
  }
});
