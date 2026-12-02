import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';

export async function citationUiBundle() {
  const entry="import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import JudgementsPage from './src/components/JudgementsPage.jsx';import {SearchProvider} from './src/components/Context/searchcontext.jsx';createRoot(document.getElementById('root')).render(<MemoryRouter><SearchProvider><JudgementsPage/></SearchProvider></MemoryRouter>);";
  let guarded=false;
  const result=await esbuild.build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'no-background-calls',setup(build){build.onLoad({filter:/Hooks[\\/]usejudgements\.js$/},async args=>{
    guarded=true;let source=(await fs.readFile(args.path,'utf8')).replace(/\r\n/g,'\n');
    source=source.replace('getLatestJudgements()\n      .then',"Promise.resolve({results:[]})\n      .then")
      .replace('getJudgement(docid)\n      .then','Promise.resolve(null)\n      .then')
      .replace('await getSaved()','await Promise.resolve({saved:[]})');
    assert.ok(source.includes('Promise.resolve({results:[]})')&&source.includes('Promise.resolve(null)'));
    return {contents:source,loader:'js'};
  });}}],logLevel:'silent'});
  assert.ok(guarded,'Background call suppression must be active before opening browser');
  return result.outputFiles[0].text;
}
export async function verifyCitationUi({origin,dir}) {
  await fs.mkdir(dir,{recursive:true});
  const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--no-default-browser-check','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost','--remote-debugging-port=0','--user-data-dir='+path.join(dir,'profile'),'about:blank'],{windowsHide:true,stdio:'ignore'});
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(fn,label){const deadline=Date.now()+60000;while(Date.now()<deadline){const value=await fn();if(value)return value;await wait(50);}throw Error('Timeout: '+label);}
  let ws,seq=0;const pending=new Map(),requests=[],errors=[];
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  try{
    const port=await until(async()=>{try{return (await fs.readFile(path.join(dir,'profile','DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return null}},'browser start');
    const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
    ws.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}else{
      if(m.method==='Network.requestWillBeSent')requests.push(m.params.request.url);
      if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
    }};
    await send('Network.enable');await send('Runtime.enable');await send('Page.enable');await send('Page.navigate',{url:origin});
    await until(()=>evaluate(`!!document.querySelector('input[placeholder^="Search by"]')`),'search input');
    await evaluate(`(()=>{const e=document.querySelector('input[placeholder^="Search by"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'AIR 1973 SC 1461');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await wait(75);await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Search');b.click();})()`);
    const rowsExpression=`[...document.querySelectorAll('div')].filter(e=>e.style.cursor==='pointer'&&e.style.borderLeft&&e.querySelector('div[style*="monospace"]')).map(e=>({text:e.innerText,citation:e.querySelector('div[style*="monospace"]').textContent.trim()}))`;
    await until(()=>evaluate(`(${rowsExpression}).length>0 || !!document.body.innerText.match(/Failed to fetch|No results found/)`),'search response');
    const rows=await evaluate(rowsExpression);
    assert.ok(rows.length>0,'No rendered result');
    assert.match(rows[0].text,/Kesavananda Bharati/);
    assert.equal(rows[0].citation,'AIR 1973 SUPREME COURT 1461');
    assert.ok(requests.every(url=>url.startsWith(origin)),'Nonlocal browser request');
    assert.equal(requests.filter(url=>url.includes('/api/judgements/search?')).length,1);
    assert.ok(!requests.some(url=>/\/api\/(?:saved|judgements\/(?:latest|\d+))/.test(url)),'Automatic provider-facing call');
    assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(dir,'ui.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    return {pass:true,input:'AIR 1973 SC 1461',firstVisibleResult:rows[0],browserSearchRequests:1,backgroundApiRequests:0,runtimeErrors:errors};
  }finally{ws?.close();chrome.kill();}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {default:express}=await import('express');
  const {default:axios}=await import('axios');
  const fixture=JSON.parse(await fs.readFile('tests/fixtures/ik-kesavananda-request7.json','utf8'));
  const sent=[];
  axios.create=()=>({interceptors:{request:{use(){}},response:{use(){}}},async post(url){sent.push(url);assert.equal(new URL(url,'https://mock.invalid').searchParams.get('formInput'),'cite: AIR 1973 SUPREME COURT 1461');return {data:fixture};}});
  const {default:controller}=await import('../controllers/judgementsController.js');
  const bundle=await citationUiBundle();const app=express();
  app.use((_req,res,next)=>{res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:");next();});
  app.get('/api/judgements/search',controller.search);
  app.get('/config.json',(_req,res)=>res.json({API_URL:origin}));
  app.get('/fixture.js',(_req,res)=>res.type('js').send(bundle));
  app.get('/',(_req,res)=>res.type('html').send('<!doctype html><meta charset="utf-8"><div id="root"></div><script src="/fixture.js"></script>'));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const origin='http://127.0.0.1:'+server.address().port;
  try{const result=await verifyCitationUi({origin,dir:path.resolve('ocr-data/citation-mock-browser-'+Date.now())});assert.equal(sent.length,1);console.log(JSON.stringify(result,null,2));}
  finally{await new Promise(r=>server.close(r));setTimeout(()=>process.exit(),100).unref();}
}
