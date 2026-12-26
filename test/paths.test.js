// 이름 검사·친 경로·오류 문장·끊긴 드라이브·한글 이름의 꼴·글 미리보기를 본다: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ops = require('../lib/fsops');
const { isWin, isMac } = ops;

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-paths-')));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (name, data) => { const p = path.join(root, name); fs.writeFileSync(p, data); return p; };
const NFD = '한글 폴더'.normalize('NFD');

test('새 이름 검사', () => {
  for (const n of ['a.txt', '한글 이름', '.숨김', 'console.txt', 'com10', '😀']) assert.equal(ops.nameError(n), null, n);
  for (const n of ['', '  ', '.', '..', 'a/b', 'a\\b', 'a\nb', 'a\0b']) assert.ok(ops.nameError(n), JSON.stringify(n));
  for (const n of ['a:b.txt', 'CON', 'con.txt', 'lpt1', '끝점.', '끝빈칸 ', 'a?', '"']) assert.equal(!!ops.nameError(n), isWin, n);
});

test('친 경로: 따옴표·빈칸·상대 경로·드라이브 이름', () => {
  const base = isWin ? 'C:\\base' : '/base', abs = isWin ? 'D:\\a b' : '/a b';
  for (const t of [abs, `  ${abs} `, `"${abs}"`, `'${abs}'`]) assert.equal(ops.resolveTyped(t, base), abs);
  assert.equal(ops.resolveTyped('sub', base), path.join(base, 'sub'));
  assert.equal(ops.resolveTyped('..', path.join(base, 'x')), base);
  assert.equal(ops.resolveTyped('  ', base), null);
  assert.equal(ops.resolveTyped('""', base), null);
  if (isWin) { assert.equal(ops.resolveTyped('d:', base), 'd:\\'); assert.equal(ops.resolveTyped('C:/x', base), 'C:\\x'); }
});

test('운영체제 오류는 한국어로, 모르는 오류는 원래 글자로', () => {
  assert.equal(ops.errorText(Object.assign(new Error('ENOSPC: no space'), { code: 'ENOSPC' })), '남은 공간이 모자랍니다 (ENOSPC)');
  assert.equal(ops.errorText(new Error('다른 까닭')), '다른 까닭');
});

test('답이 없는 드라이브: 오래 기다리지 않고, 그 드라이브에는 한 번만 묻는다', async () => {
  const real = fs.promises.access;
  let asked = 0;
  fs.promises.access = () => { asked++; return new Promise(() => {}); };
  try {
    const t0 = Date.now(), all = Array.from({ length: 20 }, (_, i) => path.join(root, String(i)));
    assert.deepEqual(await ops.existing(all, true), all);
    assert.deepEqual(await ops.existing(all, false), []);
    assert.ok(Date.now() - t0 < 5000);
    assert.equal(asked, 1);
  } finally { fs.promises.access = real; }
});

test('풀어쓴 한글 이름: Mac 에서 같은 파일로 보고, 찾기·MCD 는 어디서나 찾음', async () => {
  assert.equal(ops.samePath(path.join(root, NFD), path.join(root, NFD.normalize('NFC'))), isMac);
  assert.ok(ops.isInside(path.join(root, NFD, 'x'), path.join(root, NFD)));
  fs.mkdirSync(path.join(root, NFD));
  const token = { isCancellationRequested: false }, found = [];
  await ops.findFiles(root, '한글', token, f => found.push(f.name));
  await ops.findFiles(root, '한*더', token, f => found.push(f.name));
  assert.equal(found.length, 2);
  const index = new ops.DirIndex();
  await ops.scanDirs([root], token, index);
  assert.equal(index.search('한글', 10).total, 1);
});

test('글 미리보기: 잘린 자리가 한글 한가운데여도, EUC-KR 이어도 읽음. 글이 아니면 null', async () => {
  for (let pad = 0; pad < 3; pad++) {
    const t = await ops.readText(put('u', 'a'.repeat(pad) + '가'.repeat(30000)), 65536);
    assert.match(t, /^a*가+$/);
  }
  assert.equal(await ops.readText(put('e', Buffer.from('c7d1b1db', 'hex')), 65536), '한글');
  assert.equal(await ops.readText(put('b', Buffer.from([1, 0, 2])), 65536), null);
  assert.equal(await ops.readText(put('z', ''), 65536), '');
});

test('없는 파일의 속성을 읽으면 오류', async () => {
  await assert.rejects(ops.getAttrs(path.join(root, '없음')), { code: 'ENOENT' });
});

test('폴더 크기: 취소하면 다 세지 못했다고 알림', async () => {
  put('크기', '12345');
  const r = await ops.folderSize(root, { isCancellationRequested: false });
  assert.ok(!r.partial && r.size >= 5);
  assert.ok((await ops.folderSize(root, { isCancellationRequested: true })).partial);
});
