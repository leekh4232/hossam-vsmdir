// 목록 화면을 진짜 브라우저(화면 없이)로 띄워 표시·이동·스크롤·글자 입력·끌어다 놓기를 본다: npm test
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

// scenario 는 브라우저 안에서 돈다. 돌려준 값을 화면에 적어 두고 읽는다. o: { platform, width }
function inBrowser(scenario, { platform = process.platform, width = 1000 } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-webview-'));
  try {
    const page = path.join(tmp, 'index.html'), src = f => pathToFileURL(path.join(media, f)).href;
    fs.writeFileSync(page, `<!DOCTYPE html><meta charset="utf-8"><link rel="stylesheet" href="${src('main.css')}"><style id="fi-css"></style>
<div id="toolbar"></div><div id="main"><div id="panes"></div><div class="psplit"></div><div id="preview"></div></div><div id="fkeys" hidden></div>
<script>const sent = []; window.acquireVsCodeApi = () => ({ postMessage: m => sent.push(m), getState: () => null, setState() {} });</script>
${['main.js', 'nav.js', 'extra.js', 'finder.js'].map(f => `<script src="${src(f)}"></script>`).join('\n')}
<script>
const post = d => window.dispatchEvent(new MessageEvent('message', { data: d }));
const p = panes[0], sep0 = ${JSON.stringify(sep)}, names = () => [...p.marked].map(i => p.items[i].name).sort();
const file = (name, size, o) => ({ name, isDir: false, size, mtime: size * 1e9, ctime: 0, ...o });
const list = (entries, o) => post({ type: 'list', pane: 0, req: p.req, path: ${JSON.stringify(DIR)}, parent: ${JSON.stringify(sep)}, entries, ...o });
const mark = (...ns) => { p.marked = new Set(ns.map(n => p.items.findIndex(e => e.name === n))); p.cur = [...p.marked][0]; };
const asked = () => sent.findLast(m => m.type === 'list');
const key = (el, k, o) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
let out;
try {
  post({ type: 'init', keys: {}, paths: [${JSON.stringify(DIR)}], tabs: [], drives: [], sep: ${JSON.stringify(sep)}, platform: '${platform}', showHidden: true });
  out = await (${scenario})();
} catch (e) { out = { error: e.stack }; }
document.body.innerHTML = '<pre id="out">' + btoa(unescape(encodeURIComponent(JSON.stringify(out)))) + '</pre>';
})();
</script>`);
    const r = spawnSync(browser, ['--headless', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files', '--virtual-time-budget=8000', `--window-size=${width},700`, ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      `--user-data-dir=${path.join(tmp, 'profile')}`, '--dump-dom', pathToFileURL(page).href], { encoding: 'utf8', timeout: 60000 });
    const m = /<body[^>]*><pre id="out">([^<]*)</.exec(r.stdout);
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
    post({ type: 'list', pane: 0, req: p.req, path: p.data.path + sep + '폴더', parent: p.data.path, entries: [file('a.txt', 1)] }); note('다른 폴더');
    return out;
  });
  const both = [['a.txt', 'b.md'], 'a.txt'];
  assert.deepEqual(r, {
    크기순: both, 거꾸로: both, '종류로 묶기': both, '묶고 정렬': both, '묶지 않기': both, '숨김 끄기': both, '파일이 늘어난 뒤': both,
    '표시한 파일이 없어진 뒤': [['a.txt'], 'a.txt'], 필터: [[], 'a.txt'], '다른 폴더': [[], '..'],
  });
});

