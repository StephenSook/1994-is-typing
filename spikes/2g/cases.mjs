import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const recorded = name => JSON.parse(readFileSync('packages/contract/recorded/' + name + '.json')).value;
const file = 'SAMPLE.DBF';
const letters = s => [...Buffer.from(s, 'ascii')];
const hex = s => Buffer.from(s, 'ascii').toString('hex');

// Independent of the Rust hash. Lengths count bytes, including in a file name.
function hash(entries) {
  const h = createHash('sha256');
  for (const name of Object.keys(entries).sort()) {
    for (const bytes of [Buffer.from(name), Buffer.from(entries[name])]) {
      const len = Buffer.alloc(8);
      len.writeBigUInt64LE(BigInt(bytes.length));
      h.update(len).update(bytes);
    }
  }
  return h.digest('hex');
}

function typed(sample, kind, name) {
  const parent = structuredClone(sample.files);
  const next = structuredClone(parent);
  const map = recorded('shapes/form-map');
  const job = recorded('requests/' + kind);
  const draft = recorded('shapes/receipt-draft-' + kind);
  const add = kind === 'add';
  const key = add ? '24' : '23';
  map.programId = 'sample';
  map.file = file;
  map.keyColumn = 'ID';
  map.boxes = [{ ...map.boxes[0], column: 'NAME', maxBytes: 6 }];
  map.sideChanges = [{file, kind:'header', note:'count'}];
  const fields = [{...recorded('shapes/field'), key:'name', box:map.boxes[0], hiddenFor:[]}];
  job.values = {name};
  if (add) {
    // A program writes the day of its computer beside the number of rows.
    next[file].splice(1, 4, 126, 12, 31, next[file][4] + 1);
    next[file].splice(-1, 0, ...letters('  24' + name.padEnd(16)));
  } else {
    job.editsRow = {key, rowVersion:2, seenHash:hash({name:'sample'})};
    next[file].splice(154, 6, ...letters(name.padEnd(6)));
  }
  Object.assign(draft, {file, kind, jobId:job.id, parentRev:7, otherFilesChanged:[], changedRowKey:key,
    fileRowKey:key, screenRowKey:key, rowsBefore:3, rowsAfter:add ? 4 : 3, asked:{name},
    screenReadback:{name}, found:{name}, askedBytes:{name:hex(name)}, foundBytes:{name:hex(name)}});
  return {job, map, fields, draft, parent, next, parentSha:hash(parent), parentRev:7, rowVersion:2,
    machineDays:{start:'20261231', end:'20261231'}, list:structuredClone(sample.list)};
}

function bulk(sample, kind) {
  const c = typed(sample, 'edit', 'SAVED');
  const {id, deviceId, shopId, place, placeVersion} = c.job;
  const {ms, parentRev, jobId} = c.draft;
  c.job = {id, deviceId, shopId, place, placeVersion, kind};
  c.draft = {kind, ms, parentRev, jobId, place, otherFilesChanged:[]};
  if (kind === 'restore') {
    Object.assign(c.job, {targetRev:3, expectedHead:7});
    c.draft.sameAsRev = c.targetRev = 3;
    c.target = structuredClone(c.next);
  } else {
    c.draft.changedRowKeys = ['23'];
    if (kind === 'desk') c.job.sessionId = 'desk';
    else {
      Object.assign(c.job, {uploadSha:hash(c.next), expectedHead:7});
      c.draft.newPlaceVersion = placeVersion + 1;
    }
  }
  return c;
}

