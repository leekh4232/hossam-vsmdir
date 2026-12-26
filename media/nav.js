// VSMdir 웹뷰: 경로 표시줄(주소 표시줄)과 끌어다 놓기. main.js 의 전역(vscode, $, go, panes …)을 쓴다

// ---------------------------------------------------------------- 하위 폴더 요청
const pendingDirs = new Map();
let dirReq = 0;
// base: path 가 사용자가 치고 있는 경로일 때 기준이 되는 폴더
function subdirs(path, base) {
  return new Promise(res => {
    const id = ++dirReq;
    pendingDirs.set(id, res);
    vscode.postMessage({ type: 'subdirs', id, path, base });
  });
}
function onSubdirs(m) {
  const r = pendingDirs.get(m.id);
  if (r) { pendingDirs.delete(m.id); r(m.dirs || []); }
}

// ---------------------------------------------------------------- 드롭다운 (경로 표시줄용)
let popup = null;
function closePopup(refocus) {
  if (!popup) return;
  popup.el.remove();
  popup.anchor?.classList.remove('open');
  popup = null;
  if (refocus) focusPane();
}
function openPopup(anchor, items, onPick) {
  closePopup();
  const el = document.createElement('div');
  el.className = 'popup';
  el.tabIndex = 0;
  el.dataset.vscodeContext = '{"preventDefaultContextMenuItems":true}';
  el.innerHTML = items.length
    ? items.map((it, i) => `<div class="pitem${it.dim ? ' dim' : ''}" data-i="${i}">${it.icon ? `<i class="codicon codicon-${it.icon}"></i>` : iconHtml(it.label, true, false)}<span>${esc(it.label)}</span></div>`).join('')
    : '<div class="pempty">하위 폴더 없음</div>';
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  el.style.top = r.bottom + 2 + 'px';
  el.style.maxHeight = Math.max(120, innerHeight - r.bottom - 12) + 'px';
  el.style.left = Math.max(4, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
  anchor.classList.add('open');
  let cur = Math.max(0, items.findIndex(x => x.active));
  const paintPopup = () => {
    el.querySelectorAll('.pitem').forEach((d, i) => d.classList.toggle('sel', i === cur));
    el.querySelector('.pitem.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const pick = i => { closePopup(); if (items[i]) onPick(items[i]); };
  el.addEventListener('mousemove', e => { const d = e.target.closest('.pitem'); if (d && +d.dataset.i !== cur) { cur = +d.dataset.i; paintPopup(); } });
  el.addEventListener('click', e => { const d = e.target.closest('.pitem'); if (d) pick(+d.dataset.i); });
  el.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') cur = Math.min(items.length - 1, cur + 1);
    else if (e.key === 'ArrowUp') cur = Math.max(0, cur - 1);
    else if (e.key === 'Home') cur = 0;
    else if (e.key === 'End') cur = items.length - 1;
    else if (e.key === 'Enter') { pick(cur); e.preventDefault(); e.stopPropagation(); return; }
    else if (e.key === 'Escape' || e.key === 'Tab') { closePopup(true); e.preventDefault(); e.stopPropagation(); return; }
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      for (let j = 1; j <= items.length; j++) {
        const idx = (cur + j) % items.length;
        if (items[idx].label.toLowerCase().startsWith(k)) { cur = idx; break; }
      }
    } else return;
    paintPopup();
    e.preventDefault();
    e.stopPropagation();
  });
  popup = { el, anchor };
  paintPopup();
  el.focus();
}
document.addEventListener('mousedown', e => { if (popup && !popup.el.contains(e.target) && !popup.anchor.contains(e.target)) closePopup(); }, true);
window.addEventListener('blur', () => closePopup());

// ---------------------------------------------------------------- 경로 표시줄
function splitPath(full) {
  let root = '/';
  if (platform === 'win32') {
    const m = full.match(/^([A-Za-z]:\\|\\\\[^\\]+\\[^\\]+\\?)/);
    root = m ? m[1] : full;
  }
  const parts = [{ name: platform === 'win32' ? root.replace(/\\$/, '') : '/', path: root, root: true }];
  let acc = root;
  for (const seg of full.slice(root.length).split(sep).filter(Boolean)) {
    acc = join(acc, seg);
    parts.push({ name: seg, path: acc });
  }
  return parts;
}

function renderCrumbs(p) {
  if (!p.el || !p.data) return;
  const box = $('.crumbs', p.el);
  const parts = splitPath(p.data.path);
  p.crumbParts = parts;
  box.innerHTML = '<button class="crumb more" title="상위 경로" hidden>«</button>' + parts.map((c, i) =>
    `<span class="seg" data-i="${i}"><button class="crumb" data-i="${i}">${c.root ? '<i class="codicon codicon-server"></i>' : ''}${esc(c.name)}</button>`
    + `<button class="chev" data-i="${i}" title="하위 폴더"><i class="codicon codicon-chevron-right"></i></button></span>`).join('');
  fitCrumbs(p);
}

