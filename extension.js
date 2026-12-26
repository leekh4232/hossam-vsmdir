const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ops = require('./lib/fsops');
const shell = require('./lib/shell');
const iconTheme = require('./lib/icontheme');
const { effectiveKeys } = require('./lib/keypresets');
const git = require('./lib/git');
const { createTrees } = require('./lib/tree');
const { FeedbackPanel } = require('./lib/feedbackpanel');
const keys = () => effectiveKeys(cfg());

const VIEW = 'vsmdir';
// VSMdir 창은 여러 개 열 수 있다(새 VSMdir 창). panel·state 는 지금 창(마지막으로 앞에 있던 창)을 가리킨다
let panel, ext, trees, feedback;
const views = new Map();            // 창 → { state, start, extra: 새 창 (옆 칸)으로 연 창, req: 마지막 목록 요청, watcher, watchDir, timer, drops }
// 웹뷰가 알려 주는 현재 상태: 경로·커서·표시한 파일 (창 하나에 패널 하나)
let state = { active: 0, panes: [] };
function setCurrent(p) { panel = p; state = views.get(p).state; }
// 닫힌 창에는 보내지 않는다 (기다리는 사이에 닫혔을 수 있음)
const sendTo = (p, m) => { if (views.has(p)) p.webview.postMessage(m); };
const broadcast = m => { for (const p of views.keys()) sendTo(p, m); };
const status = msg => vscode.window.setStatusBarMessage('Hossam VSMdir: ' + msg, 3000);
let clip = null;                    // { move: bool, paths: [] }
const terminals = new Map();        // 폴더별 VSMdir 터미널
const termKinds = new WeakMap();    // 터미널 → 처음 띄운 셸의 종류 (shell.shellKind)
const readyTerms = new WeakMap();   // 터미널 → 명령을 보내도 될 때 끝나는 약속 (whenReady)
const busyTerms = new Set();        // 명령이 돌고 있는 터미널 (셸 통합이 되는 셸에서만 알 수 있음)
const mcdCache = new Map();         // 드라이브별 MCD 폴더 목록 { index, from: 맨 먼저 읽은 폴더 }
let treePick = null;                // 사이드바 트리에서 사용자가 직접 고른 폴더. 트리의 선택은 목록을 따라 움직여서 따로 기억한다

const cfg = () => vscode.workspace.getConfiguration('vsmdir');
const pane = (i = state.active) => state.panes[i];
// 사이드바 트리의 파일에서 부른 명령이 도는 동안 그 파일의 경로. 목록의 커서·표시 대신 이 파일을 대상으로 삼는다 (onTreeFile)
let treeFile = null;
const cwd = () => (treeFile ? path.dirname(treeFile) : pane()?.path);
const post = m => sendTo(panel, m);
const isBg = arg => arg && arg.webviewSection === 'background';
const err = e => e?.cancelled || noticeBlocked(e) || vscode.window.showErrorMessage('Hossam VSMdir: ' + ops.errorText(e));
// 선택 창은 이름에 든 $(글자) 를 아이콘으로 그린다. 보이지 않는 글자를 끼워 글자 그대로 보인다
const plain = s => s.replace(/\$\(/g, '$\u2060(');
// 다른 프로그램을 띄운다. 실행하지 못하면 알린다
const launch = (cmd, args, opts) => spawn(cmd, args, { detached: true, stdio: 'ignore', ...opts }).on('error', err).unref();

// VS Code가 네트워크 서버를 막아서 난 오류면 푸는 방법을 알리고 true. 같은 서버의 알림이 떠 있으면 새로 띄우지 않는다
const blockedNotices = new Set();
const blockedText = host => `VS Code가 네트워크 서버 '${host}'에 접근하는 것을 막았습니다`;
const errText = e => { const host = ops.blockedHost(e); return host ? blockedText(host) : ops.errorText(e); };
function noticeBlocked(e) {
  const host = ops.blockedHost(e), key = host?.toLowerCase();
  if (!host) return false;
  if (blockedNotices.has(key)) { status(blockedText(host)); return true; }
  blockedNotices.add(key);
  vscode.window.showErrorMessage(`Hossam VSMdir: ${blockedText(host)}. 믿을 수 있는 서버이면 설정 security.allowedUNCHosts에 ${host} 항목을 추가하고, VS Code 창을 모두 닫았다가 다시 켜세요.`, '설정 열기')
    .then(pick => {
      blockedNotices.delete(key);
      if (pick) vscode.commands.executeCommand('workbench.action.openSettings', '@id:security.allowedUNCHosts');
    });
  return true;
}

function selection() {
  if (treeFile) return [treeFile];
  const p = pane();
  if (!p) return [];
  if (p.marked.length) return p.marked;
  return p.cur && !p.cur.up ? [p.cur.path] : [];
}

// 확인 창. 닫으면 포커스가 목록으로 돌아오지 않아 직접 돌려준다 (사이드바 트리에서 부른 명령은 트리에 둔다)
async function modal(kind, msg, detail, ...buttons) {
  const fromList = panel?.active && !treeFile;
  const pick = await vscode.window[`show${kind}Message`](msg, { modal: true, detail }, ...buttons);
  if (fromList) post({ type: 'focusList' });
  return pick;
}

// 끝난 작업의 대상은 표시를 푼다. 남겨 두면 이어서 하는 삭제가 커서의 항목이 아니라 표시한 파일에 적용된다
const unmark = paths => broadcast({ type: 'unmark', paths });
const refresh = focus => post({ type: 'refresh', focus });
// noFocus: 사이드바 트리에서 고른 경우. 포커스를 목록으로 옮기지 않고 트리에 남긴다
const go = (dir, i = state.active, focusName, noFocus) => post({ type: 'go', pane: i, path: dir, focusName, noFocus });

// ---------------------------------------------------------------- 실행 계열
// 맥·리눅스의 PowerShell은 켜지는 동안 받은 Enter를 줄바꿈으로 읽어, 명령이 적히기만 하고 실행되지 않는다
// 첫 프롬프트가 뜬 뒤 입력을 받기 시작할 때까지 기다린다. 셸 통합이 꺼져 있으면 알 수 없어 5초 뒤에 보낸다
function whenReady(t, kind) {
  if (ops.isWin || kind !== 'pwsh') return null;
  return new Promise(done => {
    const finish = () => { sub?.dispose(); clearTimeout(timer); done(); };
    const timer = setTimeout(finish, 5000);
    const sub = vscode.window.onDidChangeTerminalShellIntegration?.(e => { if (e.terminal === t) setTimeout(finish, 500); });
  });
}

function terminalAt(dir) {
  let t = terminals.get(dir);
  if (!t || t.exitStatus) {
    t = vscode.window.createTerminal({ name: 'Hossam VSMdir: ' + (path.basename(dir) || dir), cwd: dir });
    terminals.set(dir, t);
    const kind = shell.shellKind(vscode.env.shell);
    termKinds.set(t, kind);
    readyTerms.set(t, whenReady(t, kind));
  }
  return t;
}

// build(kind): 그 터미널의 셸에 맞는 명령을 만든다. 따옴표 규칙이 셸마다 다르다
function runInTerminal(build, dir) {
  let t = terminalAt(dir);
  // 다른 셸로 들어가 있으면 새 터미널에서 실행한다. state.shell 은 방금 실행한 스크립트의 셸로 남아 있기도 해서
  // 그 값에 맞춰 따옴표를 붙이면 안 된다 (이름의 일부가 명령으로 실행될 수 있음)
  // 프로그램이 돌고 있으면 보낸 글자가 그 프로그램의 입력으로 들어가므로 역시 새 터미널에서 실행한다
  if (busyTerms.has(t) || (t.state.shell && shell.shellKind(t.state.shell) !== termKinds.get(t))) {
    terminals.delete(dir);
    t = terminalAt(dir);
  }
  t.show();
  const text = build(termKinds.get(t)), ready = readyTerms.get(t);
  if (ready) ready.then(() => t.sendText(text));
  else t.sendText(text);
}

// 사용자가 쓴 명령('/' 명령행, F2~F9)을 실행한다
function runUserCommand(cmd) {
  const cur = pane()?.cur, dir = cwd();
  const values = { F: cur && !cur.up ? [cur.path] : [], N: cur?.name ? [cur.name] : [], D: [dir || ''], S: selection() };
  try { runInTerminal(kind => shell.expandVars(kind, cmd, values), dir); } catch (e) { err(e); }
}

const EXEC_WIN = ['.exe', '.com', '.msi'];
const SCRIPT = ops.isWin ? ['.bat', '.cmd', '.ps1'] : ['.sh', '.command'];

async function openItem(p) {
  const e = path.extname(p).toLowerCase();
  const dir = path.dirname(p);
  try {
    if (ops.isWin && EXEC_WIN.includes(e)) {
      launch(ops.CMD, ops.cmdArgs('start "" "%VSMDIR_FILE%"'), { cwd: dir, env: { ...process.env, VSMDIR_FILE: p }, windowsVerbatimArguments: true, windowsHide: true });
    } else if (SCRIPT.includes(e)) {
      runInTerminal(kind => shell.scriptCommand(kind, p), dir);
    } else if (ops.isMac && e === '.app') {
      launch('open', [p]);
    } else if (cfg().get('openInVSCode', []).includes(e) || e === '') {
      await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(p), { preview: true });
    } else {
      await vscode.env.openExternal(vscode.Uri.file(p));
    }
  } catch (e2) { err(e2); }
}

// ---------------------------------------------------------------- 대상 폴더 고르기
async function pickFolder(title, extra = []) {
  const items = [...extra], here = cwd() || os.homedir();       // 트리의 파일에서 부르면 cwd() 는 첫 await 전까지만 그 폴더다
  // 사이드바 트리에서 고른 폴더를 맨 위에 둔다 (목록에서 트리로 끌어다 놓기 대신)
  if (treePick && !ops.samePath(treePick, here) && await ops.exists(treePick)) items.unshift({ label: '$(list-tree) 사이드바 트리에서 고른 폴더', description: treePick, dest: treePick });
  ext.globalState.get('qcd', []).forEach((p, i) => p && items.push({ label: `$(bookmark) QCD ${(i + 1) % 10}`, description: p, dest: p }));
  items.push({ label: '$(folder-opened) 폴더 찾아보기…', browse: true }, { label: '$(edit) 경로 직접 입력…', type: true });
  const pick = await vscode.window.showQuickPick(items, { title, placeHolder: '대상 폴더를 고르세요' });
  if (!pick) return;
  if (pick.dest) return pick.dest;
  if (pick.browse) {
    const r = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, defaultUri: vscode.Uri.file(here), openLabel: '선택' });
    return r && r[0].fsPath;
  }
  const typed = await vscode.window.showInputBox({ title, prompt: '대상 폴더 경로', value: here });
  const dir = typed && ops.resolveTyped(typed, here);
  if (!dir) return;
  if (!await ops.exists(dir)) { err(`폴더가 없습니다: ${dir}`); return; }
  // 막힌 서버는 여기서 가리지 못해도 복사할 때 안내가 나온다
  if (await fs.promises.stat(dir).then(st => !st.isDirectory(), () => false)) { err(`폴더가 아닙니다: ${dir}`); return; }
  return dir;
}

