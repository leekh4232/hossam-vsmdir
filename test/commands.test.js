// 명령(이름 바꾸기·압축·삭제·클립보드·끌어다 놓기·터미널)과 목록 창이 고른 대상에만, 제때 동작하는지 본다: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-commands-')));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const trashed = [];
let noTrash = false;            // 휴지통이 없는 드라이브 흉내
const h = require('./host').start(root, { delete: async (u, { useTrash }) => {
  if (noTrash && useTrash) throw new Error('휴지통 없음');
  trashed.push(path.basename(u.fsPath));
  fs.rmSync(u.fsPath, { recursive: true });
} });
const ops = require('../lib/fsops');
const until = async (what, ms = 5000) => { for (const t0 = Date.now(); !what();) { assert.ok(Date.now() - t0 < ms, '기다려도 바뀌지 않음: ' + what); await tick(); } };
test.before(() => h.cmds['vsmdir.show']());
const tick = () => new Promise(r => setTimeout(r, 30));

// 폴더를 비우고 files 를 넣은 뒤 marked 를 표시한 상태로 만든다
async function set(files, marked) {
  for (const n of fs.readdirSync(root)) fs.rmSync(path.join(root, n), { recursive: true });
  for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(root, k), v);
  h.answer();
  await h.onMessage({ type: 'state', active: 0, panes: [{ path: root, cur: { path: path.join(root, marked[0]), name: marked[0] }, marked: marked.map(n => path.join(root, n)) }] });
}
const now = () => Object.fromEntries(fs.readdirSync(root).map(n => [n.normalize('NFC'), fs.readFileSync(path.join(root, n), 'utf8')]));
const batch = async (mode, ...answers) => {
  h.quickPick = x => x.v === mode || x.go;
  h.input = answers;
  let done = false;
  h.cmds['vsmdir.batchRename']().then(() => { done = true; });
  await until(() => done || h.shown.length);         // 알림을 띄우면 닫을 때까지 끝나지 않는다
};

test('일괄 이름 바꾸기: 이름이 그대로인 항목을 덮어쓰지 않음', async () => {
  const files = { 'a.txt': 'A', 'b.txt': 'B' };
  await set(files, ['a.txt', 'b.txt']);
  await batch('regex', '^a', 'b');
  assert.match(h.shown[0].msg, /같은 이름이 둘 이상/);
  assert.deepEqual(now(), files);
});

test('일괄 이름 바꾸기: 다른 폴더로 나가는 이름을 막음', async () => {
  await set({ 'a.txt': 'A' }, ['a.txt']);
  await batch('pattern', '../[N][E]');
  assert.match(h.shown[0].msg, /를 쓸 수 없습니다/);
  assert.deepEqual(now(), { 'a.txt': 'A' });
});

test('일괄 이름 바꾸기: 번호를 하나씩 밀어도 내용이 섞이지 않음', async () => {
  await set({ 1: 'A', 2: 'B', 3: 'C' }, ['3', '1', '2']);
  await batch('pattern', '[C]');
  assert.deepEqual(h.shown, []);
  assert.deepEqual(now(), { 1: 'C', 2: 'A', 3: 'B' });
});

test('압축: 고른 zip 과 같은 이름으로 압축하거나 실패해도 원본이 남음', async () => {
  trashed.length = 0;
  for (const cmd of ['compress', 'compressMove']) {
    const files = { 'x.zip': '원본' };
    await set(files, ['x.zip']);
    h.input = 'x.zip';
    const run = h.cmds['vsmdir.' + cmd]();
    await tick();
    h.answer('덮어쓰기');
    await run;
    assert.match(h.shown[0].msg, /이름이 같습니다/);
    assert.deepEqual(now(), files);
  }
  assert.deepEqual(trashed, []);
});

test('바깥에서 끌어온 파일: 같은 이름은 물은 뒤에만 바꿈', async () => {
  await set({ 'a.txt': '옛것' }, ['a.txt']);
  const drop = async v => { h.quickPick = x => x.v === v; await h.onMessage({ type: 'dropData', id: 1, dest: root, step: 'data', rel: 'a.txt', first: true, last: true, data: Buffer.from('새것') }); await h.onMessage({ type: 'dropData', id: 1, step: 'end' }); await tick(); };
  await drop('skip');
  assert.deepEqual(now(), { 'a.txt': '옛것' });
  await drop('overwrite');
  assert.deepEqual(now(), { 'a.txt': '새것' });
});

const undo = async () => { await h.cmds['vsmdir.undo'](); await tick(); };
test('실행 취소: 맞바꾼 이름과 번호를 민 이름이 모두 돌아옴', async () => {
  const files = { 1: 'A', 2: 'B', 3: 'C' };
  await set(files, ['3', '1', '2']);
  await batch('pattern', '[C]');
  await undo();
  assert.deepEqual(h.shown, []);
  assert.deepEqual(now(), files);
});

