// 파일 시스템 작업 (vscode API에 의존하지 않는 부분)
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');
const { execFile, spawn } = require('child_process');
const zip = require('./zip');

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, maxBuffer: 64 << 20, ...opts }, (err, out, errOut) =>
      err ? reject(new Error(String(errOut || err.message).trim())) : resolve(String(out))));
}

const system32 = exe => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', exe);
// Windows의 기본 tar.exe(bsdtar)는 zip을 만들고 풀 수 있다. Git의 GNU tar가 PATH에 먼저 있어도 이것을 쓴다
const TAR = isWin ? system32('tar.exe') : 'tar';
// 'cmd'로만 부르면 Windows가 작업 폴더에 있는 cmd.exe를 먼저 실행한다
const CMD = isWin ? system32('cmd.exe') : 'cmd';
// 경로는 명령에 넣지 말고 환경 변수로 넘겨 "%이름%"으로 쓴다. 이름에 든 &, ^, %가 명령으로 해석되지 않는다
// windowsVerbatimArguments 와 함께 쓴다. /v:off 는 이름에 든 ! 를 그대로 둔다
const cmdArgs = line => ['/d', '/v:off', '/u', '/s', '/c', `"${line}"`];
const ARCHIVE_EXT = ['.zip', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar'];
const isArchive = name => ARCHIVE_EXT.includes(path.extname(name).toLowerCase());

// 한글 이름은 모아 쓴 꼴(NFC)과 풀어쓴 꼴(NFD)이 섞여 있다. 찾을 때는 늘 모아 쓴 꼴로 맞춘다
const nfc = s => (/[^\x00-\xff]/.test(s) || /[\xc0-\xff]/.test(s) ? s.normalize('NFC') : s);
const fold = s => nfc(s).toLowerCase();
// 같은 파일로 볼 이름의 꼴. Mac 은 대소문자와 한글의 꼴을, Windows는 대소문자만 가리지 않는다
const key = p => (isMac ? fold(p) : isWin ? p.toLowerCase() : p);
const norm = p => key(path.resolve(p));
const samePath = (a, b) => norm(a) === norm(b);
function isInside(child, parent) {
  const rel = path.relative(norm(parent), norm(child));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

// 취소했을 때 던지는 값과, 긴 작업 사이사이에 부르는 검사
const CANCEL = Object.assign(new Error('취소했습니다'), { cancelled: true });
const checker = token => () => { if (token?.isCancellationRequested) throw CANCEL; };

// 새로 붙일 이름을 쓸 수 없으면 그 까닭, 쓸 수 있으면 null
// Windows는 'a:b' 를 a 라는 파일의 숨은 부분으로, CON 같은 이름을 장치로 다루고, 맨 끝의 점·빈칸이 있으면 탐색기에서 지울 수 없다
function nameError(name) {
  if (!name.trim()) return '이름을 입력하세요';
  if (name === '.' || name === '..') return '쓸 수 없는 이름입니다';
  if (/[\\/]/.test(name)) return '이름에 \\ / 를 쓸 수 없습니다';
  if (/[\x00-\x1f]/.test(name)) return '이름에 줄 바꿈 같은 제어 문자를 쓸 수 없습니다';
  if (!isWin) return null;
  if (/[:*?"<>|]/.test(name)) return '이름에 : * ? " < > | 를 쓸 수 없습니다';
  if (/[. ]$/.test(name)) return '이름을 점이나 빈칸으로 끝낼 수 없습니다';
  if (/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]) *(\.|$)/i.test(name)) return 'Windows가 장치 이름으로 쓰는 이름입니다';
  return null;
}

// 사용자가 친 경로 → 전체 경로. 따옴표로 감싼 경로(경로 복사로 얻은 꼴)와 'C:', base 를 기준으로 한 경로를 받는다
function resolveTyped(text, base) {
  let s = text.trim();
  if (/^(["']).*\1$/.test(s) && s.length > 1) s = s.slice(1, -1).trim();
  if (!s) return null;
  if (isWin) s = s.replace(/^([A-Za-z]:)(?![\\/])/, '$1\\');      // 'C:' 는 그 드라이브에서 마지막으로 쓴 폴더라는 뜻이 된다
  return path.resolve(base, s);
}

// 운영체제 오류를 사람이 읽을 말로. 맨 뒤에 원래 코드를 붙인다
const REASON = {
  ENOENT: '파일이나 폴더가 없습니다', EACCES: '권한이 없습니다', EPERM: '권한이 없거나 다른 프로그램이 쓰고 있습니다', EBUSY: '다른 프로그램이 쓰고 있습니다',
  EEXIST: '같은 이름이 이미 있습니다', ENOTEMPTY: '폴더가 비어 있지 않습니다', ENOSPC: '남은 공간이 모자랍니다', EDQUOT: '남은 공간이 모자랍니다', EROFS: '읽기 전용이라 바꿀 수 없습니다',
  ENOTDIR: '폴더가 아닙니다', EISDIR: '폴더입니다', ENAMETOOLONG: '이름이나 경로가 너무 깁니다', EFBIG: '이 드라이브에 담기에는 파일이 너무 큽니다', EINVAL: '이 드라이브에서 쓸 수 없는 이름이거나 지원하지 않는 작업입니다',
  EIO: '장치를 읽거나 쓰지 못했습니다', ELOOP: '링크가 서로를 가리킵니다', EMFILE: '열려 있는 파일이 너무 많습니다', ETIMEDOUT: '응답이 없습니다', EHOSTDOWN: '서버에 연결할 수 없습니다', ENOTCONN: '연결이 끊겼습니다', ENXIO: '장치가 없습니다',
};
function errorText(e) {
  const text = REASON[e?.code];
  return text ? `${text}${e.path ? `: ${e.path}` : ''} (${e.code})` : String(e?.message || e);
}

// VS Code는 설정 security.allowedUNCHosts 에 없는 네트워크 서버(\\서버\공유)를 막는다(ERR_UNC_HOST_NOT_ALLOWED)
// 막힌 서버의 이름을, 다른 오류면 null 을 돌려준다. vscode.workspace.fs 의 오류에는 code 가 남지 않아 문장으로 가린다
const blockedHost = e => /UNC host '([^']+)' access is not allowed/.exec(e?.message || e)?.[1] || null;

// 끊긴 네트워크 드라이브는 답이 수십 초 뒤에 온다. ms 안에 답이 없으면 late 로 본다
const within = (job, ms, late) => { let t; return Promise.race([job, new Promise(r => { t = setTimeout(r, ms, late); })]).finally(() => clearTimeout(t)); };
const rootOf = p => (isWin ? path.parse(p).root : /^\/Volumes\/[^/]+/.exec(p)?.[0] || '/');
const probing = new Map();
const WAIT = 1500;
// 경로가 있는지. 드라이브의 답이 늦으면 slow 를 돌려준다
// Node 는 파일 작업을 네 개까지만 함께 돌려, 끊긴 드라이브를 여러 번 물으면 다른 폴더까지 멈춘다. 그래서 드라이브마다 하나만 묻는다
async function exists(p, slow = true) {
  const root = rootOf(p);
  if (!probing.has(root)) probing.set(root, fsp.access(root).catch(() => {}).finally(() => probing.delete(root)));
  if (!await within(probing.get(root).then(() => true), WAIT, false)) return slow;
  // 막힌 서버는 열어 볼 때 안내가 나오도록 있는 것으로 본다
  return within(fsp.access(p).then(() => true, e => !!blockedHost(e)), WAIT, slow);
}
const existing = async (paths, slow) => { const ok = await Promise.all(paths.map(p => exists(p, slow))); return paths.filter((_, i) => ok[i]); };

// 드라이브 용량. 답이 늦으면 null
const diskOf = dir => within(fsp.statfs(dir).then(s => ({ free: s.bavail * s.bsize, total: s.blocks * s.bsize }), () => null), WAIT, null);

// 폴더 안 항목들. Windows는 OneDrive 폴더처럼 링크가 아닌 것도 링크라고 답하므로 다시 가린다
async function readEntries(dir) {
  const ents = await fsp.readdir(dir, { withFileTypes: true });
  if (!isWin) return ents;
  return Promise.all(ents.map(e => (e.isSymbolicLink() ? fsp.lstat(path.join(dir, e.name)).then(st => Object.assign(st, { name: e.name }), () => e) : e)));
}

async function list(dir) {
  const names = await fsp.readdir(dir);
  const { hidden, system } = await attrSets(dir, names);
  const entries = await Promise.all(names.map(async name => {
    const flags = { hidden: hidden.has(name), system: system.has(name) };
    try {
      const st = await fsp.stat(path.join(dir, name));
      // ro: 읽기 전용 파일 (Windows 읽기 전용 속성도 쓰기 권한 없음으로 나타남)
      return { name, isDir: st.isDirectory(), size: st.size, mtime: st.mtimeMs, ctime: st.birthtimeMs, ro: st.isFile() && !(st.mode & 0o200), ...flags };
    } catch {
      return { name, isDir: false, size: 0, mtime: 0, ...flags };   // 사용 중인 시스템 파일 등
    }
  }));
  const parent = path.dirname(dir);
  return { path: dir, parent: parent !== dir ? parent : null, entries };
}

// 폴더 안에서 숨김(h)·시스템(s) 속성이 있는 이름들
function dirAttr(dir, flag) {
  // cmd /u 는 내부 명령 출력을 UTF-16으로 내보내 한글 이름이 깨지지 않는다
  return new Promise(res => execFile(CMD, cmdArgs(`dir /a:${flag} /b "%VSMDIR_DIR%"`),
    { windowsHide: true, windowsVerbatimArguments: true, encoding: 'utf16le', maxBuffer: 64 << 20, env: { ...process.env, VSMDIR_DIR: path.resolve(dir) } }, (e, out) => res(new Set(e ? [] : String(out).split(/\r?\n/).filter(Boolean)))));
}
// Windows가 아니면 '.'으로 시작하는 이름을 숨김으로 본다 (시스템 속성은 없음)
async function attrSets(dir, names) {
  if (!isWin) return { hidden: new Set(names.filter(n => n.startsWith('.'))), system: new Set() };
  const [hidden, system] = await Promise.all([dirAttr(dir, 'h'), dirAttr(dir, 's')]);
  return { hidden, system };
}

// 폴더 트리·경로 드롭다운에 쓸 하위 폴더. 연결(심볼릭 링크·정션)은 탐색기·Finder처럼 뺀다
async function subdirs(dir) {
  const names = (await readEntries(dir)).filter(e => e.isDirectory()).map(e => e.name);
  const { hidden, system } = await attrSets(dir, names);
  return names.sort((a, b) => a.localeCompare(b, 'ko', { sensitivity: 'base', numeric: true }))
    .map(name => ({ name, hidden: hidden.has(name), system: system.has(name) }));
}

// 사이드바 트리에 쓸 하위 항목: 폴더 먼저, 그다음 파일. 연결은 subdirs 처럼 뺀다
async function children(dir) {
  const ents = (await readEntries(dir)).filter(e => e.isDirectory() || e.isFile());
  const { hidden, system } = await attrSets(dir, ents.map(e => e.name));
  return ents.map(e => ({ name: e.name, isDir: e.isDirectory(), hidden: hidden.has(e.name), system: system.has(e.name) }))
    .sort((a, b) => b.isDir - a.isDir || a.name.localeCompare(b.name, 'ko', { sensitivity: 'base', numeric: true }));
}

// 답이 늦는 드라이브(끊긴 네트워크 드라이브)도 목록에는 넣는다
async function drives() {
  if (isWin) return existing(Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i) + ':\\'));
  const vols = isMac ? await fsp.readdir('/Volumes').catch(() => []) : [];
  return ['/', os.homedir(), ...vols.map(v => '/Volumes/' + v)];
}

// 있는 이름이면 뒤에 번호를 붙인다
function uniqueName(dir, name) {
  for (let n = 1; ; n++) {
    const cand = n === 1 ? name : `${name} (${n})`;
    if (!fs.existsSync(path.join(dir, cand))) return cand;
  }
}

// 같은 폴더에 복사할 때 붙일 이름 (Windows: "이름 - 복사본", Mac: "이름 복사본")
function uniqueCopyName(dir, name, isFolder) {
  const ext = isFolder ? '' : path.extname(name), base = name.slice(0, name.length - ext.length);
  for (let n = 1; ; n++) {
    const tag = isWin ? (n === 1 ? ' - 복사본' : ` - 복사본 (${n})`) : (n === 1 ? ' 복사본' : ` 복사본 ${n}`);
    const cand = base + tag + ext;
    if (!fs.existsSync(path.join(dir, cand))) return cand;
  }
}

const lstatOrNull = p => fsp.lstat(p).catch(e => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; });
const isDir = p => fsp.stat(p).then(st => st.isDirectory(), () => false);
// 같은 폴더(드라이브) 안에서 바꿔치기할 때 쓰는 임시 이름
const tempIn = (dir, name = '') => path.join(dir, `.vsmdir-${crypto.randomBytes(4).toString('hex')}${name && '-' + name}`);
const remove = p => fsp.rm(p, { recursive: true, force: true });

