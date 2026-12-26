// ZIP 만들기와 풀기 (vscode API에 의존하지 않음)
// Windows의 tar.exe 는 이름을 시스템 코드 페이지로 받아 이모지 등이 든 파일을 다루지 못하고, Mac의 tar 는
// 한국어 Windows에서 만든 zip(CP949 이름)을 풀지 못한다. 그래서 zip 은 직접 읽고 쓴다
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');

const isWin = process.platform === 'win32';
const BIG = 0xffffffff;              // 이보다 크면 zip64 자리에 적는다
const S_IFMT = 0o170000, S_IFLNK = 0o120000, S_IFREG = 0o100000, S_IFDIR = 0o040000;

const TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
// zlib.crc32 는 VS Code 1.90(Node 20.9)에 없다
const crc32 = zlib.crc32 || ((buf, crc = 0) => {
  let c = ~crc;
  for (const b of buf) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
});
// 지나가는 내용의 CRC 와 길이를 잰다
class Meter extends Transform {
  constructor() { super(); this.crc = 0; this.size = 0; }
  _transform(buf, _, done) { this.crc = crc32(buf, this.crc); this.size += buf.length; done(null, buf); }
}

// ---------------------------------------------------------------- 만들기
function dosTime(ms) {
  const d = new Date(ms), y = Math.min(127, Math.max(0, d.getFullYear() - 1980));
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: (y << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
function extraField(id, body) {
  const head = Buffer.alloc(4);
  head.writeUInt16LE(id, 0);
  head.writeUInt16LE(body.length, 2);
  return Buffer.concat([head, body]);
}
function u64(...values) {
  const b = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => b.writeBigUInt64LE(BigInt(v), i * 8));
  return b;
}
// 수정한 시각을 초 단위 UTC 로 (표준 자리는 2초 단위의 현지 시각)
function timeExtra(ms) {
  const b = Buffer.alloc(5);
  b[0] = 1;
  b.writeInt32LE(Math.max(-0x80000000, Math.min(0x7fffffff, Math.floor(ms / 1000))), 1);
  return extraField(0x5455, b);
}

// 파일 앞머리(local)와 목차(central)의 공통 부분
function header(e, central) {
  const wide = central ? e.size >= BIG || e.packed >= BIG || e.offset >= BIG : e.wide;
  const extra = Buffer.concat([...(wide ? [extraField(1, central ? u64(e.size, e.packed, e.offset) : u64(e.size, e.packed))] : []), timeExtra(e.mtime)]);
  const b = Buffer.alloc(central ? 46 : 30), { time, date } = dosTime(e.mtime);
  let p = b.writeUInt32LE(central ? 0x02014b50 : 0x04034b50, 0);
  if (central) p = b.writeUInt16LE((3 << 8) | 45, p);         // 3: Unix 권한을 적는다
  p = b.writeUInt16LE(wide ? 45 : 20, p);
  p = b.writeUInt16LE(0x800, p);                             // 이름은 UTF-8
  p = b.writeUInt16LE(e.method, p);
  p = b.writeUInt16LE(time, p);
  p = b.writeUInt16LE(date, p);
  p = b.writeUInt32LE(e.crc, p);
  p = b.writeUInt32LE(wide ? BIG : e.packed, p);
  p = b.writeUInt32LE(wide ? BIG : e.size, p);
  p = b.writeUInt16LE(e.name.length, p);
  p = b.writeUInt16LE(extra.length, p);
  if (central) {
    p += 6;                                                  // 주석 길이, 디스크 번호, 내부 속성
    p = b.writeUInt32LE(((e.mode << 16) | (e.dir ? 0x10 : 0)) >>> 0, p);
    b.writeUInt32LE(wide ? BIG : e.offset, p);
  }
  return Buffer.concat([b, e.name, extra]);
}

// cwd 안의 names(파일·폴더)를 out 에 새로 쓴다. check() 는 취소됐으면 던진다
async function create(cwd, names, out, check = () => {}) {
  const fh = await fsp.open(out, 'wx'), entries = [];
  let pos = 0;
  const put = async (buf, at) => {
    await fh.write(buf, 0, buf.length, at ?? pos);
    if (at === undefined) pos += buf.length;
  };
  const add = async (full, rel) => {
    check();
    const st = await fsp.lstat(full), dir = st.isDirectory(), link = st.isSymbolicLink();
    if (!dir && !link && !st.isFile()) return;                // 소켓 같은 특수 파일
    const perm = isWin ? (dir ? 0o755 : 0o644) : st.mode & 0o777;
    const e = {
      // Mac 의 풀어쓴 한글(NFD)은 Windows에서 자모가 흩어져 보여 모아 쓴다
      name: Buffer.from(rel.normalize('NFC') + (dir ? '/' : '')), dir, mtime: st.mtimeMs, offset: pos,
      mode: (dir ? S_IFDIR : link ? S_IFLNK : S_IFREG) | perm, method: 0, crc: 0, size: 0, packed: 0, wide: st.size > 0xf0000000,
    };
    entries.push(e);
    if (link) {
      const target = Buffer.from((await fsp.readlink(full)).replace(isWin ? /\\/g : /$^/, '/'));
      Object.assign(e, { crc: crc32(target), size: target.length, packed: target.length });
      await put(Buffer.concat([header(e), target]));
      return;
    }
    if (dir || !st.size) await put(header(e));
    else {
      e.method = 8;
      await put(header(e));
      const meter = new Meter();
      // 쓰이는 중인 파일이 계속 늘어나도 처음 본 길이까지만 담는다
      await pipeline(fs.createReadStream(full, { end: st.size - 1, highWaterMark: 1 << 18 }), meter, zlib.createDeflateRaw(), async src => {
        for await (const buf of src) { check(); await put(buf); e.packed += buf.length; }
      });
      Object.assign(e, { crc: meter.crc, size: meter.size });
      await put(header(e), e.offset);
    }
    if (dir) for (const n of await fsp.readdir(full)) await add(path.join(full, n), rel + '/' + n);
  };
  try {
    for (const n of names) await add(path.join(cwd, n), n);
    const start = pos;
    for (let i = 0; i < entries.length; i += 1000) await put(Buffer.concat(entries.slice(i, i + 1000).map(e => header(e, true))));
    const size = pos - start, n = entries.length;
    if (n >= 0xffff || start >= BIG || size >= BIG) {
      const z = Buffer.alloc(24), at = pos;
      z.writeUInt32LE(0x06064b50, 0);
      z.writeBigUInt64LE(44n, 4);
      z.writeUInt16LE(45, 12);
      z.writeUInt16LE(45, 14);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0);
      loc.writeBigUInt64LE(BigInt(at), 8);
      loc.writeUInt32LE(1, 16);
      await put(Buffer.concat([z, u64(n, n, size, start), loc]));
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Math.min(n, 0xffff), 8);
    end.writeUInt16LE(Math.min(n, 0xffff), 10);
    end.writeUInt32LE(Math.min(size, BIG), 12);
    end.writeUInt32LE(Math.min(start, BIG), 16);
    await put(end);
  } finally { await fh.close(); }
}

