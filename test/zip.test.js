// 직접 읽고 쓰는 zip(lib/zip.js)과 그 밖의 압축 파일이 이름·내용을 잃지 않는지 진짜 폴더로 본다: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const ops = require('../lib/fsops');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-zip-')));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
let seq = 0;
const dir = () => { const d = path.join(root, String(++seq)); fs.mkdirSync(d); return d; };
const no = async () => assert.fail('묻지 않아야 함');
const names = d => fs.readdirSync(d, { recursive: true }).map(n => n.normalize('NFC').replaceAll('\\', '/')).sort();
const text = (...p) => fs.readFileSync(path.join(...p), 'utf8');

// 압축하지 않은 zip 을 손으로 만든다: [{ raw: 이름 바이트, data, method, flags, badCrc }]
function rawZip(items) {
  const locals = [], central = [];
  let at = 0;
  for (const { raw, data = '', method = 0, flags = 0, badCrc } of items) {
    const body = Buffer.from(data), l = Buffer.alloc(30), c = Buffer.alloc(46), crc = (zlib.crc32(body) ^ (badCrc ? 1 : 0)) >>> 0;
    l.writeUInt32LE(0x04034b50, 0); c.writeUInt32LE(0x02014b50, 0);
    for (const [b, o] of [[l, 0], [c, 2]]) {
      b.writeUInt16LE(20, 4 + o); b.writeUInt16LE(flags, 6 + o); b.writeUInt16LE(method, 8 + o); b.writeUInt16LE(0x5821, 12 + o);
      b.writeUInt32LE(crc, 14 + o); b.writeUInt32LE(body.length, 18 + o); b.writeUInt32LE(body.length, 22 + o); b.writeUInt16LE(raw.length, 26 + o);
    }
    c.writeUInt32LE(at, 42);
    locals.push(l, raw, body); central.push(c, raw);
    at += 30 + raw.length + body.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(items.length, 8); end.writeUInt16LE(items.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, cd, end]);
}
const unzip = async buf => { const d = dir(), out = path.join(d, 'out'); fs.writeFileSync(path.join(d, 'a.zip'), buf); await ops.extract(path.join(d, 'a.zip'), out, no); return out; };

test('zip 왕복: 이모지·간체·풀어쓴 한글·빈 파일·빈 폴더·큰 파일이 그대로', async () => {
  const d = dir(), out = path.join(d, 'out'), big = Buffer.alloc(3 << 20, 'abc가');
  const src = { '웃음 😀.txt': '1', '简体ï.txt': '2', ['풀어쓴.txt'.normalize('NFD')]: '3', '빈 파일': '', '-x @y': '4' };
  for (const [k, v] of Object.entries(src)) fs.writeFileSync(path.join(d, k), v);
  fs.mkdirSync(path.join(d, '폴더/빈 폴더'), { recursive: true });
  fs.writeFileSync(path.join(d, '폴더/big'), big);
  const when = new Date('2020-01-02T03:04:05Z');
  fs.utimesSync(path.join(d, '웃음 😀.txt'), when, when);
  if (!ops.isWin) fs.chmodSync(path.join(d, '-x @y'), 0o755);
  const all = fs.readdirSync(d), before = names(d);
  await ops.compress(d, all, path.join(d, 'a.zip'));
  await ops.extract(path.join(d, 'a.zip'), out, no);
  assert.deepEqual(names(out), before);
  for (const [k, v] of Object.entries(src)) assert.equal(text(out, k.normalize('NFC')), v);
  assert.ok(fs.readFileSync(path.join(out, '폴더/big')).equals(big));
  assert.equal(+fs.statSync(path.join(out, '웃음 😀.txt')).mtime, +when);
  if (!ops.isWin) assert.equal(fs.statSync(path.join(out, '-x @y')).mode & 0o777, 0o755);
});

