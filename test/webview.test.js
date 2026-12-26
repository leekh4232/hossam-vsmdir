// 목록 화면을 진짜 브라우저(화면 없이)로 띄워, 다시 늘어놓아도 표시한 파일이 바뀌지 않는지 본다: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { findBrowser } = require('../scripts/browser');

const browser = findBrowser(), media = path.join(__dirname, '..', 'media');
const DIR = process.platform === 'win32' ? 'C:\\d' : '/d', sep = path.sep;

// scenario 는 브라우저 안에서 돈다. 돌려준 값을 화면에 적어 두고 읽는다
function inBrowser(scenario) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-webview-'));
  try {
    const page = path.join(tmp, 'index.html'), src = f => pathToFileURL(path.join(media, f)).href;
    fs.writeFileSync(page, `<!DOCTYPE html><meta charset="utf-8"><link rel="stylesheet" href="${src('main.css')}"><style id="fi-css"></style>
<div id="toolbar"></div><div id="main"><div id="panes"></div><div class="psplit"></div><div id="preview"></div></div><div id="fkeys" hidden></div>
<script>const sent = []; window.acquireVsCodeApi = () => ({ postMessage: m => sent.push(m), getState: () => null, setState() {} });</script>
${['main.js', 'nav.js', 'extra.js', 'finder.js'].map(f => `<script src="${src(f)}"></script>`).join('\n')}
<script>
const post = d => window.dispatchEvent(new MessageEvent('message', { data: d }));
const p = panes[0], names = () => [...p.marked].map(i => p.items[i].name).sort();
const file = (name, size, o) => ({ name, isDir: false, size, mtime: size * 1e9, ctime: 0, ...o });
const list = (entries, o) => post({ type: 'list', pane: 0, path: ${JSON.stringify(DIR)}, parent: ${JSON.stringify(sep)}, entries, ...o });
const mark = (...ns) => { p.marked = new Set(ns.map(n => p.items.findIndex(e => e.name === n))); p.cur = [...p.marked][0]; };
let out;
try {
  post({ type: 'init', keys: {}, paths: [${JSON.stringify(DIR)}], tabs: [], drives: [], sep: ${JSON.stringify(sep)}, platform: '${process.platform}', showHidden: true });
  out = (${scenario})();
} catch (e) { out = { error: e.stack }; }
document.body.innerHTML = '<pre id="out">' + btoa(unescape(encodeURIComponent(JSON.stringify(out)))) + '</pre>';
</script>`);
    const r = spawnSync(browser, ['--headless', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files', ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      `--user-data-dir=${path.join(tmp, 'profile')}`, '--dump-dom', pathToFileURL(page).href], { encoding: 'utf8', timeout: 60000 });
    const m = /<pre id="out">([^<]*)</.exec(r.stdout);
    assert.ok(m, r.stderr || String(r.error));
    const out = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'));
    assert.ok(!out.error, out.error);
    return out;
  } finally {
    // Windows의 Edge 는 끝난 뒤에도 잠시 프로필을 쥐고 있어 임시 폴더를 바로 지우지 못한다
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 임시 폴더라 남아도 됨 */ }
  }
}

test('정렬·묶기·필터·숨김·새로 고침 뒤에도 표시와 커서가 같은 파일에 있음', { skip: !browser && '브라우저가 없음' }, () => {
  const r = inBrowser(() => {
    const es = [file('a.txt', 3), file('b.md', 1), file('c.txt', 2), file('.숨김', 9, { hidden: true }), { name: '폴더', isDir: true, size: 0, mtime: 1 }];
    const out = {}, note = k => { out[k] = [names(), p.items[p.cur].name]; };
    list(es);
    mark('a.txt', 'b.md');
    sortBy(p, 'size'); note('크기순');
    sortBy(p, 'size'); note('거꾸로');
    setGroupMode('type'); note('종류로 묶기');
    sortBy(p, 'mtime'); note('묶고 정렬');
    setGroupMode('none'); note('묶지 않기');
    post({ type: 'view', showHidden: false, showSystem: false }); note('숨김 끄기');
    list([file('0.txt', 0), ...es]); note('파일이 늘어난 뒤');
    list(es.filter(e => e.name !== 'b.md')); note('표시한 파일이 없어진 뒤');
    p.filter = '*.txt'; applyFilter(p); note('필터');
    post({ type: 'list', pane: 0, path: p.data.path + sep + '폴더', parent: p.data.path, entries: [file('a.txt', 1)] }); note('다른 폴더');
    return out;
  });
  const both = [['a.txt', 'b.md'], 'a.txt'];
  assert.deepEqual(r, {
    크기순: both, 거꾸로: both, '종류로 묶기': both, '묶고 정렬': both, '묶지 않기': both, '숨김 끄기': both, '파일이 늘어난 뒤': both,
    '표시한 파일이 없어진 뒤': [['a.txt'], 'a.txt'], 필터: [[], 'a.txt'], '다른 폴더': [[], '..'],
  });
});