test('실행 취소: 대소문자만 바꾼 이름도 돌아옴', async () => {
  await set({ 'a.txt': 'A' }, ['a.txt']);
  await h.onMessage({ type: 'renameTo', path: path.join(root, 'a.txt'), name: 'A.txt' });
  assert.deepEqual(Object.keys(now()), ['A.txt']);
  await undo();
  assert.deepEqual(Object.keys(now()), ['a.txt']);
});

test('일괄 이름 바꾸기: 이름에 든 [C]·$& 는 바뀌지 않음', async () => {
  await set({ '[C] $&.txt': 'A' }, ['[C] $&.txt']);
  await batch('pattern', '[N]-[C2][E]');
  assert.deepEqual(now(), { '[C] $&-01.txt': 'A' });
});

test('새 폴더·이름 바꾸기: 쓸 수 없는 이름을 막음', async () => {
  await set({ 'a.txt': 'A' }, ['a.txt']);
  await h.onMessage({ type: 'renameTo', path: path.join(root, 'a.txt'), name: '..' });
  assert.match(h.shown[0].msg, /쓸 수 없는 이름/);
  assert.deepEqual(now(), { 'a.txt': 'A' });
});

test('삭제: 휴지통이 없으면 영구 삭제를 따로 묻고, 지운 것이 없으면 실행 취소에 남기지 않음', async () => {
  await set({ 'a.txt': 'A' }, ['a.txt']);
  noTrash = true;
  try {
    for (const [pick, left] of [[undefined, { 'a.txt': 'A' }], ['영구 삭제', {}]]) {
      const run = h.cmds['vsmdir.delete']();
      await until(() => h.shown.length);
      assert.match(h.shown[0].msg, /휴지통으로 옮기지 못했습니다. 영구 삭제할까요/);
      h.statuses.length = 0;
      h.answer(pick);
      await run;
      assert.deepEqual(now(), left);
      if (!pick) { await undo(); assert.doesNotMatch(h.statuses.at(-1), /'삭제'/); }
    }
    await undo();
    assert.match(h.statuses.at(-1), /'삭제'은\(는\) 실행 취소할 수 없습니다/);
  } finally { noTrash = false; }
});

test('클립보드: 올리기가 끝난 뒤 붙이고, 옮기지 못한 항목만 남김', async () => {
  const { setClipboardFiles, getClipboardFiles, isMac } = ops;
  let board = [path.join(root, '옛것')];
  ops.isMac = true;
  ops.setClipboardFiles = async ps => { await tick(); board = ps; };
  ops.getClipboardFiles = async () => board;
  try {
    await set({ 옛것: 'X', a: 'A', b: 'B' }, ['a', 'b']);
    const dest = path.join(root, 'd');
    fs.mkdirSync(dest);
    fs.writeFileSync(path.join(dest, 'b'), '있던 것');
    h.quickPick = x => x.v === 'skip';
    h.cmds['vsmdir.clipCut']();
    await h.cmds['vsmdir.paste']({ path: dest });
    assert.deepEqual(fs.readdirSync(dest).sort(), ['a', 'b']);
    assert.equal(fs.readFileSync(path.join(dest, 'b'), 'utf8'), '있던 것');
    fs.rmSync(path.join(dest, 'b'));
    await h.cmds['vsmdir.paste']({ path: dest });
    assert.equal(fs.readFileSync(path.join(dest, 'b'), 'utf8'), 'B');
    h.statuses.length = 0;
    await h.cmds['vsmdir.paste']({ path: dest });
    assert.match(h.statuses.at(-1), /붙여넣을 항목이 없습니다/);
    assert.deepEqual(h.shown, []);
  } finally { Object.assign(ops, { setClipboardFiles, getClipboardFiles, isMac }); }
});

test('트리에 놓기: 바깥에서 온 것은 복사, 트리에서 끈 것은 이동', async () => {
  const c = h.treeViews['vsmdir.tree.fs'].dragAndDropController, dest = path.join(root, 'd');
  for (const [own, left] of [[false, true], [true, false]]) {
    await set({ a: 'A' }, ['a']);
    fs.mkdirSync(dest);
    const dt = new Map();
    c.handleDrag([{ path: path.join(root, 'a') }], dt);
    if (!own) dt.delete('application/vnd.vsmdir.tree');
    await c.handleDrop({ path: dest }, dt);
    assert.deepEqual([fs.existsSync(path.join(root, 'a')), fs.existsSync(path.join(dest, 'a'))], [left, true]);
  }
});

