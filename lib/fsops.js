// 파일 시스템 작업 (vscode API에 의존하지 않는 부분)
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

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

const norm = p => (isWin || isMac ? path.resolve(p).toLowerCase() : path.resolve(p));
const samePath = (a, b) => norm(a) === norm(b);
function isInside(child, parent) {
  const rel = path.relative(norm(parent), norm(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// VS Code는 설정 security.allowedUNCHosts 에 없는 네트워크 서버(\\서버\공유)를 막는다(ERR_UNC_HOST_NOT_ALLOWED)
// 막힌 서버의 이름을, 다른 오류면 null 을 돌려준다. vscode.workspace.fs 의 오류에는 code 가 남지 않아 문장으로 가린다
const blockedHost = e => /UNC host '([^']+)' access is not allowed/.exec(e?.message || e)?.[1] || null;
// existsSync 는 막힌 서버의 경로도 없다고 답한다. 열어 볼 때 안내가 나오도록 있는 것으로 본다
function exists(p) {
  try { fs.accessSync(p); return true; } catch (e) { return !!blockedHost(e); }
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
    { windowsHide: true, windowsVerbatimArguments: true, encoding: 'utf16le', env: { ...process.env, VSMDIR_DIR: path.resolve(dir) } }, (e, out) => res(new Set(e ? [] : String(out).split(/\r?\n/).filter(Boolean)))));
}
// Windows가 아니면 '.'으로 시작하는 이름을 숨김으로 본다 (시스템 속성은 없음)
async function attrSets(dir, names) {
  if (!isWin) return { hidden: new Set(names.filter(n => n.startsWith('.'))), system: new Set() };
  const [hidden, system] = await Promise.all([dirAttr(dir, 'h'), dirAttr(dir, 's')]);
  return { hidden, system };
}

// 폴더 트리·경로 드롭다운에 쓸 하위 폴더. 연결(심볼릭 링크·정션)은 탐색기·Finder처럼 뺀다
async function subdirs(dir) {
  const ents = await fsp.readdir(dir, { withFileTypes: true });
  const names = ents.filter(e => e.isDirectory() && !e.isSymbolicLink()).map(e => e.name);
  const { hidden, system } = await attrSets(dir, names);
  return names.sort((a, b) => a.localeCompare(b, 'ko', { sensitivity: 'base', numeric: true }))
    .map(name => ({ name, hidden: hidden.has(name), system: system.has(name) }));
}

// 사이드바 트리에 쓸 하위 항목: 폴더 먼저, 그다음 파일. 연결은 subdirs 처럼 뺀다
async function children(dir) {
  const ents = (await fsp.readdir(dir, { withFileTypes: true })).filter(e => e.isDirectory() || e.isFile());
  const { hidden, system } = await attrSets(dir, ents.map(e => e.name));
  return ents.map(e => ({ name: e.name, isDir: e.isDirectory(), hidden: hidden.has(e.name), system: system.has(e.name) }))
    .sort((a, b) => b.isDir - a.isDir || a.name.localeCompare(b.name, 'ko', { sensitivity: 'base', numeric: true }));
}

function drives() {
  if (isWin) {
    const out = [];
    for (let c = 65; c <= 90; c++) {
      const d = String.fromCharCode(c) + ':\\';
      try { fs.accessSync(d); out.push(d); } catch { /* 없는 드라이브 */ }
    }
    return out;
  }
  const out = ['/', os.homedir()];
  if (isMac) {
    try { for (const v of fs.readdirSync('/Volumes')) out.push('/Volumes/' + v); } catch { /* 무시 */ }
  }
  return out;
}

// 같은 폴더에 복사할 때 붙일 이름 (Windows: "이름 - 복사본", Mac: "이름 복사본")
function uniqueCopyName(dir, name) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  for (let n = 1; ; n++) {
    const tag = isWin ? (n === 1 ? ' - 복사본' : ` - 복사본 (${n})`) : (n === 1 ? ' 복사본' : ` 복사본 ${n}`);
    const cand = base + tag + ext;
    if (!fs.existsSync(path.join(dir, cand))) return cand;
  }
}

