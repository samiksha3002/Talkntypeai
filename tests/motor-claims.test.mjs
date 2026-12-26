import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import JSZip from 'jszip';
import {motorTemplates} from '../services/motorClaimTemplates.js';
import {nativeDocx,exportDraft} from '../services/draftExport.js';
import {encodeNativeDraft,decodeNativeDraft} from '../utils/nativeDraft.js';
import {sanitizeDraftHtml} from '../utils/draftHtml.js';
import {DraftSaver} from '../src/Features/LegalHubMain/draftClient.js';
import {createUserDraftRouter} from '../routes/userDrafts.js';
import templateRouter from '../routes/draft.ready.js';

test('complete source coverage, ten drafts, no omitted body elements or formatting changes',async()=>{
 const audit=JSON.parse(await fs.readFile(new URL('../data/motor-claim/verification.json',import.meta.url),'utf8'));
 assert.equal(audit.allBodyElementsIncluded,true);assert.equal(audit.coverage.length,10);
 assert.equal(audit.coverage[0].bodyRange[0],0);
 for(let i=0;i<10;i++){
  const c=audit.coverage[i];assert.equal(c.textRoundTrip,'passed');assert.equal(c.formattingStructure,'passed');
  if(i)assert.equal(c.bodyRange[0],audit.coverage[i-1].bodyRange[1]);
 }
 assert.equal(audit.coverage.at(-1).bodyRange[1],audit.bodyElements-1);
});

