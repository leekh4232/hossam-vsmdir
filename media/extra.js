// VSMdir 웹뷰: 이동 기록(뒤로·앞으로), 탭, 목록 필터, 미리보기, 폴더 크기, Git 표시
// main.js·nav.js 의 전역(panes, go, render, samePath, ui …)을 쓴다

// ---------------------------------------------------------------- 탭과 이동 기록
// 탭마다 경로와 이동 기록을 따로 가진다
const newTabObj = path => ({ path, hist: [path], hpos: 0, name: null });
const tabOf = p => p.tabs[p.tab];

function initTabs(p, saved, start) {
  const list = saved?.list?.length ? saved.list : [start];
  p.tabs = list.map(newTabObj);
  p.tab = Math.max(0, Math.min(saved?.cur || 0, p.tabs.length - 1));
  tabOf(p).path = start;
  tabOf(p).hist = [start];
}

// 목록이 다른 폴더로 바뀌었을 때 (list 메시지에서 부른다)
function onNavigated(p, newPath) {
  if (!p.tabs.length) p.tabs = [newTabObj(newPath)];
  const t = tabOf(p);
  if (!t.hist[t.hpos] || !samePath(t.hist[t.hpos], newPath)) {
    t.hist = t.hist.slice(0, t.hpos + 1);
    t.hist.push(newPath);
    if (t.hist.length > 50) t.hist.shift();
    t.hpos = t.hist.length - 1;
  }
  t.path = newPath;
  // 다른 폴더로 가면 필터는 푼다
  if (p.filter) { p.filter = ''; const f = p.el && $('.filter', p.el); if (f) { f.value = ''; showFilter(p); } }
  renderTabs(p);
  updateNavButtons(p);
}

// 기록과 탭은 폴더가 열린 뒤(done)에 옮긴다. 열지 못하면 그대로 남는다. 여는 중에 또 누르면 옮겨 갈 자리에서 이어 간다
function goHist(p, step) {
  const t = tabOf(p), pos = (p.nav && p.pos != null ? p.pos : t.hpos) + step;
  if (t.hist[pos]) go(p, t.hist[pos], step < 0 ? t.hist[pos + 1] : undefined, false, { pos, done: () => { t.hpos = pos; } });
}
const back = p => goHist(p, -1), forward = p => goHist(p, 1);
function updateNavButtons(p) {
  if (!p.el || !p.tabs.length) return;
  const t = tabOf(p);
  $('.btn-back', p.el).disabled = t.hpos <= 0;
  $('.btn-fwd', p.el).disabled = t.hpos >= t.hist.length - 1;
  $('.btn-up', p.el).disabled = !p.data?.parent;
}

// 탭 t 로 옮긴다. 그 폴더가 없어졌으면 상위 폴더를 연다. before: 옮기기 직전에 할 일
function openTab(p, t, before) {
  go(p, t.path, t.name, false, { to: t, fallback: 'any', done: () => {
    tabOf(p).name = p.items[p.cur]?.name;
    before?.();
    p.tab = Math.max(0, p.tabs.indexOf(t));
  } });
}
function newTab(p, path = p.data?.path) {
  if (!path) return;
  const t = newTabObj(path);
  openTab(p, t, () => p.tabs.push(t));
}
function switchTab(p, k) {
  if (k !== p.tab && p.tabs[k]) openTab(p, p.tabs[k]);
}
function stepTab(p, step) {
  const n = p.tabs.length, at = p.nav && p.to ? Math.max(0, p.tabs.indexOf(p.to)) : p.tab;
  switchTab(p, (at + step + n) % n);
}
function closeTab(p, k = p.tab) {
  const t = p.tabs[k], cur = tabOf(p);
  if (!t || p.tabs.length < 2) return;
  const cut = () => { p.tabs = p.tabs.filter(x => x !== t); p.tab = Math.max(0, p.tabs.indexOf(cur)); };
  if (t === cur) return openTab(p, p.tabs[k + 1] || p.tabs[k - 1], cut);      // 지금 탭을 닫으면 오른쪽(없으면 왼쪽) 탭으로
  cut();
  renderTabs(p);
}
// 탭이 하나뿐이면 탭 줄을 숨긴다
function renderTabs(p) {
  if (!p.el) return;
  const box = $('.tabs', p.el);
  box.classList.toggle('one', p.tabs.length < 2);
  box.innerHTML = p.tabs.map((t, k) => {
    const label = t.path.split(sep).filter(Boolean).pop() || t.path;
    return `<div class="tab${k === p.tab ? ' on' : ''}" data-k="${k}" title="${esc(t.path)}"><span>${esc(label)}</span>`
      + `<button class="tclose" data-k="${k}" title="탭 닫기"><i class="codicon codicon-close"></i></button></div>`;
  }).join('') + '<button class="tnew" title="새 탭"><i class="codicon codicon-add"></i></button>';
  sendState();
}

