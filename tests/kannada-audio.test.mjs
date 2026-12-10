import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import fs from 'node:fs';
process.env.OPENAI_API_KEY = 'synthetic-local-test-key';
const { createAudioRouter } = await import('../routes/audio.js');
async function serve(app, run) {
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
test('Kannada aliases reach Whisper as kn with intact multipart audio and Unicode transcript', async () => {
  const bytes = Buffer.from('RIFF0000WAVEsynthetic-audio');
  const transcript = 'ಕನ್ನಡ ನ್ಯಾಯಾಲಯ'; let calls = 0;
  const app = express(); app.use('/api/audio', createAudioRouter({ audio: { transcriptions: { create: async params => {
    calls++; assert.equal(params.language, 'kn'); assert.equal(params.model, 'whisper-1');
    assert.equal(params.file.name, 'recording.wav'); assert.deepEqual(Buffer.from(await params.file.arrayBuffer()), bytes);
    return {text: transcript, language: 'kannada'};
  } } } }));
  await serve(app, async base => {
    for (const language of ['kn','kn-IN','Kannada']) {
      const body = new FormData(); body.append('audio', new Blob([bytes], {type:'audio/wav'}), 'sample.wav'); body.append('language',language);
      const response = await fetch(base+'/api/audio/transcribe',{method:'POST',body});
      assert.equal(response.status,200); assert.deepEqual(await response.json(),{success:true,transcript,language:'kn',engine:'OpenAI Whisper'});
    }
  }); assert.equal(calls,3);
});
test('audio upload UI passes explicit Kannada selection instead of always auto', () => {
  const source = fs.readFileSync('src/Editor/EditorActions.jsx','utf8');
  assert.match(source, /option value="kn"/); assert.match(source,/uploadAudio\(event, setText, setLoading, undefined, audioLanguage\)/);
});
test('invalid audio and empty provider results fail explicitly', async () => {
  let calls=0; const app=express(); app.use(createAudioRouter({audio:{transcriptions:{create:async()=>{calls++;return {text:''};}}}}));
  await serve(app,async base=>{
    for(const [bytes,status] of [['invalid',415],['RIFF0000WAVEsynthetic',200]]){
      const body=new FormData();body.append('audio',new Blob([bytes],{type:'audio/wav'}),'sample.wav');body.append('language','kn');
      const response=await fetch(base+'/transcribe',{method:'POST',body});assert.equal(response.status,status);assert.equal((await response.json()).success,false);
    }
  });assert.equal(calls,1);
});

test('other explicit languages and auto detection keep existing provider parameters',async()=>{
  let selected;
  const app=express();app.use(createAudioRouter({audio:{transcriptions:{create:async params=>{
    assert.equal(params.language,selected);if(!selected) assert.equal(params.prompt,undefined);
    return {text:'synthetic transcript',language:selected||'kannada'};
  }}}}));
  await serve(app,async base=>{
    for(const [input,expected] of [['hi-IN','hi'],['Marathi','mr'],['en-IN','en'],['auto',undefined],['',undefined]]){
      selected=expected;const body=new FormData();body.append('audio',new Blob(['RIFF0000WAVEsynthetic'],{type:'audio/wav'}),'sample.wav');body.append('language',input);
      const response=await fetch(base+'/transcribe',{method:'POST',body});assert.equal(response.status,200);
      const result=await response.json();assert.equal(result.success,true);assert.equal(result.language,expected||'kn');
    }
  });
});
test('audio upload size cap still rejects before invoking provider',async()=>{
  const app=express();app.use(createAudioRouter({audio:{transcriptions:{create:()=>assert.fail('oversize provider call')}}}));
  await serve(app,async base=>{
    const body=new FormData();body.append('audio',new Blob([new Uint8Array(10*1024*1024+1)],{type:'audio/wav'}),'large.wav');
    const response=await fetch(base+'/transcribe',{method:'POST',body});assert.equal(response.status,413);assert.equal((await response.json()).success,false);
  });
});