// 다 만든 made 를 dest 자리에 놓고, 있던 것을 치워 둔 자리를 돌려준다. 실패하면 있던 것을 되돌린다
async function swapIn(made, dest) {
  const aside = tempIn(path.dirname(dest));
  await fsp.rename(dest, aside);
  try { await fsp.rename(made, dest); } catch (e) { await fsp.rename(aside, dest); throw e; }
  return aside;
}

// 드라이브가 달라 이름만 바꿔 옮길 수 없으면 false. Windows는 폴더를 누가 열어 두었을 때도 EPERM 이 난다
const tryRename = (src, dest) => fsp.rename(src, dest).then(() => true, e => { if (e.code === 'EXDEV' || e.code === 'EPERM') return false; throw e; });

// src 를 dest 에 복사하거나 옮긴다. 폴더끼리는 합치고, 그 밖에는 다 만든 뒤 바꿔치기한다
// check()는 취소됐으면 던진다. 실패하거나 취소돼도 원본과 dest 에 있던 것은 그대로 남는다
async function place(src, dest, move, check) {
  check();
  const old = await lstatOrNull(dest);
  if (old && (await fsp.lstat(src)).isDirectory() && await isDir(dest)) {
    for (const name of await fsp.readdir(src)) {
      const from = path.join(src, name), to = path.join(dest, name);
      // 합치는 폴더 안에서 파일과 폴더가 겹치면 어느 한쪽을 지워야 하므로 멈춘다
      if (await lstatOrNull(to) && (await fsp.lstat(from)).isDirectory() !== await isDir(to)) throw new Error(`이름이 같은 파일과 폴더가 있어 합칠 수 없습니다: ${to}`);
      await place(from, to, move, check);
    }
    if (move) await fsp.rmdir(src);
    return;
  }
  const made = old ? tempIn(path.dirname(dest)) : dest;
  const renamed = move && await tryRename(src, made);
  let aside;
  try {
    // verbatimSymlinks: 상대 링크를 원본을 가리키는 절대 경로로 바꾸지 않는다
    if (!renamed) await fsp.cp(src, made, { recursive: true, force: false, errorOnExist: true, preserveTimestamps: true, verbatimSymlinks: true, filter: () => { check(); return true; } });
    check();
    if (old) aside = await swapIn(made, dest);
  } catch (e) {
    if (renamed) await fsp.rename(made, src);
    else await remove(made);
    throw e;
  }
  if (aside) await remove(aside);
  if (move && !renamed) await remove(src);
}

