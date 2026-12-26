// 복사·이동·이름 바꾸기·압축이 실패하거나 취소돼도 파일을 잃지 않는지 진짜 폴더로 본다: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ops = require('../lib/fsops');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-files-')));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
let seq = 0;
// 시험마다 새 폴더. files: { 'a/b.txt': '내용', 'x/': 빈 폴더, 'l': ['링크 대상', 종류] }
function make(files) {
  const dir = path.join(root, String(++seq));
  fs.mkdirSync(dir);
  for (const [k, v] of Object.entries(files)) {
    const p = path.join(dir, k);
    if (k.endsWith('/')) { fs.mkdirSync(p, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(p), { recursive: true });
    if (Array.isArray(v)) fs.symlinkSync(v[1] === 'junction' ? path.join(dir, v[0]) : v[0], p, v[1]); else fs.writeFileSync(p, v);
  }
  return dir;
}
// 폴더 안 전체를 { 경로: 내용 } 으로. 링크는 '→ 대상', 폴더는 '/'
function tree(dir, pre = '') {
  const out = {};
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name), k = pre + e.name.normalize('NFC');
    if (e.isSymbolicLink()) out[k] = '→ ' + fs.readlinkSync(p);
    else if (e.isDirectory()) Object.assign(out, { [k]: '/' }, tree(p, k + '/'));
    else out[k] = fs.readFileSync(p, 'utf8');
  }
  return out;
}
const yes = async () => 'overwrite', no = async () => assert.fail('묻지 않아야 함');
const send = (srcs, dest, move, ask = no, token) => ops.transfer(srcs, dest, move, ask, () => {}, token);
// fn 이 도는 동안만 fs.promises 의 함수 하나를 바꾼다. fake(원래 함수, ...인자)
async function patched(name, fake, fn) {
  const real = fs.promises[name];
  fs.promises[name] = (...a) => fake((...b) => real.call(fs.promises, ...b), ...a);
  try { return await fn(); } finally { fs.promises[name] = real; }
}
const fail = code => Object.assign(new Error(code), { code });
const links = (() => { try { fs.symlinkSync('x', path.join(root, 'can')); fs.rmSync(path.join(root, 'can')); return true; } catch { return false; } })();
const needLinks = { skip: !links && '이 계정은 링크를 만들 수 없음' };

for (const move of [false, true]) {
  const what = move ? '이동' : '복사';

  test(`${what}: 덮어쓰다 실패하면 양쪽이 그대로`, async () => {
    const d = make({ 'a/f.txt': '새것', 'b/f.txt': '옛것' }), before = tree(d);
    // 내용을 쓰다가 공간이 모자란 경우. 이동은 다른 드라이브로 옮기는 것처럼 만든다
    const noSpace = () => patched('cp', async (cp, src, dest) => { fs.writeFileSync(dest, '반쯤'); throw fail('ENOSPC'); }, () => assert.rejects(send([path.join(d, 'a/f.txt')], path.join(d, 'b'), move, yes), /ENOSPC/));
    await patched('rename', (f, a, b) => (path.dirname(a) !== path.dirname(b) ? Promise.reject(fail('EXDEV')) : f(a, b)), noSpace);
    assert.deepEqual(tree(d), before);
  });

  test(`${what}: 바꿔치기가 실패해도 양쪽이 그대로`, async () => {
    const d = make({ 'a/f.txt': '새것', 'b/f.txt': '옛것' }), before = tree(d), dest = path.join(d, 'b', 'f.txt');
    let n = 0;
    await patched('rename', (f, a, b) => (b === dest && !n++ ? Promise.reject(fail('EBUSY')) : f(a, b)),
      () => assert.rejects(send([path.join(d, 'a/f.txt')], path.join(d, 'b'), move, yes), /EBUSY/));
    assert.deepEqual(tree(d), before);
  });

  test(`${what}: 덮어쓰기·합치기·건너뛰기`, async () => {
    const d = make({ 'a/f.txt': '새것', 'a/p/1.txt': '새1', 'a/p/q/2.txt': '새2', 'a/s.txt': '새s', 'b/f.txt': '옛것', 'b/p/1.txt': '옛1', 'b/p/3.txt': '옛3', 'b/s.txt': '옛s' });
    await send(['f.txt', 'p', 's.txt'].map(n => path.join(d, 'a', n)), path.join(d, 'b'), move, async n => (n === 's.txt' ? 'skip' : 'overwrite'));
    assert.deepEqual(tree(path.join(d, 'b')), { 'f.txt': '새것', p: '/', 'p/1.txt': '새1', 'p/3.txt': '옛3', 'p/q': '/', 'p/q/2.txt': '새2', 's.txt': '옛s' });
    assert.deepEqual(Object.keys(tree(path.join(d, 'a'))), move ? ['s.txt'] : ['f.txt', 'p', 'p/1.txt', 'p/q', 'p/q/2.txt', 's.txt']);
  });

  test(`${what}: 폴더 하나를 처리하는 도중에 취소하면 멈추고 원본이 남음`, async () => {
    const d = make({ 'b/': '', ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`a/큰폴더/${i}.txt`, String(i)])) }), before = tree(d);
    let n = 0;
    const token = { get isCancellationRequested() { return ++n > 50; } };
    await patched('rename', (f, a, b) => (path.dirname(a) !== path.dirname(b) ? Promise.reject(fail('EXDEV')) : f(a, b)), () => send([path.join(d, 'a/큰폴더')], path.join(d, 'b'), move, no, token));
    assert.ok(n < 60, '취소한 뒤에도 계속함: ' + n);
    assert.deepEqual(tree(d), before);
  });

  test(`${what}: 합치는 폴더 안에서 파일과 폴더가 겹치면 지우지 않고 멈춤`, async () => {
    const d = make({ 'a/p/x': '파일', 'b/p/x/중요.txt': '내용' }), before = tree(d);
    await assert.rejects(send([path.join(d, 'a/p')], path.join(d, 'b'), move, yes), /합칠 수 없습니다/);
    assert.deepEqual(tree(d), before);
  });

  test(`${what}: 링크는 적힌 그대로 두고, 끊긴 링크도 다룸`, needLinks, async () => {
    const d = make({ 'a/p/f.txt': '내용', 'a/p/link': ['f.txt'], 'a/p/up': [path.join('..', 'g.txt')], 'a/끊김': ['없는것'], 'b/': '' });
    await send(['p', '끊김'].map(n => path.join(d, 'a', n)), path.join(d, 'b'), move);
    assert.deepEqual(tree(path.join(d, 'b')), { p: '/', 'p/f.txt': '내용', 'p/link': '→ f.txt', 'p/up': '→ ' + path.join('..', 'g.txt'), '끊김': '→ 없는것' });
  });
}

