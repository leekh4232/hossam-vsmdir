// VSMdir 웹뷰: 화면 그리기와 이동·표시 키. 파일 작업은 확장(extension.js)이 한다
const vscode = acquireVsCodeApi();
const $ = (s, el = document) => el.querySelector(s);

let active = 0, sep = '\\', platform = 'win32';
let showHidden = false, showSystem = false;
// 숨김·시스템 항목은 설정에서 켠 경우에만 보인다 (둘 다인 항목은 둘 다 켜야 보임)
const shown = e => (!e.hidden || showHidden) && (!e.system || showSystem);
// 패널은 하나. 폴더 트리는 사이드바(확장의 lib/tree.js)에 있다
const panes = [0].map(i => ({
  i, el: null, data: null, items: [], cur: 0, marked: new Set(), sortKey: 'name', asc: true,
  tabs: [], tab: 0, filter: '', git: null,     // 탭·필터·Git 표시 (extra.js)
}));
const visible = () => panes;
// 한글 이름은 모아 쓴 꼴(NFC)과 풀어쓴 꼴(NFD)이 섞여 있다. 견줄 때는 모아 쓴 꼴로 맞춘다
const nfc = s => s.normalize('NFC');
// 같은 파일로 볼 이름의 꼴 (lib/fsops.js 의 key 와 같음)
const nkey = n => (platform === 'linux' ? n : (platform === 'darwin' ? nfc(n) : n).toLowerCase());
const samePath = (a, b) => nkey(a) === nkey(b);
// Mac 의 앱은 폴더이지만 파일처럼 다룬다
const isApp = e => platform === 'darwin' && e.isDir && /\.app$/i.test(e.name);
// 한글을 조합하는 중에 누른 키. Enter 를 이때 처리하면 덜 된 글자로 실행되고, 조합이 끝난 뒤 한 번 더 온다
const composing = e => e.isComposing || e.keyCode === 229;

// ---------------------------------------------------------------- 도구 모음
const BUTTONS = [
  ['refresh', 'refresh', '', '새로 고침'], ['|'],
  ['openWorkspace', 'root-folder', '작업 영역'], ['revealActive', 'target', '현재 파일'], ['|'],
  ['copy', 'copy', '복사'], ['move', 'arrow-right', '이동'], ['delete', 'trash', '삭제'],
  ['rename', 'edit', '이름'], ['mkdir', 'new-folder', '새 폴더'], ['|'],
  ['compress', 'file-zip', '압축'], ['extract', 'package', '풀기'], ['|'],
  ['find', 'search', '찾기'], ['mcd', 'list-tree', 'MCD'], ['qcd', 'bookmark', 'QCD'],
  ['menu', 'menu', '메뉴'], ['|'], ['togglePreview', 'open-preview', '미리보기'], ['|'],
  ['toggleHidden', 'eye', '숨김'], ['toggleSystem', 'shield', '시스템'],
];

function buildToolbar() {
  const tb = $('#toolbar');
  tb.innerHTML = BUTTONS.map(([id, icon, label, key]) => id === '|' ? '<div class="sep"></div>'
    : `<button class="btn" data-act="${id}" data-label="${label || key}"><i class="codicon codicon-${icon}"></i>${label ? label + '<kbd></kbd>' : ''}</button>`).join('')
    + '<div class="sep"></div><select id="drive" title="드라이브"></select>';
  tb.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'refresh') refreshAll();
    else runAction(panes[active], act);
    focusPane();
  });
  $('#drive').addEventListener('change', e => { go(panes[active], e.target.value); focusPane(); });
}

// ---------------------------------------------------------------- 패널
function buildPanes() {
  const box = $('#panes');
  box.innerHTML = '';
  for (const p of visible()) {
    const el = document.createElement('div');
    el.className = 'pane';
    el.innerHTML = `
      <div class="tabs one"></div>
      <div class="pathbar">
        <button class="ibtn btn-tree" title="폴더 트리(사이드바) 열기·닫기"><i class="codicon codicon-layout-sidebar-left"></i></button>
        <button class="ibtn btn-back" title="뒤로"><i class="codicon codicon-arrow-left"></i></button>
        <button class="ibtn btn-fwd" title="앞으로"><i class="codicon codicon-arrow-right"></i></button>
        <button class="ibtn btn-up" title="상위 폴더"><i class="codicon codicon-arrow-up"></i></button>
        <div class="addr"><div class="crumbs"></div><input class="path" spellcheck="false"></div>
        <div class="fbox"><i class="codicon codicon-filter"></i><input class="filter" placeholder="필터 (*.py)" spellcheck="false"></div>
      </div>
      <div class="body">
        <div class="wrap" tabindex="0" data-vscode-context='{"webviewSection":"background","preventDefaultContextMenuItems":true}'>
          <table><thead><tr></tr></thead><tbody></tbody></table>
        </div>
      </div>
      <div class="status"><span class="count"></span><span class="marked"></span><span class="disk"></span></div>`;
    box.appendChild(el);
    p.el = el;
    wirePane(p);
    renderHead(p);
    renderTabs(p);
    if (p.data) { build(p); render(p); renderCrumbs(p); updateNavButtons(p); }
  }
  if (active >= visible().length) active = 0;
  markActive();
}