async function askConflict(name) {
  const items = [
    { label: '덮어쓰기', v: 'overwrite' }, { label: '건너뛰기', v: 'skip' },
    { label: '모두 덮어쓰기', v: 'overwriteAll' }, { label: '모두 건너뛰기', v: 'skipAll' }, { label: '취소', v: 'cancel' },
  ];
  const pick = await vscode.window.showQuickPick(items, { title: `'${name}'이(가) 대상 폴더에 이미 있습니다`, ignoreFocusOut: true });
  return pick ? pick.v : 'cancel';
}

async function transfer(srcs, dest, move) {
  if (!srcs.length || !dest) return;
  const log = [];
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: move ? '이동' : '복사', cancellable: true },
      (progress, token) => ops.transfer(srcs, dest, move, askConflict,
        (name, i, n) => progress.report({ message: `${i + 1}/${n}  ${name}`, increment: 100 / n }), token, log));
  } catch (e) { err(e); }
  // 합치거나 덮어쓴 항목은 원래대로 되돌릴 수 없어 기록하지 않는다
  pushUndo(move ? '이동' : '복사', log.filter(x => !x.merged && !x.replaced)
    .map(x => (move ? { t: 'move', src: x.src, dest: x.dest } : { t: 'trash', path: x.dest })));
  refresh();
  trees.refresh(true);
}

// ---------------------------------------------------------------- 동작 목록
const A = {};
// 지금 폴더가 있어야 하는 동작. 목록 창이 없거나 폴더를 열지 못했으면 엉뚱한 곳에 만들거나 실행하지 않게 멈춘다
const NEED_DIR = /^(mkdir|newFile|paste|mcd|qcd|find|cmdline|terminal|openTerminalHere|reveal|fkey\d)$/;
function run(name, args) {
  if (NEED_DIR.test(name) && !args[0]?.path && !cwd()) return status('목록에 열린 폴더가 없습니다');
  try { return Promise.resolve(A[name](...args)).catch(err); } catch (e) { return err(e); }
}

// ---------------------------------------------------------------- 실행 취소 (Finder·탐색기의 Cmd/Ctrl+Z)
// 이동·이름 바꾸기·새 폴더·새 파일·복사·압축을 되돌린다. 삭제는 휴지통에서 되살려야 해서 되돌리지 않는다
const undoStack = [];
function pushUndo(label, steps, none) {
  if (!none && !steps.length) return;
  undoStack.push({ label, steps, none });
  if (undoStack.length > 50) undoStack.shift();
}
A.undo = async () => {
  const u = undoStack.pop();
  if (!u) return status('실행 취소할 작업이 없습니다');
  if (u.none) return status(`'${u.label}'은(는) 실행 취소할 수 없습니다${u.label === '삭제' ? '. 휴지통에서 되살리세요' : ''}`);
  let skipped = 0;
  const has = async p => !!await ops.lstatOrNull(p).catch(() => null);
  // 이름 바꾸기는 한꺼번에 되돌린다. 서로 맞바꾼 이름은 하나씩 되돌릴 수 없다
  const names = [];
  for (const s of u.steps) if (s.t === 'rename') await has(s.to) ? names.push({ from: s.to, to: s.from }) : skipped++;
  if (names.length) try { await ops.renameAll(names); } catch (e) { err(e); skipped += names.length; }
  for (const s of u.steps.filter(x => x.t !== 'rename').reverse()) {
    try {
      if (s.t === 'trash' && await has(s.path)) await trash([s.path]);
      else if (s.t === 'move' && await has(s.dest) && !await has(s.src)) await ops.transfer([s.dest], path.dirname(s.src), true, askConflict, () => {});
      else skipped++;
    } catch (e) { err(e); skipped++; }
  }
  status(`'${u.label}'을(를) 실행 취소했습니다${skipped ? ` (${skipped}개는 이미 바뀌어 건너뜀)` : ''}`);
  refresh();
};