const skip = { skip: !browser && '브라우저가 없음' };
test('이동: 늦은 응답은 버리고, 열린 뒤에만 기록·탭을 옮기고, 여는 중의 자동 새로 고침은 미룸', skip, () => {
  const r = inBrowser(() => {
    const out = {}, D = p.tabs[0].path, at = n => D + sep0 + n, note = k => { const t = tabOf(p); out[k] = [p.data.path.slice(D.length), t.hpos, t.hist.length, p.tabs.length, p.tab]; };
    const answer = (path, o) => list([file('a', 1)], { path, ...o }), fail = () => post({ type: 'error', pane: 0, req: p.req, message: '없음' });
    answer(D);
    go(p, at('느림')); const slow = p.req;
    go(p, at('1')); const n = sent.length;
    post({ type: 'refresh', noFocus: true }); out['여는 중 새로 고침'] = sent.length - n;
    answer(at('1')); post({ type: 'list', pane: 0, req: slow, path: at('느림'), parent: D, entries: [] }); note('늦은 응답');
    back(p); fail(); note('뒤로 실패'); out['오류'] = $('.marked', p.el).textContent;
    go(p, at('2')); answer(at('2'));
    back(p); back(p); out['뒤로 두 번'] = asked().path.slice(D.length); answer(D); note('뒤로');
    forward(p); answer(at('1')); note('앞으로');
    newTab(p); fail(); note('새 탭 실패');
    newTab(p); answer(at('1')); note('새 탭');
    switchTab(p, 0); answer(D); note('없어진 탭은 상위 폴더');
    closeTab(p, 1); note('다른 탭 닫기');
    newTab(p); answer(D); closeTab(p); fail(); note('탭 닫기 실패'); closeTab(p); answer(D); note('탭 닫기');
    return out;
  });
  assert.deepEqual(r, {
    '여는 중 새로 고침': 0, '늦은 응답': [sep + '1', 1, 2, 1, 0], '뒤로 실패': [sep + '1', 1, 2, 1, 0], 오류: '⚠ 없음', '뒤로 두 번': '', 뒤로: ['', 0, 3, 1, 0],
    앞으로: [sep + '1', 1, 3, 1, 0], '새 탭 실패': [sep + '1', 1, 3, 1, 0], '새 탭': [sep + '1', 0, 1, 2, 1], '없어진 탭은 상위 폴더': ['', 2, 3, 2, 0],
    '다른 탭 닫기': ['', 2, 3, 1, 0], '탭 닫기 실패': ['', 0, 1, 2, 1], '탭 닫기': ['', 2, 3, 1, 0],
  });
});

test('저절로 다시 그릴 때: 스크롤과 그사이 옮긴 커서가 그대로', skip, () => {
  const r = inBrowser(() => {
    const es = Array.from({ length: 500 }, (_, i) => file('f' + String(i).padStart(3, '0'), i)), wrap = $('.wrap', p.el), out = [];
    list(es);
    wrap.scrollTop = 5000;
    post({ type: 'refresh', noFocus: true }); list([...es, file('g', 1)], { noFocus: true }); out.push(wrap.scrollTop);
    post({ type: 'git', pane: 0, path: p.data.path, git: {} }); out.push(wrap.scrollTop);
    post({ type: 'refresh', noFocus: true }); move(p, 300); list(es, { noFocus: true, focusName: asked().focusName }); out.push(p.items[p.cur].name);
    post({ type: 'refresh', focus: { pane: 0, name: 'f450' } }); post({ type: 'refresh', noFocus: true }); list(es, { focusName: asked().focusName }); out.push(p.items[p.cur].name);
    return out;
  });
  assert.deepEqual(r, [5000, 5000, 'f299', 'f450']);
});

test('작업이 끝난 뒤의 새로 고침은 다른 곳의 포커스를 빼앗지 않음', skip, () => {
  assert.deepEqual(inBrowser(() => {
    const out = [], wrap = $('.wrap', p.el), focused = () => document.activeElement === wrap;
    for (const here of [false, true]) {
      document.hasFocus = () => here;
      list([file('a', 1)]); wrap.blur();
      post({ type: 'refresh' }); list([file('a', 1)]); out.push(focused());
      wrap.blur(); go(p, '/x'); list([], { path: '/x' }); out.push(focused());
    }
    return out;
  }), [false, true, true, true]);
});