// 복사·이동. ask(name)은 'overwrite'|'skip'|'overwriteAll'|'skipAll'|'cancel' 을 돌려준다
// log 를 주면 옮긴 항목마다 { src, dest, merged, replaced } 를 넣는다 (실행 취소용)
async function transfer(srcs, destDir, move, ask, report, token, log) {
  const check = checker(token);
  const real = p => fsp.realpath(p).catch(() => p);
  const realDest = await real(destDir);
  let policy = null, done = 0;
  for (const src of srcs) {
    if (token?.isCancellationRequested) break;
    const name = path.basename(src);
    report(name, done, srcs.length);
    const st = await fsp.lstat(src), srcIsDir = st.isDirectory();
    let dest = path.join(destDir, name);
    // 링크 등으로 다르게 적힌 경로라도 실제로 같은 폴더인지 본다
    if (samePath(await real(path.dirname(src)), realDest)) {
      if (move) { done++; continue; }
      dest = path.join(destDir, uniqueCopyName(destDir, name, srcIsDir));
    } else if (isInside(destDir, src) || (srcIsDir && isInside(realDest, await real(src)))) {
      throw new Error(`'${name}'을(를) 자기 안쪽 폴더로 ${move ? '옮길' : '복사할'} 수 없습니다`);
    }
    let merge = false, replaced = false;
    if (await lstatOrNull(dest)) {
      let ans = policy || await ask(name);
      if (ans === 'cancel') break;
      if (ans === 'overwriteAll' || ans === 'skipAll') { policy = ans; }
      if (ans === 'skip' || ans === 'skipAll') { done++; continue; }
      if (st.isSymbolicLink() && samePath(await real(src), await real(dest))) throw new Error(`'${name}'은(는) 대상을 가리키는 링크여서 덮어쓸 수 없습니다`);
      merge = srcIsDir && await isDir(dest);              // 폴더끼리는 탐색기처럼 합친다
      replaced = !merge;
    }
    try { await place(src, dest, move, check); } catch (e) { if (e.cancelled) break; throw e; }
    if (log) log.push({ src, dest, merged: merge, replaced });
    done++;
  }
  return done;
}