A.open = () => { const c = pane()?.cur; if (c) post({ type: 'enter', pane: state.active }); };
A.view = () => {
  const c = treeFile ? { path: treeFile } : pane()?.cur;
  if (!c || c.isDir) return;
  vscode.commands.executeCommand('vscode.open', vscode.Uri.file(c.path), { preview: true });
};
// 옆에 열기: 표시한 파일(없으면 커서의 파일)을 모두 편집기 옆 칸에 고정 탭으로 연다
A.openBeside = async () => {
  const files = selection().filter(p => !isDirPath(p));
  if (!files.length) return vscode.window.setStatusBarMessage('Hossam VSMdir: 열 파일을 고르세요', 3000);
  for (const p of files) {
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(p), { preview: false, viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
  }
};
function isDirPath(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}
A.openExternal = () => selection().forEach(p => vscode.env.openExternal(vscode.Uri.file(p)));

A.copy = async () => { const s = selection(); if (s.length) return transfer(s, await pickFolder(`복사 - ${s.length}개 항목`), false); };
A.move = async () => { const s = selection(); if (s.length) return transfer(s, await pickFolder(`이동 - ${s.length}개 항목`), true); };

// 휴지통으로 옮기고, 옮긴 개수를 돌려준다. 네트워크 드라이브처럼 휴지통이 없는 곳의 항목은 영구 삭제할지 따로 묻는다
async function trash(paths) {
  const del = (p, useTrash) => vscode.workspace.fs.delete(vscode.Uri.file(p), { recursive: true, useTrash });
  const failed = [];
  let done = 0, why;
  for (const p of paths) {
    try { await del(p, true); done++; } catch (e) {
      if (noticeBlocked(e)) return done;
      failed.push(p);
      why ||= e;
    }
  }
  if (!failed.length) return done;
  const what = failed.length === 1 ? `'${path.basename(failed[0])}'을(를)` : `${failed.length}개 항목을`;
  const ok = await modal('Warning', `${what} 휴지통으로 옮기지 못했습니다. 영구 삭제할까요?`, `영구 삭제한 항목은 되살릴 수 없습니다.\n\n${errText(why)}`, '영구 삭제');
  if (ok !== '영구 삭제') return done;
  for (const p of failed) try { await del(p, false); done++; } catch (e) { err(e); break; }
  return done;
}

A.delete = async () => {
  const s = selection();
  if (!s.length) return;
  if (cfg().get('confirmDelete')) {
    const what = s.length === 1 ? `'${path.basename(s[0])}'을(를)` : `${s.length}개 항목을`;
    const ok = await modal('Warning', `${what} 휴지통으로 옮길까요?`, '', '삭제');
    if (ok !== '삭제') return;
  }
  if (await trash(s)) pushUndo('삭제', [], true);
  refresh();
};

// dest 라는 이름을 다른 항목이 쓰고 있는지. 대소문자만 바꾸는 이름은 자기 자신이라 괜찮다
const taken = (dest, self) => !(self && ops.samePath(dest, self)) && !!fs.lstatSync(dest, { throwIfNoEntry: false });
A.rename = async () => {
  // 하나만 바꿀 때는 Finder·탐색기처럼 목록 안에서 바로 바꾼다 (웹뷰가 입력칸을 띄우고 renameTo 로 알려 줌)
  const sel = selection();
  if (sel.length === 1 && panel && !treeFile) return post({ type: 'inlineRename', path: sel[0] });
  let last;
  for (const p of sel) {
    const name = path.basename(p), extLen = path.extname(name).length;
    const to = await vscode.window.showInputBox({
      title: '이름 바꾸기', value: name, valueSelection: [0, name.length - extLen],
      validateInput: v => (v === name ? null : ops.nameError(v) || (taken(path.join(path.dirname(p), v), p) ? '같은 이름이 이미 있습니다' : null)),
    });
    if (!to || to === name) continue;
    try { await fs.promises.rename(p, path.join(path.dirname(p), to)); last = to; pushUndo('이름 바꾸기', [{ t: 'rename', from: p, to: path.join(path.dirname(p), to) }]); } catch (e) { err(e); }
  }
  refresh(last && { pane: state.active, name: last });
};
// 목록 안에서 바로 이름 바꾸기(웹뷰의 입력칸)에서 Enter 를 누른 경우
A.renameTo = async ({ path: p, name }) => {
  const to = String(name || '').trim(), from = path.basename(p), dest = path.join(path.dirname(p), to);
  if (!to || to === from) return refresh({ pane: state.active, name: from });
  const bad = ops.nameError(to) || (taken(dest, p) ? `같은 이름이 이미 있습니다: ${to}` : null);
  if (bad) { err(bad); return refresh({ pane: state.active, name: from }); }
  try { await fs.promises.rename(p, dest); pushUndo('이름 바꾸기', [{ t: 'rename', from: p, to: dest }]); }
  catch (e) { err(e); return refresh({ pane: state.active, name: from }); }
  refresh({ pane: state.active, name: to });
};

async function create(isDir, arg) {
  const dir = cwd();
  const base = isDir ? '새 폴더' : '새 파일.txt';
  let def = base;
  for (let n = 2; taken(path.join(dir, def)); n++) def = isDir ? `${base} (${n})` : `새 파일 (${n}).txt`;
  const name = await vscode.window.showInputBox({
    title: isDir ? '새 폴더' : '새 파일', value: def,
    validateInput: v => ops.nameError(v) || (taken(path.join(dir, v)) ? '같은 이름이 이미 있습니다' : null),
  });
  if (!name) return;
  try {
    if (isDir) await fs.promises.mkdir(path.join(dir, name));
    else await fs.promises.writeFile(path.join(dir, name), '', { flag: 'wx' });
    pushUndo(isDir ? '새 폴더' : '새 파일', [{ t: 'trash', path: path.join(dir, name) }]);
    refresh({ pane: state.active, name });
  } catch (e) { err(e); }
}
A.mkdir = arg => create(true, arg);
A.newFile = arg => create(false, arg);

A.attrib = async () => {
  const s = selection();
  if (!s.length) return;
  const defs = ops.isWin ? [['R', '읽기 전용'], ['H', '숨김'], ['S', '시스템'], ['A', '보관']]
    : ops.isMac ? [['R', '읽기 전용'], ['H', '숨김']] : [['R', '읽기 전용']];
  let cur = [];
  try { cur = await ops.getAttrs(s[0]); } catch (e) { return err(e); }
  const pick = await vscode.window.showQuickPick(
    defs.map(([k, l]) => ({ label: l, description: k, k, picked: cur.includes(k) })),
    { canPickMany: true, title: `속성 - ${s.length === 1 ? path.basename(s[0]) : s.length + '개 항목'}`, placeHolder: '켤 속성을 고르고 Enter' });
  if (!pick) return;
  const on = pick.map(x => x.k);
  for (const p of s) { try { await ops.setAttrs(p, on); } catch (e) { err(e); break; } }
  refresh();
};

// 클립보드: VSMdir 안에서 잘라내기·복사를 기억하고, 운영체제 클립보드에도 파일로 올려
// 탐색기·Finder에서 붙여넣을 수 있게 한다
let clipJob = Promise.resolve();
async function setClip(move) {
  const paths = selection();
  if (!paths.length) return;
  const mine = clip = { move, paths, own: !ops.isWin && !ops.isMac };       // own: 운영체제 클립보드에 올리지 못해 VSMdir 안에서만 씀
  clipJob = ops.setClipboardFiles(paths).catch(() => { mine.own = true; });
  await clipJob;
  vscode.window.setStatusBarMessage(`Hossam VSMdir: ${paths.length}개 항목을 ${move ? '잘라냈습니다' : '복사했습니다'}`, 3000);
}
A.clipCopy = () => setClip(false);
A.clipCut = () => setClip(true);
// 대상: 사이드바 트리의 폴더(arg.path) → 목록에서 우클릭한 폴더 → 지금 폴더
A.paste = async arg => {
  const c = pane()?.cur;
  const dest = arg?.path || (arg && !isBg(arg) && c?.isDir && !c.up ? c.path : cwd());
  await clipJob;            // 올리는 데 1초 가까이 걸리기도 한다. 기다리지 않으면 그 전에 복사한 파일이 붙는다
  let osFiles = null;
  try { osFiles = await ops.existing(await ops.getClipboardFiles()); } catch { /* 읽지 못하면 VSMdir 가 기억하는 것을 쓴다 */ }
  // 운영체제 클립보드가 VSMdir가 올린 것과 같으면 잘라내기(이동) 여부를 살린다. 다르면 탐색기·Finder에서 복사한 파일이다
  const mine = clip, left = mine ? await ops.existing(mine.paths) : [];
  const sameAsClip = mine && (mine.own || !osFiles || (osFiles.length === left.length && osFiles.every(f => left.some(p => ops.samePath(p, f)))));
  if (sameAsClip && left.length) {
    await transfer(left, dest, mine.move);
    // 잘라낸 항목 가운데 건너뛰거나 옮기지 못한 것은 다시 붙여넣을 수 있게 남긴다
    if (mine.move && clip === mine) { mine.paths = await ops.existing(left); if (!mine.paths.length) clip = null; }
  } else if (osFiles?.length) {
    await transfer(osFiles, dest, false);
  } else {
    vscode.window.setStatusBarMessage('Hossam VSMdir: 붙여넣을 항목이 없습니다', 3000);
  }
};

// 끌어다 놓기: mode가 auto면 탐색기처럼 같은 드라이브는 이동, 다른 드라이브는 복사
async function drop(paths, dest, mode) {
  // 자기 자신이나 이미 그 폴더에 있는 항목은 뺀다
  paths = paths.filter(p => !ops.samePath(p, dest) && !ops.samePath(path.dirname(p), dest));
  if (!paths.length) return;
  const move = mode === 'move' || (mode === 'auto' && ops.sameVolume(paths[0], dest));
  await transfer(paths, dest, move);
}

// 경로를 알 수 없는 파일(탐색기·Finder에서 끌어온 경우 등)은 웹뷰가 내용을 조각으로 나눠 보낸다 (nav.js 의 sendDropped)
// m.step: 'dir' 폴더 하나, 'data' 파일 조각(first·last), 'fail' 웹뷰가 읽지 못함, 'end' 끝
// 조각마다 'next'(다음), 'skip'(이 파일은 그만), 'stop'(모두 그만)으로 답한다
async function dropData(p, m) {
  const { drops } = views.get(p);
  const d = drops.get(m.id) || { dest: m.dest, done: 0, failed: [], tops: new Map() };
  drops.set(m.id, d);
  let say = 'next';
  try {
    if (m.step === 'end') { drops.delete(m.id); return dropDone(d); }
    if (m.step === 'fail') throw new Error('내용을 읽지 못했습니다');
    const target = path.join(d.dest, ...m.rel.split('/')), top = path.join(d.dest, m.rel.split('/')[0]);
    if (!d.tops.has(top)) d.tops.set(top, !await ops.lstatOrNull(top));      // 새로 생기는 항목만 실행 취소로 되돌릴 수 있다
    if (m.step === 'dir') await fs.promises.mkdir(target, { recursive: true });
    else say = await dropChunk(d, m, target);
  } catch (e) {
    await dropHalf(d).catch(() => {});
    d.failed.push(`${m.rel}: ${errText(e)}`);
    say = 'skip';
  }
  if (views.has(p)) sendTo(p, { type: 'dropAck', id: m.id, say });
  else await dropHalf(d).catch(() => {});
}
async function dropChunk(d, m, target) {
  if (m.first) {
    status(`복사 중: ${m.rel}`);
    if (await ops.lstatOrNull(target)) {
      const a = d.all || await askConflict(m.rel);
      if (a === 'cancel') return 'stop';
      if (a === 'overwriteAll' || a === 'skipAll') d.all = a;
      if (a === 'skip' || a === 'skipAll') return 'skip';
    }
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    d.tmp = ops.tempIn(path.dirname(target));       // 다 받은 뒤에 바꿔, 받다가 멈춰도 있던 파일이 그대로 남는다
    d.file = await fs.promises.open(d.tmp, 'wx');
  }
  await d.file.writeFile(Buffer.from(m.data));
  if (!m.last) return 'next';
  await d.file.close();
  await fs.promises.rename(d.tmp, target);
  d.file = d.tmp = null;
  d.done++;
  return 'next';
}
// 받다 만 파일을 지운다
async function dropHalf(d) {
  const { file, tmp } = d;
  d.file = d.tmp = null;
  await file?.close().catch(() => {});
  if (tmp) await ops.remove(tmp);
}
async function dropDone(d) {
  await dropHalf(d);
  const made = [];
  for (const [p, isNew] of d.tops) if (isNew && await ops.lstatOrNull(p)) made.push({ t: 'trash', path: p });
  pushUndo('복사', made);
  if (d.failed.length) err(`${d.failed.length}개 항목을 복사하지 못했습니다. ${d.failed.slice(0, 5).join(', ')}${d.failed.length > 5 ? ' …' : ''}`);
  status(`파일 ${d.done}개를 복사했습니다`);
  refresh();
  trees.refresh(true);
}
A.copyPath = arg => {
  const s = arg?.path ? [arg.path] : selection();     // 트리에서 우클릭했으면 그 폴더
  if (!s.length && cwd()) s.push(cwd());              // '..' 에서는 지금 폴더
  if (!s.length) return;
  vscode.env.clipboard.writeText(s.map(p => (ops.isWin ? `"${p}"` : p)).join(os.EOL));
  vscode.window.setStatusBarMessage(`Hossam VSMdir: 경로 ${s.length}개를 복사했습니다`, 3000);
};

// 탐색기·Finder에서 열기
//  - 목록의 항목: 지금 폴더를 열고 그 항목을 선택한다 (목록과 같은 위치)
//  - 목록의 빈 곳·상위 폴더(..): 지금 폴더 자체를 연다
//  - 트리의 폴더: 그 폴더 자체를 연다
// revealFileInOS 는 폴더를 넘기면 그 상위 폴더를 열고 선택하므로, 폴더 자체를 열 때는 쓰지 않는다
function openFolderInOS(dir) {
  // explorer.exe 는 쉼표에서 경로를 나누므로 늘 따옴표로 감싼다
  if (ops.isWin) launch('explorer.exe', [`"${dir}"`], { windowsVerbatimArguments: true });
  else if (ops.isMac) launch('open', [dir]);
  else vscode.env.openExternal(vscode.Uri.file(dir));
}
A.reveal = arg => {
  if (arg?.isFile) return vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(arg.path));
  if (arg?.path) return openFolderInOS(arg.path);
  const s = isBg(arg) ? [] : selection();
  if (!s.length) return openFolderInOS(cwd());
  vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(s[0]));
};
A.openTerminalHere = arg => {
  const c = pane()?.cur;
  const dir = arg?.path || (!isBg(arg) && arg && c?.isDir && !c.up ? c.path : cwd());
  if (dir) terminalAt(dir).show();
};
A.terminal = () => terminalAt(cwd()).show();

A.props = async arg => {
  const p = isBg(arg) ? cwd() : selection()[0] || cwd();
  if (!p) return;
  try {
    const st = await fs.promises.stat(p);
    const fmt = t => new Date(t).toLocaleString('ko-KR');
    let size = st.size, extra = '';
    if (st.isDirectory()) {
      const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: '폴더 크기 계산 중', cancellable: true },
        (_, token) => ops.folderSize(p, token));
      size = r.size;
      extra = `\n내용: 파일 ${r.files.toLocaleString()}개, 폴더 ${r.dirs.toLocaleString()}개${r.partial ? ' (일부만 계산)' : ''}`;
    }
    let attrs = [];
    try { attrs = await ops.getAttrs(p); } catch { /* 무시 */ }
    const names = { R: '읽기 전용', H: '숨김', S: '시스템', A: '보관' };
    const detail = [
      `종류: ${st.isDirectory() ? '파일 폴더' : (path.extname(p).slice(1).toUpperCase() || '') + ' 파일'}`,
      `위치: ${path.dirname(p)}`,
      `크기: ${size.toLocaleString()} 바이트 (${(size / 1048576).toFixed(2)} MB)${extra}`,
      `만든 날짜: ${fmt(st.birthtimeMs)}`,
      `수정한 날짜: ${fmt(st.mtimeMs)}`,
      `액세스한 날짜: ${fmt(st.atimeMs)}`,
      `특성: ${attrs.map(a => names[a] || a).join(', ') || '없음'}`,
    ].join('\n');
    modal('Information', path.basename(p) || p, detail);
  } catch (e) { err(e); }
};

A.refresh = () => (panel ? post({ type: 'local', name: 'refresh' }) : trees.refresh(true));      // 도구 모음의 새로 고침과 같다 (드라이브·폴더 크기·트리까지)
// 폴더 트리는 사이드바에 있다. 보이면 사이드바를 닫고, 아니면 VSMdir 사이드바를 연다
A.toggleTree = () => vscode.commands.executeCommand(trees.visible() ? 'workbench.action.closeSidebar' : 'workbench.view.extension.vsmdir-bar');
A.toggleHidden = () => cfg().update('showHidden', !cfg().get('showHidden'), vscode.ConfigurationTarget.Global);
A.toggleGrid = () => cfg().update('showGrid', !cfg().get('showGrid'), vscode.ConfigurationTarget.Global);
A.toggleSystem = () => cfg().update('showSystem', !cfg().get('showSystem'), vscode.ConfigurationTarget.Global);
// 화면 안에서만 처리하는 기능 (메뉴에서 고르면 웹뷰로 넘긴다)
const LOCAL = ['editPath', 'back', 'forward', 'newTab', 'openInNewTab', 'closeTab', 'nextTab', 'prevTab',
  'filter', 'togglePreview', 'quickLook'];
for (const k of LOCAL) A[k] = () => post({ type: 'local', name: k });
for (const k of ['name', 'mtime', 'type', 'size']) A['sort_' + k] = () => post({ type: 'sort', key: k });

