import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';

test('Indian Kanoon query rewriting uses only a mocked client', async t => {
  const requests = [];
  let response = { docs: [{ tid: 123 }], found: 1 };
  const create = t.mock.method(axios, 'create', () => ({
    interceptors: { request: { use() {} }, response: { use() {} } },
    async post(...args) { requests.push(args); return { data: response }; },
  }));
  // Config and service diagnostics must not print local credentials.
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  const { default: service } = await import('../services/indianKanoonService.js');
  assert.equal(create.mock.callCount(), 1);

  async function check(input, expected, options = {}) {
    const before = requests.length;
    assert.equal(await service.searchJudgements({ formtext: input, ...options }), response);
    assert.equal(requests.length, before + 1);
    const [url, ...body] = requests.at(-1);
    const parsed = new URL(url, 'https://mock.invalid');
    assert.equal(parsed.pathname, '/search/');
    assert.equal(parsed.searchParams.get('formInput'), expected);
    assert.equal(parsed.searchParams.get('pagenum'), String(options.pagenum ?? 0));
    assert.deepEqual(body, []); // Existing POST URL-parameter contract.
  }

  for (const citation of [
    'AIR 1973 SC 1461', 'AIR 2020 Del 12', 'air 1973 sc 1461',
    '(1978) 1 SCC 248', '1978 1 SCC 248', '1978 SCC (1) 248',
    '1978 SCC 1 248', '[1950] SCR 594', '1950 SCR 594',
    '(1950) 1 SCR 594', '1950 SCR (1) 594',
  ]) {
    await t.test(`standalone citation: ${citation}`, () => check(citation, `cite: ${citation.replace(/[()[\]]/g, "").toUpperCase().replace(/^AIR (\d{4}) SC (\d+)$/, 'AIR $1 SUPREME COURT $2')}`));
  }

  for (const query of [
    '"AIR 1973 SC 1461"', '"(1978) 1 SCC 248"', '"[1950] SCR 594"',
    'bail AND SCC', 'custody OR guardianship', 'maintenance AND NOT "interim maintenance"',
    '(arbitration OR conciliation) AND limitation',
    '"AIR 1973 SC 1461" OR "basic structure"',
    'AIR 1973 SC 1461 AND bail', 'AIR 1973 SC AND 1461',
    'Kesavananda v State OR privacy', 'Kesavananda v State and privacy',
    'Kesavananda v State ORR privacy', 'Kesavananda v State ANDD privacy',
    'Kesavananda v State ANDD NOTT privacy',
    'Kesavananda v State "basic structure"',
    'title:"Kesavananda v State"', 'Kesavananda v State doctype:supremecourt',
    '(Kesavananda v State) OR (Maneka v Union)',
    'Kesavananda v State AIR 1973 SC 1461',
    'anticipatory bail', 'air pollution', 'SCC', 'SCR', 'AIR 1973 SC',
    '(1978 1 SCC 248', '1978) 1 SCC 248', '1978 SCC (1 248',
    '"rarest of rare"', 'bail "arrest safeguards"',
  ]) {
    await t.test(`preserves query: ${query}`, () => check(query, query));
  }

  await t.test('normalizes standalone citation spacing', () =>
    check('  AIR   1973 SC 1461  ', 'cite: AIR 1973 SUPREME COURT 1461'));
  for (const [input, expected] of [
    ['AIR\t1973   SC 1461', 'cite: AIR 1973 SUPREME COURT 1461'],
    [' ( 1978 )   1 SCC\t248 ', 'cite: 1978 1 SCC 248'],
    ['1978 SCC ( 1 ) 248', 'cite: 1978 SCC 1 248'],
    ['(1978)1 SCC 248', 'cite: 1978 1 SCC 248'],
    ['1978 SCC(1)248', 'cite: 1978 SCC 1 248'],
  ]) {
    await t.test(`citation spacing: ${input}`, () => check(input, expected));
  }
  await t.test('cite filter selects own citation instead of a text-only mention', async () => {
    const original = response;
    const { default: controller } = await import('../controllers/judgementsController.js');
    try {
      for (const [q, expected, title] of [
        ['AIR 1973 SC 1461', 'cite: AIR 1973 SUPREME COURT 1461', 'Kesavananda Bharati v State of Kerala'],
        ['(1978) 1 SCC 248', 'cite: 1978 1 SCC 248', 'Maneka Gandhi v Union of India'],
        [' AIR   1973 SC 1461 ', 'cite: AIR 1973 SUPREME COURT 1461', 'Kesavananda Bharati v State of Kerala'],
        ['( 1978 )  1 SCC 248', 'cite: 1978 1 SCC 248', 'Maneka Gandhi v Union of India'],
      ]) {
        const own = { tid: 101, title, headline: `Equivalent citations: ${q}` };
        const mention = { tid: 202, title: 'Later judgment', headline: `Discusses ${q}` };
        // Model the documented upstream distinction, without claiming a live lookup.
        const post = create.mock.calls[0].result.post;
        const mock = t.mock.method(create.mock.calls[0].result, 'post', async url => {
          requests.push([url]);
          const query = new URL(url, 'https://mock.invalid').searchParams.get('formInput');
          return { data: { found: query === expected ? 1 : 2, docs: query === expected ? [own] : [mention, own] } };
        });
        let result;
        await controller.search({ query: { q } }, { json(body) { result = body; } });
        assert.deepEqual(result.results.map(doc => doc.id), [101]);
        assert.equal(result.total, 1);
        // A phrase query intentionally remains text search and can return a
        // judgment that only mentions the citation. Do not promote that path
        // to exact citation search or issue extra document lookups.
        const before = requests.length;
        await controller.search({ query: { q: `"${q.trim()}"` } }, { json(body) { result = body; } });
        assert.deepEqual(result.results.map(doc => doc.id), [202, 101]);
        assert.equal(result.total, 2);
        assert.equal(requests.length, before + 1);
        mock.mock.restore();
        assert.equal(create.mock.calls[0].result.post, post);
      }
    } finally { response = original; }
  });
  await t.test('preserves legacy plain case-name shortcut', () =>
    check('Kesavananda Bharati v State of Kerala (1973)', 'title:"Kesavananda Bharati v State of Kerala"'));
  await t.test('preserves filters, pagination and raw response', () =>
    check('(1978) 1 SCC 248', 'cite: 1978 1 SCC 248 doctypes:supremecourt fromdate:01-01-2023 todate:31-12-2023 fromdate:02-01-2023 todate:30-12-2023 author:Chandrachud', {
      pagenum: 2,
      filters: { court: 'Supreme Court of India', year: '2023', fromdate: '02-01-2023', todate: '30-12-2023', author: 'Chandrachud' },
    }));
  await t.test('preserves empty service query fallback', () => check('  ', 'doctypes:judgments'));

  for (const [court, code] of [
    ['Supreme Court of India', 'supremecourt'],
    ['Delhi High Court', 'delhi'],
    ['Madras High Court', 'chennai'],
    ['Calcutta High Court', 'kolkata'],
    ['Andhra Pradesh High Court', 'andhra'],
    ['Telangana High Court', 'telangana'],
  ]) {
    await t.test(`court uses documented plural operator: ${court}`, () =>
      check('bail', `bail doctypes:${code}`, { filters: { court } }));
  }
  await t.test('every court offered by the UI has an own mapping', async () => {
    const { readFile } = await import('node:fs/promises');
    const source = await readFile(new URL('../src/components/JudgementsPage.jsx', import.meta.url), 'utf8');
    const courts = source.match(/const COURTS = \[([\s\S]*?)\];/);
    assert.ok(courts, 'UI court list must be found');
    const names = [...courts[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
    assert.ok(names.includes('Telangana High Court'));
    for (const court of names) {
      assert.ok(Object.hasOwn(service.COURT_CODES, court), `Missing court mapping: ${court}`);
      assert.equal(typeof service.COURT_CODES[court], 'string');
      assert.ok(service.COURT_CODES[court].length > 0);
    }
  });
  await t.test('Telangana retains Boolean query, dates, author and pagination', () =>
    check('"bail arrest" ORR custody', '"bail arrest" ORR custody doctypes:telangana fromdate:01-01-2023 todate:31-12-2023 author:Reddy', {
      pagenum: 3,
      filters: { court: 'Telangana High Court', fromdate: '01-01-2023', todate: '31-12-2023', author: 'Reddy' },
    }));
  await t.test('court fix does not rewrite a user-supplied singular operator', () =>
    check('bail doctype:delhi', 'bail doctype:delhi doctypes:telangana', { filters: { court: 'Telangana High Court' } }));
  await t.test('all-courts searches preserve other filters without adding a court', () =>
    check('bail', 'bail fromdate:01-01-2023 todate:31-12-2023 author:Reddy', {
      pagenum: 1, filters: { court: '', year: '2023', author: 'Reddy' },
    }));
  await t.test('controller keeps request parameters and normalized response contract', async () => {
    const { default: controller } = await import('../controllers/judgementsController.js');
    let result;
    const res = { json(body) { result = body; return this; } };
    await controller.search({ query: {
      q: 'bail ORR custody', page: '2', court: 'Telangana High Court',
      year: '2023', from: '02-01-2023', to: '30-12-2023', author: 'Reddy',
    } }, res);
    const url = new URL(requests.at(-1)[0], 'https://mock.invalid');
    assert.equal(url.searchParams.get('formInput'), 'bail ORR custody doctypes:telangana fromdate:01-01-2023 todate:31-12-2023 fromdate:02-01-2023 todate:30-12-2023 author:Reddy');
    assert.equal(url.searchParams.get('pagenum'), '2');
    assert.deepEqual(result, service.normaliseSearchResult(response));
    assert.deepEqual(Object.keys(result).sort(), ['results', 'total']);
    assert.equal(result.results[0].id, 123);
  });
  await t.test('request 7 own-citation metadata survives service and controller normalization', async () => {
    const { readFile } = await import('node:fs/promises');
    const fixture = JSON.parse(await readFile(new URL('./fixtures/ik-kesavananda-request7.json', import.meta.url), 'utf8'));
    const previous = response;
    response = fixture;
    try {
      const { default: controller } = await import('../controllers/judgementsController.js');
      let data;
      await controller.search({ query: { q: 'AIR 1973 SC 1461' } }, { json(value) { data = value; } });
      assert.equal(new URL(requests.at(-1)[0], 'https://mock.invalid').searchParams.get('formInput'), 'cite: AIR 1973 SUPREME COURT 1461');
      assert.equal(data.results[0].id, 257876);
      assert.equal(data.results[0].citation, 'AIR 1973 SUPREME COURT 1461');
      assert.equal(data.results[0].title, fixture.docs[0].title);
    } finally { response = previous; }
  });
  await t.test('citation display uses provider metadata and never a body mention or query', () => {
    const mention = { tid: 2, title: 'Unrelated case', headline: 'Equivalent citations: AIR 1973 SUPREME COURT 1461', doc: 'Discusses AIR 1973 SC 1461', query: 'AIR 1973 SC 1461' };
    assert.equal(service.normaliseDoc(mention).citation, '');
    assert.equal(service.normaliseDoc({ ...mention, citation: '1978 SCC (1) 248' }).citation, '1978 SCC (1) 248');
    assert.equal(service.normaliseDoc({ ...mention, citations: ['AIR 1973 SUPREME COURT 1461', '(1973) 4 SCC 225'] }).citation, 'AIR 1973 SUPREME COURT 1461; (1973) 4 SCC 225');
    assert.equal(service.normaliseDoc({ ...mention, citation: { text: 'untrusted shape' } }).citation, '');
    assert.equal(service.normaliseDoc({ ...mention, title: 'Case AIR 2020 Del 12' }).citation, 'AIR 2020 Del 12');
  });
  for (const [input, expected] of [
    ['AIR 2020 Del 12', 'cite: AIR 2020 DEL 12'],
    ['AIR 1973 Bom 1461', 'cite: AIR 1973 BOM 1461'],
    ['AIR 2020 S.C. 12', 'cite: AIR 2020 S.C. 12'],
    ['AIR 1973 SC 1461 OR privacy', 'AIR 1973 SC 1461 OR privacy'],
    ['cite: AIR 1973 SC 1461', 'cite: AIR 1973 SC 1461'],
    ['AIR 1973 SUPREME COURT 1461', 'AIR 1973 SUPREME COURT 1461'],
  ]) await t.test('narrow SC expansion leaves other input unchanged: ' + input, () => check(input, expected));

});