// 여러 이름을 한꺼번에 바꾼다: [{ from, to }]. 서로 맞바꾸는 경우를 위해 임시 이름을 거치고, 실패하면 모두 원래 이름으로 되돌린다
async function renameAll(pairs) {
  const steps = pairs.map(({ from, to }) => ({ from, to, tmp: tempIn(path.dirname(from)), at: from }));
  const go = async (s, to) => { await fsp.rename(s.at, to); s.at = to; };
  try {
    for (const s of steps) await go(s, s.tmp);
    for (const s of steps) {
      if (await lstatOrNull(s.to)) throw new Error(`같은 이름의 파일이 이미 있습니다: ${path.basename(s.to)}`);
      await go(s, s.to);
    }
  } catch (e) {
    for (const s of steps) if (s.at === s.to) await go(s, s.tmp);
    for (const s of steps) if (s.at === s.tmp) await go(s, s.from);
    throw e;
  }
}

// ---------- 속성 ----------
async function getAttrs(p) {
  await fsp.lstat(p);         // attrib 는 없는 파일이어도 오류를 내지 않고 안내 글자를 내보낸다
  if (isWin) {
    const line = (await run('attrib', [p])).split(/\r?\n/)[0];
    const idx = line.toLowerCase().indexOf(p.toLowerCase().slice(0, 2));
    return (idx > 0 ? line.slice(0, idx) : '').replace(/\s/g, '').split('');
  }
  const st = await fsp.stat(p);
  const out = [];
  if (!(st.mode & 0o200)) out.push('R');
  if (isMac) {
    const flags = parseInt(await run('stat', ['-f', '%f', p]), 10);
    if (flags & 0x8000) out.push('H');
  }
  return out;
}