function wirePane(p) {
  const el = p.el, wrap = $('.wrap', el), body = $('tbody', el);
  el.addEventListener('mousedown', () => setActive(p.i), true);
  wireCrumbs(p);
  wireDnd(p);
  wireExtra(p);
  wireFinder(p);
  new ResizeObserver(() => fitCrumbs(p)).observe($('.addr', el));
  wireHead(p);
  body.addEventListener('click', e => {
    const tr = e.target.closest('tr.row');
    if (!tr) return;
    const i = +tr.dataset.i;
    if (e.ctrlKey || e.metaKey) toggleMark(p, i);
    else if (e.shiftKey) { for (let k = Math.min(p.cur, i); k <= Math.max(p.cur, i); k++) if (!p.items[k].up && !p.items[k].hdr) p.marked.add(k); }
    else p.marked.clear();
    move(p, i);
  });
  body.addEventListener('dblclick', e => { const tr = e.target.closest('tr.row'); if (tr) enter(p, +tr.dataset.i); });
  // 우클릭: 탐색기처럼 누른 항목으로 커서를 옮기고, 표시한 항목 밖이면 표시를 푼다. 메뉴는 VS Code가 띄운다
  wrap.addEventListener('contextmenu', e => {
    setActive(p.i);
    const tr = e.target.closest('tr.row');
    if (tr) {
      const i = +tr.dataset.i;
      if (!p.marked.has(i)) p.marked.clear();
      p.cur = i;
      paint(p);
    }
    sendState(true);
  }, true);
  let scrollQueued = false;
  wrap.addEventListener('scroll', () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => { scrollQueued = false; drawRows(p); });
  });
  new ResizeObserver(() => drawRows(p)).observe(wrap);
  wrap.addEventListener('keydown', e => onKey(p, e));
  wrap.addEventListener('keyup', e => {
    if (e.key === 'Alt' && altUsed) { altUsed = false; e.preventDefault(); e.stopPropagation(); }
  });
  wrap.addEventListener('focus', () => setActive(p.i));
}

function setActive(i) {
  if (active === i) return;
  active = i;
  markActive();
  sendState();
  schedulePreview();
}
function markActive() {
  visible().forEach(p => p.el.classList.toggle('active', p.i === active));
  $('[data-act="toggleHidden"]')?.classList.toggle('on', showHidden);
  $('[data-act="toggleSystem"]')?.classList.toggle('on', showSystem);
}
// 파일 탭이나 선택 창을 닫으면 VS Code 는 웹뷰에 포커스를 돌려주지만, 목록이 아니라 body 가 받아 키가 듣지 않는다
window.addEventListener('focus', () => { if (document.activeElement === document.body) focusPane(); });
function focusPane() { const p = panes[active]; if (p.el) $('.wrap', p.el).focus(); }

// ---------------------------------------------------------------- 목록
const typeOf = e => e.isDir ? '파일 폴더' : (e.name.includes('.') ? e.name.split('.').pop().toUpperCase() + ' 파일' : '파일');
// 폴더는 크기를 계산한 경우에만 보여 준다 (폴더 크기 계산 기능)
const fmtSize = e => (e.isDir && !e.sized) ? '' : e.size < 1024 ? e.size + ' B' : Math.ceil(e.size / 1024).toLocaleString() + ' KB';
const fmtDate = t => t ? new Date(t).toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ARCH = ['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar'];
function icon(e) {
  if (e.up) return 'arrow-up';
  if (e.isDir) return 'folder';
  const x = e.name.includes('.') ? e.name.split('.').pop().toLowerCase() : '';
  if (['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg', 'ico'].includes(x)) return 'file-media';
  if (ARCH.includes(x)) return 'file-zip';
  if (x === 'pdf') return 'file-pdf';
  if (['exe', 'com', 'msi', 'bat', 'cmd', 'ps1', 'sh', 'command'].includes(x)) return 'gear';
  if (['js', 'ts', 'py', 'rs', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'html', 'css', 'json', 'ipynb', 'md', 'xml', 'yml', 'yaml'].includes(x)) return 'file-code';
  return 'file';
}
// ---------------------------------------------------------------- 파일 아이콘 테마
// 확장이 보내 준 VS Code 아이콘 테마로 탐색기와 같은 규칙에 따라 아이콘을 고른다.
// 테마가 없으면(아이콘 테마 '없음') codicon 으로 그린다
let theme = null, fiClass = new Map();
function setIconTheme(t) {
  theme = t && t.defs ? t : null;
  fiClass = new Map();
  const sheet = $('#fi-css')?.sheet;
  if (!sheet) { theme = null; return; }
  while (sheet.cssRules.length) sheet.deleteRule(0);
  for (const f of theme?.fonts || []) {
    const src = f.src.map(x => `url("${x.u}")${x.format ? ` format("${x.format}")` : ''}`).join(',');
    try { sheet.insertRule(`@font-face{font-family:"fi-${f.id}";src:${src};font-weight:${f.weight || 'normal'};font-style:${f.style || 'normal'}}`); } catch { /* 무시 */ }
  }
}
// 쓰는 아이콘만 그때그때 CSS 규칙을 만든다 (테마에 따라 정의가 수천 개)
function iconClass(id) {
  const d = theme?.defs[id];
  if (!d) return null;
  let c = fiClass.get(id);
  if (c) return c;
  c = 'fi' + fiClass.size;
  fiClass.set(id, c);
  const sheet = $('#fi-css').sheet;
  if (d.u) sheet.insertRule(`.${c}{background-image:url("${d.u}")}`, sheet.cssRules.length);
  else {
    const font = theme.fonts.find(f => f.id === d.font) || theme.fonts[0];
    const ch = String(d.c).replace(/"/g, '\\"');
    sheet.insertRule(`.${c}::before{content:"${ch}";font-family:"fi-${font?.id}";${d.color ? `color:${d.color};` : ''}font-size:${d.size || font?.size || '100%'}}`, sheet.cssRules.length);
  }
  return c;
}
function themeIconId(name, isDir, open) {
  const t = theme, n = name.toLowerCase();
  if (isDir) return (open ? t.folderNamesExpanded[n] : t.folderNames[n]) || (open ? t.folderExpanded || t.folder : t.folder);
  if (t.fileNames[n]) return t.fileNames[n];
  // 가장 긴 확장자부터 (a.test.js → test.js → js)
  for (let i = n.indexOf('.'); i >= 0; i = n.indexOf('.', i + 1)) {
    const x = n.slice(i + 1);
    if (x && t.fileExtensions[x]) return t.fileExtensions[x];
  }
  let lang = t.langName[n];
  for (let i = n.indexOf('.'); !lang && i >= 0; i = n.indexOf('.', i + 1)) lang = t.langExt[n.slice(i + 1)];
  return (lang && t.languageIds[lang]) || t.file;
}
// 파일·폴더 아이콘 HTML. 테마가 없으면 codicon(fallback)으로
function iconHtml(name, isDir, open, fallback) {
  const c = theme && iconClass(themeIconId(name, isDir, open));
  return c ? `<i class="fi ${c}"></i>` : `<i class="codicon codicon-${fallback || (isDir ? 'folder' : 'file')}"></i>`;
}

// 격자·영역별 글꼴은 CSS 변수로 넘긴다 (style 속성은 웹뷰 보안 정책에 막히지만 CSSOM은 된다)
function applyLook(l) {
  if (!l) return;
  document.body.classList.toggle('grid', !!l.grid);
  document.body.classList.toggle('typecolors', l.typeColors !== false);
  renderFkeys(l.fkeys, l.fkeyBar !== false);
  const root = document.documentElement.style;
  for (const [area, f] of Object.entries(l.fonts || {})) {
    f.family ? root.setProperty(`--f-${area}-family`, f.family) : root.removeProperty(`--f-${area}-family`);
    f.size > 0 ? root.setProperty(`--f-${area}-size`, f.size + 'px') : root.removeProperty(`--f-${area}-size`);
  }
}

const join = (dir, name) => (dir.endsWith(sep) ? dir : dir + sep) + name;

function build(p) {
  const d = p.data;
  const list = d.entries.filter(e => shown(e) && matchFilter(p, e.name)).map(e => {
    if (!e.isDir) return e;
    const sz = dirSizes.get(nkey(join(d.path, e.name)));
    return sz == null ? e : { ...e, size: sz, sized: true };
  }).sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    const r = COLS[p.sortKey]?.cmp?.(a, b) || 0;
    return (p.asc ? 1 : -1) * (r || a.name.localeCompare(b.name, 'ko', { sensitivity: 'base', numeric: true }));
  });
  p.items = d.parent ? [{ name: '..', isDir: true, up: true, path: d.parent }] : [];
  for (const e of groupItems(list)) p.items.push(e.hdr ? e : { ...e, path: join(d.path, e.name) });
  renderHead(p);
}

