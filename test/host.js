// 가짜 vscode 객체로 extension.js 를 불러온다. 시험에서 명령을 부르고, 띄운 알림과 웹뷰로 보낸 메시지를 본다
const path = require('node:path');
const Module = require('node:module');

// opts: { store: 처음 globalState, config: 설정값, delete: vscode.workspace.fs.delete 대신 부를 함수 }
function start(root, opts = {}) {
  const store = new Map(Object.entries(opts.store || {})), none = () => ({ dispose() {} });
  let waiting = [];
  const h = {
    store, shown: [], ran: [], statuses: [], posted: [], cmds: {}, treeViews: {},
    quickPick: () => false,        // 선택 창에서 고를 항목
    input: undefined,              // 입력 창의 답. 배열이면 차례로 쓴다
    cancel: false,                 // 진행 알림의 취소를 눌렀는지
    onMessage: null, panelOptions: null,
    // 떠 있는 알림을 닫는다 (pick 을 주면 그 단추를 누른다)
    answer(pick) { waiting.forEach(r => r(pick)); waiting = []; h.shown.length = 0; },
  };
  const show = (msg, ...buttons) => new Promise(res => { h.shown.push({ msg, buttons }); waiting.push(res); });
  const vscode = h.vscode = {
    EventEmitter: class { constructor() { this.event = none; } fire() {} },
    ThemeIcon: class {}, TreeItem: class {}, TreeItemCollapsibleState: {}, ViewColumn: {}, ProgressLocation: {}, InputBoxValidationSeverity: {},
    Uri: { from: u => u, file: p => ({ fsPath: p, scheme: 'file', toString: () => 'file:' + p }), joinPath: (u, ...s) => vscode.Uri.file(path.join(u.fsPath, ...s)) },
    extensions: { all: [], getExtension: () => undefined },
    env: {},
    commands: { registerCommand: (id, fn) => { h.cmds[id] = fn; return none(); }, executeCommand: async (...a) => { h.ran.push(a); } },
    workspace: {
      getConfiguration: () => ({ get: (k, d) => opts.config?.[k] ?? d, inspect: () => undefined }), onDidChangeConfiguration: none, onDidChangeWorkspaceFolders: none,
      fs: { delete: opts.delete },
    },
    window: {
      tabGroups: { all: [] }, onDidChangeActiveColorTheme: none, onDidChangeActiveTextEditor: none, onDidCloseTerminal: none,
      showErrorMessage: show,
      showWarningMessage: (msg, o, ...buttons) => show(msg, ...buttons),
      setStatusBarMessage: m => h.statuses.push(m),
      showQuickPick: async (items, o) => items.find(x => h.quickPick(x, o)),
      showInputBox: async () => (Array.isArray(h.input) ? h.input.shift() : h.input),
      withProgress: (_, fn) => fn({ report() {} }, { get isCancellationRequested() { return h.cancel; } }),
      createTreeView: (id, o) => (h.treeViews[id] = { ...o, visible: false, selection: [], reveal: async () => {}, dispose() {},
        onDidExpandElement: f => { h.treeViews[id + '.expand'] = f; }, onDidCollapseElement: none, onDidChangeSelection: none, onDidChangeVisibility: none }),
      createWebviewPanel: (id, title, column, options) => (h.panelOptions = options, {
        webview: { postMessage: m => h.posted.push(m), onDidReceiveMessage: f => { h.onMessage = f; }, asWebviewUri: u => u, cspSource: '' },
        reveal() {}, onDidChangeViewState: none, onDidDispose: none,
      }),
    },
  };
  const load = Module._load;
  Module._load = (id, ...a) => (id === 'vscode' ? vscode : load(id, ...a));
  require('../extension').activate({
    subscriptions: [], extensionUri: vscode.Uri.file(root), globalStorageUri: vscode.Uri.file(root),
    globalState: { get: (k, d) => (store.has(k) ? store.get(k) : d), update: async (k, v) => { store.set(k, v); } },
  });
  return h;
}

module.exports = { start };
