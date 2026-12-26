// VS Code 내장 Git 확장의 상태를 읽어, 폴더 안 항목마다 Git 표시(M·U·A·D·!)를 붙인다.
// 하위에 바뀐 파일이 있는 폴더도 탐색기처럼 같은 색으로 표시한다
const vscode = require('vscode');
const path = require('path');
const { key: norm } = require('./fsops');

let api = null;
const listeners = [];

// Git 상태 번호 → 표시 글자 (vscode.git API 의 Status 순서)
const CODE = {
  0: 'M', 1: 'A', 2: 'D', 3: 'M', 4: 'A', 5: 'M', 6: 'D', 7: 'U', 9: 'A', 10: 'M', 11: 'M',
  12: '!', 13: '!', 14: '!', 15: '!', 16: '!', 17: '!', 18: '!',
};
const RANK = { '!': 4, M: 3, D: 2, A: 1, U: 1 };

async function init(onChange) {
  const ext = vscode.extensions.getExtension('vscode.git');
  if (!ext) return;
  try {
    const exp = ext.isActive ? ext.exports : await ext.activate();
    api = exp.getAPI(1);
  } catch { return; }
  let timer;
  const fire = () => { clearTimeout(timer); timer = setTimeout(onChange, 400); };
  const watch = repo => listeners.push(repo.state.onDidChange(fire));
  api.repositories.forEach(watch);
  listeners.push(api.onDidOpenRepository(r => { watch(r); fire(); }));
}

// 폴더 dir 안 항목 이름 → 표시 글자
function statusOf(dir) {
  if (!api) return null;
  const repo = api.getRepository(vscode.Uri.file(dir));
  if (!repo) return null;
  const s = repo.state;
  const changes = [...s.mergeChanges, ...s.indexChanges, ...s.workingTreeChanges, ...(s.untrackedChanges || [])];
  const base = norm(dir.endsWith(path.sep) ? dir : dir + path.sep);
  const map = {};
  for (const c of changes) {
    const code = CODE[c.status];
    if (!code) continue;
    const fp = norm(c.uri.fsPath);
    if (!fp.startsWith(base)) continue;
    const rest = fp.slice(base.length).split(/[\\/]/), name = rest[0];      // 웹뷰의 nkey 와 같은 꼴
    // 바로 안의 파일이면 그 표시를, 하위 폴더 안이면 폴더에 가장 중요한 표시를 단다
    const cur = map[name];
    if (rest.length > 1) { if (!cur || RANK[code] > RANK[cur.c]) map[name] = { c: code, dir: true }; }
    else if (!cur || cur.dir || RANK[code] > RANK[cur.c]) map[name] = { c: code };
  }
  return map;
}

// 경로들(파일·폴더) 아래의 바뀐 파일. 저장소별로 { repo, work: 작업 트리·새 파일 경로, index: 스테이징된 경로 }
function changesUnder(paths) {
  if (!api) return [];
  const out = new Map();
  for (const p of paths) {
    const repo = api.getRepository(vscode.Uri.file(p));
    if (!repo) continue;
    if (!out.has(repo)) out.set(repo, { repo, work: new Set(), index: new Set() });
    const o = out.get(repo), s = repo.state, base = norm(p), pre = base.endsWith(path.sep) ? base : base + path.sep;
    const under = c => { const f = norm(c.uri.fsPath); return f === base || f.startsWith(pre); };
    for (const c of [...s.workingTreeChanges, ...(s.untrackedChanges || [])]) if (under(c)) o.work.add(c.uri.fsPath);
    for (const c of s.indexChanges) if (under(c)) o.index.add(c.uri.fsPath);
  }
  return [...out.values()].map(o => ({ repo: o.repo, work: [...o.work], index: [...o.index] }));
}

// 파일 하나의 비교 대상: 작업 트리 변경이면 인덱스↔파일, 스테이징만 됐으면 HEAD↔인덱스, 새 파일이면 null
function diffOf(file) {
  const repo = api && api.getRepository(vscode.Uri.file(file));
  if (!repo) return null;
  const s = repo.state, f = norm(file), uri = vscode.Uri.file(file);
  const w = s.workingTreeChanges.find(c => norm(c.uri.fsPath) === f);
  if (w && w.status !== 7) return { left: api.toGitUri(uri, '~'), right: uri, title: `${path.basename(file)} (작업 트리)` };
  const i = s.indexChanges.find(c => norm(c.uri.fsPath) === f);
  if (i && i.status !== 1) return { left: api.toGitUri(uri, 'HEAD'), right: api.toGitUri(uri, '~'), title: `${path.basename(file)} (스테이징됨)` };
  return null;
}

// 폴더 dir 안 이름 중 .gitignore 에 걸린 것 (웹뷰와 같은 규칙의 이름). 저장소가 아니거나 항목이 너무 많으면 null
async function ignoredIn(dir, names) {
  const repo = api && api.getRepository(vscode.Uri.file(dir));
  if (!repo || typeof repo.checkIgnore !== 'function' || !names.length || names.length > 3000) return null;
  try {
    const set = await repo.checkIgnore(names.map(n => path.join(dir, n)));
    return [...set].map(f => norm(path.basename(f)));
  } catch { return null; }
}

module.exports = { init, statusOf, changesUnder, diffOf, ignoredIn, dispose: () => listeners.forEach(l => l.dispose()) };
