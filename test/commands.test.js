// 명령(일괄 이름 바꾸기·압축·끌어다 놓기)이 고른 파일 말고 다른 파일을 덮어쓰지 않는지 본다: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-commands-')));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const trashed = [];
const h = require('./host').start(root, { delete: async u => { trashed.push(path.basename(u.fsPath)); fs.rmSync(u.fsPath, { recursive: true }); } });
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
  await Promise.race([h.cmds['vsmdir.batchRename'](), tick()]);
  await tick();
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
  assert.match(h.shown[0].msg, /쓸 수 없는 이름/);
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
  const drop = async v => { h.quickPick = x => x.v === v; await h.onMessage({ type: 'dropData', dest: root, files: [{ rel: 'a.txt', data: Buffer.from('새것') }] }); await tick(); };
  await drop('skip');
  assert.deepEqual(now(), { 'a.txt': '옛것' });
  await drop('overwrite');
  assert.deepEqual(now(), { 'a.txt': '새것' });
});