async function setAttrs(p, on) {
  if (isWin) {
    // 숨김·시스템 파일은 네 속성을 함께 지정해야 attrib가 거부하지 않는다
    await run('attrib', [...['R', 'H', 'S', 'A'].map(k => (on.includes(k) ? '+' : '-') + k), p]);
    return;
  }
  const st = await fsp.stat(p);
  await fsp.chmod(p, on.includes('R') ? st.mode & ~0o222 : st.mode | 0o200);
  if (isMac) await run('chflags', [on.includes('H') ? 'hidden' : 'nohidden', p]);
}

// ---------- 압축 ----------
// 만들 수 있는 형식의 확장자가 없으면 .zip 을 붙인다
const archiveName = name => (/\.(zip|7z|tar|tgz|tbz2?|txz|tar\.(gz|bz2|xz))$/i.test(name) ? name : name + '.zip');

// outPath 가 이미 있으면 새로 다 만든 뒤에 바꾼다. 실패하면 있던 파일이 그대로 남는다
async function compress(cwd, names, outPath, token) {
  if (names.some(n => samePath(path.join(cwd, n), outPath))) throw new Error(`압축할 항목과 이름이 같습니다: ${path.basename(outPath)}. 다른 이름을 쓰세요`);
  if (await isDir(outPath)) throw new Error(`같은 이름의 폴더가 있습니다: ${path.basename(outPath)}`);
  const check = checker(token), tmp = tempIn(path.dirname(outPath), path.basename(outPath));      // tar -a 는 확장자로 형식을 고른다
  try {
    if (/\.zip$/i.test(outPath)) await zip.create(cwd, names, tmp, check);
    // tar 는 '-'로 시작하는 이름을 옵션으로, '@'로 시작하는 이름을 압축 파일로 다룬다
    else await runTar(['-a', '-c', '-f', tmp, ...names.map(n => (/^[-@]/.test(n) ? './' + n : n))], cwd, 'ignore', check);
    await fsp.rename(tmp, outPath);
  } catch (e) { await remove(tmp); throw e; }
}

// 암호가 걸렸으면 tar 가 터미널(없으면 표준 입력)에서 암호를 기다리느라 멈추므로, detached 로 터미널에서 떼어 바로 실패하게 한다
const runTar = (args, cwd, stdin, check) => new Promise((resolve, reject) => {
  const p = spawn(TAR, args, { cwd, stdio: [stdin, 'ignore', 'pipe'], windowsHide: true, detached: !isWin });
  let msg = '', stopped = null;
  const timer = setInterval(() => { try { check(); } catch (e) { stopped = e; p.kill(); } }, 200);
  p.stderr.on('data', d => { if (msg.length < 4000) msg += d; });
  p.on('error', e => { clearInterval(timer); reject(e); });
  p.on('close', code => {
    clearInterval(timer);
    if (stopped) return reject(stopped);
    if (code === 0) return resolve();
    const locked = /passphrase/i.test(msg);
    reject(Object.assign(new Error(locked ? '암호가 걸린 압축 파일은 풀 수 없습니다. 압축 프로그램으로 풀어 주세요'
      : /Unrecognized archive format/i.test(msg) ? '압축 파일이 아니거나 지원하지 않는 형식입니다' : msg.trim() || '알 수 없는 오류'), { refused: locked }));
  });
});