test('바깥에서 끌어온 큰 파일·빈 폴더: 조각을 잇고, 실패와 개수를 알리고, 실행 취소됨', async () => {
  await set({ 'x.txt': 'X' }, ['x.txt']);
  h.posted.length = h.statuses.length = 0;
  const send = m => h.onMessage({ type: 'dropData', id: 7, dest: root, ...m }), part = (rel, first, last, s) => send({ step: 'data', rel, first, last, data: Buffer.from(s) });
  await send({ step: 'dir', rel: '빈 폴더' });
  await part('폴더/큰 파일', true, false, '앞');
  await part('폴더/큰 파일', false, true, '뒤');
  await part('반쪽', true, false, '반');
  await send({ step: 'fail', rel: '반쪽' });
  assert.deepEqual(h.posted.filter(m => m.type === 'dropAck').map(m => m.say), ['next', 'next', 'next', 'next', 'skip']);
  await send({ step: 'end' });
  assert.deepEqual(fs.readdirSync(root, { recursive: true }).map(n => n.normalize('NFC')).sort(), ['x.txt', '빈 폴더', '폴더', path.join('폴더', '큰 파일')].sort());
  assert.equal(fs.readFileSync(path.join(root, '폴더/큰 파일'), 'utf8'), '앞뒤');
  assert.match(h.shown[0].msg, /1개 항목을 복사하지 못했습니다. 반쪽/);
  assert.match(h.statuses.at(-1), /파일 1개를 복사/);
  await undo();
  assert.deepEqual(fs.readdirSync(root), ['x.txt']);
});

test('명령행: 고른 기록을 실행하고, 도는 프로그램이 있는 터미널에는 보내지 않음', async () => {
  await set({ 'a$(gear).txt': '' }, ['a$(gear).txt']);
  h.store.set('cmdHistory', ['echo $(one)', 'ls']);
  h.cmds['vsmdir.cmdline']();
  h.qp.value = 'ec';
  h.events.value('ec');
  assert.deepEqual(h.qp.items.map(x => x.cmd), ['ec', 'echo $(one)']);
  assert.ok(!h.qp.items[1].label.includes('$('));
  const exec = i => { h.qp.selectedItems = [h.qp.items[i]]; h.events.accept(); };
  exec(1);
  assert.deepEqual(h.terminals.map(t => t.sent), [['echo $(one)']]);
  exec(0);
  h.events.start({ terminal: h.terminals[0] });
  exec(0);
  assert.deepEqual(h.terminals.map(t => t.sent), [['echo $(one)', 'ec'], ['ec']]);
});

test('맥·리눅스의 PowerShell: 새 터미널은 준비된 뒤에 명령을 보냄', { skip: ops.isWin }, async () => {
  await set({ 'a.sh': '' }, ['a.sh']);
  h.shell = '/usr/local/bin/pwsh';
  h.terminals.forEach(t => { t.exitStatus = {}; });
  h.store.set('cmdHistory', ['one', 'two']);
  const from = h.terminals.length, exec = i => {
    h.cmds['vsmdir.cmdline']();
    h.qp.selectedItems = [h.qp.items.find(x => x.cmd === i)];
    h.events.accept();
  };
  exec('one');
  exec('two');
  const [t, ...rest] = h.terminals.slice(from);
  assert.deepEqual([t.sent, rest], [[], []]);
  h.events.integration({ terminal: {} });
  h.events.integration({ terminal: t });
  await new Promise(r => setTimeout(r, 700));
  assert.deepEqual(t.sent, ['one', 'two']);
  h.shell = '/bin/zsh';
});

test("'..' 에서 경로 복사: 지금 폴더", async () => {
  await h.onMessage({ type: 'state', active: 0, panes: [{ path: root, cur: { path: path.dirname(root), name: '..', isDir: true, up: true }, marked: [] }] });
  h.cmds['vsmdir.copyPath']();
  assert.equal(h.clipboardText, ops.isWin ? `"${root}"` : root);
});

test('검색할 폴더 이름의 특별한 글자를 막고, 이 창에서 열기는 창을 지정함', async () => {
  h.ran.length = 0;
  h.cmds['vsmdir.searchInFolder']({ path: '/a/[01] 가,{나}' });
  h.quickPick = x => x.id === 'here';
  await h.cmds['vsmdir.openWorkspace']({ path: root });
  assert.equal(h.ran[0][1].filesToInclude, '/a/[[]01[]] 가[,][{]나[}]');
  assert.deepEqual(h.ran[1][2], { forceNewWindow: false, forceReuseWindow: true });
});

test('기본 프로그램을 실행하지 못하면 알림', { skip: ops.isWin || !ops.isMac }, async () => {
  await set({}, ['x']);
  const { PATH } = process.env;
  process.env.PATH = '';
  try { h.cmds['vsmdir.reveal']({ path: root }); await until(() => h.shown.length); } finally { process.env.PATH = PATH; }
  assert.match(h.shown[0].msg, /ENOENT/);
});