// ---------------------------------------------------------------- 필터
// 글자를 치면 그 글자가 들어간 항목만, * ? 를 쓰면 이름 전체가 그 꼴인 항목만 보인다
function matchFilter(p, name) {
  const f = nfc(p.filter);
  if (!f) return true;
  name = nfc(name);
  if (/[*?]/.test(f)) {
    if (p.filterRe?.src !== f) {
      const re = f.split(/([*?])/).map(x => (x === '*' ? '.*' : x === '?' ? '.' : x.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('');
      p.filterRe = { src: f, re: new RegExp('^(' + re.split(/\s*[;,]\s*/).join('|') + ')$', 'i') };
    }
    return p.filterRe.re.test(name);
  }
  return name.toLowerCase().includes(f.toLowerCase());
}
// 좁은 창에서는 필터 칸을 숨겨 두고, 쓰는 동안만 경로 표시줄 자리에 보인다
const showFilter = (p, on) => p.el.classList.toggle('filtering', !!(on || p.filter));
function applyFilter(p) {
  const name = p.items[p.cur]?.name;
  p.marked.clear();
  p.cur = 0;
  rebuild(p, name);
  if (p.cur === 0 && p.items[0]?.up && p.items.length > 1 && p.filter) p.cur = 1;
  render(p);
}

// ---------------------------------------------------------------- 미리보기
ui.preview = ui.preview || { open: false, width: 380 };
let pvId = 0, pvPath = null, pvTimer;
function setPreviewOpen(open) {
  ui.preview.open = open;
  saveUi();
  document.body.classList.toggle('preview-open', open);
  document.documentElement.style.setProperty('--preview-w', ui.preview.width + 'px');
  $('[data-act="togglePreview"]')?.classList.toggle('on', open);
  pvPath = null;
  pvId++;                                 // 닫은 뒤에 온 응답은 버린다
  stopPdf($('#preview'));
  if (open) schedulePreview();
  visible().forEach(fitCrumbs);
}
function schedulePreview() {
  if (!ui.preview.open) return;
  clearTimeout(pvTimer);
  pvTimer = setTimeout(() => {
    const p = panes[active], e = p.items[p.cur];
    const target = !e ? null : e.up ? p.data?.path : e.path;
    if (!target || target === pvPath) return;
    pvPath = target;
    vscode.postMessage({ type: 'preview', id: ++pvId, path: target });
  }, 120);
}
const fmtBytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
// 미리보기 창(id = pvId)과 훑어보기(id = ql.id, finder.js)가 같은 응답을 쓴다
const livePreview = m => m.id === pvId || (ql && m.id === ql.id);
function onPreview(m) {
  if (!livePreview(m)) return;
  const box = m.id === pvId ? $('#preview') : $('#ql .qlbox');
  stopPdf(box);
  const head = `<div class="pvhead">${iconHtml(m.name || '', !!m.isDir, false)}<span>${esc(m.name || '')}</span></div>`;
  let body = '';
  if (m.kind === 'image') body = `<div class="pvimg"><img src="${esc(m.uri)}" alt=""></div>`;
  else if (m.kind === 'video') body = `<video class="pvmedia" controls src="${esc(m.uri)}"></video>`;
  else if (m.kind === 'audio') body = `<audio class="pvmedia" controls src="${esc(m.uri)}"></audio>`;
  else if (m.kind === 'text') body = '<pre class="pvtext"></pre>';
  else if (m.kind === 'pdf') body = '<div class="pvpdf"></div>';
  else if (m.kind === 'dir') body = `<div class="pvinfo">폴더 ${m.dirs.toLocaleString()}개 · 파일 ${m.files.toLocaleString()}개</div>`;
  else if (m.kind === 'error') body = `<div class="pvinfo err">${esc(m.message)}</div>`;
  else body = '<div class="pvinfo">미리 볼 수 없는 파일입니다</div>';
  const meta = [m.isDir ? '' : m.size != null ? fmtBytes(m.size) : '', m.mtime ? fmtDate(m.mtime) : ''].filter(Boolean).join(' · ');
  box.innerHTML = head + `<div class="pvbody">${body}</div><div class="pvmeta">${esc(meta)}${m.cut ? ' · 앞부분만 표시' : ''}</div>`;
  if (m.kind === 'text') $('.pvtext', box).textContent = m.text;     // 글은 textContent 로 넣어 HTML로 해석되지 않게 한다
  if (m.kind === 'pdf') renderPdf(m, box);
}

// PDF: pdf.js(media/pdfjs, npm run vendor 로 복사)를 처음 쓸 때 불러와 앞쪽 몇 쪽을 그린다
let pdfBase = '', pdfLib = null;
const PDF_PAGES = 10;
const pdfTasks = new Map();              // 미리보기 칸 → 읽고 있는 PDF. 다른 파일로 넘어가면 그만 읽는다
function stopPdf(box) { pdfTasks.get(box)?.destroy(); pdfTasks.delete(box); }
async function renderPdf(m, box) {
  const host = $('.pvpdf', box), meta = $('.pvmeta', box);
  try {
    if (!pdfLib) {
      // 워커는 웹뷰 리소스 주소를 읽지 못해 30초쯤 멈춘다. 스크립트는 blob 으로 만들어 넘기고, 글꼴 같은 자료는 화면 쪽에서 받는다(useWorkerFetch)
      const worker = await (await fetch(pdfBase + '/pdf.worker.min.mjs')).text();
      pdfLib = await import(pdfBase + '/pdf.min.mjs');
      pdfLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));
    }
    if (!livePreview(m)) return;
    const task = pdfLib.getDocument({
      url: m.uri, isEvalSupported: false, disableRange: true, disableStream: true, useWorkerFetch: false,
      cMapUrl: pdfBase + '/cmaps/', cMapPacked: true, standardFontDataUrl: pdfBase + '/standard_fonts/', wasmUrl: pdfBase + '/wasm/',
    });
    pdfTasks.set(box, task);
    const doc = await task.promise;
    try {
      const n = Math.min(doc.numPages, PDF_PAGES);
      meta.textContent += ` · ${doc.numPages}쪽${doc.numPages > n ? ` · 앞 ${n}쪽만 표시` : ''}`;
      for (let i = 1; i <= n && livePreview(m); i++) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: Math.max(0.1, (host.clientWidth - 16) / base.width) * devicePixelRatio });
        const c = document.createElement('canvas');
        c.className = 'pvpage';
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        host.appendChild(c);
        await page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: vp }).promise;
      }
    } finally { task.destroy(); }
  } catch (e) {
    if (livePreview(m)) host.innerHTML = `<div class="pvinfo err">PDF를 표시하지 못했습니다: ${esc(e.message || String(e))}</div>`;
  }
}
function wirePreview() {
  $('.psplit').addEventListener('mousedown', e => {
    e.preventDefault();
    const startX = e.clientX, startW = ui.preview.width;
    const onMove = ev => {
      ui.preview.width = Math.round(Math.max(200, Math.min(innerWidth * 0.7, startW - (ev.clientX - startX))));
      document.documentElement.style.setProperty('--preview-w', ui.preview.width + 'px');
    };
    const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); saveUi(); visible().forEach(fitCrumbs); };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
  $('#preview').dataset.vscodeContext = '{"preventDefaultContextMenuItems":true}';
}