// 압축 파일을 빈 폴더 cwd 에 푼다. 파일은 표준 입력으로 넘겨 Windows의 tar 가 읽지 못하는 이름도 푼다
async function unpack(archive, cwd, check) {
  if (/\.zip$/i.test(archive)) {
    try { return await zip.extract(archive, cwd, check); } catch (e) {
      // 드문 압축 방식이거나 목차가 깨진 zip 은 앞에서부터 읽는 tar 로 다시 풀어 본다
      if (e.refused || e.cancelled || (await fsp.readdir(cwd)).length) throw e;
    }
  }
  const fh = await fsp.open(archive, 'r');
  try { await runTar(['-x', '-f', '-'], cwd, fh.fd, check); } catch (e) {
    // tar 로 묶지 않고 파일 하나를 압축한 .gz
    if (e.refused || e.cancelled || !/\.gz$/i.test(archive) || (await fsp.readdir(cwd)).length) throw e;
    const guard = async function* (src) { for await (const b of src) { check(); yield b; } };
    await pipeline(fs.createReadStream(archive), zlib.createGunzip(), guard, fs.createWriteStream(path.join(cwd, path.basename(archive).slice(0, -3) || '파일')))
      .catch(e2 => { throw /^Z_/.test(e2.code) ? e : e2; });
  } finally { await fh.close(); }
}

// 임시 폴더에 다 푼 뒤 dest 로 옮긴다. 같은 이름이 있으면 복사할 때처럼 ask 로 묻는다
// 다 풀지 못하면 있던 파일은 건드리지 않고, 풀린 것만 따로 폴더에 남긴다 (깨진 파일, 만들 수 없는 링크 등)
async function extract(archive, dest, ask, token) {
  const isNew = !await lstatOrNull(dest);
  await fsp.mkdir(dest, { recursive: true });
  const tmp = tempIn(dest);
  try {
    await fsp.mkdir(tmp);
    try { await unpack(archive, tmp, checker(token)); } catch (e) {
      if (e.refused || e.cancelled || !(await fsp.readdir(tmp)).length) throw e;
      const name = uniqueName(dest, path.basename(archive) + ' - 일부만 풀림');
      await fsp.rename(tmp, path.join(dest, name));
      throw new Error(`압축 파일을 다 풀지 못했습니다. 풀린 것은 '${name}' 폴더에 있습니다: ${errorText(e)}`);
    }
    await transfer((await fsp.readdir(tmp)).map(n => path.join(tmp, n)), dest, true, ask, () => {}, token);
  } finally {
    await remove(tmp);
    if (isNew) await fsp.rmdir(dest).catch(() => {});       // 푼 것이 없으면 새로 만든 빈 폴더도 지운다
  }
}

// 글 파일의 앞부분. 글이 아니면 null
async function readText(p, limit) {
  const fh = await fsp.open(p, 'r');
  try {
    const buf = Buffer.alloc(limit), { bytesRead } = await fh.read(buf, 0, limit, 0), body = buf.subarray(0, bytesRead);
    if (body.subarray(0, 8000).includes(0)) return null;
    // stream: 앞부분만 읽어 맨 끝 글자가 잘렸어도 오류로 보지 않는다
    try { return new TextDecoder('utf-8', { fatal: true }).decode(body, { stream: true }); } catch { /* UTF-8 이 아님 */ }
    const [utf8, korean] = ['utf-8', 'euc-kr'].map(c => new TextDecoder(c).decode(body, { stream: true })), broken = s => s.split('\ufffd').length;
    return broken(utf8) < broken(korean) ? utf8 : korean;
  } finally { await fh.close(); }
}

// ---------- 찾기 ----------
const SKIP = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'winsxs']);

function toMatcher(pattern) {
  const p = nfc(pattern.trim());
  if (!/[*?]/.test(p)) return n => fold(n).includes(fold(p));
  const re = new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
  return n => re.test(nfc(n));
}

// 너비 우선으로 폴더를 돌며 onBatch를 부른다. 위쪽 폴더가 먼저 나온다
async function walk(root, token, onEntry, limit) {
  const queue = [root];
  let count = 0;
  while (queue.length) {
    if (token.isCancellationRequested || count >= limit) return;
    const dir = queue.shift();
    let ents;
    try { ents = await readEntries(dir); } catch { continue; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      const isDir = e.isDirectory();
      if (onEntry(e.name, full, dir, isDir)) count++;
      if (isDir && !SKIP.has(e.name.toLowerCase()) && !e.name.startsWith('.')) queue.push(full);
    }
  }
}