test('드라이브 선택: 가장 가까운 드라이브, 목록에 없는 곳이면 비움. 새로 고침은 목록을 다시 달라고 함', skip, () => {
  const r = inBrowser(() => {
    const out = [], sel = $('#drive'), show = path => { go(p, path); post({ type: 'list', pane: 0, req: p.req, path, parent: null, entries: [], disk: { free: 1, total: 2 } }); out.push(sel.value); };
    post({ type: 'drives', drives: [{ path: 'C:\\' }, { path: 'C:\\mnt' }, { path: 'D:\\' }] });
    for (const x of ['c:\\a', 'C:\\mnt\\b', 'C:\\mnt2', '\\\\server\\share', 'D:\\']) show(x);
    sent.length = 0; runAction(p, 'refresh'); out.push(sent.map(m => m.type).join());
    return out;
  }, { platform: 'win32' });
  // 구분 글자는 시험하는 운영체제의 것이라 Windows에서만 하위 폴더까지 맞는다
  assert.deepEqual(r.slice(3), ['', 'D:\\', 'drives,list']);
  if (sep === '\\') assert.deepEqual(r.slice(0, 3), ['C:\\', 'C:\\mnt', 'C:\\']);
});

test('한글: 풀어쓴 이름도 필터·빠른 이동으로 찾고, 조합 중의 Enter 는 무시', skip, () => {
  const r = inBrowser(() => {
    const out = [], nfd = '한글.txt'.normalize('NFD');
    list([file('a', 1), file(nfd, 1)]);
    p.filter = '한글'; applyFilter(p); out.push(p.items.length); p.filter = '한*'; applyFilter(p); out.push(p.items.length); p.filter = ''; applyFilter(p);
    key($('.wrap', p.el), '한'); out.push(p.items[p.cur].name === nfd);
    inlineRename(p, p.items[p.cur].path);
    const n = sent.length, input = p.renaming; input.value = '한그';
    key(input, 'Enter', { keyCode: 229 }); out.push(!!p.renaming, sent.length - n);
    input.value = '한글2'; key(input, 'Enter'); out.push(sent.find(m => m.type === 'renameTo').name);
    editPath(p); const path = $('.path', p.el); path.value = ' "x" '; key(path, 'Enter', { keyCode: 229 }); out.push(asked().typed ?? null); key(path, 'Enter'); out.push([asked().path, asked().typed, asked().base === p.data.path]);
    return out;
  });
  assert.deepEqual(r, [2, 2, true, true, 0, '한글2', null, [' "x" ', true, true]]);
});

test('좁은 창: 필터 칸이 나오고, 미리보기와 자동 완성 상자가 넘치지 않음', skip, async () => {
  const r = inBrowser(async () => {
    list([file('a', 1)]);
    const out = {}, fbox = $('.fbox', p.el), w = el => el.getBoundingClientRect();
    document.body.style.width = '380px';
    out.hidden = getComputedStyle(fbox).display;
    runAction(p, 'filter'); out.shown = [getComputedStyle(fbox).display, document.activeElement === $('.filter', p.el)];
    focusPane(); out.after = getComputedStyle(fbox).display;
    setPreviewOpen(true); out.preview = w($('#preview')).width <= 380 * 0.7 + 1 && w($('#panes')).width >= 100;
    editPath(p); const input = $('.path', p.el); input.value = sep0 + 'x'; input.dispatchEvent(new Event('input'));
    const q = sent.findLast(m => m.type === 'subdirs'); post({ type: 'subdirs', id: q.id, dirs: [{ name: 'x'.repeat(300) }] });
    await wait(0);
    const box = w($('.popup.suggest')); out.suggest = box.left >= 0 && box.right <= innerWidth;
    return out;
  }, { width: 500 });
  assert.deepEqual(r, { hidden: 'none', shown: ['flex', true], after: 'none', preview: true, suggest: true });
});

