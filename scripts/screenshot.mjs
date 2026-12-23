// README·소개 페이지 스크린샷(preview.png)을 다시 찍는다. 커밋 전에 실행: npm run screenshot
// 실제 사용자 폴더가 보이지 않게 예시 데이터(C:\Projects\vsmdir-demo)로 꾸민 화면이다.
//  - 사이드바(활동 막대·폴더 트리)는 VS Code 모양을 흉내 낸 html
//  - 편집기 탭 안은 media/*.js 웹뷰 스크립트를 그대로 돌린다 (acquireVsCodeApi 와 확장 응답을 흉내 냄)
// Chrome(없으면 Edge·Chromium) headless 로 찍어 media/readme/preview.png 와 docs/assets/preview.png 에 쓴다
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const media = path.join(root, 'media');
const url = p => pathToFileURL(p).href;
if (!fs.existsSync(path.join(media, 'codicons', 'codicon.css'))) {
  console.error('media/codicons 가 없습니다. 먼저 npm run vendor 를 실행하세요.');
  process.exit(1);
}
const { MDIR } = createRequire(import.meta.url)(path.join(root, 'lib', 'keypresets.js'));

function findBrowser() {
  const cands = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
    : process.platform === 'win32'
      ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).flatMap(b => [
        path.join(b, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(b, 'Microsoft', 'Edge', 'Application', 'msedge.exe')])
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return cands.find(p => fs.existsSync(p));
}

// ---------------------------------------------------------------- 예시 데이터
const DIR = 'C:\\Projects\\vsmdir-demo';
const T = new Date('2025-11-25T01:00:00').getTime();
const dirs = ['.github', 'docs', 'media', 'node_modules', 'src'];
const files = [['.gitignore', 120], ['CHANGELOG.md', 5120], ['extension.js', 41984], ['LICENSE', 1076], ['logo.png', 36864],
  ['package.json', 10240], ['README.md', 12390], ['tsconfig.json', 620]];
const entries = [...dirs.map(name => ({ name, isDir: true, size: 0, mtime: T, ctime: T })),
  ...files.map(([name, size]) => ({ name, isDir: false, size, mtime: T, ctime: T }))];
const gitMap = { src: { c: 'M', dir: true }, 'extension.js': { c: 'M' }, 'changelog.md': { c: 'U' } };
const readme = `# Hossam VSMdir

Mdir 키보드 조작에 탐색기·Finder 같은 표 목록을 더한
VS Code 안의 파일 관리자입니다.

## 설치

\`\`\`
ext install leekh.vsmdir
\`\`\`

## 단축키

| 동작 | Mdir | Finder |
|:--|:--|:--|
| 열기 | Enter | Cmd+↓ |
| 복사 | Alt+C | (메뉴) |
| 이동 | Alt+M | (메뉴) |
| 새 폴더 | Alt+K | Cmd+Shift+N |
| 미리보기 | Ctrl+Q | Cmd+Alt+P |
`;

// 기능키 막대: Mdir 묶음 기준. F2~F9 는 vsmdir.functionKeys 의 예시 이름
const FKEYS = Array.from({ length: 12 }, (_, i) => {
  const key = 'F' + (i + 1), ex = { F3: '메모장', F4: '탐색기', F5: 'Git 상태' };
  if (i === 0) return { key, act: '', label: '' };
  if (i < 9) return { key, act: 'fkey' + (i + 1), label: ex[key] || '' };
  return { key, act: ['mcd', 'qcd', 'menu'][i - 9], label: ['MCD', 'QCD', '메뉴'][i - 9] };
});

// VS Code 기본 어두운 테마(Dark Modern)의 색. 웹뷰에는 VS Code가 --vscode-* 변수로 넣어 준다
const THEME = `
  --vscode-foreground:#cccccc; --vscode-editor-background:#1f1f1f; --vscode-panel-border:#2b2b2b;
  --vscode-input-background:#313131; --vscode-input-border:#3c3c3c; --vscode-input-foreground:#cccccc; --vscode-input-placeholderForeground:#989898;
  --vscode-focusBorder:#0078d4; --vscode-list-activeSelectionBackground:#04395e; --vscode-list-activeSelectionForeground:#ffffff;
  --vscode-list-inactiveSelectionBackground:#37373d; --vscode-list-hoverBackground:#2a2d2e;
  --vscode-toolbar-hoverBackground:rgba(90,93,94,.31); --vscode-toolbar-activeBackground:rgba(99,102,103,.31);
  --vscode-dropdown-background:#313131; --vscode-dropdown-border:#3c3c3c; --vscode-dropdown-foreground:#cccccc;
  --vscode-gitDecoration-modifiedResourceForeground:#e2c08d; --vscode-gitDecoration-untrackedResourceForeground:#73c991;
  --vscode-gitDecoration-addedResourceForeground:#81b88b; --vscode-symbolIcon-folderForeground:#dcb67a;
  --vscode-tab-activeBackground:#1f1f1f; --vscode-editorGroupHeader-tabsBackground:#181818; --vscode-errorForeground:#f85149;
  --vscode-font-family:-apple-system,"Segoe UI","Apple SD Gothic Neo","Malgun Gothic",sans-serif; --vscode-font-size:13px;
  --vscode-editor-font-family:Menlo,Consolas,"D2Coding",monospace; --vscode-editor-font-size:12px;`;

