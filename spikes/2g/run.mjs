import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { cases } from './cases.mjs';
import { generated, oldBooks, packet } from './books.mjs';

const api = createRequire(import.meta.url)('../../crates/web/pkg-node/web.js');
const binary = (process.env.CARGO_TARGET_DIR || 'target') + '/debug/examples/two_places';
const sample = JSON.parse(execFileSync(binary,['sample']));
const tests = cases(sample);
const calls = tests.map(({c})=>packet('check',sample,c));
const books = [...generated(sample)];
for (const {files:next} of books) {
  calls.push(packet('read_book',sample,{next}),packet('compare',sample,{parent:sample.files,next}));
}
// The records of a whole book, as the server asks for them.
for (const {c} of tests) calls.push(packet('records',sample,{next:c.next,map:c.map,list:c.list}));
if (tests.length < 200 || calls.length !== 2*tests.length+256) throw Error('missing cases');
const accepted = tests.filter(t=>!t.code).length;
const codes = new Set(tests.map(t=>t.code).filter(code=>code && code!=='refused'));
for (const file of readdirSync('crates/check/src').filter(f=>f.endsWith('.rs'))) {
  const source = readFileSync('crates/check/src/'+file,'utf8');
  for (const [,code] of source.matchAll(/reason\(\s*"([a-z_]+)"/g)) {
    if (!codes.has(code)) throw Error('untested refusal '+code);
  }
}
if (!accepted || !codes.size || !books.some(b=>b.twins)) throw Error('missing positive or negative cases');
console.log('checks',accepted,'accepted,',tests.length-accepted,'refused,',
  codes.size,'codes, 128 reads, 128 comparisons and',tests.length,'lists of records');
for (const pkg of ['node','web']) {
  const wasm = readFileSync('crates/web/pkg-'+pkg+'/web_bg.wasm');
  console.log(pkg,wasm.length,'bytes,',gzipSync(wasm,{level:9}).length,'gzip');
}

const totals = new Map();
async function timed(name, run) {
  const start = performance.now();
  const result = await run();
  totals.set(name, (totals.get(name) || 0) + performance.now()-start);
  return result;
}
function native(batch) {
  const input = batch.map(c=>JSON.stringify(c)+'\n').join('');
  const out = execFileSync(binary,[],{input,timeout:55000,encoding:'utf8',maxBuffer:256*1024*1024});
  const lines = out.split('\n');
  if (lines.pop()!=='' || lines.length!==batch.length) throw Error('incomplete native output');
  return lines;
}
function verify(lines) {
  for (const [i,line] of lines.entries()) {
    const value = JSON.parse(line);
    if (calls[i].op==='records') {
      const {label,code} = tests[i-tests.length-256];
      if (!code && !value.Ok?.length) throw Error(label+' has no records');
      continue;
    }
    if (i>=tests.length) {
      const {twins} = books[(i-tests.length)>>1];
      if (twins && calls[i].op==='read_book') {
        if (value.Err?.detail!=='two records have the same key') throw Error('equal keys were read at '+i);
        continue;
      }
      if (!value.Ok) throw Error('generated read failed at '+i);
      if (calls[i].op==='read_book') {
        const [dbf,fixed] = value.Ok;
        if (dbf.rows.length!==fixed.rows.length || dbf.rows.some((r,j)=>r.key!==fixed.rows[j].key ||
            r.values.NAME!==fixed.rows[j].values.NAME)) throw Error('generated row mismatch at '+i);
      } else if (value.Ok.rowsBefore!==3 || !twins && value.Ok.rowsAfter!==JSON.parse(lines[i-1]).Ok
        .flatMap(t=>t.rows).filter(r=>!r.deleted).length) throw Error('generated count mismatch at '+i);
      continue;
    }
    const {label,c,code} = tests[i];
    if (code==='refused') {
      if (!value.Refused?.startsWith('draft: ')) throw Error(label+' was not refused by the contract');
      continue;
    }
    const got = value.Err?.[0]?.code;
    if (code && (!value.Err?.[0]?.why || !value.Err[0].about)) throw Error(label+' has no explanation');
    if (code ? got!==code : !value.Ok || value.Ok.sha!==c.draft.sha || value.Ok.kind!==c.job.kind)
      throw Error(label+' expected '+(code||'pass')+' got '+(got||'pass'));
  }
}
// What the contract refuses is thrown. Each place has to say it in the same words.
const ask = (from,{op,meta,bytes})=>{
  try { return from[op](meta,Uint8Array.from(bytes)); } catch (why) { return JSON.stringify({Refused:String(why)}); }
};
const node = batch=>batch.map(call=>ask(api,call));
async function compare(batch, expected, places) {
  for (const {name,run} of places) {
    const lines = await timed(name,()=>run(batch));
    if (lines.length!==expected.length) throw Error(name+' incomplete');
    const i = expected.findIndex((line,n)=>line!==lines[n]);
    if (i!==-1) throw Error(name+' JSON mismatch at case '+(i+1));
  }
}

const expected = await timed('native',()=>native(calls));
verify(expected);
await compare(calls,expected,[{name:'node',run:node}]);
const web = await import('../../crates/web/pkg-web/web.js');
await web.default({module_or_path:readFileSync('crates/web/pkg-web/web_bg.wasm')});
const webNode = batch=>batch.map(call=>ask(web,call));
await compare(calls,expected,[{name:'web in node',run:webNode}]);
console.log('matched',calls.length,'calls in Node',Object.fromEntries(totals),'ms');
if (process.argv[2]==='--node-only') {
  if (process.env.CI || process.env.OLD_BOOKS!==undefined) throw Error('browser run required');
  console.log('Local check only. No browser ran.');
  process.exit(0);
}
const {launch,close} = await import('./browser.mjs');
const browsers = await launch();
try {
  await compare(calls,expected,browsers);
  if (process.env.OLD_BOOKS!==undefined) {
    let count=0, read=0;
    try {
      for (const book of oldBooks(process.env.OLD_BOOKS,api)) {
        const batch = [packet('read_book',book,{next:book.files})];
        const result = await timed('native',()=>native(batch));
        if (JSON.parse(result[0]).Refused) throw Error('a packet that the contract refuses');
        await compare(batch,result,[{name:'node',run:node},{name:'web in node',run:webNode},...browsers]);
        count++;
        if (JSON.parse(result[0]).Ok) read++;
      }
    } catch { throw Error('old book comparison failed after '+count+' files'); }
    if (!count) throw Error('no old books found');
    console.log('old books',count,'read',read,'refused',count-read);
  }
  console.log('identical JSON for',calls.length,'generated calls per place');
  for (const [name,ms] of totals) console.log(name,ms.toFixed(1),'ms');
} finally {
  await close(browsers);
}