test('끌어다 놓기: 앱에는 놓지 않고, 네트워크 주소와 특별한 글자가 든 경로를 지킴', skip, () => {
  const mac = inBrowser(() => {
    list([{ name: 'X.app', isDir: true, size: 0 }, { name: 'd', isDir: true, size: 0 }]);
    return ['X.app', 'd'].map(n => dropTarget(p, { target: $(`tr.row[data-i="${p.items.findIndex(e => e.name === n)}"]`, p.el) }).path === p.data.path);
  }, { platform: 'darwin' });
  assert.deepEqual(mac, [true, false]);
  const paths = ['C:\\가 나\\#%.txt', '\\\\server\\공유 폴더\\a.txt'];
  assert.deepEqual(inBrowser(`() => ${JSON.stringify(paths)}.map(x => fileUriToPath(pathToFileUri(x)))`, { platform: 'win32' }), paths);
});

test('바깥에서 끌어온 파일: 조각으로 나눠 답을 받을 때마다 보내고, 빈 폴더와 읽지 못한 파일도 알림', skip, () => {
  const r = inBrowser(async () => {
    // 진짜 File 을 읽는 동안에는 화면 없는 브라우저의 가상 시간이 먼저 끝나 버려 흉내 낸다
    const blob = n => ({ size: n, slice: (a, b) => ({ arrayBuffer: async () => new ArrayBuffer(Math.min(b, n) - a) }) });
    const f = (name, n, bad) => ({ isFile: true, name, file: (ok, no) => (bad ? no() : ok(blob(n))) });
    const d = (name, kids) => ({ isDirectory: true, name, createReader: () => ({ readEntries: ok => ok(kids.splice(0, 1)) }) });
    const items = [d('폴더', [d('빈 것', []), f('작은 것', 0)]), f('큰 것', 40 << 20), f('나쁜 것', 1, true)].map(e => ({ webkitGetAsEntry: () => e }));
    const out = [];
    sent.push = m => {
      if (m.type !== 'dropData') return;
      out.push([m.step, m.rel, m.data?.length, m.last].filter(x => x !== undefined).join());
      queueMicrotask(() => post({ type: 'dropAck', id: m.id, say: 'next' }));
    };
    await sendDropped({ items, files: [] }, '/d');
    return out;
  });
  assert.deepEqual(r, ['dir,폴더', 'dir,폴더/빈 것', 'data,폴더/작은 것,0,true', 'data,큰 것,16777216,false', 'data,큰 것,16777216,false', 'data,큰 것,8388608,true', 'fail,나쁜 것', 'end']);
});

test('모양: 글 파일 색은 고대비에서도 읽히고, 키 없는 단추에 빈 칸이 없고, 좁은 창의 단추가 미리보기를 덮지 않고, 제목 줄 뒤가 비치지 않음', skip, () => {
  const r = inBrowser(async () => {
    document.documentElement.style.cssText = '--vscode-terminal-ansiBlue: #0000ee; --vscode-charts-blue: #59a4f9';
    document.body.classList.add('typecolors');
    list([file('a.js', 1), file('b.txt', 1)]);
    const color = getComputedStyle($(`tr.row[data-i="${p.items.findIndex(e => e.name === 'b.txt')}"] .nm`, p.el)).color;
    document.body.style.width = '340px';
    setPreviewOpen(true);
    const pv = $('#preview').getBoundingClientRect(), nav = $('.pathbar', p.el).getBoundingClientRect();
    const over = [...Array(40).keys()].some(x => document.elementFromPoint(pv.left + 1 + x, nav.top + nav.height / 2)?.closest('.pathbar'));
    return { color, empty: [...document.querySelectorAll('.btn kbd')].filter(k => !k.textContent && getComputedStyle(k).display !== 'none').length, over, head: getComputedStyle($('th', p.el)).opacity };
  }, { width: 500 });
  assert.deepEqual(r, { color: 'rgb(89, 164, 249)', empty: 0, over: false, head: '1' });
});
