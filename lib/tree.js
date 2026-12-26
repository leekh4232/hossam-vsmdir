// 사이드바(활동 막대의 VSMdir)에 보이는 폴더 트리. VS Code 기본 트리 보기로 그린다
// 폴더 아래에는 하위 폴더와 파일이 함께 보인다 (파일 마디는 isFile)
// 탐색기의 '탐색기'·'개요'처럼 세 보기를 위아래로 놓는다. 보기마다 제목 줄을 눌러 접고 편다
//  - ws: 워크스페이스. VS Code 작업 영역 폴더
//  - fav: 즐겨찾기. 즐겨찾기 폴더와 '최근 폴더' 묶음
//  - fs: 파일 시스템. 드라이브
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const ops = require('./fsops');

const VIEWS = ['ws', 'fav', 'fs'];       // 보기 id 는 vsmdir.tree.<이름>. 사이드바에 놓이는 순서
const REVEAL = ['ws', 'fs', 'fav'];      // 목록 폴더를 표시할 보기를 고르는 순서. 펼쳐져 있고 그 폴더가 있는 첫 보기
const nkey = p => (ops.isWin || ops.isMac ? p.toLowerCase() : p);
const isUnder = (child, parent) => {
  const c = nkey(child), p = nkey(parent);
  return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
};

class FolderTree {
  // groups(mode): [{ id, label, icon, rank, roots: [{ label, icon, path, fav, ws, recent }] }]. label 이 없으면 묶음 없이 뿌리를 바로 보인다
  // rank: 목록 폴더를 트리에서 찾을 때 먼저 볼 묶음(작을수록 먼저). 없으면 순서대로
  // opts: { shown(dirent), drop(paths, dest) }
  constructor(mode, groups, opts) {
    this.groupsFn = groups;
    this.opts = opts;
    this.mode = mode;
    // 다시 그려도 펼친 폴더·접은 묶음을 기억한다 (마디 key 로)
    this.opened = new Set();
    this.closedGroups = new Set();
    this.nodes = new Map();
    this.top = null;
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
    // 끌어다 놓기: 트리 폴더 ↔ 목록·탐색기·Finder
    this.dragMimeTypes = ['text/uri-list'];
    this.dropMimeTypes = ['text/uri-list'];
  }

  // 같은 폴더가 여러 뿌리 아래에 나올 수 있어서(홈과 바탕 화면 등) 뿌리 경로까지 묶어 구별한다
  node(root, p, extra) {
    const key = this.mode + '|' + nkey(root) + '|' + nkey(p);
    let n = this.nodes.get(key);
    if (!n) { n = { key, root, path: p }; this.nodes.set(key, n); }
    return Object.assign(n, extra);
  }

  refresh() {
    this.nodes.clear();
    this.top = null;
    this.changed.fire();
  }

  // 맨 위 마디(묶음 또는 뿌리)와 모든 뿌리. 뿌리의 rank 는 reveal 때 우선순위(작을수록 먼저)
  build() {
    if (this.top) return;
    this.top = [];
    this.roots = [];
    this.groupsFn(this.mode).forEach((g, i) => {
      const rank = g.rank ?? i;
      const group = g.label ? { key: `${this.mode}|group|${g.label}`, id: g.id, isGroup: true, label: g.label, icon: g.icon, kids: [] } : null;
      for (const r of g.roots) {
        // 같은 폴더가 즐겨찾기와 최근 폴더에 함께 있을 수 있어 묶음 id 를 뿌리 key 에 넣는다
        const n = this.node((g.id || '') + '>' + r.path, r.path, { isRoot: true, label: r.label, icon: r.icon, fav: !!r.fav, ws: !!r.ws, recent: !!r.recent, rank, parent: group || undefined });
        this.roots.push(n);
        (group ? group.kids : this.top).push(n);
      }
      if (group && group.kids.length) this.top.push(group);
    });
  }

  // 묶음 하나의 뿌리만 다시 만든다 (최근 폴더). 묶음이 아직 없었으면 트리 전체를 다시 그린다
  refreshGroup(id) {
    if (!this.top) return;
    const g = this.groupsFn(this.mode).find(x => x.id === id);
    const group = this.top.find(x => x.isGroup && x.id === id);
    if (!g || !group || !g.roots.length) { if (g && !group && g.roots.length) this.refresh(); return; }
    this.roots = this.roots.filter(r => r.parent !== group);
    group.kids = g.roots.map(r => {
      const n = this.node(id + '>' + r.path, r.path, { isRoot: true, label: r.label, icon: r.icon, fav: !!r.fav, ws: !!r.ws, recent: !!r.recent, rank: g.rank ?? 0, parent: group });
      this.roots.push(n);
      return n;
    });
    this.changed.fire(group);
  }

  async getChildren(n) {
    if (!n) { this.build(); return this.top; }
    if (n.isGroup) return n.kids;
    let kids = [];
    try { kids = await ops.children(n.path); } catch { /* 열 수 없는 폴더 */ }
    return kids.filter(this.opts.shown).map(d => this.node(n.root, path.join(n.path, d.name), { parent: n, isFile: !d.isDir }));
  }

  getParent(n) { return n.parent; }