// F11 QCD: 자주 가는 폴더 10칸
A.qcd = () => {
  const slots = ext.globalState.get('qcd', Array(10).fill(''));
  const here = cwd();
  const qp = vscode.window.createQuickPick();
  qp.title = 'QCD - 자주 가는 폴더 (F11)';
  qp.placeholder = '번호를 고르면 이동합니다. 빈 칸을 고르면 현재 폴더를 저장합니다';
  const pin = { iconPath: new vscode.ThemeIcon('pin'), tooltip: '현재 폴더로 지정' };
  const del = { iconPath: new vscode.ThemeIcon('close'), tooltip: '지우기' };
  const build = () => { qp.items = slots.map((p, i) => ({ label: `${(i + 1) % 10}`, description: p || '(비어 있음)', i, buttons: p ? [pin, del] : [pin] })); };
  const save = () => { ext.globalState.update('qcd', slots); build(); };
  qp.onDidTriggerItemButton(e => { slots[e.item.i] = e.button === del ? '' : here; save(); });
  qp.onDidAccept(() => {
    const it = qp.selectedItems[0];
    if (!it) return;
    if (slots[it.i]) { go(slots[it.i]); qp.hide(); }
    else { slots[it.i] = here; save(); vscode.window.setStatusBarMessage(`Hossam VSMdir: QCD ${(it.i + 1) % 10}에 저장했습니다`, 3000); }
  });
  qp.onDidHide(() => qp.dispose());
  build();
  qp.show();
};

// F10 MCD: 드라이브 전체의 폴더를 훑어 이름으로 찾아 이동
const MCD_SHOW = 200;     // 한 번에 보여 주는 폴더 수. 수만 줄을 넘기면 선택 창이 느려진다
A.mcd = () => {
  const here = cwd(), home = os.homedir(), root = path.parse(here).root;
  // 지금 폴더와 홈을 먼저 읽어, 한도에 걸려도 자주 쓰는 폴더는 빠지지 않게 한다. 지금 폴더가 홈을 품고 있으면 홈이 먼저
  const roots = (ops.isInside(home, here) ? [home, here, root] : [here, home, root]).filter(d => ops.isInside(d, root));
  const qp = vscode.window.createQuickPick();
  qp.placeholder = '폴더 이름 일부를 입력하세요';
  qp.matchOnDescription = true;
  const reload = { iconPath: new vscode.ThemeIcon('refresh'), tooltip: '폴더 목록 다시 읽기' };
  qp.buttons = [reload];
  let index, src, shown;
  const show = typed => {
    const { total, paths } = index.search(qp.value, MCD_SHOW);
    if (!qp.value && !paths.includes(here)) paths.unshift(here);
    qp.title = `MCD - ${root}` + (index.cut ? ` · 폴더 ${index.size.toLocaleString()}개까지만 읽음` : '')
      + (total > MCD_SHOW ? ` · ${total.toLocaleString()}개 중 ${MCD_SHOW}개 표시` : '');
    const key = paths.join('\n');
    if (key === shown) return;
    shown = key;
    const keep = typed ? undefined : qp.activeItems[0]?.dest || here;     // 읽는 동안 늘어난 목록으로 바꿔도 고른 줄을 지킨다
    qp.keepScrollPosition = !typed;
    // 걸러 내기는 index.search 가 하므로 선택 창이 다시 거르지 않게 한다
    qp.items = paths.map(d => ({ label: '$(folder) ' + plain(path.basename(d) || d), description: plain(d), dest: d, alwaysShow: true }));
    const active = qp.items.find(x => x.dest === keep);
    if (active) qp.activeItems = [active];
  };
  const scan = async () => {
    src?.cancel();
    const mine = src = new vscode.CancellationTokenSource();
    index = new ops.DirIndex();
    qp.busy = true;
    const timer = setInterval(show, 500);
    await ops.scanDirs(roots, mine.token, index);
    clearInterval(timer);
    if (mine.token.isCancellationRequested) return;
    mcdCache.set(root, { index, from: roots[0] });
    qp.busy = false;
    show();
  };
  qp.onDidChangeValue(() => show(true));
  qp.onDidTriggerButton(scan);
  qp.onDidAccept(() => { const it = qp.selectedItems[0]; if (it) { go(it.dest); qp.hide(); } });
  qp.onDidHide(() => { src?.cancel(); qp.dispose(); });
  // 한도에 걸린 목록에는 지금 폴더 아래가 빠졌을 수 있다. 그때는 지금 폴더부터 다시 읽는다
  const cached = mcdCache.get(root);
  if (cached && (!cached.index.cut || ops.isInside(here, cached.from))) index = cached.index;
  else scan();
  show();
  qp.show();
};

// Ctrl+I 파일 찾기
A.find = async () => {
  const root = cwd();
  const pattern = await vscode.window.showInputBox({ title: '파일 찾기', prompt: `${root} 아래에서 찾습니다. * ? 사용 가능`, value: ext.globalState.get('lastFind', '') });
  if (!pattern) return;
  ext.globalState.update('lastFind', pattern);
  const qp = vscode.window.createQuickPick();
  qp.title = `찾기: ${pattern}`;
  qp.placeholder = '결과를 고르면 그 폴더로 이동합니다';
  qp.matchOnDescription = true;
  qp.busy = true;
  qp.show();
  const src = new vscode.CancellationTokenSource();
  qp.onDidHide(() => { src.cancel(); qp.dispose(); });
  const found = [];
  let timer;
  const show = () => { qp.items = found.map(f => ({ label: `$(${f.isDir ? 'folder' : 'file'}) ${plain(f.name)}`, description: plain(f.dir), f })); };
  qp.onDidAccept(() => { const it = qp.selectedItems[0]; if (it) { go(it.f.dir, state.active, it.f.name); qp.hide(); } });
  await ops.findFiles(root, pattern, src.token, f => { found.push(f); clearTimeout(timer); timer = setTimeout(show, 150); });
  clearTimeout(timer);
  if (src.token.isCancellationRequested) return;
  show();
  qp.busy = false;
  qp.title = `찾기: ${pattern} - ${found.length}개`;
};

// '/' 명령행
A.cmdline = () => {
  const hist = ext.globalState.get('cmdHistory', []);
  const qp = vscode.window.createQuickPick();
  qp.title = `명령 실행 - ${cwd()}`;
  qp.placeholder = '명령을 입력하고 Enter. %F 현재 파일, %S 표시한 파일, %D 현재 폴더';
  // 친 명령을 맨 위에 두고 고른 상태로 둔다. 화살표로 기록을 고르면 그 줄을 실행한다
  const item = cmd => ({ label: plain(cmd), cmd, alwaysShow: true });
  qp.items = hist.map(item);
  qp.onDidChangeValue(v => {
    const cmd = v.trim(), like = hist.filter(h => h !== cmd && h.toLowerCase().includes(cmd.toLowerCase()));
    qp.items = cmd ? [{ ...item(cmd), description: '입력한 명령' }, ...like.map(item)] : hist.map(item);
    qp.activeItems = qp.items.slice(0, 1);
  });
  qp.onDidAccept(() => {
    const cmd = qp.selectedItems[0]?.cmd || qp.value.trim();
    qp.hide();
    if (!cmd) return;
    ext.globalState.update('cmdHistory', [cmd, ...hist.filter(h => h !== cmd)].slice(0, 30));
    runUserCommand(cmd);
  });
  qp.onDidHide(() => qp.dispose());
  qp.show();
};

// F2~F9 사용자 기능키
A.fkey = n => {
  const def = (cfg().get('functionKeys') || {})['F' + n];
  if (!def || !def.command) {
    vscode.window.showInformationMessage(`F${n}에 지정된 명령이 없습니다.`, '설정 열기')
      .then(b => b && vscode.commands.executeCommand('workbench.action.openSettings', 'vsmdir.functionKeys'));
    return;
  }
  runUserCommand(def.command);
};

for (let n = 2; n <= 9; n++) A['fkey' + n] = () => A.fkey(n);

// Ctrl+A 압축, Ctrl+M 압축 후 원본 삭제
async function compress(removeOriginals) {
  const s = selection(), dir = cwd(), marked = treeFile ? [] : s;
  if (!s.length) return;
  const def = (s.length === 1 ? path.parse(s[0]).name : path.basename(dir)) + '.zip';
  const typed = await vscode.window.showInputBox({
    title: removeOriginals ? '압축 후 원본 삭제' : 'ZIP 파일로 압축', value: def, valueSelection: [0, def.length - 4], validateInput: ops.nameError,
  });
  if (!typed) return;
  const name = ops.archiveName(typed), out = path.join(dir, name);
  if (taken(out) && await modal('Warning', `'${name}'이(가) 이미 있습니다. 덮어쓸까요?`, '', '덮어쓰기') !== '덮어쓰기') return;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `압축 중: ${name}`, cancellable: true },
      (_, token) => ops.compress(dir, s.map(p => path.basename(p)), out, token));
    if (removeOriginals) await trash(s);
    pushUndo(removeOriginals ? '압축 후 원본 삭제' : '압축', [{ t: 'trash', path: out }], removeOriginals);
    unmark(marked);
  } catch (e) { err(e); }
  refresh({ pane: state.active, name });
}
A.compress = () => compress(false);
A.compressMove = () => compress(true);

// Ctrl+X 압축 풀기
A.extract = async () => {
  const c = treeFile ? { name: path.basename(treeFile), path: treeFile } : pane()?.cur;
  if (!c || c.isDir || !ops.isArchive(c.name)) { vscode.window.setStatusBarMessage('Hossam VSMdir: 압축 파일에서 사용하세요', 3000); return; }
  const marked = treeFile ? [] : pane().marked;
  const dir = cwd(), base = path.parse(c.name).name.replace(/\.tar$/i, '');
  const dest = await pickFolder(`압축 풀기 - ${c.name}`, [
    { label: '$(folder) 여기에 풀기', description: dir, dest: dir },
    { label: `$(new-folder) '${base}' 폴더에 풀기`, description: path.join(dir, base), dest: path.join(dir, base) },
  ]);
  if (!dest) return;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `압축 푸는 중: ${c.name}`, cancellable: true }, (_, token) => ops.extract(c.path, dest, askConflict, token));
    pushUndo('압축 풀기', [], true);
    unmark(marked);
  } catch (e) { err(e); }
  refresh(ops.samePath(path.dirname(dest), dir) ? { pane: state.active, name: path.basename(dest) } : undefined);
};