test('다른 경로로 연 같은 폴더에 복사·이동해도 원본이 남음', needLinks, async () => {
  const d = make({ 'a/f.txt': '내용', 'a/p/g.txt': '속', same: ['a', 'junction'] }), src = path.join(d, 'a', 'f.txt'), same = path.join(d, 'same');
  await send([src], same, true, yes);
  assert.equal(fs.readFileSync(src, 'utf8'), '내용');
  await send([src], same, false, yes);
  assert.equal(fs.readFileSync(src, 'utf8'), '내용');
  assert.equal(fs.readdirSync(path.join(d, 'a')).length, 3);          // 복사본이 생김
  await assert.rejects(send([path.join(d, 'a')], path.join(same, 'p'), false, yes), /자기 안쪽/);
});

test('대상을 가리키는 링크로 그 대상을 덮어쓰지 않음', needLinks, async () => {
  const d = make({ 'a/f.txt': '내용', 'b/f.txt': [path.join('..', 'a', 'f.txt')] }), before = tree(d);
  await assert.rejects(send([path.join(d, 'b/f.txt')], path.join(d, 'a'), false, yes), /가리키는 링크/);
  assert.deepEqual(tree(d), before);
});

test('여러 이름 바꾸기: 맞바꾸고, 도중에 실패하면 모두 원래 이름으로', async () => {
  const d = make({ a: 'A', b: 'B', c: 'C' }), p = n => path.join(d, n), swap = [{ from: p('a'), to: p('b') }, { from: p('b'), to: p('a') }];
  await ops.renameAll(swap);
  assert.deepEqual(tree(d), { a: 'B', b: 'A', c: 'C' });
  let n = 0;
  await patched('rename', (f, a, b) => (++n === 4 ? Promise.reject(fail('EBUSY')) : f(a, b)), () => assert.rejects(ops.renameAll(swap), /EBUSY/));
  await assert.rejects(ops.renameAll([...swap, { from: p('없음'), to: p('d') }]), /ENOENT/);
  await assert.rejects(ops.renameAll([{ from: p('a'), to: p('c') }]), /이미 있습니다/);
  assert.deepEqual(tree(d), { a: 'B', b: 'A', c: 'C' });
});

