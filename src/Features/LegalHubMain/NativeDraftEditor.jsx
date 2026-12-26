import React, {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {renderAsync} from 'docx-preview';
import {DraftSaver,draftRequest} from './draftClient.js';
import DraftSignIn from './DraftSignIn.jsx';
import DraftDownload,{draftDownloadBytes} from './DraftDownload.jsx';
import {decodeNativeDraft,encodeNativeDraft} from '../../../utils/nativeDraft.js';
import catalog from '../../../data/motor-claim/catalog.json';
import {recoveryKey, recoverDraft, rememberDraft, recoverSaver, forgetDraft} from './draftRecovery.js';
import {getDraftSession} from './draftClient.js';

const reviews = [
 'The jurisdiction affidavit gives an Airoli, New Mumbai accident location; the main application gives Bolinj Naka, Bhayander. These remain separate fields.',
 'The source uses Chris Melroy and Chris Walter as names/aliases. Full name and alias remain separate fields.',
 'The cover sheet and Vakalatnama give different advocate addresses and use V.S. ADSUL and VIJAY ADSUL. These remain separate fields; confirm the details.',
 'The undertaking refers to injury although the claim concerns death; the main application also contains inconsistent pronouns and references to injuries. Original wording is retained.',
 'Calculated compensation is two crore; the court-fee claim and prayer are one lakh. Amounts in words and figures are separate fields; review both.',
 'The source contains spelling errors, repeated “belief”, “44&44” and blank case/date details. These have not been corrected. Its stored page count is 31, rather than the stated 30.',
];
export default function NativeDraftEditor({document:initial}) {
 const navigate=useNavigate(), parsed=decodeNativeDraft(initial.content);
 const template=catalog.find(t=>t._id===(parsed?.templateId||initial._id));
 const key=recoveryKey(getDraftSession(),'native-'+(parsed?initial._id:template._id));
 const [values,setValues]=useState(()=>decodeNativeDraft(recoverDraft(key))?.values||parsed?.values||{});
 const [error,setError]=useState(''), [message,setMessage]=useState(''), [busy,setBusy]=useState(false);
 const saver=useRef(recoverSaver(key)||new DraftSaver(draftRequest,parsed?initial:null)), dirty=useRef(recoverDraft(key)!==undefined), preview=useRef(null), valuesRef=useRef(values);valuesRef.current=values;
 const content=encodeNativeDraft(template._id,values);
 useEffect(()=>{
   const controller=new AbortController();let active=true;
   const timer=setTimeout(async()=>{try{
    const blob=await draftDownloadBytes(content,'docx',controller.signal);
    const host=document.createElement('div');await renderAsync(await blob.arrayBuffer(),host,undefined,{inWrapper:true,breakPages:true,ignoreLastRenderedPageBreak:false});
    if(active&&preview.current)preview.current.replaceChildren(host);
   }catch(e){if(active)setError(e.message);}},400);
   return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[content]);
 useEffect(()=>{const warn=e=>{if(dirty.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[]);
 const change=(field,value)=>{const next={...values,[field]:value};setValues(next);dirty.current=true;setMessage('');rememberDraft(key,encodeNativeDraft(template._id,next),saver.current);};
 const save=async()=>{
  setBusy(true);setError('');setMessage('');const snapshot=encodeNativeDraft(template._id,valuesRef.current);
  try{const result=await saver.current.save({title:template.title,category:template.category,templateId:template._id,content:snapshot});
    dirty.current=snapshot!==encodeNativeDraft(template._id,valuesRef.current);
    if(!dirty.current){forgetDraft(key);setMessage('Draft saved successfully.');}
    if(!parsed){if(dirty.current)rememberDraft(recoveryKey(getDraftSession(),'native-'+result._id),encodeNativeDraft(template._id,valuesRef.current),saver.current);forgetDraft(key);navigate('/draft/edit/'+result._id,{replace:true});}
  }catch(e){setError(e.message);}finally{setBusy(false);}
 };
 const leave=()=>{if(!dirty.current||window.confirm('Leave this document? Unsaved changes remain in this tab recovery.'))navigate('/drafts');};
 return <main className="min-h-screen bg-slate-50 px-4 py-8"><div className="mx-auto max-w-6xl">
  <button onClick={leave}>My Drafts</button><h1 className="my-4 text-3xl font-bold">{template.title}</h1><p>{template.category}</p>
  <details className="my-4 rounded-xl border border-amber-300 bg-amber-50 p-4"><summary>Source details requiring review</summary><ul className="list-disc pl-5">{reviews.map(r=><li key={r}>{r}</li>)}</ul></details>
  {error&&<div role="alert">{error}<DraftSignIn onSuccess={()=>setError('Session renewed. Click Save Draft to retry.')} /></div>}{message&&<p role="status">{message}</p>}
  <section className="rounded-2xl border bg-white p-6"><div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Edit case details</h2><div className="flex flex-wrap items-center gap-3"><DraftDownload getContent={()=>encodeNativeDraft(template._id,valuesRef.current)} title={template.title}/><button disabled={busy} onClick={save} className="rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white">{busy?'Saving…':'Save Draft'}</button></div></div>
  <p>Each field updates every matching occurrence in this draft. The legal wording is locked. Review dates, amounts in words and figures, and source inconsistencies before use.</p>
  <div className="my-5 grid gap-3 sm:grid-cols-2">{Object.entries(template.fields).map(([field,label])=><label className="text-sm" key={field}>{label}<input className="mt-1 block w-full rounded border p-2" maxLength={4000} value={values[field]||''} placeholder={'['+label.toUpperCase()+']'} onChange={e=>change(field,e.target.value)}/></label>)}</div>
  <p className="text-sm text-slate-500">Document preview. Downloads use the retained native Word document. Pagination can vary in this browser preview.</p><div className="overflow-auto" ref={preview}/>
  <div className="mt-5 flex flex-wrap items-center justify-end gap-3"><DraftDownload getContent={()=>encodeNativeDraft(template._id,valuesRef.current)} title={template.title}/><button disabled={busy} onClick={save} className="rounded-xl bg-emerald-600 px-5 py-3 text-white">{busy?'Saving…':'Save Draft'}</button></div>
  </section></div></main>;
}