// 복사·이동. ask(name)은 'overwrite'|'skip'|'overwriteAll'|'skipAll'|'cancel' 을 돌려준다
// log 를 주면 옮긴 항목마다 { src, dest, merged, replaced } 를 넣는다 (실행 취소용)
async function transfer(srcs, destDir, move, ask, report, token, log) {
  let policy = null, done = 0;
  for (const src of srcs) {
    if (token && token.isCancellationRequested) break;
    const name = path.basename(src);
    report(name, done, srcs.length);
    let dest = path.join(destDir, name);
    if (samePath(path.dirname(src), destDir)) {
      if (move) { done++; continue; }
      dest = path.join(destDir, uniqueCopyName(destDir, name));
    } else if (isInside(destDir, src)) {
      throw new Error(`'${name}'을(를) 자기 안쪽 폴더로 ${move ? '옮길' : '복사할'} 수 없습니다`);
    }
    const srcIsDir = (await fsp.stat(src)).isDirectory();
    let merge = false, replaced = false;
    if (fs.existsSync(dest)) {
      let ans = policy || await ask(name);
      if (ans === 'cancel') break;
      if (ans === 'overwriteAll' || ans === 'skipAll') { policy = ans; }
      if (ans === 'skip' || ans === 'skipAll') { done++; continue; }
      const destIsDir = (await fsp.stat(dest)).isDirectory();
      if (srcIsDir && destIsDir) merge = true;            // 폴더끼리는 탐색기처럼 합친다
      else { await fsp.rm(dest, { recursive: true, force: true }); replaced = true; }
    }
    if (!move) {
      await fsp.cp(src, dest, { recursive: true, force: true, preserveTimestamps: true });
    } else if (merge) {
      await fsp.cp(src, dest, { recursive: true, force: true, preserveTimestamps: true });
      await fsp.rm(src, { recursive: true, force: true });
    } else {
      try { await fsp.rename(src, dest); }
      catch (e) {
        if (e.code !== 'EXDEV' && e.code !== 'EPERM') throw e;   // 다른 드라이브로 옮길 때
        await fsp.cp(src, dest, { recursive: true, force: true, preserveTimestamps: true });
        await fsp.rm(src, { recursive: true, force: true });
      }
    }
    if (log) log.push({ src, dest, merged: merge, replaced });
    done++;
  }
  return done;
}

// ---------- 속성 ----------
async function getAttrs(p) {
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
async function compress(cwd, names, outPath) {
  // 한글 이름이 Mac 등 다른 환경에서 깨지지 않도록 zip 안 파일 이름을 UTF-8로 저장한다
  const utf8 = outPath.toLowerCase().endsWith('.zip') ? ['--options', 'zip:hdrcharset=UTF-8'] : [];
  // tar 는 '-'로 시작하는 이름을 옵션으로, '@'로 시작하는 이름을 압축 파일로 다룬다
  await run(TAR, ['-a', '-c', '-f', outPath, ...utf8, '-C', cwd, ...names.map(n => (/^[-@]/.test(n) ? './' + n : n))]);
}

async function extract(archive, dest) {
  await fsp.mkdir(dest, { recursive: true });
  await run(TAR, ['-x', '-f', archive, '-C', dest]);
}

// ---------- 찾기 ----------
const SKIP = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'winsxs']);

function toMatcher(pattern) {
  const p = pattern.trim();
  if (!/[*?]/.test(p)) return n => n.toLowerCase().includes(p.toLowerCase());
  const re = new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
  return n => re.test(n);
}

// 너비 우선으로 폴더를 돌며 onBatch를 부른다. 위쪽 폴더가 먼저 나온다
async function walk(root, token, onEntry, limit) {
  const queue = [root];
  let count = 0;
  while (queue.length) {
    if (token.isCancellationRequested || count >= limit) return;
    const dir = queue.shift();
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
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
    const q = query.trim().toLowerCase(), segs = q.split(path.sep), last = segs.pop();
    const low = i => this.names[i].toLowerCase();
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
      try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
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

async function folderSize(p, token, limit = 200000) {
  let size = 0, files = 0, dirs = 0;
  const queue = [p];
  while (queue.length && files < limit && !token.isCancellationRequested) {
    const dir = queue.shift();
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { dirs++; queue.push(full); }
      else { files++; try { size += (await fsp.stat(full)).size; } catch { /* 무시 */ } }
    }
  }
  return { size, files, dirs, partial: queue.length > 0 };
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
out.join('\\n');`;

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

async function getClipboardFiles() {
  let out = '';
  if (isWin) out = await run('powershell', [...PS, '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }']);
  else if (isMac) out = await run('osascript', ['-l', 'JavaScript', '-e', JXA_GET]);
  return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

// 같은 드라이브(볼륨)인지. 끌어다 놓을 때 탐색기처럼 같으면 이동, 다르면 복사한다
function sameVolume(a, b) {
  if (isWin) return path.parse(a).root.toLowerCase() === path.parse(b).root.toLowerCase();
  try { return fs.statSync(a).dev === fs.statSync(b).dev; } catch { return false; }
}

module.exports = {
  setClipboardFiles, getClipboardFiles, sameVolume, appsFor,
  isWin, isMac, CMD, cmdArgs, isArchive, samePath, isInside, blockedHost, exists, list, subdirs, children, drives, transfer, getAttrs, setAttrs,
  compress, extract, findFiles, DirIndex, scanDirs, folderSize, uniqueCopyName,
};
