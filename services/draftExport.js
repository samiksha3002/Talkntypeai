import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { motorTemplate } from './motorClaimTemplates.js';
import { decodeNativeDraft } from '../utils/nativeDraft.js';
import { sanitizeDraftHtml } from '../utils/draftHtml.js';
import { fillNativeDocx } from '../utils/fillNativeDocx.js';
const run = promisify(execFile);
/** @param {string} content */
export async function nativeDocx(content) {
  const data = decodeNativeDraft(content);
  const template = data && motorTemplate(data.templateId);
  if (!template || Object.keys(data.values).some(k => !Object.hasOwn(template.fields,k))) throw new Error('Unknown source template or field.');
  const bytes = await fs.readFile(new URL('../data/motor-claim/' + template.nativeFile, import.meta.url));
  return Buffer.from(await fillNativeDocx(bytes,data.values));
}
let converting = false;
/** @param {string} content @param {string} format */
export async function exportDraft(content, format) {
  if (!['docx','pdf'].includes(format) || typeof content !== 'string' || Buffer.byteLength(content)>1024*1024) throw new Error('Invalid export request.');
  const native = decodeNativeDraft(content);
  const bytes = native ? await nativeDocx(content) : null;
  if (bytes && format==='docx') return bytes;
  if (converting) throw new Error('Another document is converting. Please retry shortly.');
  converting = true;
  let dir;
  try {
    dir = await fs.mkdtemp(path.join(os.tmpdir(),'tnt-export-'));
    const input = path.join(dir,native?'input.docx':'input.html');
    await fs.writeFile(input, bytes || '<!doctype html><html><head><meta charset="utf-8"></head><body>'+sanitizeDraftHtml(content)+'</body></html>');
    const output = path.join(dir,'output.'+format);
    if (process.platform === 'win32' && !process.env.SOFFICE_PATH) {
      await run('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('../scripts/convert-draft.ps1',import.meta.url)),input,output,format],{timeout:120000,windowsHide:true});
    } else {
      await run(process.env.SOFFICE_PATH || 'soffice',['-env:UserInstallation='+pathToFileURL(path.join(dir,'profile')).href,'--headless','--convert-to',format,'--outdir',dir,input],{timeout:120000});
      await fs.rename(path.join(dir,'input.'+format),output);
    }
    return await fs.readFile(output);
  } finally { converting=false; if(dir) await fs.rm(dir,{recursive:true,force:true}); }
}