// ---------------------------------------------------------------- 일괄 이름 바꾸기
// 패턴: [N] 원래 이름(확장자 뺀), [E] 확장자(점 포함), [C] 번호, [C3] 세 자리 번호
// 찾아 바꾸기: 정규식. 바꿀 말에 $1 처럼 묶음을 쓸 수 있다
function applyPattern(pat, name, i) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  // 한 번에 바꾼다. 차례로 바꾸면 이름에 든 [C] 나 $& 도 바뀐다
  return pat.replace(/\[(?:(N)|(E)|C(\d?))\]/gi, (_, n, e, w) => (n ? base : e ? ext : String(i + 1).padStart(+w || 1, '0')));
}
A.batchRename = async () => {
  const srcs = selection();
  if (!srcs.length) return vscode.window.setStatusBarMessage('Hossam VSMdir: 이름을 바꿀 항목을 표시하세요', 3000);
  const names = srcs.map(p => (ops.isMac ? path.basename(p).normalize('NFC') : path.basename(p)));     // 풀어쓴 한글도 정규식에 맞게
  const mode = await vscode.window.showQuickPick([
    { label: '$(symbol-string) 패턴으로 바꾸기', description: '[N] 이름 · [E] 확장자 · [C] 번호 · [C3] 세 자리 번호', v: 'pattern' },
    { label: '$(regex) 찾아 바꾸기', description: '정규식, 바꿀 말에 $1 사용 가능', v: 'regex' },
  ], { title: `일괄 이름 바꾸기 - ${srcs.length}개 항목` });
  if (!mode) return;
  let make;
  if (mode.v === 'pattern') {
    const pat = await vscode.window.showInputBox({
      title: '패턴', value: '[N][E]', prompt: '예: 사진_[C3][E] → 사진_001.jpg',
      validateInput: v => (!v.trim() ? '패턴을 입력하세요' : { message: `${names[0]} → ${applyPattern(v, names[0], 0)}`, severity: vscode.InputBoxValidationSeverity.Info }),
    });
    if (!pat) return;
    make = (n, i) => applyPattern(pat, n, i);
  } else {
    let re;
    const find = await vscode.window.showInputBox({
      title: '찾을 말 (정규식)', prompt: '예: \\s+ (공백), ^IMG_',
      validateInput: v => { try { new RegExp(v); return v ? null : '찾을 말을 입력하세요'; } catch (e) { return e.message; } },
    });
    if (!find) return;
    re = new RegExp(find, 'g');
    const to = await vscode.window.showInputBox({
      title: '바꿀 말', value: '',
      validateInput: v => ({ message: `${names[0]} → ${names[0].replace(re, v)}`, severity: vscode.InputBoxValidationSeverity.Info }),
    });
    if (to === undefined) return;
    make = n => n.replace(re, to);
  }
  // 이름이 그대로인 항목도 겹치는지 함께 본다
  const all = srcs.map((p, i) => ({ from: p, to: path.join(path.dirname(p), make(names[i], i)), same: make(names[i], i) === names[i] })), plan = all.filter(x => !x.same);
  if (!plan.length) return vscode.window.setStatusBarMessage('Hossam VSMdir: 바뀌는 이름이 없습니다', 3000);
  const bad = srcs.map((_, i) => make(names[i], i)).find((n, i) => !all[i].same && ops.nameError(n));
  if (bad !== undefined) return err(`${ops.nameError(bad)}: ${bad}`);
  const dup = all.find((x, i) => all.findIndex(y => ops.samePath(y.to, x.to)) !== i);
  if (dup) return err(`같은 이름이 둘 이상 생깁니다: ${path.basename(dup.to)}`);
  const clash = plan.find(x => taken(x.to) && !srcs.some(s => ops.samePath(s, x.to)));
  if (clash) return err(`같은 이름의 파일이 이미 있습니다: ${path.basename(clash.to)}`);
  const ok = await vscode.window.showQuickPick(
    [{ label: '$(check) 이름 바꾸기 실행', go: true }, ...plan.map(x => ({ label: plain(`${path.basename(x.from)}  →  ${path.basename(x.to)}`) }))],
    { title: `미리보기 - ${plan.length}개 이름이 바뀝니다` });
  if (!ok?.go) return;
  try {
    await ops.renameAll(plan);
    pushUndo('일괄 이름 바꾸기', plan.map(x => ({ t: 'rename', from: x.from, to: x.to })));
  } catch (e) { err(e); }
  refresh({ pane: state.active, name: path.basename(plan[0].to) });
};

// ---------------------------------------------------------------- 폴더 크기 계산
A.folderSizes = async () => {
  const dir = cwd(), view = panel;
  if (!dir) return;
  let names = [];
  try { names = (await ops.readEntries(dir)).filter(d => d.isDirectory()).map(d => d.name); }
  catch (e) { return err(e); }
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: '폴더 크기 계산 중', cancellable: true }, async (progress, token) => {
    let done = 0;
    const queue = [...names];
    const worker = async () => {
      while (queue.length && !token.isCancellationRequested) {
        const n = queue.shift(), full = path.join(dir, n);
        try { const r = await ops.folderSize(full, token); if (!r.partial) sendTo(view, { type: 'dirSize', path: full, size: r.size }); } catch { /* 열 수 없는 폴더 */ }
        progress.report({ message: `${++done}/${names.length}  ${n}`, increment: 100 / names.length });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  });
  sendTo(view, { type: 'dirSizesDone' });
};

// ---------------------------------------------------------------- 미리보기
const IMG = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg', '.ico', '.avif'];
const MEDIA = { '.mp4': 'video', '.webm': 'video', '.mov': 'video', '.mp3': 'audio', '.wav': 'audio', '.ogg': 'audio', '.m4a': 'audio', '.flac': 'audio' };
async function preview(view, p) {
  const info = { name: path.basename(p), path: p };
  try {
    const st = await fs.promises.stat(p);
    Object.assign(info, { size: st.size, mtime: st.mtimeMs, isDir: st.isDirectory() });
    if (st.isDirectory()) {
      const ents = await fs.promises.readdir(p, { withFileTypes: true }).catch(() => []);
      return { ...info, kind: 'dir', dirs: ents.filter(d => d.isDirectory()).length, files: ents.filter(d => !d.isDirectory()).length };
    }
    if (!st.isFile()) return { ...info, kind: 'info' };        // 파이프 같은 특수 파일은 읽으면 끝없이 기다린다
    const x = path.extname(p).toLowerCase();
    const uri = () => view.webview.asWebviewUri(vscode.Uri.file(p)).toString();
    if (IMG.includes(x)) return { ...info, kind: 'image', uri: uri() };
    if (MEDIA[x]) return { ...info, kind: MEDIA[x], uri: uri() };
    if (x === '.pdf') return { ...info, kind: 'pdf', uri: uri() };      // 웹뷰에서 pdf.js 로 그린다
    const text = await ops.readText(p, 65536);
    return text === null ? { ...info, kind: 'info' } : { ...info, kind: 'text', text, cut: st.size > 65536 };
  } catch (e) { return { ...info, kind: 'error', message: errText(e) }; }
}

// F12 메뉴, F1 도움말: 모든 동작과 단축키
const MENU = [
  ['open', 'go-to-file', '열기·실행'], ['view', 'eye', '편집기로 보기'],
  ['copy', 'copy', '복사'], ['move', 'arrow-right', '이동'], ['delete', 'trash', '삭제'],
  ['rename', 'edit', '이름 바꾸기'], ['mkdir', 'new-folder', '새 폴더'], ['newFile', 'new-file', '새 파일'],
  ['attrib', 'symbol-property', '속성 바꾸기'],
  ['clipCopy', 'files', '클립보드에 복사'], ['clipCut', 'scissors', '잘라내기'], ['paste', 'clippy', '붙여넣기'],
  ['compress', 'file-zip', 'ZIP 파일로 압축'], ['compressMove', 'file-zip', '압축 후 원본 삭제'], ['extract', 'package', '압축 풀기'],
  ['mcd', 'list-tree', 'MCD - 폴더 찾아 이동'], ['qcd', 'bookmark', 'QCD - 자주 가는 폴더'], ['find', 'search', '파일 찾기'],
  ['cmdline', 'terminal-cmd', '명령 실행'], ['terminal', 'terminal', '터미널 보기'],
  ['openWorkspace', 'root-folder', 'VS Code 작업 영역으로 열기'], ['revealActive', 'target', '편집 중인 파일 위치로 이동'],
  ['searchInFolder', 'search-fuzzy', '이 폴더에서 검색'], ['openBeside', 'split-horizontal', '옆에 열기'],
  ['gitDiff', 'git-compare', 'Git 변경 내용 보기'], ['gitStage', 'add', 'Git 스테이징'], ['gitDiscard', 'discard', 'Git 변경 되돌리기'],
  ['copyPath', 'link', '경로 복사'], ['reveal', 'folder-opened', ops.isMac ? 'Finder에서 보기' : '파일 탐색기에서 표시'],
  ['props', 'info', ops.isMac ? '정보 가져오기' : '속성'],
  ['refresh', 'refresh', '새로 고침'], ['addFavorite', 'star-add', '즐겨찾기에 추가'], ['toggleGrid', 'table', '격자 보이기 켜기·끄기'], ['toggleTree', 'layout-sidebar-left', '폴더 트리(사이드바) 열기·닫기'],
  ['editPath', 'edit', '경로 직접 입력'], ['toggleHidden', 'eye', '숨김 항목 표시 켜기·끄기'],
  ...(ops.isWin ? [['toggleSystem', 'shield', '시스템 항목 표시 켜기·끄기']] : []),
  ['undo', 'discard', '실행 취소'], ['quickLook', 'eye', '훑어보기 (Quick Look)'], ['openWith', 'link-external', '다른 앱으로 열기'],
  ['revealInExplorer', 'files', 'VS Code 탐색기에서 보기'], ['newWindow', 'empty-window', '새 창 (옆 칸)'], ['groupBy', 'group-by-ref-type', '그룹으로 묶기'],
  ['focusTree', 'list-tree', '사이드바 트리로 포커스'],
  ['back', 'arrow-left', '뒤로'], ['forward', 'arrow-right', '앞으로'],
  ['newTab', 'add', '새 탭'], ['openInNewTab', 'link-external', '새 탭에서 열기'], ['closeTab', 'close', '탭 닫기'],
  ['nextTab', 'chevron-right', '다음 탭'], ['prevTab', 'chevron-left', '이전 탭'],
  ['filter', 'filter', '목록 필터'], ['togglePreview', 'open-preview', '미리보기 창 열기·닫기'],
  ['batchRename', 'replace-all', '일괄 이름 바꾸기'], ['folderSizes', 'database', '폴더 크기 계산'],
  ['manual', 'question', '도움말 (사용법)'], ['feedback', 'feedback', '불편한 점 보내기'],
];
// 기능키 막대(Mdir 맨 아랫줄): F1~F12 마다 연결된 동작과 짧은 이름. F2~F9 사용자 명령은 vsmdir.functionKeys 의 title
function fkeyBar() {
  const k = keys(), user = cfg().get('functionKeys') || {};
  const title = { menu: '메뉴', open: '열기', parent: '상위 폴더', openTerminalHere: '터미널에서 열기', mark: '표시', clearMarks: '표시 풀기', selectAll: '모두 선택', ...Object.fromEntries(MENU.map(([id, , t]) => [id, t])) };
  return Array.from({ length: 12 }, (_, i) => {
    const f = 'F' + (i + 1);
    const act = Object.keys(k).find(a => String(k[a] || '').split(',').some(s => s.trim().toUpperCase() === f));
    const label = !act ? '' : /^fkey\d$/.test(act) ? (user[f]?.title || user[f.toLowerCase()]?.title || '') : (title[act] || act).replace(/ - .*| \(.*\)|·.*/g, '');
    return { key: f, act: act || '', label };
  });
}
const keyOf = id => String(keys()[id] || '').replace(/\bMod\b/gi, ops.isMac ? 'Cmd' : 'Ctrl');
A.menu = async () => {
  const items = MENU.map(([id, icon, label]) => ({ label: `$(${icon}) ${label}`, description: keyOf(id), id }));
  const k = id => keyOf(id) || '없음';
  items.push({ label: '', kind: vscode.QuickPickItemKind.Separator },
    { label: '$(info) 이동 키', description: `↑↓ PgUp PgDn Home End · 상위 폴더 ${k('parent')} · 표시 ${k('mark')} · 글자 입력 빠른 이동`, id: '' },
    { label: '$(keyboard) 키 바꾸기', description: 'Hossam VSMdir › Keys 설정', id: 'keys' },
    { label: '$(settings-gear) 설정 열기', description: 'F2~F9 사용자 명령, 레이아웃 등', id: 'settings' });
  const pick = await vscode.window.showQuickPick(items, { title: 'Hossam VSMdir 메뉴', placeHolder: '실행할 기능을 고르세요', matchOnDescription: true });
  if (!pick || !pick.id) return;
  if (pick.id === 'settings') return vscode.commands.executeCommand('workbench.action.openSettings', 'vsmdir');
  if (pick.id === 'keys') return vscode.commands.executeCommand('workbench.action.openSettings', 'vsmdir.keys');
  return run(pick.id, []);
};
// 명령 팔레트의 '단축키·메뉴 보기': 창이 닫혀 있으면 먼저 연다
A.help = async () => { if (!panel) await openPanel(); return A.menu(); };
A.manual = () => vscode.env.openExternal(vscode.Uri.parse('https://hossam.kr/apps/hossam-vsmdir/manual.html'));
A.feedback = () => feedback.open();

