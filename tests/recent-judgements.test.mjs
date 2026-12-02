import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import express from 'express';
import { recentJudgementsRequest, isExcludedRecentDocument } from '../services/recentJudgements.js';

test('Recent Judgements calendar uses IST and subtracts 120 calendar days', async t => {
  for (const [instant, from, to] of [
    ['2026-12-01T18:29:59.999Z', '3-8-2026', '1-12-2026'],
    ['2026-12-01T18:30:00.000Z', '4-8-2026', '2-12-2026'],
    ['2026-12-02T00:00:00.000Z', '4-8-2026', '2-12-2026'],
    ['2026-12-31T18:30:00.000Z', '3-9-2026', '1-1-2027'],
    ['2024-02-29T18:30:00.000Z', '2-11-2023', '1-3-2024'],
    ['2024-02-29T00:00:00.000Z', '1-11-2023', '29-2-2024'],
  ]) await t.test(instant, () => {
    const request = recentJudgementsRequest(1, new Date(instant));
    assert.equal(request.fromdate, from);
    assert.equal(request.todate, to);
    assert.equal(request.formtext, `fromdate: ${from} todate: ${to} sortby: mostrecent doctypes:judgments`);
    assert.equal(request.page, 1);
    assert.ok(request.cacheKey.includes(`${from}:${to}:1`));
  });
});

test('Recent exclusions use explicit provider metadata, never a case title', () => {
  for (const doc of [
    { type: 'laws' }, { doctype: 'statute' }, { doctypes: ['acts'] },
    { docsource: 'Central Government Act' }, { docsource: 'State Government Act' },
    { docsource: 'Supreme Court - Daily Orders' }, { type: 'daily_orders' },
    { doctype: 'supremecourtdaily' },
  ]) assert.equal(isExcludedRecentDocument(doc), true, JSON.stringify(doc));
  for (const doc of [
    { type: 1000, docsource: 'Supreme Court of India' },
    { type: 10001, docsource: 'Bangalore District Court' },
    { title: 'Daily Orders Act challenged vs State', type: 'judgments' },
    { title: 'Section 12 of Example Act' }, {},
  ]) assert.equal(isExcludedRecentDocument(doc), false, JSON.stringify(doc));
});