// ---------------------------------------------------------------- 폴더 크기
const dirSizes = new Map();
function onDirSize(m) {
  dirSizes.set(nkey(m.path), m.size);
  for (const p of visible()) {
    const i = p.items.findIndex(e => e.isDir && !e.up && samePath(e.path, m.path));
    if (i < 0) continue;
    p.items[i].size = m.size; p.items[i].sized = true;
    const cell = $(`tr.row[data-i="${i}"] .c-size`, p.el);   // 가상 스크롤로 그려지지 않은 줄이면 없음
    if (cell) cell.textContent = fmtSize(p.items[i]);
  }
}

// ---------------------------------------------------------------- Git 표시
const GIT_CLS = { M: 'mod', A: 'add', U: 'untracked', D: 'del', '!': 'conflict' };
const gitOf = (p, e) => (p.git && !e.up ? p.git[nkey(e.name)] : null);

// ---------------------------------------------------------------- 연결
const EXTRA_ACTIONS = {
  back, forward, newTab: p => newTab(p), closeTab: p => closeTab(p),
  nextTab: p => stepTab(p, 1), prevTab: p => stepTab(p, -1),
  openInNewTab: p => { const e = p.items[p.cur]; newTab(p, e && e.isDir && !e.up ? e.path : p.data?.path); },
  filter: p => { const f = $('.filter', p.el); showFilter(p, true); f.focus(); f.select(); },
  togglePreview: () => setPreviewOpen(!ui.preview.open),
};
function runExtra(p, action) {
  const fn = EXTRA_ACTIONS[action];
  if (!fn) return false;
  fn(p);
  return true;
}