async function findFiles(root, pattern, token, onFound, limit = 2000) {
  const match = toMatcher(pattern);
  await walk(root, token, (name, full, dir, isDir) => {
    if (!match(name)) return false;
    onFound({ name, dir, full, isDir });
    return true;
  }, limit);
}

// MCD가 쓰는 폴더 목록. 수십만 개를 담아도 가볍도록 전체 경로 대신 이름과 부모 번호만 둔다
// 부모는 늘 자식보다 앞 번호라, 앞에서부터 한 번 훑으면 경로 전체를 찾을 수 있다
const MCD_LIMIT = 300000;
class DirIndex {
  constructor() { this.names = []; this.parents = []; this.cut = false; }
  get size() { return this.names.length; }
  add(name, parent) { this.parents.push(parent); return this.names.push(name) - 1; }
  pathOf(i) {
    const seg = [];
    for (; i >= 0; i = this.parents[i]) seg.unshift(this.names[i]);
    return path.join(...seg);
  }

  // 이름이 query 로 시작하는 폴더, 이름에 든 폴더, 경로에만 든 폴더 순서로 max 개까지. total 은 맞는 폴더 전체 수
  search(query, max) {
    const q = fold(query.trim()), segs = q.split(path.sep), last = segs.pop();
    const low = i => fold(this.names[i]);
    // 맞은 자리가 이름의 맨 앞이면 0, 이름 안이면 1, 경로에만 있으면 2, 안 맞으면 -1
    const rank = i => {
      const name = low(i);
      if (this.parents[i] < 0) {      // 읽기 시작한 폴더의 이름은 전체 경로
        const at = name.lastIndexOf(q), base = name.lastIndexOf(path.sep) + 1;
        return at < 0 ? -1 : at + q.length < base ? 2 : at <= base ? 0 : 1;
      }
      const at = name.indexOf(last);
      if (segs.length ? at === 0 && above(i) : at >= 0) return at ? 1 : 0;
      return hit[this.parents[i]] ? 2 : -1;
    };
    // 'hong/D' 처럼 구분자가 있으면 부모를 거슬러 올라가며 맞춘다. 맨 앞 조각은 이름의 끝과, 가운데 조각은 이름 전체와 맞아야 한다
    const above = i => {
      for (let k = segs.length - 1; k >= 0; k--) {
        i = this.parents[i];
        const n = low(i);
        if (this.parents[i] < 0) return (n.endsWith(path.sep) ? n.slice(0, -1) : n).endsWith(segs.slice(0, k + 1).join(path.sep));
        if (k ? n !== segs[k] : !n.endsWith(segs[k])) return false;
      }
      return true;
    };
    const hit = new Uint8Array(this.size), found = [[], [], []];
    let total = 0;
    for (let i = 0; i < hit.length; i++) {
      const r = rank(i);
      if (r < 0) continue;
      hit[i] = 1;
      total++;
      if (found[r].length < max) found[r].push(i);
    }
    return { total, paths: found.flat().slice(0, max).map(i => this.pathOf(i)) };
  }
}

// Mac: /System/Volumes 는 / 와 같은 폴더가 한 번 더 보이는 곳이고, 나머지 둘은 다른 앱의 데이터라 읽으면 권한을 묻는 창이 뜬다
const MCD_SKIP = isMac ? ['/System/Volumes', path.join(os.homedir(), 'Library/Containers'), path.join(os.homedir(), 'Library/Group Containers')] : [];
// roots 를 차례로, 저마다 위쪽 폴더부터 읽어 index 에 담는다. 앞의 roots 에서 읽은 폴더는 다시 읽지 않는다
async function scanDirs(roots, token, index, limit = MCD_LIMIT) {
  const skip = new Set(MCD_SKIP.map(norm)), done = new Set();
  for (const root of roots) {
    if (done.has(norm(root))) continue;
    const queue = [[root, index.add(root, -1)]];
    for (let q = 0; q < queue.length; q++) {
      const [dir, id] = queue[q];
      queue[q] = null;
      let ents;
      try { ents = await readEntries(dir); } catch { continue; }
      if (token.isCancellationRequested) return;
      for (const e of ents) {
        if (!e.isDirectory()) continue;
        const full = path.join(dir, e.name), key = norm(full);
        if (done.has(key)) continue;
        if (index.size >= limit) { index.cut = true; return; }
        const kid = index.add(e.name, id);
        if (!SKIP.has(e.name.toLowerCase()) && !e.name.startsWith('.') && !skip.has(key)) queue.push([full, kid]);
      }
    }
    done.add(norm(root));
  }
}