// ---------------------------------------------------------------- 웹뷰
function activate(context) {
  ext = context;
  feedback = new FeedbackPanel(context);
  context.subscriptions.push(feedback);
  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg('vsmdir.show', () => openPanel());
  // 앞에 떠 있으면 닫고, 아니면 사이드바 트리와 함께 연다
  reg('vsmdir.toggle', async () => {
    if (panel && panel.active) return panel.dispose();
    if (!trees.visible()) await vscode.commands.executeCommand('workbench.view.extension.vsmdir-bar');
    openPanel();
  });
  // 사이드바 트리: 활동 막대 아이콘으로 보기를 열면 목록(편집기 탭)도 연다
  // 워크스페이스(ws)·즐겨찾기(fav)·파일 시스템(fs) 세 보기가 위아래로 놓이고 저마다 접고 편다
  trees = createTrees(context, {
    groups: treeGroups, drop, onError: noticeBlocked,
    shown: d => (!d.hidden || cfg().get('showHidden')) && (!d.system || cfg().get('showSystem')),
    onVisible: () => { if (!panel) openPanel(true); },
  });
  // 사이드바 트리에서 Cmd/Ctrl+V: 트리에서 고른 폴더에 붙여넣는다
  // 트리의 파일에서 부른 명령: 명령이 대상을 정하는 동안(첫 await 전까지) 그 파일을 대상으로 삼고, 파일을 바꾸는 명령이면 끝난 뒤 트리를 다시 그린다
  const CHANGES = ['rename', 'delete', 'copy', 'move', 'compress', 'extract', 'attrib'];
  const onTreeFile = (k, a) => {
    if (!a[0]?.isFile) return run(k, a);
    treeFile = a[0].path;
    let r;
    try { r = run(k, a); } finally { treeFile = null; }
    return CHANGES.includes(k) ? Promise.resolve(r).finally(() => trees.refresh(true)) : r;
  };
  reg('vsmdir.treePaste', () => { const n = trees.selection(); if (n && !n.isGroup) return run('paste', [n]); });
  context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => trees.refresh()));
  // 트리에서 폴더를 누르면 목록이 그 폴더로 간다. 포커스는 트리에 남겨 키보드로 계속 고를 수 있게 한다
  // 파일을 누르면 목록에서 Enter 를 누른 것처럼 연다
  reg('vsmdir.treeOpen', n => {
    if (!n?.path) return;
    treePick = n.isFile ? path.dirname(n.path) : n.path;
    if (n.isFile) return openItem(n.path);
    if (panel) { go(n.path, state.active, undefined, true); panel.reveal(panel.viewColumn, true); return; }
    pendingReveal = { dir: n.path, noFocus: true };
    openPanel(true);
  });
  // 사이드바 트리에서 Tab: 목록으로 포커스를 돌려준다 (목록에서 Tab 은 트리로)
  reg('vsmdir.focusList', () => { if (!panel) return; panel.reveal(panel.viewColumn, false); post({ type: 'focusList' }); });
  for (const k of Object.keys(A)) reg('vsmdir.' + k, (...a) => onTreeFile(k, a));
  // 우클릭 메뉴에서 운영체제마다 이름만 다른 항목
  reg('vsmdir.trash', a => onTreeFile('delete', [a]));
  reg('vsmdir.revealMac', a => run('reveal', [a]));
  reg('vsmdir.propsMac', a => onTreeFile('props', [a]));
  // VS Code 탐색기 우클릭: VSMdir에서 열기
  // (사이드바 트리의 파일 우클릭에서도 부른다. 그때는 마디의 path)
  reg('vsmdir.openInVSMdir', uri => (uri?.fsPath || uri?.isFile ? revealPath(uri.fsPath || uri.path) : A.revealActive()));

  // Git 상태가 바뀌면 보고 있는 폴더의 표시를 다시 보낸다
  git.init(() => {
    for (const [p, v] of views) v.state.panes.forEach((q, i) => q?.path && sendTo(p, { type: 'git', pane: i, path: q.path, git: git.statusOf(q.path) }));
  });
  context.subscriptions.push({ dispose: git.dispose });

  context.subscriptions.push(
    // 아이콘 테마나 색 테마(밝은·어두운)가 바뀌면 아이콘을 다시 보낸다
    vscode.window.onDidChangeActiveColorTheme(sendIconTheme),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('workbench.iconTheme')) sendIconTheme();
      if (e.affectsConfiguration('vsmdir.keys') || e.affectsConfiguration('vsmdir.keyPreset')) { broadcast({ type: 'keys', keys: keys() }); broadcast({ type: 'look', ...look() }); }
      if (['showGrid', 'fonts', 'showFunctionKeyBar', 'typeColors', 'functionKeys'].some(k => e.affectsConfiguration('vsmdir.' + k))) broadcast({ type: 'look', ...look() });
      if (e.affectsConfiguration('vsmdir.showHidden') || e.affectsConfiguration('vsmdir.showSystem')) { broadcast({ type: 'view', ...viewOpts() }); trees.refresh(); }
    }),
    vscode.window.onDidChangeActiveTextEditor(ed => { if (ed?.document.uri.scheme === 'file') lastEditorFile = ed.document.uri.fsPath; }),
    vscode.window.onDidCloseTerminal(t => { busyTerms.delete(t); for (const [k, v] of terminals) if (v === t) terminals.delete(k); }),
    // VS Code 1.93 부터 있다
    ...(vscode.window.onDidStartTerminalShellExecution ? [
      vscode.window.onDidStartTerminalShellExecution(e => busyTerms.add(e.terminal)),
      vscode.window.onDidEndTerminalShellExecution(e => busyTerms.delete(e.terminal)),
    ] : []),
  );
}

const sendIconTheme = () => { for (const p of views.keys()) sendTo(p, { type: 'iconTheme', theme: iconTheme.load(p.webview) }); };

// opts.newWindow: 지금 창은 두고 편집기 옆 칸에 VSMdir 창을 하나 더 연다 (Finder 새 윈도우). opts.start: 시작 폴더
async function openPanel(preserveFocus = false, opts = {}) {
  if (panel && !opts.newWindow) {
    panel.reveal(panel.viewColumn || vscode.ViewColumn.One, preserveFocus);
    return;
  }
  const media = vscode.Uri.joinPath(ext.extensionUri, 'media');
  const codicons = vscode.Uri.joinPath(ext.extensionUri, 'media', 'codicons');      // npm run vendor 로 복사
  // 네트워크 서버(\\서버\공유)의 그림·PDF·동영상도 보이게, 사용자가 VS Code에서 허용한 서버를 더한다
  // 웹뷰는 이 주소를 서버별로 가리지 못한다. 허용하지 않은 서버는 VS Code가 파일을 읽을 때 막는다
  const sec = vscode.workspace.getConfiguration('security');
  let uncHosts = ops.isWin ? sec.get('allowedUNCHosts') || [] : [];
  if (ops.isWin && !uncHosts.length && sec.get('restrictUNCAccess') === false) uncHosts = ['localhost'];      // 서버를 가리지 않게 설정함
  // 창을 연 뒤에 꽂은 드라이브도 보이게 모든 드라이브 문자를 넣는다
  const drives = ops.isWin ? Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i) + ':\\') : ['/'];
  const p = vscode.window.createWebviewPanel(VIEW, 'Hossam VSMdir', { viewColumn: opts.newWindow ? vscode.ViewColumn.Beside : vscode.ViewColumn.One, preserveFocus }, {
    enableScripts: true, retainContextWhenHidden: true,
    localResourceRoots: [
      media, codicons, ...iconTheme.extensionRoots(), vscode.Uri.file(os.tmpdir()),
      ...drives.map(d => vscode.Uri.file(d)), ...uncHosts.map(h => vscode.Uri.from({ scheme: 'file', authority: h, path: '/' })),
    ],
  });
  views.set(p, { state: { active: 0, panes: [] }, start: opts.start, extra: !!opts.newWindow, drops: new Map() });
  setCurrent(p);
  p.iconPath = vscode.Uri.joinPath(media, 'vsmdir.svg');
  p.webview.html = html(p.webview, media, codicons);
  p.webview.onDidReceiveMessage(m => onMessage(p, m));
  p.onDidChangeViewState(e => { if (e.webviewPanel.active) { setCurrent(p); trees.reveal(cwd()); } });
  p.onDidDispose(() => {
    const v = views.get(p);
    v.watcher?.close();
    clearTimeout(v.timer);
    for (const d of v.drops.values()) dropHalf(d).catch(() => {});
    views.delete(p);
    if (panel === p) {
      const rest = [...views.keys()];
      if (rest.length) setCurrent(rest[rest.length - 1]);
      else { panel = undefined; state = { active: 0, panes: [] }; }
    }
    vscode.commands.executeCommand('setContext', 'vsmdir.inputFocus', false);
  });
}
A.newWindow = () => openPanel(false, { newWindow: true, start: cwd() });