function wireExtra(p) {
  const el = p.el;
  $('.btn-back', el).addEventListener('click', () => { setActive(p.i); back(p); });
  $('.btn-fwd', el).addEventListener('click', () => { setActive(p.i); forward(p); });
  // 마우스의 뒤로·앞으로 버튼
  el.addEventListener('mouseup', e => { if (e.button === 3) { back(p); e.preventDefault(); } else if (e.button === 4) { forward(p); e.preventDefault(); } });
  // 탭
  $('.tabs', el).addEventListener('click', e => {
    setActive(p.i);
    const c = e.target.closest('.tclose'), t = e.target.closest('.tab');
    if (c) closeTab(p, +c.dataset.k);
    else if (e.target.closest('.tnew')) newTab(p);
    else if (t) switchTab(p, +t.dataset.k);
  });
  $('.tabs', el).addEventListener('auxclick', e => { const t = e.target.closest('.tab'); if (t && e.button === 1) closeTab(p, +t.dataset.k); });
  // 폴더를 가운데 버튼으로 누르면 새 탭에서 연다
  $('tbody', el).addEventListener('auxclick', e => {
    if (e.button !== 1) return;
    const tr = e.target.closest('tr.row'), it = tr && p.items[+tr.dataset.i];
    if (it && it.isDir && !it.up) { e.preventDefault(); newTab(p, it.path); }
  });
  // 필터 입력칸
  const f = $('.filter', el);
  f.addEventListener('focus', () => { setActive(p.i); vscode.postMessage({ type: 'inputFocus', value: true }); });
  f.addEventListener('blur', () => { showFilter(p); vscode.postMessage({ type: 'inputFocus', value: false }); });
  f.addEventListener('input', () => { p.filter = f.value.trim(); applyFilter(p); });
  f.addEventListener('keydown', e => {
    if (composing(e)) { /* 글자를 조합하는 중 */ }
    else if (e.key === 'Escape') { f.value = ''; p.filter = ''; applyFilter(p); focusPane(); }
    else if (e.key === 'Enter' || e.key === 'ArrowDown') { focusPane(); e.preventDefault(); }
    e.stopPropagation();
  });
}
