import React, { useState } from 'react';
import { getNodeApi } from '../../nodeApi.js';
import {nativeDraftFile} from './nativeDraftFile.js';
export async function draftDownloadBytes(content, format, signal) {
  if(format==='docx') {
    const native=await nativeDraftFile(content);
    if(native)return native;
  }
  const response = await fetch((await getNodeApi())+'/drafts/download', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({content,format}), signal,
  });
  if (!response.ok) throw new Error((await response.json()).error || 'Download failed.');
  return response.blob();
}
export default function DraftDownload({ getContent, title='Legal draft' }) {
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const [open,setOpen]=useState(false);
  const download = async format => {
    setBusy(true);setError('');
    try {
      const blob=await draftDownloadBytes(getContent(),format);
      const url=URL.createObjectURL(blob), link=document.createElement('a');
      link.href=url;link.download=(title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,140)||'Legal draft')+'.'+format;
      document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setOpen(false);
    } catch(e) {setError(e.message);} finally {setBusy(false);}
  };
  return <span className="relative inline-flex flex-wrap items-center gap-2"><button type="button" className="rounded-xl border border-slate-300 px-5 py-3 font-semibold" disabled={busy} aria-expanded={open} aria-haspopup="menu" onClick={()=>setOpen(value=>!value)}>Download</button>{open&&<span role="menu" className="absolute right-0 top-full z-20 flex min-w-40 flex-col rounded-xl border bg-white p-2 shadow-lg">{['docx','pdf'].map(f=><button role="menuitem" key={f} type="button" className="rounded-lg px-3 py-2 text-left hover:bg-slate-100" disabled={busy} onClick={()=>download(f)}>{f==='docx'?'Word (.docx)':'PDF (.pdf)'}</button>)}</span>}{busy&&<span role="status">Preparing download…</span>}{error&&<span role="alert">{error}</span>}</span>;
}