// ---------------------------------------------------------------- 폴더 감시 (자동 새로 고침)
// 창마다 보고 있는 폴더 하나를 감시한다. 다른 프로그램이 파일을 바꾸면 목록을 다시 읽고,
// 항목이 생기거나 없어지면 사이드바 트리도 다시 그린다
let treeTimer;
function watchDir(p, dir) {
  const v = views.get(p);
  if (!v || (v.watchDir && ops.samePath(v.watchDir, dir))) return;
  const stop = () => { v.watcher?.close(); v.watcher = v.watchDir = null; };
  // 파일이 끊임없이 바뀌는 폴더(내려받는 중)도 적어도 3초에 한 번은 새로 고친다
  const reload = wait => {
    v.since ||= Date.now();
    clearTimeout(v.timer);
    v.timer = setTimeout(() => { v.since = 0; sendTo(p, { type: 'refresh', noFocus: true }); }, Math.max(0, Math.min(wait, v.since + 3000 - Date.now())));
  };
  stop();
  v.watchDir = dir;
  try {
    v.watcher = fs.watch(dir, (ev, name) => {
      // 폴더 자체가 지워졌거나 이름이 바뀜. 새로 고친 뒤 다시 감시한다
      // Windows는 이때 전체 경로를 끝없이 보내고, 감시를 닫아야 폴더가 다 지워진다
      if (name && path.basename(name) === path.basename(dir)) stop();
      reload(300);
      if (ev === 'rename' && name) treeTimer ||= setTimeout(() => { treeTimer = null; trees.refresh(true); }, 1000);
    });
    v.watcher.on('error', () => { stop(); reload(3000); });
  } catch { /* 감시할 수 없는 폴더 (권한 등) */ }
}

// 드라이브 선택 상자의 목록과 남은 공간. 답이 늦는 드라이브가 있을 수 있어 따로 보낸다
async function sendDrives(p) {
  sendTo(p, { type: 'drives', drives: await Promise.all((await ops.drives()).map(async d => ({ path: d, disk: await ops.diskOf(d) }))) });
}

// 폴더별 정렬 (Finder처럼 폴더마다 기억). 오래된 것부터 지워 300개까지만 둔다
const folderSort = dir => (ext.globalState.get('folderSort') || {})[ops.key(dir)] || null;
function saveFolderSort(dir, sort) {
  const all = { ...(ext.globalState.get('folderSort') || {}) };
  delete all[ops.key(dir)];
  all[ops.key(dir)] = sort;
  const ks = Object.keys(all);
  for (const k of ks.slice(0, Math.max(0, ks.length - 300))) delete all[k];
  ext.globalState.update('folderSort', all);
}

// 최근 폴더 10개 (사이드바 트리의 '최근 폴더' 묶음)
function addRecent(dir) {
  const list = ext.globalState.get('recent', []);
  if (list[0] && ops.samePath(list[0], dir)) return;
  ext.globalState.update('recent', [dir, ...list.filter(x => !ops.samePath(x, dir))].slice(0, 10));
  trees.refreshGroup('recent');
}

// 그룹으로 묶기: 없음 · 종류 · 수정한 날짜. 모든 창에 같이 적용하고 기억한다
A.groupBy = async () => {
  const cur = ext.globalState.get('groupBy', 'none');
  const pick = await vscode.window.showQuickPick([
    { label: '묶지 않음', v: 'none' }, { label: '종류', v: 'type' }, { label: '수정한 날짜', v: 'date' },
  ].map(x => ({ ...x, description: x.v === cur ? '지금' : '' })), { title: '그룹으로 묶기' });
  if (!pick) return;
  ext.globalState.update('groupBy', pick.v);
  broadcast({ type: 'groupBy', mode: pick.v });
};

// 다른 앱으로 열기: Mac은 그 파일을 열 수 있는 앱 목록, Windows는 '연결 프로그램' 창
A.openWith = async () => {
  const f = selection().find(p => !isDirPath(p)) || selection()[0];
  if (!f) return;
  // OpenAs_RunDLL 은 뒤에 오는 글자를 통째로 경로로 읽는다. 따옴표로 감싸면 찾지 못한다
  if (ops.isWin) return launch('rundll32', ['shell32.dll,OpenAs_RunDLL', f], { windowsVerbatimArguments: true });
  if (!ops.isMac) return status('이 운영체제에서는 지원하지 않습니다');
  let apps = [];
  try { apps = await ops.appsFor(f); } catch { /* 목록을 못 얻으면 찾아보기만 */ }
  const pick = await vscode.window.showQuickPick([
    ...apps.map((a, i) => ({ label: path.basename(a, '.app'), description: i === 0 ? '기본 앱' : path.dirname(a), app: a })),
    { label: '$(folder-opened) 다른 앱 찾아보기…', browse: true },
  ], { title: `다음으로 열기 - ${path.basename(f)}` });
  if (!pick) return;
  let app = pick.app;
  if (pick.browse) {
    const r = await vscode.window.showOpenDialog({ defaultUri: vscode.Uri.file('/Applications'), canSelectFiles: true, canSelectFolders: false, filters: { '앱': ['app'] }, openLabel: '열기' });
    app = r && r[0].fsPath;
  }
  if (app) launch('open', ['-a', app, f]);
};

// VS Code 탐색기에서 보기: 작업 영역 안의 항목이면 VS Code 탐색기에서 선택해 보여 준다
A.revealInExplorer = arg => {
  const p = arg?.path || (isBg(arg) ? cwd() : selection()[0] || cwd());
  if (!p) return;
  if (!vscode.workspace.getWorkspaceFolder(vscode.Uri.file(p))) return status('VS Code 작업 영역 밖의 항목입니다');
  vscode.commands.executeCommand('revealInExplorer', vscode.Uri.file(p));
};
A.focusTree = () => trees.focus();

const viewOpts = () => ({ showHidden: !!cfg().get('showHidden'), showSystem: !!cfg().get('showSystem') });
// 화면 모양: 격자, 영역별 글꼴·크기
const AREAS = ['toolbar', 'pathbar', 'list', 'status'];
const look = () => ({
  grid: !!cfg().get('showGrid'),
  fkeyBar: cfg().get('showFunctionKeyBar') !== false,
  typeColors: cfg().get('typeColors') !== false,
  fkeys: fkeyBar(),
  fonts: Object.fromEntries(AREAS.map(a => [a, { family: String(cfg().get(`fonts.${a}.family`) || '').trim(), size: Number(cfg().get(`fonts.${a}.size`)) || 0 }])),
});

// ---------------------------------------------------------------- 즐겨찾기
// 처음에는 홈·바탕 화면·문서·다운로드·사진을 넣어 두고, 사용자가 더하고 뺀다
const SPECIAL = [['홈', 'home', ''], ['바탕 화면', 'device-desktop', 'Desktop'], ['문서', 'file-text', 'Documents'],
  ['다운로드', 'cloud-download', 'Downloads'], ['사진', 'file-media', 'Pictures']];
function favorites() {
  const saved = ext.globalState.get('favorites');
  return saved || SPECIAL.map(([, , rel]) => path.join(os.homedir(), rel)).filter(p => fs.existsSync(p));
}
async function setFavorites(list) {
  await ext.globalState.update('favorites', list);
  trees.refresh();
}
// 대상: 트리에서 우클릭한 폴더 → 목록에서 우클릭한 폴더 → 커서의 폴더 → 지금 폴더
function folderArg(arg) {
  if (arg?.path) return arg.path;
  const c = pane()?.cur;
  if (!isBg(arg) && c?.isDir && !c.up) return c.path;
  return cwd();
}
A.addFavorite = async arg => {
  const p = folderArg(arg);
  if (!p) return;
  const list = favorites();
  if (list.some(x => ops.samePath(x, p))) return vscode.window.setStatusBarMessage(`Hossam VSMdir: 이미 즐겨찾기에 있습니다 - ${p}`, 3000);
  await setFavorites([...list, p]);
  vscode.window.setStatusBarMessage(`Hossam VSMdir: 즐겨찾기에 추가했습니다 - ${p}`, 3000);
};
// VS Code 작업 영역으로 열기: 대상은 folderArg 와 같다(트리 폴더 → 커서의 폴더 → 지금 폴더)
A.openWorkspace = async arg => {
  const dir = folderArg(arg);
  if (!dir) return;
  const uri = vscode.Uri.file(dir);
  const folders = vscode.workspace.workspaceFolders || [];
  const added = folders.some(f => ops.samePath(f.uri.fsPath, dir));
  const pick = await vscode.window.showQuickPick([
    { label: '$(window) 이 창에서 열기', description: '지금 창의 작업 영역을 이 폴더로 바꿉니다', id: 'here' },
    { label: '$(empty-window) 새 창에서 열기', description: '지금 창은 그대로 둡니다', id: 'new' },
    ...(added ? [] : [{ label: '$(root-folder) 지금 작업 영역에 추가', description: '여러 폴더 작업 영역으로 만듭니다', id: 'add' }]),
  ], { title: `VS Code 작업 영역으로 열기 - ${dir}`, placeHolder: '어디에서 열지 고르세요' });
  if (!pick) return;
  if (pick.id === 'add') {
    if (!vscode.workspace.updateWorkspaceFolders(folders.length, 0, { uri })) err('작업 영역에 폴더를 추가하지 못했습니다');
    return;
  }
  vscode.commands.executeCommand('vscode.openFolder', uri, { forceNewWindow: pick.id === 'new', forceReuseWindow: pick.id === 'here' });
};
// 폴더 안에서 검색: VS Code '파일에서 찾기'를 이 폴더로 범위를 좁혀 연다 (작업 영역 밖 폴더도 절대 경로로 찾는다)
A.searchInFolder = arg => {
  const dir = folderArg(arg);
  if (!dir) return;
  // 이 칸은 [ ] { } * ? 와 쉼표를 특별한 글자로 읽는다. 대괄호 안에 넣어 글자 그대로 찾게 한다
  vscode.commands.executeCommand('workbench.action.findInFiles', { filesToInclude: dir.replace(/[[\]{}*?,]/g, '[$&]'), triggerSearch: false });
};

// 편집 중인 파일 위치로 이동. VSMdir 창이 앞에 있으면 activeTextEditor 가 없으므로 마지막 편집기 파일을 기억해 둔다
let lastEditorFile = null, pendingReveal = null;
async function editorFile() {
  const ed = vscode.window.activeTextEditor;
  if (ed && ed.document.uri.scheme === 'file') return ed.document.uri.fsPath;
  if (lastEditorFile && await ops.exists(lastEditorFile)) return lastEditorFile;
  for (const g of vscode.window.tabGroups.all) {
    const u = g.activeTab?.input?.uri;
    if (u?.scheme === 'file' && await ops.exists(u.fsPath)) return u.fsPath;
  }
  return null;
}
// 폴더면 그 폴더로, 파일이면 그 파일이 든 폴더로 가서 커서를 그 파일에 둔다
async function revealPath(p) {
  const dir = isDirPath(p) ? p : path.dirname(p), name = dir === p ? undefined : path.basename(p);
  if (panel) { go(dir, state.active, name); panel.reveal(panel.viewColumn); return; }
  pendingReveal = { dir, name };          // 창을 새로 열면 init 에서 이 폴더로 시작한다
  await openPanel();
}
A.revealActive = async () => {
  const f = await editorFile();
  if (!f) return vscode.window.setStatusBarMessage('Hossam VSMdir: 편집기에 열린 파일이 없습니다', 3000);
  return revealPath(f);
};