// ---------------------------------------------------------------- 풀기
const broken = () => new Error('압축 파일이 손상되었거나 ZIP 형식이 아닙니다');
// 이 파일이 다루지 못하는 zip (나눠 담은 zip, 드문 압축 방식). 부르는 쪽이 tar 로 다시 시도한다
const unsupported = () => Object.assign(new Error('지원하지 않는 ZIP 형식입니다'), { code: 'ZIP_UNSUPPORTED' });

// 풀지 않기로 한 것 (암호, 위험한 이름). 부르는 쪽이 다시 시도하지 않는다
const refuse = msg => Object.assign(new Error(msg), { refused: true });

async function readAt(fh, pos, len) {
  const buf = Buffer.alloc(len);
  let n = 0;
  while (n < len) {
    const r = await fh.read(buf, n, len - n, pos + n);
    if (!r.bytesRead) throw broken();
    n += r.bytesRead;
  }
  return buf;
}

// 파일의 한 부분을 조각으로 나눠 읽는다. createReadStream 은 항목마다 fh 에 듣는 함수를 남긴다
async function* readPart(fh, pos, len, check) {
  for (const end = pos + len; pos < end; pos += 1 << 18) { check(); yield await readAt(fh, pos, Math.min(1 << 18, end - pos)); }
}

// 목차를 읽는다: [{ raw, utf8, flags, method, crc, packed, size, offset, unix, mode, mtime }]
async function readEntries(fh) {
  const { size: total } = await fh.stat();
  const tailLen = Math.min(total, 65557), tail = await readAt(fh, total - tailLen, tailLen);
  let at = -1;
  for (let i = tail.length - 22; i >= 0 && at < 0; i--) if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) <= tail.length) at = i;
  if (at < 0) throw broken();
  if (tail.readUInt16LE(at + 4)) throw unsupported();
  let count = tail.readUInt16LE(at + 10), cdSize = tail.readUInt32LE(at + 12), cdAt = tail.readUInt32LE(at + 16), endAt = total - tailLen + at;
  if (at >= 20 && tail.readUInt32LE(at - 20) === 0x07064b50) {
    const zAt = Number(tail.readBigUInt64LE(at - 12)), z = await readAt(fh, zAt, 56);
    if (z.readUInt32LE(0) !== 0x06064b50) throw broken();
    [count, cdSize, cdAt] = [32, 40, 48].map(o => Number(z.readBigUInt64LE(o)));
    endAt = zAt;
  }
  const shift = endAt - cdSize - cdAt;           // 앞에 실행 파일이 붙은 zip 은 위치가 그만큼 밀려 있다
  if (shift < 0) throw broken();
  const cd = await readAt(fh, cdAt + shift, cdSize), list = [];
  for (let p = 0, i = 0; i < count; i++) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw broken();
    const nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), attr = cd.readUInt32LE(p + 38), host = cd.readUInt16LE(p + 4) >> 8;
    const date = cd.readUInt16LE(p + 14), time = cd.readUInt16LE(p + 12);
    const e = {
      raw: cd.subarray(p + 46, p + 46 + nameLen), flags: cd.readUInt16LE(p + 8), method: cd.readUInt16LE(p + 10), crc: cd.readUInt32LE(p + 16),
      packed: cd.readUInt32LE(p + 20), size: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42), dos: host === 0,
      mode: host === 3 || host === 19 ? attr >>> 16 : 0, dir: !!(attr & 0x10),
      mtime: new Date((date >> 9) + 1980, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2),
    };
    const extra = cd.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
    for (let q = 0; q + 4 <= extra.length;) {
      const id = extra.readUInt16LE(q), len = extra.readUInt16LE(q + 2), body = extra.subarray(q + 4, q + 4 + len);
      if (id === 1) {
        let o = 0;
        for (const k of ['size', 'packed', 'offset']) if (e[k] === BIG && o + 8 <= body.length) { e[k] = Number(body.readBigUInt64LE(o)); o += 8; }
      } else if (id === 0x5455 && body.length >= 5 && body[0] & 1) e.mtime = new Date(body.readInt32LE(1) * 1000);
      else if (id === 0x7075 && body.length > 5 && body.readUInt32LE(1) === crc32(e.raw)) e.name = body.toString('utf8', 5);
      q += 4 + len;
    }
    e.offset += shift;
    list.push(e);
    p += 46 + nameLen + extraLen + cd.readUInt16LE(p + 32);
  }
  return list;
}

