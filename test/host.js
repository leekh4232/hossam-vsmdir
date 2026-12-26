// 가짜 vscode 객체로 extension.js 를 불러온다. 시험에서 명령을 부르고, 띄운 알림과 웹뷰로 보낸 메시지를 본다
const path = require('node:path');
const Module = require('node:module');

// opts: { store: 처음 globalState, config: 설정값, delete: vscode.workspace.fs.delete 대신 부를 함수 }
function start(root, opts = {}) {
  const store = new Map(Object.entries(opts.store || {})), none = () => ({ dispose() {} });
  let waiting = [];
  const h = {
    store, shown: [], ran: [], statuses: [], posted: [], cmds: {}, treeViews: {}, terminals: [], shell: '/bin/zsh', events: {}, clipboardText: null,
    quickPick: () => false,        // 선택 창에서 고를 항목
    input: undefined,              // 입력 창의 답. 배열이면 차례로 쓴다
    cancel: false,                 // 진행 알림의 취소를 눌렀는지
    qp: null,                      // 마지막에 띄운 입력하는 선택 창 (createQuickPick)
    onMessage: null, panelOptions: null, close: null,       // 마지막에 연 창의 것
    // 떠 있는 알림을 닫는다 (pick 을 주면 그 단추를 누른다)
    answer(pick) { waiting.forEach(r => r(pick)); waiting = []; h.shown.length = 0; },
  };
  const on = name => f => { h.events[name] = f; return none(); };
  const show = (msg, ...buttons) => new Promise(res => { h.shown.push({ msg, buttons }); waiting.push(res); });
  const vscode = h.vscode = {
    EventEmitter: class { constructor() { this.event = none; } fire() {} },
    ThemeIcon: class {}, TreeItem: class {}, TreeItemCollapsibleState: {}, ViewColumn: {}, ProgressLocation: {}, InputBoxValidationSeverity: {},
    Uri: { from: u => u, file: p => ({ fsPath: p, scheme: 'file', toString: () => 'file:' + p }), parse: u => vscode.Uri.file(u.replace(/^file:/, '')), joinPath: (u, ...s) => vscode.Uri.file(path.join(u.fsPath, ...s)) },
    extensions: { all: [], getExtension: () => undefined },
    env: { get shell() { return h.shell; }, clipboard: { writeText: t => { h.clipboardText = t; } } },
    DataTransferItem: class { constructor(v) { this.value = v; } async asString() { return this.value; } }, QuickPickItemKind: {},
    commands: { registerCommand: (id, fn) => { h.cmds[id] = fn; return none(); }, executeCommand: async (...a) => { h.ran.push(a); } },
    workspace: {
      getConfiguration: () => ({ get: (k, d) => opts.config?.[k] ?? d, inspect: () => undefined }), onDidChangeConfiguration: none, onDidChangeWorkspaceFolders: none,
      fs: { delete: opts.delete },
    },
    window: {
      tabGroups: { all: [] }, onDidChangeActiveColorTheme: none, onDidChangeActiveTextEditor: none, onDidCloseTerminal: none,
      onDidStartTerminalShellExecution: on('start'), onDidEndTerminalShellExecution: on('end'), onDidChangeTerminalShellIntegration: on('integration'),
      createTerminal: o => { const t = { ...o, sent: [], state: {}, show() {}, sendText(s) { t.sent.push(s); } }; h.terminals.push(t); return t; },
      createQuickPick: () => (h.qp = { items: [], selectedItems: [], activeItems: [], value: '', onDidChangeValue: on('value'), onDidAccept: on('accept'),
        onDidTriggerButton: none, onDidTriggerItemButton: none, onDidHide: on('hide'), show() {}, hide() { h.events.hide(); }, dispose() {} }),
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
        reveal() {}, onDidChangeViewState: none, onDidDispose: f => { h.close = f; },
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
