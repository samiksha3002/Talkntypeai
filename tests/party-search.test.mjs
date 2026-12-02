import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { partyTitleQuery } from '../src/components/services/partySearch.js';

test('party names use one title-only filter through existing controller (mocked IK)', async t => {
  const requests = [];
  const corpus = [
    { tid: 1, title: 'Maneka Gandhi vs Union of India', headline: '' },
    { tid: 2, title: 'Union of India vs Maneka Gandhi', headline: '' },
    { tid: 3, title: 'Maneka Gandhi vs Other Party', headline: 'Union of India is mentioned only here' },
    { tid: 4, title: 'Other Party vs Another Party', headline: 'Maneka Gandhi and Union of India' },
    { tid: 5, title: 'Union of India vs Other Party', headline: '' },
  ];
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  t.mock.method(axios, 'create', () => ({
    interceptors: { request: { use() {} }, response: { use() {} } },
    async post(url) {
      const parsed = new URL(url, 'https://mock.invalid');
      assert.equal(parsed.pathname, '/search/');
      requests.push(parsed);
      const query = parsed.searchParams.get('formInput');
      // Model documented title phrase / ANDD semantics. Never consult headline.
      const title = query.split(' doctypes:')[0];
      assert.match(title, /^title: "[^"]+"(?: ANDD "[^"]+")?$/);
      const names = [...title.matchAll(/"([^"]+)"/g)].map(match => match[1].toLowerCase());
      const docs = corpus.filter(doc => names.every(name => doc.title.toLowerCase().includes(name)));
      return { data: { found: docs.length, docs } };
    },
  }));
  const { default: controller } = await import('../controllers/judgementsController.js');
  async function search(first, second = '', options = {}) {
    let result;
    await controller.search({ query: { q: partyTitleQuery(first, second), ...options } }, { json(body) { result = body; } });
    return result;
  }
  await t.test('one name matches titles and excludes body-only mention', async () => {
    const result = await search('Maneka Gandhi');
    assert.deepEqual(result.results.map(doc => doc.id), [1, 2, 3]);
    assert.equal(requests.at(-1).searchParams.get('formInput'), 'title: "Maneka Gandhi"');
  });
  await t.test('both names required in same title, either order; body-only second name excluded', async () => {
    for (const names of [['Maneka Gandhi', 'Union of India'], ['Union of India', 'Maneka Gandhi']]) {
      const result = await search(...names);
      assert.deepEqual(result.results.map(doc => doc.id), [1, 2]);
      assert.equal(result.total, 2);
    }
  });
  await t.test('missing second name in all titles produces empty results', async () => {
    assert.deepEqual(await search('Maneka Gandhi', 'Missing Party'), { total: 0, results: [] });
  });
  await t.test('court/date filters and pagination retain their existing contract', async () => {
    await search('Maneka Gandhi', 'Union of India', { court: 'Supreme Court of India', year: '1978', from: '01-01-1978', to: '31-12-1978', page: '2' });
    const last = requests.at(-1);
    assert.equal(last.searchParams.get('formInput'), 'title: "Maneka Gandhi" ANDD "Union of India" doctypes:supremecourt fromdate:01-01-1978 todate:31-12-1978 fromdate:01-01-1978 todate:31-12-1978');
    assert.equal(last.searchParams.get('pagenum'), '2');
  });
  await t.test('optional blank second, whitespace, punctuation and query injection handling', () => {
    assert.equal(partyTitleQuery('  Maneka   Gandhi ', '  '), 'title: "Maneka Gandhi"');
    assert.equal(partyTitleQuery("D'Souza & Co.", 'State (NCT)'), 'title: "D\'Souza & Co." ANDD "State (NCT)"');
    assert.throws(() => partyTitleQuery('', 'Union of India'), /Enter a party name/);
    assert.throws(() => partyTitleQuery('Name" ORR title: other'), /cannot contain/);
  });
});
