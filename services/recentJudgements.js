const istDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric', day: 'numeric',
});

export function recentJudgementsRequest(pageValue, now = new Date()) {
  const parts = Object.fromEntries(istDate.formatToParts(now).map(part => [part.type, part.value]));
  // Use UTC only for calendar arithmetic, after selecting today's date in IST.
  const today = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 120);
  const format = date => `${date.getUTCDate()}-${date.getUTCMonth() + 1}-${date.getUTCFullYear()}`;
  const fromdate = format(start), todate = format(today);
  const requestedPage = Number(pageValue ?? 0);
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 0 ? requestedPage : 0;
  return {
    page, fromdate, todate,
    formtext: `fromdate: ${fromdate} todate: ${todate} sortby: mostrecent doctypes:judgments`,
    cacheKey: `latest:judgments:window:v1:${fromdate}:${todate}:${page}`,
  };
}

export function isExcludedRecentDocument(doc) {
  // Only explicit provider classifications count. A case title mentioning an
  // Act is not evidence of a statute; unknown/numeric types remain untouched.
  return [doc.docsource, doc.doctype, doc.doctypes, doc.type].flat().some(value => {
    if (typeof value !== 'string') return false;
    const label = value.trim();
    return /daily[\s_-]*orders?|^supremecourtdaily$/i.test(label)
      || /^(?:laws?|statutes?|acts?|legislation)$/i.test(label)
      || /\b(?:central|state)\s+(?:government\s+)?acts?\b/i.test(label);
  });
}