// partial: 취소해서 다 세지 못함
async function folderSize(p, token) {
  let size = 0, files = 0, dirs = 0;
  const queue = [p];
  while (queue.length) {
    const dir = queue.pop();
    let ents;
    try { ents = await readEntries(dir); } catch { continue; }
    for (const e of ents) {
      if (token.isCancellationRequested) return { size, files, dirs, partial: true };
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { dirs++; queue.push(full); }
      else { files++; try { size += (await fsp.lstat(full)).size; } catch { /* 무시 */ } }
    }
  }
  return { size, files, dirs, partial: false };
}

// ---------- 운영체제 클립보드 (탐색기·Finder와 파일 주고받기) ----------
// 경로는 환경 변수로 넘겨 따옴표·한글 문제를 피한다
const PS = ['-NoProfile', '-NonInteractive', '-Command'];
const JXA_SET = `ObjC.import('AppKit');
const paths = JSON.parse($.NSProcessInfo.processInfo.environment.objectForKey('VSMDIR_PATHS').js);
const pb = $.NSPasteboard.generalPasteboard; pb.clearContents;
const arr = $.NSMutableArray.alloc.init;
paths.forEach(p => arr.addObject($.NSURL.fileURLWithPath(p)));
pb.writeObjects(arr);`;
const JXA_GET = `ObjC.import('AppKit');
const urls = $.NSPasteboard.generalPasteboard.readObjectsForClassesOptions($([$.NSURL]), $({}));
const out = []; if (urls) for (let i = 0; i < urls.count; i++) { const u = urls.objectAtIndex(i); if (u.isFileURL) out.push(u.path.js); }
JSON.stringify(out);`;

// Mac: 파일을 열 수 있는 앱 경로들. 첫 번째가 기본 앱 (macOS 12 이상)
const JXA_APPS = `ObjC.import('AppKit');
const url = $.NSURL.fileURLWithPath($.NSProcessInfo.processInfo.environment.objectForKey('VSMDIR_FILE').js);
const ws = $.NSWorkspace.sharedWorkspace, out = [];
const def = ws.URLForApplicationToOpenURL(url); if (def && !def.isNil()) out.push(def.path.js);
const all = ws.URLsForApplicationsToOpenURL(url);
if (all) for (let i = 0; i < all.count; i++) { const p = all.objectAtIndex(i).path.js; if (!out.includes(p)) out.push(p); }
out.join('\\n');`;
async function appsFor(file) {
  const out = await run('osascript', ['-l', 'JavaScript', '-e', JXA_APPS], { env: { ...process.env, VSMDIR_FILE: file } });
  return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

async function setClipboardFiles(paths) {
  const env = { ...process.env, VSMDIR_PATHS: JSON.stringify(paths) };
  if (isWin) await run('powershell', [...PS, 'Set-Clipboard -LiteralPath ($env:VSMDIR_PATHS | ConvertFrom-Json)'], { env });
  else if (isMac) await run('osascript', ['-l', 'JavaScript', '-e', JXA_SET], { env });
}

// Finder 는 한글 이름을 풀어쓴 꼴로 준다. 그대로 복사하면 새 파일의 이름이 원본과 달라지므로 실제로 적힌 이름을 찾는다
async function onDisk(p) {
  const name = path.basename(p);
  if (nfc(name) === name) return p;
  const real = (await fsp.readdir(path.dirname(p)).catch(() => [])).find(n => nfc(n) === nfc(name));
  return real ? path.join(path.dirname(p), real) : p;
}

async function getClipboardFiles() {
  if (isMac) return Promise.all(JSON.parse(await run('osascript', ['-l', 'JavaScript', '-e', JXA_GET])).map(onDisk));
  if (!isWin) return [];
  const out = await run('powershell', [...PS, '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }']);
  return out.split(/\r?\n/).filter(Boolean);
}

// 같은 드라이브(볼륨)인지. 끌어다 놓을 때 탐색기처럼 같으면 이동, 다르면 복사한다
function sameVolume(a, b) {
  if (isWin) return path.parse(a).root.toLowerCase() === path.parse(b).root.toLowerCase();
  try { return fs.statSync(a).dev === fs.statSync(b).dev; } catch { return false; }
}

module.exports = {
  isWin, isMac, CMD, cmdArgs, isArchive, archiveName, key, samePath, isInside, blockedHost, errorText, nameError, resolveTyped,
  exists, existing, within, diskOf, readEntries, list, subdirs, children, drives, transfer, renameAll, tempIn, remove, lstatOrNull, getAttrs, setAttrs,
  compress, extract, readText, findFiles, DirIndex, scanDirs, folderSize, uniqueCopyName, setClipboardFiles, getClipboardFiles, sameVolume, appsFor,
};