// Git: 변경 내용 보기·스테이징·변경 되돌리기 (VS Code 내장 Git 확장 API)
A.gitDiff = async () => {
  const c = pane()?.cur;
  if (!c || c.up || isDirPath(c.path)) return;
  const d = git.diffOf(c.path);
  const opts = { preview: true, viewColumn: vscode.ViewColumn.Beside };
  if (d) vscode.commands.executeCommand('vscode.diff', d.left, d.right, d.title, opts);
  else vscode.commands.executeCommand('vscode.open', vscode.Uri.file(c.path), opts);     // 새 파일은 비교할 원본이 없다
};
A.gitStage = async () => {
  const groups = git.changesUnder(selection()).filter(g => g.work.length);
  if (!groups.length) return vscode.window.setStatusBarMessage('Hossam VSMdir: 스테이징할 변경이 없습니다', 3000);
  try { for (const g of groups) await g.repo.add(g.work); } catch (e) { return err(e); }
  vscode.window.setStatusBarMessage(`Hossam VSMdir: ${groups.reduce((n, g) => n + g.work.length, 0)}개 파일을 스테이징했습니다`, 3000);
};
A.gitDiscard = async () => {
  const groups = git.changesUnder(selection()).filter(g => g.work.length);
  if (!groups.length) return vscode.window.setStatusBarMessage('Hossam VSMdir: 되돌릴 변경이 없습니다', 3000);
  const files = groups.flatMap(g => g.work);
  const list = files.slice(0, 10).map(f => path.basename(f)).join(', ') + (files.length > 10 ? ` 외 ${files.length - 10}개` : '');
  const ok = await modal('Warning', `파일 ${files.length}개의 변경을 되돌릴까요?`,
    `${list}\n\n되돌린 변경은 복구할 수 없습니다. 아직 Git에 없는 새 파일은 삭제됩니다.`, '변경 되돌리기');
  if (ok !== '변경 되돌리기') return;
  try { for (const g of groups) await g.repo.clean(g.work); } catch (e) { return err(e); }
  refresh();
};

A.removeFavorite = async arg => {
  const p = arg?.path || cwd();
  await setFavorites(favorites().filter(x => !ops.samePath(x, p)));
};

// 사이드바 트리의 뿌리 (보기마다)
//  - ws(워크스페이스): 지금 창의 작업 영역 폴더. 저장하지 않고 창마다 바뀐다
//  - fav(즐겨찾기): 즐겨찾기 폴더, 그 아래에 '최근 폴더' 묶음
//  - fs(파일 시스템): 드라이브
async function treeGroups(mode) {
  if (mode === 'ws') return [{ id: 'ws', roots: (vscode.workspace.workspaceFolders || []).map(w => ({ label: w.name, icon: 'root-folder', path: w.uri.fsPath, ws: true })) }];
  if (mode === 'fav') return [{ id: 'fav', roots: await favRoots() }, { id: 'recent', label: '최근 폴더', icon: 'history', roots: await recentRoots() }];
  return [{ id: 'drive', roots: await driveRoots() }];
}
async function recentRoots() {
  return (await ops.existing(ext.globalState.get('recent', []))).map(p => ({ label: path.basename(p) || p, icon: 'folder', path: p, recent: true }));
}
async function favRoots() {
  const home = os.homedir();
  return (await ops.existing(favorites())).map(p => {
    const k = SPECIAL.find(([, , rel]) => ops.samePath(path.join(home, rel), p));
    return { label: k ? k[0] : path.basename(p) || p, icon: k ? k[1] : 'star-full', path: p, fav: true };
  });
}
async function driveRoots() {
  const drives = (await ops.drives()).filter(d => !ops.samePath(d, os.homedir()));
  // Mac의 /Volumes/Macintosh HD 는 / 와 같다
  const real = await Promise.all(drives.map(d => (ops.isMac ? ops.within(fs.promises.realpath(d).catch(() => d), 1500, d) : d)));
  return drives.filter((_, i) => real.indexOf(real[i]) === i).map(d => ({
    label: ops.isWin ? `${d.slice(0, 2)} 드라이브` : d === '/' ? (ops.isMac ? 'Macintosh HD' : '/') : path.basename(d),
    icon: 'server', path: d,
  }));
}

// 폴더를 읽어 목록을 보낸다. m.typed: 사용자가 친 경로 (m.base 기준), m.req: 요청 번호
// m.fallback: 읽지 못하면 읽을 수 있는 상위 폴더(없으면 홈)를 연다. 'gone' 이면 폴더가 없어졌을 때만
async function sendList(p, m) {
  const v = views.get(p);
  v.req = m.req;
  let dir = m.typed ? ops.resolveTyped(m.path, m.base || os.homedir()) : path.resolve(m.path), { focusName } = m, r;
  try {
    if (m.typed && await fs.promises.stat(dir).then(st => !st.isDirectory(), () => false)) { focusName = path.basename(dir); dir = path.dirname(dir); }
    try { r = await ops.list(dir); } catch (e) {
      const blocked = noticeBlocked(e);
      if (!m.fallback || (m.fallback === 'gone' && e.code !== 'ENOENT')) throw e;
      while (!r && dir !== path.dirname(dir)) { dir = path.dirname(dir); r = await ops.list(dir).catch(() => null); }
      r ||= await ops.list(os.homedir());
      focusName = undefined;
      if (!blocked) status(`폴더를 열지 못해 ${r.path} 폴더를 열었습니다. ${errText(e)}`);
    }
    const disk = await ops.diskOf(r.path);
    if (v.req !== m.req) return;           // 기다리는 사이 다른 폴더를 열었다
    sendTo(p, { type: 'list', pane: m.pane, req: m.req, focusName, noFocus: m.noFocus, git: git.statusOf(r.path), sort: folderSort(r.path), disk, ...r });
  } catch (e) {
    if (v.req === m.req) sendTo(p, { type: 'error', pane: m.pane, req: m.req, message: errText(e) });
    return;
  }
  if (!views.has(p)) return;
  p.title = path.basename(r.path) || r.path;       // Finder 창처럼 탭 제목에 폴더 이름
  if (p === panel) trees.reveal(r.path);
  watchDir(p, r.path);
  addRecent(r.path);
  // .gitignore 에 걸린 항목은 따로 알려 흐리게 그린다 (Git 확인이 느릴 수 있어 목록을 먼저 보낸다)
  git.ignoredIn(r.path, r.entries.map(e => e.name)).then(names => names && sendTo(p, { type: 'ignored', pane: m.pane, path: r.path, names }));
}

async function onMessage(p, m) {
  const v = views.get(p);
  if (!v) return;
  const reply = x => sendTo(p, x);
  switch (m.type) {
    case 'ready': {
      const ws = vscode.workspace.workspaceFolders;
      const start = ws ? ws[0].uri.fsPath : os.homedir();
      const saved = ext.globalState.get('paths', []);
      // 마지막으로 보던 폴더에서 다시 연다. 그 폴더가 없어졌으면 작업 폴더(없으면 홈)에서 연다. 새 창은 연 창의 폴더에서
      // 답이 늦는 드라이브(끊긴 네트워크 드라이브)의 폴더에서는 시작하지 않는다
      const ok = async q => !!q && ops.exists(q, false);
      const paths = [await ok(v.start) ? v.start : !v.extra && await ok(saved[0]) ? saved[0] : start];
      let pend = p === panel ? pendingReveal : null;
      if (pend) {
        pendingReveal = null;
        // 막힌 서버에서 시작하면 빈 창이 되므로 안내만 하고 보던 폴더에서 연다
        await fs.promises.access(pend.dir).catch(e => { if (noticeBlocked(e)) pend = null; });
      }
      const focus = pend?.name, noFocus = !!pend?.noFocus;
      if (pend) paths[0] = pend.dir;
      // 탭: 없어진 폴더는 뺀다. 새 창은 탭 하나로 시작한다
      const tabs = await Promise.all(v.extra ? [] : (ext.globalState.get('tabs') || []).map(async t => {
        if (!Array.isArray(t?.list)) return null;
        const list = await ops.existing(t.list), cur = list.indexOf(t.list[t.cur]);
        return cur < 0 ? { list: [paths[0], ...list], cur: 0 } : { list, cur };
      }));
      reply({
        type: 'init', keys: keys(), paths, tabs, drives: [], groupBy: ext.globalState.get('groupBy', 'none'),
        sep: path.sep, platform: process.platform, ...viewOpts(), look: look(), iconTheme: iconTheme.load(p.webview),
        focus, noFocus, columns: ext.globalState.get('columns'), pdfjs: p.webview.asWebviewUri(vscode.Uri.joinPath(ext.extensionUri, 'media', 'pdfjs')).toString(),
      });
      sendDrives(p);
      break;
    }
    case 'drives': trees.refresh(true); sendDrives(p); break;       // 새로 고침을 눌렀을 때
    case 'subdirs': {
      let dirs = [];
      try { dirs = await ops.subdirs(m.base ? ops.resolveTyped(m.path, m.base) : m.path); } catch { /* 열 수 없는 폴더 */ }
      reply({ type: 'subdirs', id: m.id, path: m.path, dirs });
      break;
    }
    case 'drop': drop(m.paths, m.dest, m.mode); break;
    case 'dropData': setCurrent(p); await dropData(p, m); break;
    case 'list': await sendList(p, m); break;
    case 'state':
      v.state = m;
      if (p === panel) state = m;
      if (v.extra || !m.panes[0]?.path) break;           // 다시 열 때 쓰는 폴더와 탭은 처음 연 창의 것만 기억한다
      ext.globalState.update('paths', m.panes.map(q => q.path));
      if (m.tabs) ext.globalState.update('tabs', m.tabs);
      break;
    case 'columns': ext.globalState.update('columns', m.cols); break;
    case 'folderSort': saveFolderSort(m.path, { k: m.key, asc: m.asc }); break;
    case 'openFile': openItem(m.path); break;
    case 'preview': reply({ type: 'preview', id: m.id, ...(await preview(p, m.path)) }); break;
    case 'action': setCurrent(p); if (A[m.name]) run(m.name, [m.arg]); break;
    case 'renameTo': setCurrent(p); await A.renameTo(m); break;
    case 'inputFocus': vscode.commands.executeCommand('setContext', 'vsmdir.inputFocus', m.value); break;
  }
}

function html(webview, media, codicons) {
  const u = (base, f) => webview.asWebviewUri(vscode.Uri.joinPath(base, f));
  const nonce = Math.random().toString(36).slice(2);
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src ${webview.cspSource}; img-src ${webview.cspSource}; media-src ${webview.cspSource}; style-src ${webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}' ${webview.cspSource} 'wasm-unsafe-eval'; worker-src blob: ${webview.cspSource}; connect-src ${webview.cspSource};">
<link rel="stylesheet" href="${u(codicons, 'codicon.css')}">
<link rel="stylesheet" href="${u(media, 'main.css')}">
<style nonce="${nonce}" id="fi-css"></style>
</head><body>
<div id="toolbar"></div>
<div id="main"><div id="panes"></div><div class="psplit"></div><div id="preview"></div></div>
<div id="fkeys" hidden></div>
<script nonce="${nonce}" src="${u(media, 'main.js')}"></script>
<script nonce="${nonce}" src="${u(media, 'nav.js')}"></script>
<script nonce="${nonce}" src="${u(media, 'extra.js')}"></script>
<script nonce="${nonce}" src="${u(media, 'finder.js')}"></script>
</body></html>`;
}

function deactivate() {}

module.exports = { activate, deactivate };