test('Recent Judgements query, pagination, exclusions and date-aware cache (mocked IK)', async t => {
  const requests = [];
  let clock = new Date('2026-12-02T00:00:00Z'), mode = 'normal', clockReads = 0;
  const pages = [
    [
      { tid: 1, title: 'Newest judgment', type: 1000, publishdate: '2026-12-02' },
      { tid: 90, title: 'Example Act', type: 'laws', publishdate: '2026-12-02' },
      { tid: 91, title: 'Daily proceeding', docsource: 'Supreme Court - Daily Orders', publishdate: '2026-12-02' },
      { tid: 2, title: 'Next judgment', type: 1000, publishdate: '2026-12-01' },
    ],
    [
      { tid: 3, title: 'Older judgment', docsource: 'Delhi High Court', publishdate: '2026-11-30' },
      { tid: 92, title: 'Section 12', docsource: 'Central Government Act', publishdate: '2026-11-29' },
      { tid: 93, title: 'Daily proceeding', doctype: 'supremecourtdaily', publishdate: '2026-11-28' },
      { tid: 4, title: 'Oldest judgment', type: 10001, publishdate: '2026-11-27' },
    ],
  ];
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  t.mock.method(axios, 'create', () => ({
    interceptors: { request: { use() {} }, response: { use() {} } },
    async post(url, ...body) {
      assert.deepEqual(body, []);
      const parsed = new URL(url, 'https://mock.invalid');
      assert.equal(parsed.pathname, '/search/');
      const query = parsed.searchParams.get('formInput');
      const page = Number(parsed.searchParams.get('pagenum'));
      requests.push({ query, page });
      if (!query.startsWith('fromdate: ')) return { data: { found: 1, docs: [{ tid: 99, title: 'Keyword result mentioning an Act', type: 'laws' }] } };
      assert.match(query, /^fromdate: \d{1,2}-\d{1,2}-\d{4} todate: \d{1,2}-\d{1,2}-\d{4} sortby: mostrecent doctypes:judgments$/);
      if (mode === 'empty') return { data: { found: 0, docs: [] } };
      if (mode === 'excluded') return { data: { found: 2, docs: [pages[0][1], pages[0][2]] } };
      return { data: { found: 8, docs: pages[page] || [] } };
    },
  }));
  const { default: controller } = await import('../controllers/judgementsController.js');
  const { createJudgementsRouter } = await import('../routes/judgements.js');
  const { cache } = await import('../middleware/cache.js');
  cache.flushAll();
  cache.set('latest', { total: 1, results: [{ id: 90 }] });
  cache.set('latest:judgments:mostrecent:{}', { total: 1, results: [{ id: 91 }] });
  const app = express();
  app.use('/api/judgements', createJudgementsRouter({ controller, now: () => { clockReads++; return clock; } }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function feed(suffix = '') {
    const res = await fetch(`${origin}/api/judgements/latest${suffix}`);
    assert.equal(res.status, 200);
    return res.json();
  }
  try {
    await t.test('verified query shape and descending dates across distinct provider pages, no backfill', async () => {
      const first = await feed();
      const second = await feed('?page=1');
      assert.deepEqual([...first.results, ...second.results].map(doc => doc.id), [1, 2, 3, 4]);
      assert.deepEqual([...first.results, ...second.results].map(doc => doc.date), ['2026-12-02', '2026-12-01', '2026-11-30', '2026-11-27']);
      assert.equal(first.total, 8); // Provider total is not a fabricated post-filter global count.
      assert.equal(requests.length, 2);
      assert.deepEqual(requests, [0, 1].map(page => ({ query: 'fromdate: 4-8-2026 todate: 2-12-2026 sortby: mostrecent doctypes:judgments', page })));
      assert.deepEqual((await feed()).results, first.results);
      assert.deepEqual((await feed('?page=1')).results, second.results);
      assert.equal(requests.length, 2);
      for (const page of [0, 1]) assert.ok(cache.has(`latest:judgments:window:v1:4-8-2026:2-12-2026:${page}`));
    });
    await t.test('IST midnight changes date window and cache without waiting for cache TTL', async () => {
      clock = new Date('2026-12-01T18:29:59.999Z');
      const before = requests.length, readsBefore = clockReads;
      await feed();
      assert.equal(clockReads, readsBefore + 1); // Key/query share one clock reading.
      assert.equal(requests.at(-1).query, 'fromdate: 3-8-2026 todate: 1-12-2026 sortby: mostrecent doctypes:judgments');
      clock = new Date('2026-12-01T18:30:00Z');
      await feed(); // Warm cache for 2 December, not yesterday's feed.
      assert.equal(requests.length, before + 1);
      cache.del('latest:judgments:window:v1:4-8-2026:2-12-2026:0');
      await feed();
      assert.equal(requests.at(-1).query, 'fromdate: 4-8-2026 todate: 2-12-2026 sortby: mostrecent doctypes:judgments');
      assert.equal(requests.length, before + 2);
      assert.ok(cache.has('latest:judgments:window:v1:3-8-2026:1-12-2026:0'));
      clock = new Date('2026-12-02T18:29:59Z');
      await feed();
      assert.equal(requests.length, before + 2); // Still the same IST date.
    });
    await t.test('empty feed stays empty, caches and never falls back or requests another page', async () => {
      mode = 'empty'; cache.flushAll();
      const before = requests.length;
      assert.deepEqual(await feed(), { total: 0, results: [] });
      assert.deepEqual((await feed()).results, []);
      assert.equal(requests.length, before + 1);
    });
    await t.test('all-excluded page stays empty and keeps the source total without backfill', async () => {
      mode = 'excluded'; cache.flushAll();
      const before = requests.length;
      assert.deepEqual(await feed(), { total: 2, results: [] });
      assert.equal(requests.length, before + 1);
    });
    await t.test('invalid pages normalize consistently in the provider request and cache key', async () => {
      mode = 'normal'; cache.flushAll();
      const before = requests.length;
      for (const page of ['-1', '2.5', 'invalid', '9007199254740992']) await feed('?page=' + page);
      assert.equal(requests.length, before + 1);
      assert.equal(requests.at(-1).page, 0);
      assert.ok(cache.has('latest:judgments:window:v1:4-8-2026:2-12-2026:0'));
    });
    await t.test('ordinary search modes do not acquire the date window or Recent-only exclusions', async () => {
      for (const [query, expected] of [
        ['anticipatory bail', 'anticipatory bail'],
        ['AIR 1973 SC 1461', 'cite: AIR 1973 SUPREME COURT 1461'],
        ['(1978) 1 SCC 248', 'cite: 1978 1 SCC 248'],
        ['title: "Kesavananda Bharati" ANDD "State of Kerala"', 'title: "Kesavananda Bharati" ANDD "State of Kerala"'],
      ]) {
        const res = await fetch(origin + '/api/judgements/search?q=' + encodeURIComponent(query));
        assert.equal(res.status, 200);
        assert.deepEqual((await res.json()).results.map(doc => doc.id), [99]);
        assert.equal(requests.at(-1).query, expected);
      }
    });
  } finally {
    cache.flushAll();
    await new Promise(resolve => server.close(resolve));
  }
});
