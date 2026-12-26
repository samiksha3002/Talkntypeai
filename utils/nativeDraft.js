export const NATIVE_PREFIX = 'TNT_NATIVE_V1:';
/** @typedef {{templateId:string, values:Record<string,string>}} NativeDraft */
/** @param {string} templateId @param {Record<string,string>} values */
export function encodeNativeDraft(templateId, values) {
  return NATIVE_PREFIX + JSON.stringify({ templateId, values }).replaceAll('&', '\\u0026').replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
}
/** @param {string|null|undefined} content @returns {NativeDraft|null} */
export function decodeNativeDraft(content) {
  if (!content?.startsWith(NATIVE_PREFIX)) return null;
  const data = JSON.parse(content.slice(NATIVE_PREFIX.length));
  if (!data || typeof data.templateId !== 'string' || !data.values || typeof data.values !== 'object' || Array.isArray(data.values) || Object.values(data.values).some(v => typeof v !== 'string' || v.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))) throw new Error('Invalid source document fields.');
  return data;
}