  getTreeItem(n) {
    if (n.isGroup) {
      const g = new vscode.TreeItem(n.label, this.closedGroups.has(n.key) ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded);
      g.id = n.key;
      g.iconPath = new vscode.ThemeIcon(n.icon);
      g.contextValue = 'group';
      return g;
    }
    const it = new vscode.TreeItem(n.isRoot ? n.label : path.basename(n.path),
      n.isFile ? vscode.TreeItemCollapsibleState.None : this.opened.has(n.key) ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
    it.id = n.key;
    it.resourceUri = vscode.Uri.file(n.path);
    it.iconPath = n.isRoot ? new vscode.ThemeIcon(n.icon) : n.isFile ? vscode.ThemeIcon.File : vscode.ThemeIcon.Folder;
    it.tooltip = n.path;
    // 우클릭 메뉴가 고르는 값. 파일은 file, 압축 파일은 fileArchive
    it.contextValue = n.isFile ? (ops.isArchive(n.path) ? 'fileArchive' : 'file') : n.fav ? 'favorite' : n.ws ? 'workspace' : 'folder';
    it.command = { command: 'vsmdir.treeOpen', title: '열기', arguments: [n] };
    return it;
  }

  // 목록이 보고 있는 폴더까지 펼쳐 갈 마디 줄. 우선순위가 높은 묶음에서, 그 안에서는 가장 깊은 뿌리 아래에서 찾는다
  chainTo(target) {
    this.build();
    const root = this.roots.filter(r => !r.recent && isUnder(target, r.path)).sort((a, b) => a.rank - b.rank || b.path.length - a.path.length)[0];
    if (!root) return null;
    let n = root;
    for (const seg of path.relative(root.path, target).split(path.sep).filter(Boolean)) n = this.node(root.root, path.join(n.path, seg), { parent: n });
    return n;
  }

  handleDrag(src, dt) {
    const paths = src.filter(n => !n.isGroup).map(n => vscode.Uri.file(n.path).toString());
    if (paths.length) dt.set('text/uri-list', new vscode.DataTransferItem(paths.join('\r\n')));
  }

  async handleDrop(target, dt) {
    const item = target && !target.isGroup && dt.get('text/uri-list');
    if (!item) return;
    const paths = (await item.asString()).split(/\r?\n/).filter(u => u.startsWith('file:')).map(u => vscode.Uri.parse(u).fsPath);
    if (paths.length) this.opts.drop(paths, target.isFile ? path.dirname(target.path) : target.path);      // 파일에 놓으면 그 파일이 있는 폴더로
  }
}

// 세 보기를 만들고, 목록의 폴더를 트리에 표시하는 reveal 을 돌려준다
function createTrees(context, { groups, shown, drop, onVisible, onError }) {
  const all = {};
  let current = null;
  let last = null;      // 어느 보기에서든 마지막으로 고른 폴더 (파일을 골랐으면 그 파일이 있는 폴더)
  // 목록 폴더를 트리에서 찾아 선택한다. 세 보기에 다 펼치면 어지러워서 한 보기에만 표시한다
  const reveal = async (dir = current) => {
    current = dir;
    if (!dir) return;
    for (const m of REVEAL) {
      const { tree, view } = all[m];
      const n = view.visible && tree.chainTo(dir);
      if (!n) continue;
      try { await view.reveal(n, { select: true, focus: false, expand: false }); } catch { /* 숨김 폴더 등 트리에 없는 폴더 */ }
      return;
    }
  };
  for (const m of VIEWS) {
    const tree = new FolderTree(m, groups, { shown, drop });
    const view = vscode.window.createTreeView('vsmdir.tree.' + m, { treeDataProvider: tree, dragAndDropController: tree });
    view.onDidExpandElement(({ element: n }) => {
      if (n.isGroup) return tree.closedGroups.delete(n.key);
      tree.opened.add(n.key);
      // 막힌 네트워크 서버는 직접 펼칠 때만 알린다. getChildren 은 트리를 다시 그릴 때마다 불려 알림이 되풀이된다
      fs.promises.access(n.path).catch(onError);
    });
    view.onDidCollapseElement(e => (e.element.isGroup ? tree.closedGroups.add(e.element.key) : tree.opened.delete(e.element.key)));
    view.onDidChangeSelection(e => { const n = e.selection[0]; if (n && !n.isGroup) last = n.isFile ? n.parent : n; });
    view.onDidChangeVisibility(e => { if (e.visible) { onVisible(); reveal(); } });
    context.subscriptions.push(view);
    all[m] = { tree, view };
  }
  const shownViews = () => VIEWS.filter(m => all[m].view.visible);
  return {
    reveal,
    refresh: () => { for (const m of VIEWS) all[m].tree.refresh(); reveal(); },
    // 최근 폴더처럼 자주 바뀌는 묶음: 그 묶음만 다시 그린다 (펼친 폴더는 key 로 기억돼 유지됨)
    refreshGroup: id => all.fav.tree.refreshGroup(id),
    visible: () => shownViews().length > 0,
    selection: () => last,
    // 고른 폴더가 있는 보기 → 펼쳐진 첫 보기 → 워크스페이스
    focus: () => {
      const on = shownViews();
      const m = on.find(k => all[k].view.selection.length) || on[0] || VIEWS[0];
      return vscode.commands.executeCommand(`vsmdir.tree.${m}.focus`);
    },
  };
}

module.exports = { createTrees };