// 이름이 UTF-8 이라는 표시가 없는 zip: 모두 UTF-8 로 읽히면 UTF-8(Mac 의 zip), 아니면 CP949(한국어 Windows)
function decodeNames(list) {
  const old = list.filter(e => e.name === undefined && !(e.flags & 0x800));
  let dec = new TextDecoder('utf-8', { fatal: true });
  try { old.forEach(e => dec.decode(e.raw)); } catch { dec = new TextDecoder('euc-kr'); }
  for (const e of list) {
    e.name ??= e.flags & 0x800 ? e.raw.toString('utf8') : dec.decode(e.raw);
    if (e.dos || isWin) e.name = e.name.replace(/\\/g, '/');
    if (e.name.endsWith('/')) e.dir = true;
  }
}

// 풀 자리. 절대 경로의 앞머리는 떼고, 상위 폴더로 나가는 이름은 거부한다
function targetOf(dest, name) {
  const segs = name.replace(/^[A-Za-z]:(?=\/)/, '').split('/').filter(s => s && s !== '.');
  if (segs.includes('..') || name.includes('\0')) throw refuse(`대상 폴더 밖에 풀리는 이름이 들어 있어 풀지 않았습니다: ${name}`);
  // Windows에서 쓸 수 없는 글자와 맨 끝의 점·빈칸은 _ 로 바꾼다
  return path.join(dest, ...(isWin ? segs.map(s => s.replace(/[<>:"|?*\x00-\x1f]|[. ]$/g, '_')) : segs));
}

// archive 를 빈 폴더 dest 에 푼다
async function extract(archive, dest, check = () => {}) {
  const fh = await fsp.open(archive, 'r');
  try {
    const list = await readEntries(fh);
    if (list.some(e => e.flags & 1)) throw refuse('암호가 걸린 압축 파일은 풀 수 없습니다. 압축 프로그램으로 풀어 주세요');
    if (list.some(e => !e.dir && e.method !== 0 && e.method !== 8)) throw unsupported();
    decodeNames(list);
    const links = [];
    for (const e of list) {
      check();
      const to = targetOf(dest, e.name);
      if (e.dir) { await fsp.mkdir(to, { recursive: true }); continue; }
      await fsp.mkdir(path.dirname(to), { recursive: true });
      const local = await readAt(fh, e.offset, 30);
      if (local.readUInt32LE(0) !== 0x04034b50) throw broken();
      const start = e.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      const meter = new Meter(), link = (e.mode & S_IFMT) === S_IFLNK, chunks = [];
      const out = link ? async src => { for await (const b of src) chunks.push(b); } : fs.createWriteStream(to);
      if (e.packed) {
        await pipeline([readPart(fh, start, e.packed, check), ...(e.method ? [zlib.createInflateRaw()] : []), meter, out])
          .catch(err => { throw /^Z_/.test(err.code) ? broken() : err; });
      } else if (!link) { out.destroy(); await fsp.writeFile(to, ''); }
      if (meter.size !== e.size || meter.crc !== e.crc) throw broken();
      if (link) { links.push([Buffer.concat(chunks).toString('utf8'), to]); continue; }
      if (!isWin && e.mode & 0o777) await fsp.chmod(to, (e.mode & 0o777) | 0o600);
      if (!isNaN(e.mtime)) await fsp.utimes(to, e.mtime, e.mtime);
    }
    // 링크를 맨 나중에 만들어, 링크를 거쳐 다른 곳에 파일이 쓰이지 않게 한다
    for (const [target, to] of links) {
      await fsp.rm(to, { force: true, recursive: true });
      await fsp.symlink(target, to).catch(() => fsp.writeFile(to, target));     // Windows는 권한이 없으면 링크를 만들지 못한다
    }
  } finally { await fh.close(); }
}

module.exports = { create, extract };