// 경로가 길어 넘치면 앞쪽 폴더부터 « 버튼 안으로 접는다
function fitCrumbs(p) {
  if (!p.el || !p.crumbParts) return;
  const box = $('.crumbs', p.el);
  const segs = [...box.querySelectorAll('.seg')], more = $('.more', box);
  segs.forEach(s => { s.hidden = false; });
  more.hidden = true;
  let k = 0;
  while (box.scrollWidth > box.clientWidth + 1 && k < segs.length - 1) {
    segs[k++].hidden = true;
    more.hidden = false;
  }
  p.hiddenCrumbs = k;
}

function wireCrumbs(p) {
  const bar = $('.crumbs', p.el), input = $('.path', p.el);
  bar.addEventListener('click', async e => {
    setActive(p.i);
    const crumb = e.target.closest('.crumb'), chev = e.target.closest('.chev');
    if (chev) {
      if (chev.classList.contains('open')) return closePopup(true);
      const part = p.crumbParts[+chev.dataset.i], next = p.crumbParts[+chev.dataset.i + 1];
      const dirs = (await subdirs(part.path)).filter(shown);
      openPopup(chev, dirs.map(d => ({ label: d.name, path: join(part.path, d.name), dim: d.hidden || d.system, active: next && samePath(next.name, d.name) })),
        it => go(p, it.path));
    } else if (crumb && crumb.classList.contains('more')) {
      if (crumb.classList.contains('open')) return closePopup(true);
      const hidden = p.crumbParts.slice(0, p.hiddenCrumbs).reverse();
      openPopup(crumb, hidden.map(c => ({ label: c.root ? c.path : c.name, path: c.path, icon: c.root ? 'server' : 'folder' })), it => go(p, it.path));
    } else if (crumb) {
      go(p, p.crumbParts[+crumb.dataset.i].path);
      focusPane();
    } else {
      editPath(p);           // 빈 곳을 누르면 경로를 직접 입력 (탐색기와 같음)
    }
  });
  input.addEventListener('focus', () => { setActive(p.i); vscode.postMessage({ type: 'inputFocus', value: true }); });
  input.addEventListener('blur', () => {
    vscode.postMessage({ type: 'inputFocus', value: false });
    p.el.classList.remove('editing');
    fitCrumbs(p);
  });
  input.addEventListener('keydown', e => {
    if (composing(e)) { /* 글자를 조합하는 중 */ }
    else if (e.key === 'Enter') { if (input.value.trim()) go(p, input.value, undefined, false, { typed: true, base: p.data?.path }); focusPane(); }
    else if (e.key === 'Escape') focusPane();
    e.stopPropagation();
  });
  $('.btn-up', p.el).addEventListener('click', () => { setActive(p.i); goUp(p); focusPane(); });
  $('.btn-tree', p.el).addEventListener('click', () => runAction(p, 'toggleTree'));
}

function editPath(p) {
  if (!p.el || !p.data) return;
  const input = $('.path', p.el);
  p.el.classList.add('editing');
  input.value = p.data.path;
  input.focus();
  input.select();
}

// ---------------------------------------------------------------- 화면 상태
// 웹뷰 안에서만 쓰는 화면 상태(미리보기 창 열림·폭)를 기억한다
const ui = vscode.getState() || {};
const saveUi = () => vscode.setState(ui);

// ---------------------------------------------------------------- 끌어다 놓기
// 목록 안 폴더로: 표시한 항목(없으면 끈 항목)을 옮긴다. 같은 드라이브면 이동, 다른 드라이브면 복사 (탐색기와 같음)
//   Ctrl(Mac은 Option)을 누르고 놓으면 복사, Shift(Mac은 Cmd)를 누르고 놓으면 이동
// 탐색기·Finder에서 끌어온 파일: 경로를 알 수 있으면 같은 규칙으로, 모르면 내용을 받아 복사한다
const DND = 'application/x-vsmdir';
let dragPaths = null;

function dropTarget(p, e) {
  const row = e.target.closest('tr.row');
  if (row) {
    const it = p.items[+row.dataset.i];
    if (it?.isDir && !isApp(it)) return { el: row, path: it.path };
  }
  if (e.target.closest('.wrap') && p.data) return { el: $('.wrap', p.el), path: p.data.path };
  return null;
}
let dropEl = null;
const setDropEl = el => { if (dropEl !== el) { dropEl?.classList.remove('drop'); dropEl = el; el?.classList.add('drop'); } };

