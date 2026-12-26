import JSZip from 'jszip';
/** @param {string} value */
const escapeXml = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
/** Replace only source field tokens; preserve every other package part.
 * @param {Uint8Array|ArrayBuffer} bytes
 * @param {Record<string,string>} values
 */
export async function fillNativeDocx(bytes, values) {
  const zip = await JSZip.loadAsync(bytes);
  for (const name of Object.keys(zip.files).filter(n => /^word\/.*\.(xml|rels)$/.test(n))) {
    const part = zip.file(name);
    if (!part) continue;
    const source = await part.async('string');
    zip.file(name,source.replace(/\{\{([a-z0-9_]+)\}\}/g, (_,key) => escapeXml(values[key] || '['+key.replaceAll('_',' ').toUpperCase()+']')));
  }
  return zip.generateAsync({ type:'uint8array', compression:'DEFLATE' });
}