test('압축: 실패하면 있던 압축 파일이 그대로, 성공하면 바뀜', async () => {
  const d = make({ 'a.txt': '가', 'x.zip': '옛 압축' }), before = tree(d), zip = path.join(d, 'x.zip');
  await assert.rejects(ops.compress(d, ['a.txt', '없는 파일'], zip));
  await assert.rejects(ops.compress(d, ['x.zip'], zip), /이름이 같습니다/);
  assert.deepEqual(tree(d), before);
  await ops.compress(d, ['a.txt'], zip);
  await ops.extract(zip, path.join(d, 'out'), no);
  assert.deepEqual(tree(path.join(d, 'out')), { 'a.txt': '가' });
  assert.deepEqual(fs.readdirSync(d).sort(), ['a.txt', 'out', 'x.zip']);
});

test('압축 풀기: 같은 이름은 묻고, 압축 파일이 아니면 아무것도 바꾸지 않음', async () => {
  const d = make({ 'in/f.txt': '새것', 'in/p/1.txt': '새1', 'out/f.txt': '옛것', 'out/p/1.txt': '옛1', 'out/p/2.txt': '옛2' }), out = path.join(d, 'out'), zip = path.join(d, 'x.zip');
  await ops.compress(path.join(d, 'in'), ['f.txt', 'p'], zip);
  const before = tree(d), asked = [];
  await ops.extract(zip, out, async n => { asked.push(n); return 'skip'; });
  assert.deepEqual(asked.sort(), ['f.txt', 'p']);
  assert.deepEqual(tree(d), before);
  await ops.extract(zip, out, async () => 'cancel');
  assert.deepEqual(tree(d), before);
  fs.writeFileSync(path.join(d, 'not.zip'), '압축 파일이 아님');
  const now = tree(d);
  for (const to of [out, path.join(d, '새 폴더')]) await assert.rejects(ops.extract(path.join(d, 'not.zip'), to, yes));
  assert.deepEqual(tree(d), now);
  await ops.extract(zip, out, async n => (n === 'p' ? 'overwrite' : 'skip'));
  assert.deepEqual(tree(out), { 'f.txt': '옛것', p: '/', 'p/1.txt': '새1', 'p/2.txt': '옛2' });
});

test('압축 풀기: 깨진 파일은 있던 것을 그대로 두고 풀린 것만 따로 남김', async () => {
  const d = make({ 'in/f.txt': '새것', 'in/z.txt': '뒤쪽'.repeat(5000), 'out/f.txt': '옛것' }), zip = path.join(d, 'x.zip'), out = path.join(d, 'out');
  await ops.compress(path.join(d, 'in'), ['f.txt', 'z.txt'], zip);
  fs.truncateSync(zip, 150);
  await assert.rejects(ops.extract(zip, out, no), /'x\.zip - 일부만 풀림' 폴더에/);
  const t = tree(out);
  assert.equal(t['f.txt'], '옛것');
  assert.equal(t['x.zip - 일부만 풀림/f.txt'], '새것');
});

test('암호가 걸린 압축 파일은 기다리지 않고 알림', { timeout: 20000 }, async () => {
  // 'secret.txt' 를 암호 pw 로 묶은 zip
  const d = make({ 'out/': '' }), zip = path.join(d, 'e.zip');
  fs.writeFileSync(zip, Buffer.from('UEsDBAoACQAAAEyTml0AMB76EwAAAAcAAAAKABwAc2VjcmV0LnR4dFVUCQADQIgva0CIL2t1eAsAAQT1AQAABBQAAAAyXw4AULnoKbjdDoM+l6xtA1tPUEsHCAAwHvoTAAAABwAAAFBLAQIeAwoACQAAAEyTml0AMB76EwAAAAcAAAAKABgAAAAAAAEAAACkgQAAAABzZWNyZXQudHh0VVQFAANAiC9rdXgLAAEE9QEAAAQUAAAAUEsFBgAAAAABAAEAUAAAAGcAAAAAAA==', 'base64'));
  await assert.rejects(ops.extract(zip, path.join(d, 'out'), yes), /암호가 걸린/);
  assert.deepEqual(fs.readdirSync(path.join(d, 'out')), []);
});

test('파일 새로 쓰기: 실패하면 있던 파일이 그대로', async () => {
  const d = make({ f: '옛것' }), before = tree(d);
  await patched('writeFile', async (f, p, data, o) => { await f(p, '반쯤', o); throw fail('ENOSPC'); }, () => assert.rejects(ops.writeWhole(path.join(d, 'f'), '새것'), /ENOSPC/));
  assert.deepEqual(tree(d), before);
  await ops.writeWhole(path.join(d, 'f'), '새것');
  assert.deepEqual(tree(d), { f: '새것' });
});