// 목록을 다시 늘어놓는다. 표시와 커서는 번호로 들고 있으므로 이름으로 되찾는다.
// 그대로 두면 다른 파일이 표시된 채로 남아 삭제·이동이 그 파일에 적용된다
function rebuild(p, focusName) {
  const marked = new Set([...p.marked].map(i => p.items[i]?.name)), name = focusName ?? p.items[p.cur]?.name;
  build(p);
  p.marked = new Set();
  p.items.forEach((e, i) => { if (!e.up && !e.hdr && marked.has(e.name)) p.marked.add(i); });
  const at = p.items.findIndex(e => !e.hdr && (e.name === name || e.path === name));
  p.cur = skipHdr(p, at < 0 ? p.cur : at);
}

function rowHtml(p, i) {
  const e = p.items[i];
  if (e.hdr) return hdrHtml(e, i);
  const ctx = esc(JSON.stringify({ webviewSection: 'item', isDir: !!e.isDir && !e.up, isArchive: ARCH.includes(extOf(e)), hasGit: !!gitOf(p, e), preventDefaultContextMenuItems: true }));
  const g = gitOf(p, e);
  // .gitignore 에 걸린 항목은 VS Code 탐색기처럼 흐리게. 확장자별 색은 Git 색이 없을 때만
  const ign = !e.up && p.ignored?.has(nkey(e.name)), tc = !g && typeColorOf(e);
  return `<tr class="row${i === p.cur ? ' cur' : ''}${p.marked.has(i) ? ' mark' : ''}${e.hidden || e.system || ign ? ' hid' : ''}" data-i="${i}" draggable="${!e.up}" data-vscode-context="${ctx}">`
    + shownCols().map(({ k }) => k !== 'name' ? `<td class="c-${k} dim">${e.up ? '' : esc(String(COLS[k].cell(e)))}</td>`
      : `<td class="c-name"><span class="name${g ? ' git-' + GIT_CLS[g.c] : ''}${tc ? ' tc-' + tc : ''}">${e.up ? '<i class="codicon codicon-arrow-up"></i>' : iconHtml(e.name, e.isDir, false, icon(e))}<span class="nm">${esc(e.name)}</span>`
      + `${g ? `<span class="gbadge">${g.dir ? '●' : g.c}</span>` : ''}</span></td>`).join('')
    + '<td class="c-fill"></td></tr>';
}