const webview = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="${url(path.join(media, 'codicons', 'codicon.css'))}">
<link rel="stylesheet" href="${url(path.join(media, 'main.css'))}">
<style id="fi-css"></style><style>:root{${THEME}}</style>
<script>
const DATA = ${JSON.stringify({ DIR, entries, gitMap, readme, keys: MDIR, T, fkeys: FKEYS })};
window.acquireVsCodeApi = () => ({
  // 실제 확장처럼 웹뷰 스크립트를 모두 읽은 뒤에 답한다
  postMessage: m => (document.readyState === 'complete' ? setTimeout(() => reply(m)) : addEventListener('load', () => reply(m))),
  getState: () => ({ preview: { open: true, width: 470 } }), setState() {},
});
const post = d => window.dispatchEvent(new MessageEvent('message', { data: d }));
function reply(m) {
  if (m.type === 'ready') post({ type: 'init', keys: DATA.keys, paths: [DATA.DIR], tabs: [], drives: [{ path: 'C:\\\\', disk: { free: 182.4e9, total: 511.9e9 } }, { path: 'D:\\\\', disk: { free: 731.2e9, total: 1000.2e9 } }], sep: '\\\\', platform: 'win32',
    showHidden: false, showSystem: false, look: { grid: false, fonts: {}, fkeyBar: true, typeColors: true, fkeys: DATA.fkeys }, iconTheme: null, columns: null, focus: 'README.md' });
  else if (m.type === 'list') post({ type: 'list', pane: 0, path: m.path, parent: 'C:\\\\Projects', entries: DATA.entries, git: DATA.gitMap, focusName: m.focusName, disk: { free: 182.4e9, total: 511.9e9 } });
  else if (m.type === 'preview') post({ type: 'preview', id: m.id, name: 'README.md', path: m.path, size: 12390, mtime: DATA.T, isDir: false, kind: 'text', text: DATA.readme });
}
</script></head><body>
<div id="toolbar"></div><div id="main"><div id="panes"></div><div class="psplit"></div><div id="preview"></div></div>
<div id="fkeys" hidden></div>
<script src="${url(path.join(media, 'main.js'))}"></script>
<script src="${url(path.join(media, 'nav.js'))}"></script>
<script src="${url(path.join(media, 'extra.js'))}"></script>
<script src="${url(path.join(media, 'finder.js'))}"></script>
</body></html>`;

// 사이드바 트리: 워크스페이스 영역에서 vsmdir-demo 를 펼치고, 즐겨찾기·파일 시스템 영역은 접은 모습
const row = (depth, chev, icon, label, cls = '') => `<div class="row ${cls}">${'<span class="ind"></span>'.repeat(depth)}`
  + `<i class="codicon codicon-chevron-${chev} chev"></i><i class="codicon codicon-${icon} ico"></i><span>${label}</span></div>`;
const tree = [row(0, 'down', 'root-folder', 'vsmdir-demo', 'sel'),
  ...dirs.map(d => row(1, 'right', 'folder', d, d === 'src' ? 'mod' : '')),
  ...files.map(([f]) => row(1, 'none', 'file', f))].join('');

const page = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="${url(path.join(media, 'codicons', 'codicon.css'))}">
<style>
:root{${THEME}}
* { box-sizing: border-box; }
body { margin: 0; height: 100vh; display: flex; flex-direction: column; background: #181818; color: #cccccc;
  font-family: var(--vscode-font-family); font-size: 13px; overflow: hidden; }
.title { height: 35px; flex: none; display: flex; align-items: center; justify-content: center; border-bottom: 1px solid #2b2b2b; font-size: 12px; color: #9d9d9d; }
.title .cmd { width: 420px; height: 24px; border: 1px solid #3c3c3c; border-radius: 6px; background: #222; display: flex; align-items: center; justify-content: center; gap: 6px; }
.work { flex: 1; display: flex; min-height: 0; }
.act { width: 48px; flex: none; display: flex; flex-direction: column; align-items: center; padding-top: 4px; border-right: 1px solid #2b2b2b; }
.act i, .act .vsm { width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; font-size: 24px; color: #868686; }
.act .on { color: #d7d7d7; box-shadow: inset 2px 0 #0078d4; }
.vsm::before { content: ''; width: 24px; height: 24px; background: #d7d7d7;
  -webkit-mask: url("${url(path.join(media, 'vsmdir.svg'))}") center / 24px no-repeat; }
.side { width: 290px; flex: none; display: flex; flex-direction: column; border-right: 1px solid #2b2b2b; }
.shead { height: 35px; display: flex; align-items: center; padding: 0 12px 0 20px; font-size: 11px; letter-spacing: .04em; }
.vhead { height: 22px; display: flex; align-items: center; padding: 0 8px 0 4px; font-size: 11px; font-weight: 700; }
.vhead .t { flex: 1; display: flex; align-items: center; gap: 2px; }
.vhead.shut { border-top: 1px solid #2b2b2b; }
.grow { flex: 1; min-height: 0; overflow: hidden; }
.row { height: 22px; display: flex; align-items: center; padding-left: 8px; white-space: nowrap; }
.row .chev { font-size: 16px; width: 16px; }
.row .ico { font-size: 16px; margin: 0 6px 0 2px; }
.row .codicon-folder { color: #dcb67a; }
.row.sel { background: #04395e; outline: 1px solid #0078d4; outline-offset: -1px; color: #fff; }
.row.mod span { color: #e2c08d; }
.ind { width: 8px; flex: none; align-self: stretch; margin-left: 8px; border-left: 1px solid #585858; }
.ed { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.tabs { height: 35px; flex: none; display: flex; background: #181818; border-bottom: 1px solid #2b2b2b; }
.tab { width: 170px; display: flex; align-items: center; gap: 6px; padding: 0 10px; background: #1f1f1f; border-top: 1px solid #0078d4; border-right: 1px solid #2b2b2b; color: #fff; }
.tab .vsm { width: 16px; height: 16px; }
.tab .vsm::before { width: 16px; height: 16px; -webkit-mask-size: 16px; display: block; }
.tab .x { margin-left: auto; font-size: 14px; }
iframe { flex: 1; border: none; width: 100%; background: #1f1f1f; }
.status { height: 22px; flex: none; display: flex; align-items: center; gap: 14px; padding: 0 10px; font-size: 12px; border-top: 1px solid #2b2b2b; color: #9d9d9d; }
</style></head><body>
<div class="title"><div class="cmd"><i class="codicon codicon-search"></i>vsmdir-demo</div></div>
<div class="work">
  <div class="act"><i class="codicon codicon-files"></i><i class="codicon codicon-search"></i><i class="codicon codicon-source-control"></i>
    <i class="codicon codicon-extensions"></i><span class="vsm on"></span></div>
  <div class="side">
    <div class="shead">HOSSAM VSMDIR</div>
    <div class="vhead"><span class="t"><i class="codicon codicon-chevron-down"></i>워크스페이스</span></div>
    <div class="grow">${tree}</div>
    <div class="vhead shut"><span class="t"><i class="codicon codicon-chevron-right"></i>즐겨찾기</span></div>
    <div class="vhead shut"><span class="t"><i class="codicon codicon-chevron-right"></i>파일 시스템</span></div>
  </div>
  <div class="ed">
    <div class="tabs"><div class="tab"><span class="vsm"></span>Hossam VSMdir<i class="codicon codicon-close x"></i></div></div>
    <iframe src="webview.html"></iframe>
  </div>
</div>
<div class="status"><span><i class="codicon codicon-source-control"></i> main</span></div>
</body></html>`;

// ---------------------------------------------------------------- 찍기
const browser = findBrowser();
if (!browser) { console.error('Chrome·Edge·Chromium 을 찾지 못했습니다.'); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-shot-'));
fs.writeFileSync(path.join(tmp, 'webview.html'), webview);
fs.writeFileSync(path.join(tmp, 'index.html'), page);
const out = path.join(tmp, 'preview.png');
// 1600×753 화면을 배율 1.275 로 찍어 2040×960
const r = spawnSync(browser, ['--headless', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', `--user-data-dir=${path.join(tmp, 'profile')}`,
  '--force-device-scale-factor=1.275', '--window-size=1600,753', '--virtual-time-budget=4000', `--screenshot=${out}`, url(path.join(tmp, 'index.html'))],
{ stdio: 'ignore', timeout: 60000 });
if (!fs.existsSync(out)) { console.error('스크린샷을 만들지 못했습니다.', r.error || ''); process.exit(1); }
for (const dest of [path.join(root, 'media', 'readme', 'preview.png'), path.join(root, 'docs', 'assets', 'preview.png')]) {
  fs.copyFileSync(out, dest);
  console.log('찍음:', path.relative(root, dest));
}
fs.rmSync(tmp, { recursive: true, force: true });