for(const template of motorTemplates)test('native export retains all formatting and updates repeated fields: '+template.title,async()=>{
 const source=await JSZip.loadAsync(await fs.readFile(new URL('../data/motor-claim/'+template.nativeFile,import.meta.url)));
 const values=Object.fromEntries(Object.keys(template.fields).map(k=>[k,'Edited '+k+' & <value> $&']));
 const content=encodeNativeDraft(template._id,values);
 assert.equal(sanitizeDraftHtml(content),content);assert.deepEqual(decodeNativeDraft(content).values,values);
 const edited=await JSZip.loadAsync(await nativeDocx(content));
 for(const name of Object.keys(source.files).filter(n=>!source.files[n].dir)){
  const before=await source.file(name).async('string'),after=await edited.file(name).async('string');
  if(/^word\/.*\.(xml|rels)$/.test(name)){
   const expected=before.replace(/\{\{([a-z0-9_]+)\}\}/g,(_,k)=>values[k].replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'));
   assert.equal(after,expected,name);
  }else assert.equal(after,before,name);
  assert.doesNotMatch(after,/COUTINHO|SAWANT|ADSUL|9870057340|401 305|400 056|400 025|400 013|ICICI|445271437/iu,name);
 }
});

test('separate income, compensation, dates, vehicles and conflicting source details',()=>{
 const fields=motorTemplates[0].fields;
 for(const key of ['monthly_income','claim_amount','calculated_compensation','medical_expenses','accident_date','insurance_start_date','insurance_end_date','offending_vehicle','deceased_vehicle','case_number','filing_date'])assert.ok(fields[key],key);
 assert.ok(motorTemplates.at(-1).fields.jurisdiction_accident_location);
 assert.ok(motorTemplates[2].fields.advocate_2_vakalatnama);
});

test('download endpoint returns latest unsaved Word content as an attachment without saving',async()=>{
 const handler=templateRouter.stack.find(l=>l.route?.path==='/download').route.stack[0].handle;
 const response={headers:{},statusCode:200,setHeader(k,v){this.headers[k]=v;return this},type(v){this.mime=v;return this},send(b){this.body=b;return this},status(n){this.statusCode=n;return this},json(b){this.body=b;return this}};
 await handler({body:{format:'docx',content:encodeNativeDraft(motorTemplates[0]._id,{applicant_1:'Unsaved HTTP edit'})}},response);
 assert.equal(response.statusCode,200);assert.equal(response.headers['Cache-Control'],'no-store');assert.match(response.headers['Content-Disposition'],/attachment.*\.docx/);
 const zip=await JSZip.loadAsync(response.body);assert.match(await zip.file('word/document.xml').async('string'),/Unsaved HTTP edit/);
});

test('reject unknown fields, source identities and malformed or active data',async()=>{
 for(const content of [encodeNativeDraft('bad',{}),encodeNativeDraft(motorTemplates[0]._id,{legal_wording:'changed'}),encodeNativeDraft(motorTemplates[0]._id,{applicant_1:'\u0000'}),'TNT_NATIVE_V1:{bad}'])await assert.rejects(nativeDocx(content));
 const content=encodeNativeDraft(motorTemplates[0]._id,{applicant_1:'<script>alert("test")</script> & राम'});
 assert.equal(sanitizeDraftHtml(content),content);
 const zip=await JSZip.loadAsync(await nativeDocx(content));assert.ok((await zip.file('word/document.xml').async('string')).includes('&lt;script&gt;'));
});

test('new native templates save, reopen, edit and resave through existing owner/revision API',async()=>{
 let row;const repo={async init(){},async findOne(){return row},async create(d){row={...d,updatedAt:new Date()};return row},async findOneAndUpdate(q,u){if(row.revision!==q.revision)return null;Object.assign(row,u.$set);row.revision++;return row}};
 const router=createUserDraftRouter({drafts:repo,auth:(req,res,next)=>next()});
 const request=async(path,{method='GET',body}={})=>{
  const routePath=path==='/user-drafts'?'/':'/:id';
  const handler=router.stack.find(l=>l.route?.path===routePath&&l.route.methods[method.toLowerCase()]).route.stack[0].handle;
  const res={statusCode:200,status(n){this.statusCode=n;return this},json(b){this.body=JSON.parse(JSON.stringify(b));return this}};
  await handler({body,params:{id:row?._id},draftOwnerId:'000000000000000000000001'},res);
  if(res.statusCode>=400)throw Error(res.body.error);return res.body;
 };
 let saver=new DraftSaver(request);const template=motorTemplates[0];
 const fields={title:template.title,category:template.category,templateId:template._id,content:encodeNativeDraft(template._id,{applicant_1:'पहिला अर्जदार'})};
 const saved=await saver.save(fields);assert.equal(saved.revision,1);
 const reopened=(await request('/user-drafts/'+saved._id)).data;assert.equal(reopened.content,fields.content);
 saver=new DraftSaver(request,reopened);fields.content=encodeNativeDraft(template._id,{applicant_1:'Latest unsaved name'});
 const download=await nativeDocx(fields.content);assert.ok(download.length>1000);assert.notEqual(reopened.content,fields.content);
 const updated=await saver.save(fields);assert.equal(updated.revision,2);assert.equal(decodeNativeDraft(updated.content).values.applicant_1,'Latest unsaved name');
 await assert.rejects(saver.save({...fields,content:'<p>Rewritten legal wording</p>'}),/locked/);assert.equal(row.revision,2);
});

test('local Word/LibreOffice integration exports native and existing HTML to genuine DOCX and PDF',{skip:process.env.TEST_DRAFT_CONVERSION!=='1'},async()=>{
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
 let index=0;
 for(const content of [...motorTemplates.map(t=>encodeNativeDraft(t._id,{applicant_1:'Latest edited applicant'})),'<h2 style="text-align:center">Existing draft</h2><p style="font-family:Times New Roman;font-size:14pt">Latest unsaved text राम</p><table><tr><td>One</td><td>Two</td></tr></table>']){
  const docx=await exportDraft(content,'docx');assert.ok((await JSZip.loadAsync(docx)).file('word/document.xml'));
  const pdf=await exportDraft(content,'pdf');assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  if(process.env.DRAFT_EXPORT_REVIEW_DIR){await fs.mkdir(process.env.DRAFT_EXPORT_REVIEW_DIR,{recursive:true});await fs.writeFile(process.env.DRAFT_EXPORT_REVIEW_DIR+'/'+index+'.pdf',pdf);await fs.writeFile(process.env.DRAFT_EXPORT_REVIEW_DIR+'/'+index+'.docx',docx);}
  const loaded=await getDocument({data:new Uint8Array(pdf),useSystemFonts:true}).promise;assert.ok(loaded.numPages>0);
  let text='';for(let i=1;i<=loaded.numPages;i++)text+=(await(await loaded.getPage(i)).getTextContent()).items.map(item=>item.str).join(' ');
  assert.match(text,/Latest (edited applicant|unsaved text)/);await loaded.destroy();
  console.log('Verified DOCX/PDF latest content: '+(motorTemplates[index]?.title||'Existing HTML draft'));index++;
 }
});