// ---------------------------------------------------------------- 가상 스크롤
// 항목이 수만 개여도 화면에 보이는 줄과 위아래 여유 줄(VS_PAD)만 DOM으로 만든다.
// 나머지 자리는 위·아래 빈 줄(tr.vpad)의 높이로 채워 스크롤 막대 길이를 맞춘다. 줄 높이는 모두 같다고 본다
const VS_PAD = 40;
let rowH = 22;
function drawRows(p, force) {
  if (!p.el || !p.data || p.renaming) return;      // 이름 바꾸는 입력칸이 사라지지 않게
  const wrap = $('.wrap', p.el), body = $('tbody', p.el), n = p.items.length;
  const headH = $('thead', p.el).offsetHeight;
  const first = Math.min(n, Math.floor(Math.max(0, wrap.scrollTop) / rowH));   // 필터로 항목이 줄면 scrollTop 이 범위를 넘을 수 있음
  const last = Math.min(n, first + Math.ceil(Math.max(0, wrap.clientHeight - headH) / rowH) + 1);
  // 그려 둔 줄이 보이는 범위 위아래로 여유(VS_PAD/2)가 남아 있으면 다시 만들지 않는다 (더블클릭이 끊기지 않게)
  const v = p.vs;
  if (!force && v && (v.start === 0 || v.start <= first - VS_PAD / 2) && (v.end === n || v.end >= last + VS_PAD / 2)) return;
  const s = Math.max(0, first - VS_PAD), e = Math.min(n, last + VS_PAD);
  const span = shownCols().length + 1;
  let html = `<tr class="vpad"><td colspan="${span}"></td></tr>`;
  for (let i = s; i < e; i++) html += rowHtml(p, i);
  body.innerHTML = html + `<tr class="vpad"><td colspan="${span}"></td></tr>`;
  body.firstChild.firstChild.style.height = s * rowH + 'px';
  body.lastChild.firstChild.style.height = (n - e) * rowH + 'px';
  p.vs = { start: s, end: e };
  // 글꼴 설정·아이콘에 따라 줄 높이가 다르다. 그린 줄 전체의 평균으로 재어 다르면 다시 그린다 (한 줄로 재면 오차가 쌓임)
  const h = e > s ? (body.lastChild.getBoundingClientRect().top - body.children[1].getBoundingClientRect().top) / (e - s) : 0;
  if (h && Math.abs(h - rowH) > 0.5) { rowH = h; for (const q of visible()) q.vs = null; drawRows(p, true); }
}
// 커서 줄이 화면에 보이는지
function curShown(p) {
  const wrap = $('.wrap', p.el), top = p.cur * rowH, headH = $('thead', p.el).offsetHeight;
  return top + rowH > wrap.scrollTop && top < wrap.scrollTop + wrap.clientHeight - headH;
}
// 커서 줄이 보이게 스크롤한다 (그려지지 않은 줄일 수 있으므로 위치를 계산한다)
function revealRow(p, i) {
  const wrap = $('.wrap', p.el), headH = $('thead', p.el).offsetHeight;
  const top = i * rowH;
  if (top < wrap.scrollTop) wrap.scrollTop = Math.floor(top);
  else if (headH + top + rowH > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = Math.ceil(headH + top + rowH - wrap.clientHeight);
  drawRows(p);
}

// keep: 커서로 스크롤하지 않는다 (사용자가 누른 것이 아니라 저절로 다시 그릴 때)
function render(p, keep) {
  if (!p.el || !p.data) return;
  drawRows(p, true);
  const vis = p.data.entries.filter(shown), nd = vis.filter(e => e.isDir).length, off = p.data.entries.length - vis.length;
  const shownN = p.items.filter(e => !e.up && !e.hdr).length;
  $('.count', p.el).textContent = (p.filter ? `필터 '${p.filter}' · ${shownN}개 일치 / ` : '')
    + `폴더 ${nd}개 · 파일 ${vis.length - nd}개` + (off ? ` · 숨긴 항목 ${off}개` : '');
  showDisk(p);
  paint(p, keep);
}

// 커서·표시만 바뀔 때는 줄을 다시 만들지 않고 강조만 바꾼다.
// 줄을 다시 만들면 더블클릭의 두 클릭이 서로 다른 요소에 떨어져 더블클릭이 인식되지 않는다
function paint(p, keep) {
  if (!p.el || !p.data) return;
  if (p.items[p.cur]?.hdr) p.cur = skipHdr(p, p.cur);
  if (!keep) revealRow(p, p.cur);
  for (const tr of $('tbody', p.el).children) {
    if (!tr.classList.contains('row')) continue;
    const i = +tr.dataset.i;
    tr.classList.toggle('cur', i === p.cur);
    tr.classList.toggle('mark', p.marked.has(i));
  }
  showMarked(p);
  sendState();
  if (p.i === active) { schedulePreview(); updateQuickLook(p); }
}
// 표시한 항목의 크기 합계 (폴더는 크기를 계산한 경우만 더한다). 폴더를 열지 못했으면 그 까닭
function showMarked(p) {
  const el = $('.marked', p.el);
  if (p.error) { el.innerHTML = `<span class="err">⚠ ${esc(p.error)}</span>`; return; }
  const its = [...p.marked].map(i => p.items[i]).filter(Boolean);
  const sz = its.reduce((s, e) => s + (e.isDir ? (e.sized ? e.size : 0) : e.size), 0);
  el.textContent = its.length ? `${its.length}개 표시됨 · ${fmtBytes(sz)}${its.some(e => e.isDir && !e.sized) ? ' + 폴더' : ''}` : '';
}

// ---------------------------------------------------------------- 열
// 열 너비·순서·표시 여부는 확장의 globalState('columns')에 저장해 다시 열어도 유지된다
const extOf = e => (!e.isDir && e.name.includes('.') ? e.name.split('.').pop().toLowerCase() : '');
const attrOf = e => (e.ro ? 'R' : '') + (e.hidden ? 'H' : '') + (e.system ? 'S' : '');
const COLS = {
  name: { label: '이름', w: 280 },
  mtime: { label: '수정한 날짜', w: 150, cell: e => fmtDate(e.mtime), cmp: (a, b) => a.mtime - b.mtime },
  ctime: { label: '만든 날짜', w: 150, cell: e => fmtDate(e.ctime), cmp: (a, b) => (a.ctime || 0) - (b.ctime || 0) },
  type: { label: '유형', w: 110, cell: typeOf, cmp: (a, b) => typeOf(a).localeCompare(typeOf(b), 'ko') },
  ext: { label: '확장자', w: 70, cell: extOf, cmp: (a, b) => extOf(a).localeCompare(extOf(b)) },
  size: { label: '크기', w: 90, cell: fmtSize, cmp: (a, b) => a.size - b.size },
  attr: { label: '속성', w: 60, cell: attrOf, cmp: (a, b) => attrOf(a).localeCompare(attrOf(b)) },
};
const MIN_W = 40;
const DEFAULT_COLS = [['name', 1], ['mtime', 1], ['type', 1], ['size', 1], ['ctime', 0], ['ext', 0], ['attr', 0]]
  .map(([k, on]) => ({ k, w: COLS[k].w, on: !!on }));
let cols = DEFAULT_COLS.map(c => ({ ...c }));
const shownCols = () => cols.filter(c => c.on);
// 저장된 값에서 모르는 열·중복은 버리고, 새로 생긴 열은 기본값으로 붙인다
function setCols(saved) {
  const list = [];
  for (const c of Array.isArray(saved) ? saved : []) if (c && COLS[c.k] && !list.some(x => x.k === c.k)) list.push(c);
  for (const d of DEFAULT_COLS) if (!list.some(c => c.k === d.k)) list.push(d);
  cols = list.map(c => ({ k: c.k, w: Math.max(MIN_W, +c.w || COLS[c.k].w), on: c.k === 'name' || !!c.on }));
}
const saveCols = () => vscode.postMessage({ type: 'columns', cols });
function refreshCols() { for (const q of visible()) if (q.el) { renderHead(q); render(q); } }

function renderHead(p) {
  $('thead tr', p.el).innerHTML = shownCols().map(({ k }) => `<th class="c-${k}" data-k="${k}">${COLS[k].label}`
    + (k === p.sortKey ? ` <i class="codicon codicon-chevron-${p.asc ? 'up' : 'down'}"></i>` : '') + '<span class="rz"></span></th>').join('')
    + '<th class="c-fill"></th>';
  sizeCols(p);
}
// 열마다 px 너비를 주고, 남는 자리는 마지막 빈 열(c-fill)이 채운다. 합이 패널보다 넓으면 가로로 스크롤된다
function sizeCols(p) {
  const ths = $('thead tr', p.el).children;
  let sum = 0;
  shownCols().forEach((c, i) => { ths[i].style.width = c.w + 'px'; sum += c.w; });
  $('table', p.el).style.minWidth = sum + 'px';
}

// 열 제목: 클릭 = 정렬, 오른쪽 끝 끌기 = 너비, 제목 끌기 = 순서, 우클릭 = 보일 열 고르기
function wireHead(p) {
  const head = $('thead', p.el);
  let drag = null, dragEnd = 0;
  const clearDrop = () => head.querySelectorAll('.drop-l, .drop-r, .moving').forEach(t => t.classList.remove('drop-l', 'drop-r', 'moving'));
  // 끌어 놓을 자리: 마우스가 있는 제목의 왼쪽 절반이면 그 앞, 오른쪽 절반이면 그 뒤
  const dropAt = x => {
    const ths = [...head.querySelectorAll('th[data-k]')];
    for (const th of ths) { const r = th.getBoundingClientRect(); if (x < r.right) return { th, before: x < r.left + r.width / 2 }; }
    return ths.length ? { th: ths[ths.length - 1], before: false } : null;
  };
  const onMove = e => {
    const dx = e.clientX - drag.x;
    if (drag.resize) {
      drag.c.w = Math.max(MIN_W, drag.w + dx);
      for (const q of visible()) if (q.el) sizeCols(q);
      return;
    }
    if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    clearDrop();
    head.querySelector(`th[data-k="${drag.c.k}"]`)?.classList.add('moving');
    const t = dropAt(e.clientX);
    if (t && t.th.dataset.k !== drag.c.k) t.th.classList.add(t.before ? 'drop-l' : 'drop-r');
  };
  const onUp = e => {
    removeEventListener('mousemove', onMove, true);
    removeEventListener('mouseup', onUp, true);
    clearDrop();
    const d = drag;
    drag = null;
    if (d.resize) { dragEnd = Date.now(); saveCols(); return; }
    if (!d.moved) return;
    dragEnd = Date.now();
    const t = dropAt(e.clientX);
    if (!t || t.th.dataset.k === d.c.k) return;
    cols.splice(cols.indexOf(d.c), 1);
    const at = cols.findIndex(c => c.k === t.th.dataset.k);
    cols.splice(t.before ? at : at + 1, 0, d.c);
    saveCols();
    refreshCols();
  };
  head.addEventListener('mousedown', e => {
    const th = e.target.closest('th[data-k]');
    if (e.button !== 0 || !th) return;
    e.preventDefault();
    drag = { c: cols.find(c => c.k === th.dataset.k), x: e.clientX, resize: !!e.target.closest('.rz'), moved: false };
    drag.w = drag.c.w;
    addEventListener('mousemove', onMove, true);
    addEventListener('mouseup', onUp, true);
  });
  head.addEventListener('click', e => {
    const th = e.target.closest('th[data-k]');
    if (th && !e.target.closest('.rz') && Date.now() - dragEnd > 200) sortBy(p, th.dataset.k);
  });
  // 열 제목 줄 어디서든 우클릭하면 VS Code 메뉴 대신 열 목록을 띄운다
  head.addEventListener('contextmenu', e => {
    e.preventDefault();
    e.stopPropagation();
    setActive(p.i);
    const items = cols.map(c => ({ k: c.k, label: COLS[c.k].label, icon: c.on ? 'check' : 'blank', dim: c.k === 'name' }));
    items.push({ k: '', label: '열 기본값으로 되돌리기', icon: 'discard' });
    openPopup(head, items, it => {
      if (it.k === 'name') return focusPane();
      if (!it.k) setCols(null);
      else { const c = cols.find(x => x.k === it.k); c.on = !c.on; }
      saveCols();
      refreshCols();
      focusPane();
    });
    const el = popup.el;
    el.style.left = Math.max(4, Math.min(e.clientX, innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = Math.max(4, Math.min(e.clientY, innerHeight - el.offsetHeight - 8)) + 'px';
  });
}

function move(p, i) { p.error = null; p.cur = skipHdr(p, i, i < p.cur ? -1 : 1); paint(p); }
function toggleMark(p, i) { const e = p.items[i]; if (e && !e.up && !e.hdr) p.marked.has(i) ? p.marked.delete(i) : p.marked.add(i); }
// 정렬은 폴더마다 기억한다 (Finder). 기억이 없는 폴더는 이름순
function sortBy(p, k, asc) {
  p.asc = asc ?? (p.sortKey === k ? !p.asc : true); p.sortKey = k;
  if (!p.data) return;
  rebuild(p);
  render(p);
  vscode.postMessage({ type: 'folderSort', path: p.data.path, key: k, asc: p.asc });
}

// noFocus: 목록에 포커스를 주지 않는다 (사이드바 트리에서 고른 경우. 웹뷰가 포커스를 가져가면 키 입력이 목록으로 온다)
// done: 목록을 받은 뒤 할 일 (탭·이동 기록은 열린 뒤에 옮긴다), auto: 보던 폴더 새로 고침, pos·to: 옮겨 갈 기록 번호·탭
// more: 확장에 함께 보낼 것 { typed, base, fallback } (extension.js 의 sendList)
let reqSeq = 0;
function go(p, path, focusName, noFocus, { done, auto, pos, to, ...more } = {}) {
  if (p.renaming) p.renaming.blur();
  // 요청마다 번호를 붙여, 느린 폴더의 늦은 응답이 나중에 연 폴더를 덮지 않게 한다
  Object.assign(p, { req: ++reqSeq, nav: !auto, done, pos, to, focusName });
  vscode.postMessage({ type: 'list', pane: p.i, req: p.req, path, focusName, noFocus, ...more });
}
function goUp(p) { if (p.data?.parent) go(p, p.data.parent, p.data.path); }
// noFocus: 다른 프로그램이 파일을 바꿔 저절로 새로 고칠 때. 포커스를 목록으로 가져오지 않는다
function refreshAll(focus, noFocus) {
  for (const p of visible()) {
    if (!p.data) continue;
    if (p.renaming) { p.pendingRefresh = true; continue; }
    if (p.nav) { p.missed = true; continue; }        // 다른 폴더를 여는 중이면 그것을 취소하지 않는다
    // 커서를 둘 이름은 정해 준 경우만 보낸다. 응답을 기다리는 동안 커서를 옮겼을 수 있다
    go(p, p.data.path, focus && focus.pane === p.i ? focus.name : p.focusName, noFocus, { auto: true, fallback: 'gone' });
  }
}

function enter(p, i = p.cur) {
  const e = p.items[i];
  if (!e || e.hdr) return;
  if (e.up) return goUp(p);
  if (e.isDir && !isApp(e)) return go(p, e.path);
  vscode.postMessage({ type: 'openFile', path: e.path });
}

// ---------------------------------------------------------------- 키
// 설정(vsmdir.keys)에 지정한 키만 VSMdir가 쓰고 이벤트 전달을 멈춘다(stopPropagation).
// 지정하지 않은 키는 그대로 VS Code로 넘어가 F1·Ctrl+P 같은 VS Code 단축키가 동작한다
let keymap = new Map();
const NAMED = {
  enter: 'Enter', return: 'Enter', backspace: 'Backspace', delete: 'Delete', del: 'Delete', insert: 'Insert', ins: 'Insert',
  space: ' ', tab: 'Tab', escape: 'Escape', esc: 'Escape', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
};
// 글자·숫자는 자판 배열이나 Mac의 Option 조합과 상관없이 맞도록 물리 키(code)로 비교한다
// 문장 부호는 수정 키와 함께 누르면 Shift 때문에 글자가 바뀌므로(. → >) 물리 키로 원래 글자를 찾는다
const PUNCT = { Period: '.', Comma: ',', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backslash: '\\', Backquote: '`' };
const keyName = e => (/^(Key[A-Z]|Digit[0-9])$/.test(e.code) ? e.code
  : (e.ctrlKey || e.metaKey || e.altKey) && PUNCT[e.code] ? PUNCT[e.code] : e.key);
const isPunct = k => k.length === 1 && !/^(Key|Digit)/.test(k);
const sig = (c, a, s, m, k) => `${c ? 'C' : ''}${a ? 'A' : ''}${s && !isPunct(k) ? 'S' : ''}${m ? 'M' : ''}|${k}`;

function parseKey(spec) {
  let c = false, a = false, s = false, m = false, key = null;
  const parts = spec.trim() === '+' ? ['+'] : spec.split('+').map(x => x.trim()).filter(Boolean);
  for (const raw of parts) {
    const t = raw.toLowerCase();
    if (t === 'ctrl' || t === 'control') c = true;
    else if (t === 'alt' || t === 'option' || t === 'opt') a = true;
    else if (t === 'shift') s = true;
    else if (t === 'cmd' || t === 'meta' || t === 'win' || t === 'super') m = true;
    else if (t === 'mod') { if (platform === 'darwin') m = true; else c = true; }
    else if (/^[a-z]$/.test(t)) key = 'Key' + t.toUpperCase();
    else if (/^[0-9]$/.test(t)) key = 'Digit' + t;
    else if (/^f([1-9]|1[0-2])$/.test(t)) key = t.toUpperCase();
    else key = NAMED[t] || (raw.length === 1 ? raw : null);
  }
  return key ? sig(c, a, s, m, key) : null;
}

let keySpecs = {};
function setKeys(keys) {
  keySpecs = keys || {};
  keymap = new Map();
  for (const [action, spec] of Object.entries(keySpecs)) {
    for (const one of String(spec || '').split(',')) {
      const k = one.trim() && parseKey(one);
      if (k) keymap.set(k, action);
    }
  }
  updateHints();
}

// 도구 모음 버튼에 지금 지정된 키를 보여 준다
const showKey = spec => String(spec || '').split(',')[0].trim().replace(/\bMod\b/i, platform === 'darwin' ? 'Cmd' : 'Ctrl');
function updateHints() {
  document.querySelectorAll('[data-act]').forEach(b => {
    const k = showKey(keySpecs[b.dataset.act]);
    const kbd = $('kbd', b);
    if (kbd) kbd.textContent = k;
    b.title = (b.dataset.label || '') + (k ? ` (${k})` : '');
  });
}

function runAction(p, action) {
  if (action === 'open') enter(p);
  else if (action === 'parent') goUp(p);
  else if (action === 'mark') { toggleMark(p, p.cur); move(p, p.cur + 1); }
  else if (action === 'clearMarks') { p.marked.clear(); paint(p); }
  else if (action === 'selectAll') { p.items.forEach((e, i) => !e.up && !e.hdr && p.marked.add(i)); paint(p); }
  else if (FINDER_ACTIONS[action]) FINDER_ACTIONS[action](p);
  else if (action === 'editPath') editPath(p);
  else if (action === 'refresh') { dirSizes.clear(); vscode.postMessage({ type: 'drives' }); refreshAll(); }
  else if (runExtra(p, action)) { /* 뒤로·탭·필터·미리보기 (extra.js) */ }
  else { sendState(true); vscode.postMessage({ type: 'action', name: action }); }
}

let typed = '', typedAt = 0, altUsed = false;
function onKey(p, e) {
  if (composing(e)) return;
  if (ql && e.key === 'Escape') { closeQuickLook(); e.preventDefault(); e.stopPropagation(); return; }
  const action = keymap.get(sig(e.ctrlKey, e.altKey, e.shiftKey, e.metaKey, keyName(e)));
  if (action) {
    if (e.altKey) altUsed = true;
    runAction(p, action);
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const k = e.key, rows = Math.max(1, Math.floor($('.wrap', p.el).clientHeight / rowH) - 2);
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  // Shift+↑↓: 지나가는 항목을 표시(선택)에 더한다 (탐색기·Finder와 같음)
  if (e.shiftKey && (k === 'ArrowDown' || k === 'ArrowUp')) {
    const next = skipHdr(p, p.cur + (k === 'ArrowDown' ? 1 : -1), k === 'ArrowDown' ? 1 : -1);
    for (const i of [p.cur, next]) if (!p.items[i].up && !p.items[i].hdr) p.marked.add(i);
    move(p, next);
  } else if (k === 'ArrowDown') move(p, p.cur + 1);
  else if (k === 'ArrowUp') move(p, p.cur - 1);
  else if (k === 'PageDown') move(p, p.cur + rows);
  else if (k === 'PageUp') move(p, p.cur - rows);
  else if (k === 'Home') move(p, 0);
  else if (k === 'End') move(p, p.items.length - 1);
  else if (k.length === 1 && k !== ' ') {
    // 글자를 치면 그 글자로 시작하는 항목으로 이동 (탐색기·Finder와 같음)
    const now = Date.now();
    typed = now - typedAt < 800 ? typed + k.toLowerCase() : k.toLowerCase();
    typedAt = now;
    const n = p.items.length, start = typed.length === 1 ? p.cur + 1 : p.cur;
    for (let j = 0; j < n; j++) {
      const idx = (start + j) % n;
      if (!p.items[idx].up && nfc(p.items[idx].name).toLowerCase().startsWith(nfc(typed))) { move(p, idx); break; }
    }
  } else return;
  e.preventDefault();
  e.stopPropagation();
}

// ---------------------------------------------------------------- 상태 보내기
let stateTimer;
function sendState(now) {
  clearTimeout(stateTimer);
  const send = () => vscode.postMessage({
    type: 'state', active,
    panes: panes.map(p => {
      const c = p.items[p.cur];
      return {
        path: p.data ? p.data.path : '',
        cur: c ? { path: c.path, name: c.name, isDir: !!c.isDir, up: !!c.up } : null,
        marked: [...p.marked].map(i => p.items[i]?.path).filter(Boolean),
      };
    }),
    tabs: panes.map(p => ({ list: p.tabs.map(t => t.path), cur: p.tab })),
  });
  now ? send() : (stateTimer = setTimeout(send, 30));
}

// ---------------------------------------------------------------- 확장에서 오는 메시지
window.addEventListener('message', ({ data: m }) => {
  if (m.type === 'init') {
    sep = m.sep; platform = m.platform; pdfBase = m.pdfjs;
    showHidden = m.showHidden; showSystem = m.showSystem;
    setIconTheme(m.iconTheme);
    applyLook(m.look);
    if (platform !== 'win32') $('[data-act="toggleSystem"]')?.remove();   // 시스템 속성은 Windows에만 있다
    setKeys(m.keys);
    setCols(m.columns);
    groupMode = m.groupBy || 'none';
    setDrives(m.drives);
    panes.forEach((p, i) => initTabs(p, m.tabs?.[i], m.paths[i]));
    buildPanes();
    wirePreview();
    setPreviewOpen(ui.preview.open);
    go(panes[0], m.paths[0], m.focus, m.noFocus, { fallback: 'any' });   // focus: '편집 중인 파일 위치'로 열었을 때
  } else if (m.type === 'list') {
    const p = panes[m.pane], { nav, done } = p;
    if (m.req !== p.req) return;
    const same = !!p.data && samePath(p.data.path, m.path);
    // 같은 폴더를 다시 읽었으면 스크롤을 그대로 둔다. 커서가 보이던 참이면 커서를 따라간다
    const keep = same && !m.focusName && p.el && !curShown(p);
    p.nav = p.missed = false;
    p.done = p.focusName = null;
    if (nav) p.error = null;
    p.data = m;
    p.git = m.git || null;
    if (!same) {
      p.marked.clear();
      p.ignored = null;
      p.sortKey = m.sort?.k || 'name'; p.asc = m.sort ? !!m.sort.asc : true;
    }
    // 다른 폴더로 갔거나, 뒤로·탭 전환처럼 같은 폴더를 다시 연 경우에도 기록·탭을 맞춘다
    done?.();
    if (!same || done) onNavigated(p, m.path);
    if (!p.el) return;
    // 상위 폴더로 올라가면 방금 있던 폴더에 커서를 둔다 (Mdir 동작)
    if (!same) p.cur = 0;
    rebuild(p, m.focusName || (same ? undefined : ''));
    renderCrumbs(p);
    syncDrive();
    render(p, keep);
    updateNavButtons(p);
    // 새로 고침은 포커스가 이미 이 화면에 있을 때만 목록에 준다. 그사이 띄운 이름 입력창이 닫히고 다음 Enter 가 목록에 적용된다
    if (p.i === active && !m.noFocus && (nav || document.hasFocus()) && !document.activeElement?.closest('input, .popup')) focusPane();
  } else if (m.type === 'keys') {
    setKeys(m.keys);
  } else if (m.type === 'go') {
    go(panes[m.pane], m.path, m.focusName, m.noFocus);
  } else if (m.type === 'unmark') {
    for (const p of panes) { for (const i of p.marked) if (m.paths.includes(p.items[i]?.path)) p.marked.delete(i); if (p.el) paint(p); }
  } else if (m.type === 'refresh') {
    refreshAll(m.focus, m.noFocus);
  } else if (m.type === 'inlineRename') {
    inlineRename(panes[active], m.path);
  } else if (m.type === 'ignored') {
    const p = panes[m.pane];
    if (p.data && samePath(p.data.path, m.path)) { p.ignored = new Set(m.names); drawRows(p, true); }
  } else if (m.type === 'groupBy') {
    setGroupMode(m.mode);
  } else if (m.type === 'focusList') {
    focusPane();
  } else if (m.type === 'enter') {
    enter(panes[m.pane]);
  } else if (m.type === 'sort') {
    sortBy(panes[active], m.key, true);
  } else if (m.type === 'view') {
    showHidden = m.showHidden; showSystem = m.showSystem;
    markActive();
    for (const p of visible()) {
      if (!p.data) continue;
      rebuild(p);
      render(p);
    }
  } else if (m.type === 'iconTheme') {
    setIconTheme(m.theme);
    for (const p of visible()) render(p, true);
  } else if (m.type === 'look') {
    applyLook(m);
    for (const p of visible()) fitCrumbs(p);
  } else if (m.type === 'local') {
    runAction(panes[active], m.name);
  } else if (m.type === 'subdirs') {
    onSubdirs(m);
  } else if (m.type === 'dirSize') {
    onDirSize(m);
  } else if (m.type === 'dirSizesDone') {
    for (const p of visible()) if (p.data && p.sortKey === 'size') { rebuild(p); render(p); }
  } else if (m.type === 'drives') {
    setDrives(m.drives);
  } else if (m.type === 'dropAck') {
    dropAcks.get(m.id)?.(m.say);
  } else if (m.type === 'preview') {
    onPreview(m);
  } else if (m.type === 'git') {
    const p = panes[m.pane];
    if (p.data && samePath(p.data.path, m.path)) { p.git = m.git; render(p, true); }
  } else if (m.type === 'error') {
    const p = panes[m.pane], { missed } = p;
    if (m.req !== p.req) return;
    p.nav = p.missed = false;
    p.done = p.focusName = null;
    p.error = m.message;
    if (p.el) showMarked(p);
    syncDrive();
    if (missed) refreshAll(undefined, true);
  }
});

buildToolbar();
// 'ready' 는 마지막 스크립트(finder.js)가 보낸다