test('미리보기: 파이프 같은 특수 파일은 읽지 않음', { skip: ops.isWin, timeout: 5000 }, async () => {
  await set({}, ['x']);
  require('node:child_process').execFileSync('mkfifo', [path.join(root, 'pipe')]);
  await h.onMessage({ type: 'preview', id: 1, path: path.join(root, 'pipe') });
  assert.equal(h.posted.at(-1).kind, 'info');
  fs.rmSync(path.join(root, 'pipe'));
});

const listed = async m => { h.posted.length = 0; await h.onMessage({ type: 'list', pane: 0, req: 1, ...m }); return h.posted.find(x => x.type === 'list' || x.type === 'error'); };
test('폴더 열기: 친 경로, 없어진 폴더, 늦은 응답', async () => {
  await set({ 'a.txt': 'A' }, ['a.txt']);
  fs.mkdirSync(path.join(root, 'd'));
  const gone = path.join(root, '없음', '더 없음');
  assert.equal((await listed({ path: ' "d" ', typed: true, base: root })).path, path.join(root, 'd'));
  const file = await listed({ path: path.join(root, 'a.txt'), typed: true, base: root });
  assert.deepEqual([file.path, file.focusName], [root, 'a.txt']);
  assert.equal((await listed({ path: gone })).type, 'error');
  for (const fallback of ['any', 'gone']) assert.equal((await listed({ path: gone, fallback })).path, root);
  // 느린 폴더를 여는 사이 다른 폴더를 열면 먼저 것은 버린다
  const { list } = ops;
  ops.list = async p => { if (p === root) await new Promise(r => setTimeout(r, 100)); return list(p); };
  try {
    h.posted.length = 0;
    await Promise.all([h.onMessage({ type: 'list', pane: 0, req: 1, path: root }), h.onMessage({ type: 'list', pane: 0, req: 2, path: path.join(root, 'd') })]);
    assert.deepEqual(h.posted.filter(m => m.type === 'list').map(m => m.req), [2]);
  } finally { ops.list = list; }
});

test('자동 새로 고침: 파일이 끊임없이 바뀌어도 하고, 폴더가 지워졌다 다시 생겨도 이어 감', { timeout: 20000 }, async () => {
  await set({}, ['x']);
  const d = path.join(root, 'w'), refreshed = () => h.posted.some(m => m.type === 'refresh' && m.noFocus);
  fs.mkdirSync(d);
  await listed({ path: d });
  await new Promise(r => setTimeout(r, 300));
  let n = 0;
  const busy = setInterval(() => fs.writeFileSync(path.join(d, 'f'), String(n++)), 100);
  try { h.posted.length = 0; await until(refreshed, 6000); } finally { clearInterval(busy); }
  await listed({ path: d, fallback: 'gone' });
  h.posted.length = 0;
  fs.rmSync(d, { recursive: true });
  await until(refreshed);
  assert.equal((await listed({ path: d, fallback: 'gone' })).path, root);
  fs.mkdirSync(d);
  await listed({ path: d });
  await new Promise(r => setTimeout(r, 300));
  h.posted.length = 0;
  fs.writeFileSync(path.join(d, 'g'), '');
  await until(refreshed);
});

test('새 창: 탭과 폴더 기억을 바꾸지 않고, 받다 만 파일은 창을 닫으면 지움', async () => {
  await set({}, ['x']);
  const first = h.onMessage, state = { type: 'state', active: 0, panes: [{ path: root, cur: null, marked: [] }], tabs: [{ list: [root], cur: 0 }] };
  await first(state);
  await h.cmds['vsmdir.newWindow']();
  assert.notEqual(h.onMessage, first);
  await h.onMessage({ ...state, panes: [{ path: '/다른 곳', cur: null, marked: [] }], tabs: [{ list: ['/다른 곳'], cur: 0 }] });
  assert.deepEqual([h.store.get('paths'), h.store.get('tabs')], [[root], [{ list: [root], cur: 0 }]]);
  await h.onMessage({ type: 'dropData', id: 1, dest: root, step: 'data', rel: 'half', first: true, last: false, data: Buffer.from('x') });
  assert.equal(fs.readdirSync(root).length, 1);
  h.close();
  await until(() => !fs.readdirSync(root).length);
  h.onMessage = first;
});

test('열린 폴더가 없으면 만들거나 실행하지 않고 알림', async () => {
  await h.onMessage({ type: 'state', active: 0, panes: [{ path: '', cur: null, marked: [] }] });
  h.input = '새것';
  for (const k of ['mkdir', 'newFile', 'paste', 'mcd', 'find', 'cmdline', 'terminal', 'reveal', 'fkey2']) {
    h.statuses.length = 0;
    await h.cmds['vsmdir.' + k]();
    assert.match(h.statuses[0], /열린 폴더가 없습니다/, k);
  }
});