test('표시한 항목이 아주 많고 이름이 길어도 압축됨', async () => {
  const d = dir(), many = Array.from({ length: 600 }, (_, i) => String(i).padStart(4, '0') + 'ㄱ'.repeat(70));
  for (const n of many) fs.writeFileSync(path.join(d, n), n);
  await ops.compress(d, many, path.join(d, 'a.zip'));
  await ops.extract(path.join(d, 'a.zip'), path.join(d, 'out'), no);
  assert.equal(fs.readdirSync(path.join(d, 'out')).length, 600);
});

test('한국어 Windows가 만든 zip(CP949 이름)', async () => {
  const out = await unzip(rawZip([{ raw: Buffer.from('c7d1b1db2e747874', 'hex'), data: '내용' }]));
  assert.deepEqual(names(out), ['한글.txt']);
  assert.equal(text(out, '한글.txt'), '내용');
});

test('UTF-8 표시가 없는 UTF-8 이름(Mac이 만든 zip)', async () => {
  assert.deepEqual(names(await unzip(rawZip([{ raw: Buffer.from('한글.txt'), data: 'x' }]))), ['한글.txt']);
});

test('대상 폴더 밖으로 나가는 이름이 든 zip 은 풀지 않음', async () => {
  const d = path.join(root, String(seq + 1));
  await assert.rejects(unzip(rawZip([{ raw: Buffer.from('../../밖.txt'), data: 'x' }])), /폴더 밖에/);
  assert.deepEqual(names(d), ['a.zip']);
  assert.ok(!fs.existsSync(path.join(root, '밖.txt')));
});

test('내용이 깨진 zip 은 알리고, zip 이 아닌 파일도 알림', async () => {
  await assert.rejects(unzip(rawZip([{ raw: Buffer.from('a'), data: '1' }, { raw: Buffer.from('b'), data: '2', badCrc: true }])), /다 풀지 못했습니다.*손상/s);
  await assert.rejects(unzip(Buffer.from('zip 이 아님')), /지원하지 않는 형식/);
});

test('압축·풀기를 도중에 취소하면 만들던 것이 남지 않음', async () => {
  const d = dir(), after = n => ({ get isCancellationRequested() { return --n < 0; } });
  fs.mkdirSync(path.join(d, 'src'));
  for (let i = 0; i < 50; i++) fs.writeFileSync(path.join(d, 'src', String(i)), 'x'.repeat(1000));
  await assert.rejects(ops.compress(d, ['src'], path.join(d, 'a.zip'), after(20)), e => e.cancelled);
  assert.deepEqual(fs.readdirSync(d), ['src']);
  await ops.compress(d, ['src'], path.join(d, 'a.zip'));
  await assert.rejects(ops.extract(path.join(d, 'a.zip'), path.join(d, 'out'), no, after(20)), e => e.cancelled);
  assert.deepEqual(fs.readdirSync(d).sort(), ['a.zip', 'src']);
});

test('tar 로 묶지 않은 .gz 하나짜리', async () => {
  const d = dir();
  fs.writeFileSync(path.join(d, '글.txt.gz'), zlib.gzipSync('내용'));
  await ops.extract(path.join(d, '글.txt.gz'), path.join(d, 'out'), no);
  assert.equal(text(d, 'out', '글.txt'), '내용');
});

test('tar.gz 왕복, 확장자가 없는 이름에는 .zip 을 붙임', async () => {
  const d = dir();
  fs.writeFileSync(path.join(d, 'a'), '1');
  await ops.compress(d, ['a'], path.join(d, 'a.tar.gz'));
  await ops.extract(path.join(d, 'a.tar.gz'), path.join(d, 'out'), no);
  assert.equal(text(d, 'out', 'a'), '1');
  assert.deepEqual(['a', 'a.b', 'a.ZIP', 'a.tar.gz', 'a.7z', 'a.rar'].map(ops.archiveName), ['a.zip', 'a.b.zip', 'a.ZIP', 'a.tar.gz', 'a.7z', 'a.rar.zip']);
});