function wireDnd(p) {
  const body = $('tbody', p.el), area = $('.body', p.el);
  body.addEventListener('dragstart', e => {
    const tr = e.target.closest('tr.row');
    const i = +tr.dataset.i;
    if (!p.marked.has(i)) { p.marked.clear(); p.cur = i; paint(p); }
    const sel = p.marked.size ? [...p.marked].map(k => p.items[k]) : [p.items[i]];
    dragPaths = sel.filter(x => !x.up).map(x => x.path);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData(DND, JSON.stringify(dragPaths));
    e.dataTransfer.setData('text/plain', dragPaths.join('\n'));
    e.dataTransfer.setData('text/uri-list', dragPaths.map(pathToFileUri).join('\r\n'));
  });
  body.addEventListener('dragend', () => { dragPaths = null; setDropEl(null); });

  // dragenter·dragover에서 preventDefault 해야 VS Code가 드롭을 가로채지 않고 이 화면이 받는다
  const over = e => {
    const t = dropTarget(p, e);
    const types = [...e.dataTransfer.types];
    if (!t || !(types.includes(DND) || types.includes('Files') || types.includes('text/uri-list'))) { setDropEl(null); return; }
    if (dragPaths && dragPaths.some(x => samePath(x, t.path))) { setDropEl(null); e.dataTransfer.dropEffect = 'none'; e.preventDefault(); e.stopPropagation(); return; }
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = copyKey(e) ? 'copy' : 'move';
    setDropEl(t.el);
  };
  area.addEventListener('dragenter', over);
  area.addEventListener('dragover', over);
  area.addEventListener('dragleave', e => { if (!area.contains(e.relatedTarget)) setDropEl(null); });
  area.addEventListener('drop', async e => {
    const t = dropTarget(p, e);
    setDropEl(null);
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    setActive(p.i);
    const mode = copyKey(e) ? 'copy' : moveKey(e) ? 'move' : 'auto';
    const own = e.dataTransfer.getData(DND);
    if (own) return vscode.postMessage({ type: 'drop', paths: JSON.parse(own), dest: t.path, mode });
    const uris = e.dataTransfer.getData('text/uri-list').split(/\r?\n/).filter(u => u.startsWith('file:'));
    if (uris.length) return vscode.postMessage({ type: 'drop', paths: uris.map(fileUriToPath), dest: t.path, mode });
    await sendDropped(e.dataTransfer, t.path);
  });
}
const copyKey = e => (platform === 'darwin' ? e.altKey : e.ctrlKey);
const moveKey = e => (platform === 'darwin' ? e.metaKey : e.shiftKey);

// 네트워크 경로(\\서버\공유)는 file://서버/공유 로 적는다
function pathToFileUri(p) {
  const s = platform === 'win32' ? p.replace(/\\/g, '/') : p;
  return 'file:' + (s.startsWith('//') ? '' : s.startsWith('/') ? '//' : '///') + s.split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');
}
function fileUriToPath(u) {
  const { host, pathname } = new URL(u);
  const s = decodeURIComponent(pathname);
  if (platform !== 'win32') return s;
  return ((host ? '//' + host : '') + s.replace(/^\/([A-Za-z]:)/, '$1')).replace(/\//g, '\\');
}

// 경로 없이 들어온 파일·폴더를 하나씩 확장에 보낸다 (폴더는 안까지 모두. extension.js 의 dropData 가 받는다)
// 큰 파일을 한 번에 보내면 조용히 빠지므로 조각으로 나누고, 조각마다 확장의 답을 기다린다
const DROP_CHUNK = 16 << 20;
const dropAcks = new Map();
let dropSeq = 0;
async function sendDropped(dt, dest) {
  // 끌어온 항목은 놓은 바로 그때만 꺼낼 수 있다. 첫 await 전에 모두 꺼낸다
  const entries = [...dt.items].map(it => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean), files = [...dt.files];
  if (!entries.length && !files.length) return;
  const id = ++dropSeq;
  const post = m => vscode.postMessage({ type: 'dropData', id, dest, ...m });
  const ask = m => new Promise(res => { dropAcks.set(id, res); post(m); });
  const sendFile = async (rel, f) => {
    for (let at = 0; ; at += DROP_CHUNK) {
      let data;
      try { data = new Uint8Array(await f.slice(at, at + DROP_CHUNK).arrayBuffer()); } catch { return ask({ step: 'fail', rel }); }
      const last = at + DROP_CHUNK >= f.size, say = await ask({ step: 'data', rel, first: at === 0, last, data });
      if (last || say !== 'next') return say;
    }
  };
  // 'stop' 을 돌려주면 모두 그만둔다
  const walk = async (entry, dir) => {
    const rel = dir + entry.name;
    if (entry.isFile) {
      const f = await new Promise(res => entry.file(res, () => res(null)));
      return f ? sendFile(rel, f) : ask({ step: 'fail', rel });
    }
    if (await ask({ step: 'dir', rel }) !== 'next') return 'skip';
    const reader = entry.createReader();
    for (;;) {
      const list = await new Promise(res => reader.readEntries(res, () => res(null)));
      if (!list) return ask({ step: 'fail', rel });
      if (!list.length) return 'next';
      for (const c of list) if (await walk(c, rel + '/') === 'stop') return 'stop';
    }
  };
  if (entries.length) { for (const e of entries) if (await walk(e, '') === 'stop') break; }
  else for (const f of files) if (await sendFile(f.name, f) === 'stop') break;
  dropAcks.delete(id);
  post({ step: 'end' });
}