// An add that is taken out again. The book of that add is the head, and the new copy is the book before it.
function undo(sample) {
  const c = typed(sample, 'add', 'AL');
  const added = {...c.draft, sha:hash(c.next)};
  const {id, deviceId, shopId, place, placeVersion} = c.job;
  c.target = c.next;
  c.next = c.parent;
  c.next[file].splice(1, 3, 126, 12, 31);
  c.parent = structuredClone(c.target);
  c.parentSha = hash(c.parent);
  c.parentRev = c.targetRev = 8;
  c.job = {...recorded('requests/undo'), deviceId, shopId, place, placeVersion, targetJobId:id, expectedHead:8};
  c.undoes = {receipt:added, rowVersion:2};
  c.draft = {kind:'undo', jobId:c.job.id, place, parentRev:8, ms:1, otherFilesChanged:[], goneRowKey:'24', laterJobsSame:true};
  return c;
}

export function cases(sample) {
  const list = [];
  function push(label, c, code) {
    c.draft.sha = hash(c.next);
    list.push({label, c, code});
  }
  function test(label, code, change, kind='add') {
    const c = kind === 'undo' ? undo(sample) : ['add','edit'].includes(kind) ? typed(sample,kind,'AL') : bulk(sample,kind);
    change(c, c.next[file]);
    push(label,c,code);
  }
  for (const kind of ['add','edit','desk','import','restore','undo']) test(kind,null,()=>{},kind);
  test('wrong customer','found',(_,b)=>b[174]=88);
  test('double add','rows',(_,b)=>{b[4]++; b.splice(-1,0,...letters('  25BO'.padEnd(20)));});
  test('duplicate key','key',(_,b)=>b[173]=51);
  test('old byte','rows',(_,b)=>b[134]=65);
  test('missing row','rows',(_,b)=>b[130]=42);
  test('cut','file',(_,b)=>b.splice(-5));
  test('memo','side',c=>c.next['SAMPLE.DBT'][512]++);
  test('counter','side',c=>c.next['COUNT.DAT'][0]++);
  test('lost letter','found',(_,b)=>b[175]=32);
  test('extra leading space','found',(_,b)=>b.splice(174,3,32,65,76));
  test('forged request','asked',c=>c.job.values.name='BO');
  test('lost screen field','screen',c=>delete c.draft.screenReadback.name);
  test('wrong screen key','key',c=>c.draft.screenRowKey='23');
  test('forged bytes','bytes',c=>c.draft.askedBytes.name='414d');
  test('forged found','draft',c=>c.draft.found.name='BO');
  test('old head','parent',c=>c.parentSha='0'.repeat(64));
  test('wrong job','request',c=>c.draft.jobId=c.job.shopId);
  test('table hash','map',c=>c.map.text.storage.tableSha='0'.repeat(64));
  test('unknown box','field',c=>c.job.values.bad='X');
  test('over length','rule',c=>c.map.boxes[0].maxBytes=1);
  test('stale version','conflict',c=>c.rowVersion++, 'edit');
  test('stale hash','conflict',c=>c.job.editsRow.seenHash='0'.repeat(64),'edit');
  test('other field','field',(_,b)=>b[169]=49,'edit');
  test('different copy','restore',c=>c.target['COUNT.DAT'][0]++,'restore');
  test('different upload','upload',c=>c.job.uploadSha='0'.repeat(64),'import');
  test('desk omitted key','draft',c=>c.draft.changedRowKeys=[],'desk');
  test('listed counter',null,c=>{
    c.map.sideChanges.push({file:'COUNT.DAT',kind:'counter',note:'count'});
    c.next['COUNT.DAT'][0]++;
    c.draft.otherFilesChanged.push('COUNT.DAT');
  });
  test('hidden edit',null,c=>{
    c.fields[0].hiddenFor=['staff'];
    c.job.editsRow.seenHash=hash({});
  },'edit');
  test('wrong screen text','screen',c=>c.draft.screenReadback.name='ALI');
  test('space fill is not asked bytes','bytes',c=>c.draft.askedBytes.name+='20');
  test('absent optional box','field',c=>{
    c.map.boxes.push({...c.map.boxes[0],key:'note',column:'NOTE',required:false});
  });
  test('memo smuggled in new record','field',(_,b)=>b[189]=49);
  test('desk delete and edit',null,(c,b)=>{
    b[130]=42;
    c.draft.changedRowKeys=['23','1'];
  },'desk');
  test('desk padding is not invisible','draft',c=>{
    c.next['SAMPLE.DAT'][4]++;
    c.draft.otherFilesChanged=['SAMPLE.DAT'];
  },'desk');
  test('listed memo still changes old row','rows',c=>{
    c.map.sideChanges.push({file:'SAMPLE.DBT',kind:'memo',note:'note'});
    c.next['SAMPLE.DBT'][512]++;
    c.draft.otherFilesChanged=['SAMPLE.DBT'];
  });
  test('reused deleted place',null,(c,b)=>{
    c.parent[file][150]=42;
    c.parentSha=hash(c.parent);
    b.splice(150,20);
    b[4]--;
    c.draft.rowsBefore--;
    c.draft.rowsAfter--;
  });
  test('choice','rule',c=>c.map.boxes[0].choices=['BE']);
  test('valid mask',null,c=>Object.assign(c.map.boxes[0],{mask:'(A)-A',readBack:'masked'}));
  test('bad mask','rule',c=>Object.assign(c.map.boxes[0],{mask:'(9)-A',readBack:'masked'}));
  test('past end of screen','map',c=>c.map.boxes[0].at=[1,79,5]);
  test('wrong map','map',c=>c.map.version++);
  test('wrong count','draft',c=>c.draft.rowsBefore=9);
  // Every side can hold 2147483647, and the contract refuses what is larger before the checker sees it.
  test('a count that no side can hold','refused',c=>c.draft.rowsBefore=4294967295);
  test('missing restore target','restore',c=>delete c.target,'restore');
  test('old restore head','restore',c=>c.job.expectedHead++,'restore');
  test('wrong import version','upload',c=>c.draft.newPlaceVersion++,'import');
  let seed = 1994;
  for (let i=0;i<256;i++) {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    const name = 'S' + String(seed%100000).padStart(5,'0');
    const c = typed(sample,i%2 ? 'edit' : 'add',name);
    const bad = i%4 >= 2;
    if (bad) c.next[file][(i%2 ? 154 : 174) + seed%6] = 88;
    push('seed ' + i,c,bad ? 'found' : null);
  }
  test('fixed add',null,c=>{
    c.next = structuredClone(c.parent);
    c.map.file = c.draft.file = 'SAMPLE.DAT';
    c.next['SAMPLE.DAT'].push(24,0,46,...letters('AL    .'));
  });
  test('fixed edit',null,c=>{
    c.next = structuredClone(c.parent);
    c.next['SAMPLE.DAT'].splice(5,6,...letters('AL    '));
    c.job.editsRow.key = '1';
    c.draft.fileRowKey = c.draft.screenRowKey = c.draft.changedRowKey = '1';
    c.map.file = c.draft.file = 'SAMPLE.DAT';
  },'edit');
  // The list of files says which columns this program gives its table.
  function columns(c,old,now) {
    const table = c.list.find(f=>f.file===file);
    if (!table.columns.includes(old)) throw Error('no column '+old);
    table.columns = table.columns.replace(old,now);
  }
  // Rewrite the sample's six-byte text field in both files. The old
  // rows keep the same bytes across the add, including their memo pointers.
  function formatted(c,kind,approved,stored) {
    const date = kind==='D';
    const box = c.map.boxes[0];
    box.maxBytes = 10;
    if (date) box.date = {order:'dmy',yearDigits:2,calendar:'gregory',century:{from:1930,evidenceId:'sample'}};
    else box.number = {stored:'dbf-N',decimal:',',places:2};
    for (const data of [c.parent[file],c.next[file]]) {
      data[75] = kind.charCodeAt(0);
      data[80] = 8;
      data[81] = date ? 0 : 2;
      data[10] = 22;
      for (let row=data[4]-1;row>=0;row--) {
        const value = row===2 ? stored : date ? '19940101' : '1.00';
        data.splice(134+row*20,6,...letters(value.padStart(8)));
      }
    }
    c.parentSha = hash(c.parent);
    columns(c,'NAME C6',date ? 'NAME D8' : 'NAME N8.2');
    c.job.values.name = c.draft.asked.name = c.draft.found.name = c.draft.screenReadback.name = approved;
    c.draft.askedBytes.name = c.draft.foundBytes.name = hex(stored);
  }
  test('leap day',null,c=>formatted(c,'D','29/02/00','20000229'));
  test('wrong century','rule',c=>formatted(c,'D','01/01/30','20300101'));
  test('decimal comma',null,c=>formatted(c,'N','9,50','9.50'));
  test('extra decimal','rule',c=>formatted(c,'N','9,50','9.505'));
  test('lost cent','found',c=>formatted(c,'N','9,51','9.50'));
  test('unproven letter','rule',c=>c.map.text.provenLetters='A');
  // A box that the screen could not show has no value: docs/plan/CONTRACT.md, "What was asked, shown and found".
  const unseen = (c) => { c.draft.notSeenOnScreen=['name']; delete c.draft.screenReadback.name; };
  test('hidden on screen',null,unseen);
  test('hidden on screen, and a value for it','screen',c=>{ c.draft.notSeenOnScreen=['name']; c.draft.screenReadback.name='**'; });
  test('hidden still needs bytes','bytes',c=>{
    unseen(c);
    c.draft.askedBytes.name='ff';
  });
  test('undo of a changed record','conflict',c=>c.undoes.rowVersion++,'undo');
  test('undo without the add','undo',c=>delete c.undoes,'undo');
  // The head of the file gets the day of the old computer.
  const day = (c,start,end) => { c.next[file].splice(1,3,126,12,31); c.machineDays = {start,end}; };
  test('day of the computer',null,c=>day(c,'20261230','20261231'));
  test('another day','day',c=>day(c,'20270101','20270102'));
  test('a day that nobody knows','day',c=>{ day(c); delete c.machineDays; });
  // The memo column becomes a number that the program counts up by itself.
  const counts = (c,to) => {
    for (const data of [c.parent[file],c.next[file]]) data[107] = 78;
    c.next[file].splice(160,10,...letters(String(to).padStart(10)));
    c.parent[file].splice(160,10,...letters('1'.padStart(10)));
    c.parentSha = hash(c.parent);
    columns(c,'NOTE M10','NOTE N10');
    // Then no table has its texts in the memo file, and the list may not say so.
    const memo = c.list.findIndex(f=>f.file==='SAMPLE.DBT');
    c.list[memo] = {file:'SAMPLE.DBT',role:'kept',why:'nobody reads it'};
    c.map.sideChanges.push({file,kind:'counter',column:'NOTE',note:'count'});
  };
  // No real save shows an edit that moves a counter, not even by one.
  test('counter goes one step','counter',c=>counts(c,2),'edit');
  test('counter jumps','counter',c=>counts(c,3),'edit');
  // The list of files is where the checker starts.
  test('no list of files','map',c=>delete c.list);
  test('a file that is gone','file',c=>{ delete c.next['SAMPLE.IDX']; c.draft.otherFilesChanged=['SAMPLE.IDX']; });
  test('a file that nobody listed','file',c=>{ c.next['NEW.IDX']=[1]; c.draft.otherFilesChanged=['NEW.IDX']; });
  test('an index with a rule that nobody can read','index',c=>{
    Object.assign(c.list.find(f=>f.file==='SAMPLE.IDX'),{role:'index',of:file,why:undefined});
  });
  test('the desk changes a file that nobody reads',null,c=>{
    c.next['COUNT.DAT'][0]++;
    c.draft.otherFilesChanged=['COUNT.DAT'];
  },'desk');
  return list;
}
