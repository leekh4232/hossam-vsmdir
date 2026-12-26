// VSMdir 웹뷰: Finder·탐색기·Mdir 경험 — 목록 안 이름 바꾸기, 훑어보기(Quick Look), 끌어 범위 선택,
// 경로 자동 완성, 그룹으로 묶기, 확장자별 색, 기능키 막대, 드라이브 남은 공간
// main.js·nav.js·extra.js 의 전역(panes, paint, drawRows, subdirs, onPreview …)을 쓴다. 맨 마지막에 읽는다

// ---------------------------------------------------------------- 그룹으로 묶기
// 묶음 머리줄은 p.items 안에 { hdr: true } 로 들어간다. 커서·표시는 머리줄을 건너뛴다
let groupMode = 'none';
const DAY = 86400000;
const DATE_ORDER = ['오늘', '어제', '지난 7일', '지난 30일', '올해', '그 이전'];
function groupOf(e) {
  if (groupMode === 'type') return e.isDir ? '폴더' : typeOf(e);
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), t = e.mtime || 0;
  if (t >= today) return '오늘';
  if (t >= today - DAY) return '어제';
  if (t >= today - 6 * DAY) return '지난 7일';
  if (t >= today - 29 * DAY) return '지난 30일';
  if (t >= new Date(now.getFullYear(), 0, 1).getTime()) return '올해';
  return '그 이전';
}
// 정렬된 목록을 묶음 순서로 다시 늘어놓는다 (묶음 안에서는 원래 정렬 유지)
function groupItems(list) {
  if (groupMode === 'none') return list;
  const rank = g => (groupMode === 'date' ? String(DATE_ORDER.indexOf(g)) : g === '폴더' ? '' : g);
  const xs = list.map((e, i) => ({ e, i, g: groupOf(e) }));
  xs.sort((a, b) => rank(a.g).localeCompare(rank(b.g), 'ko') || a.i - b.i);
  const out = [];
  let hdr = null;
  for (const x of xs) {
    if (!hdr || hdr.label !== x.g) { hdr = { hdr: true, name: '', label: x.g, n: 0 }; out.push(hdr); }
    hdr.n++;
    out.push(x.e);
  }
  return out;
}
// i 가 머리줄이면 dir 방향(없으면 반대 방향)의 가까운 항목으로 옮긴다
function skipHdr(p, i, dir = 1) {
  const n = p.items.length;
  i = Math.max(0, Math.min(n - 1, i));
  if (!p.items[i]?.hdr) return i;
  for (const d of [dir, -dir]) for (let j = i; j >= 0 && j < n; j += d) if (!p.items[j].hdr) return j;
  return i;
}
function setGroupMode(mode) {
  groupMode = mode || 'none';
  for (const p of visible()) {
    if (!p.data) continue;
    rebuild(p);
    render(p);
  }
}
const hdrHtml = (e, i) => `<tr class="ghdr" data-i="${i}" data-vscode-context='{"webviewSection":"background","preventDefaultContextMenuItems":true}'>`
  + `<td colspan="${shownCols().length + 1}"><span class="name"><i class="codicon codicon-chevron-down"></i><span class="nm">${esc(e.label)}</span><span class="gcount">${e.n}</span></span></td></tr>`;

// ---------------------------------------------------------------- 확장자별 색 (Mdir)
const TYPE_COLOR = {};
for (const [cls, exts] of Object.entries({
  exe: 'exe bat cmd com msi ps1 sh command app jar',
  arc: ARCH.join(' ') + ' dmg iso pkg',
  img: 'png jpg jpeg gif bmp svg webp ico heic tif tiff psd ai',
  media: 'mp3 wav flac m4a aac ogg mp4 mov avi mkv webm wmv',
  doc: 'pdf doc docx xls xlsx ppt pptx hwp hwpx txt md rtf csv key pages numbers',
})) for (const x of exts.split(' ')) TYPE_COLOR[x] = cls;
const typeColorOf = e => (e.isDir || e.up || e.hdr ? '' : TYPE_COLOR[extOf(e)] || '');

// ---------------------------------------------------------------- 기능키 막대 (Mdir 맨 아랫줄)
function renderFkeys(list, on) {
  const bar = $('#fkeys');
  if (!bar) return;
  bar.hidden = !on;
  bar.innerHTML = (list || []).map(f => `<button class="fk${f.act ? '' : ' off'}" data-fk="${esc(f.act)}" title="${esc(f.label || '연결된 동작 없음')} (${f.key})">`
    + `<b>${f.key.slice(1)}</b><span>${esc(f.label || '')}</span></button>`).join('');
}
function wireFkeys() {
  $('#fkeys').addEventListener('click', e => {
    const b = e.target.closest('[data-fk]');
    if (!b || !b.dataset.fk) return;
    runAction(panes[active], b.dataset.fk);
    if (b.dataset.fk !== 'focusTree') focusPane();
  });
}

// ---------------------------------------------------------------- 드라이브·남은 공간
const driveLabel = (d, disk) => d + (disk ? `  (${fmtBytes(disk.free)} 남음)` : '');
function setDrives(list) {
  $('#drive').innerHTML = list.map(d => (typeof d === 'string' ? { path: d } : d))
    .map(d => `<option value="${esc(d.path)}">${esc(driveLabel(d.path, d.disk))}</option>`).join('');
  syncDrive();
}
// 보고 있는 폴더가 든 드라이브를 고른다. 목록에 없는 곳(네트워크 경로 등)이면 비운다
function syncDrive() {
  const p = panes[active], sel = $('#drive');
  if (!p.data) return;
  const path = nkey(p.data.path), holds = o => { const d = nkey(o.value); return path === d || path.startsWith(d.endsWith(sep) ? d : d + sep); };
  sel.selectedIndex = [...sel.options].filter(holds).sort((a, b) => b.value.length - a.value.length)[0]?.index ?? -1;
  showDisk(p);
}
function showDisk(p) {
  const el = p.el && $('.disk', p.el), d = p.data?.disk;
  if (!el) return;
  el.textContent = d ? `남은 공간 ${fmtBytes(d.free)} / ${fmtBytes(d.total)}` : '';
  const opt = $('#drive').selectedOptions[0];
  if (d && opt && p.i === active) opt.textContent = driveLabel(opt.value, d);
}

// ---------------------------------------------------------------- 목록 안에서 이름 바꾸기 (Finder·탐색기)
// 이름 칸이 입력칸으로 바뀌고 확장자 앞까지 선택된다. Enter·다른 곳 누르기는 확정, Esc 는 취소
function inlineRename(p, path) {
  const i = p.items.findIndex(e => !e.up && !e.hdr && samePath(e.path, path));
  if (i < 0 || p.renaming) return;
  p.cur = i;
  p.marked.clear();
  paint(p);
  const tr = $(`tr.row[data-i="${i}"]`, p.el), nm = tr && $('.nm', tr), e = p.items[i];
  if (!nm) return;
  const input = document.createElement('input');
  input.className = 'rn';
  input.spellcheck = false;
  input.value = e.name;
  nm.replaceWith(input);
  tr.draggable = false;
  p.renaming = input;
  const dot = e.isDir ? -1 : e.name.lastIndexOf('.');
  input.focus();
  input.setSelectionRange(0, dot > 0 ? dot : e.name.length);
  vscode.postMessage({ type: 'inputFocus', value: true });
  let done = false;
  const finish = commit => {
    if (done) return;
    done = true;
    p.renaming = null;
    vscode.postMessage({ type: 'inputFocus', value: false });
    const v = input.value.trim();
    if (commit && v && v !== e.name) vscode.postMessage({ type: 'renameTo', path: e.path, name: v });
    drawRows(p, true);
    paint(p);
    if (p.pendingRefresh) { p.pendingRefresh = false; refreshAll(undefined, true); }
    if (document.activeElement === input || document.activeElement === document.body) focusPane();
  };
  input.addEventListener('keydown', ev => {
    if (composing(ev)) { /* 글자를 조합하는 중 */ }
    else if (ev.key === 'Enter') { finish(true); focusPane(); ev.preventDefault(); }
    else if (ev.key === 'Escape') { finish(false); focusPane(); ev.preventDefault(); }
    ev.stopPropagation();
  });
  input.addEventListener('blur', () => finish(true));
  for (const t of ['click', 'dblclick', 'mousedown']) input.addEventListener(t, ev => ev.stopPropagation());
}

// ---------------------------------------------------------------- 훑어보기 (Quick Look)
// 목록 위에 큰 미리보기를 띄운다. 방향키로 넘기고 Esc·같은 키·바깥 누르기로 닫는다
let ql = null, qlSeq = 0;
function toggleQuickLook(p) { ql ? closeQuickLook() : openQuickLook(p); }
function openQuickLook(p) {
  let box = $('#ql');
  if (!box) {
    box = document.createElement('div');
    box.id = 'ql';
    box.innerHTML = '<div class="qlbox"></div>';
    box.dataset.vscodeContext = '{"preventDefaultContextMenuItems":true}';
    box.addEventListener('mousedown', e => { if (e.target === box) { closeQuickLook(); e.preventDefault(); } });
    document.body.appendChild(box);
  }
  box.hidden = false;
  ql = { id: 0, path: null };
  updateQuickLook(p);
}
function closeQuickLook() {
  if (!ql) return;
  ql = null;
  const box = $('#ql');
  box.hidden = true;
  stopPdf($('.qlbox', box));
  $('.qlbox', box).innerHTML = '';      // 영상·소리를 멈춘다
  focusPane();
}
function updateQuickLook(p) {
  if (!ql || p.i !== active) return;
  const e = p.items[p.cur];
  if (!e || e.hdr) return;
  const target = e.up ? p.data?.path : e.path;
  if (!target || target === ql.path) return;
  ql.path = target;
  ql.id = --qlSeq;                       // 미리보기 창(pvId, 양수)과 겹치지 않게 음수
  vscode.postMessage({ type: 'preview', id: ql.id, path: target });
}

// ---------------------------------------------------------------- 끌어 범위 선택 (Finder·탐색기)
// Finder처럼 줄이 없는 빈 곳(목록 아래 여백 포함)에서 끌 때만 사각형으로 표시한다. Cmd/Ctrl 을 누르고 끌면 기존 표시에 더한다
// 줄 위에서 끌면 어느 칸이든 파일 끌어다 놓기 (사용자 확인: 이름 밖 칸에서 시작하면 파일 끌기와 헷갈림)
function wireRubber(p) {
  const wrap = $('.wrap', p.el);
  let rb = null, eatClick = false;
  const pos = e => {
    const r = wrap.getBoundingClientRect(), headH = $('thead', p.el).offsetHeight;
    return { r, headH, y: e.clientY - r.top - headH + wrap.scrollTop };
  };
  wrap.addEventListener('mousedown', e => {
    if (e.button !== 0 || p.renaming || !p.data) return;
    if (e.target.closest('thead, tr.row, tr.ghdr, input, .rz')) return;
    const r = wrap.getBoundingClientRect();
    if (e.clientX >= r.left + wrap.clientWidth || e.clientY >= r.top + wrap.clientHeight) return;   // 스크롤 막대
    e.preventDefault();                  // 줄 끌기(파일 끌어다 놓기)를 시작하지 않게
    wrap.focus();
    rb = { x0: e.clientX, y0: pos(e).y, add: e.metaKey || e.ctrlKey, base: new Set([...p.marked].map(i => p.items[i]?.name)), moved: false, el: null };
  });
  document.addEventListener('mousemove', e => {
    if (!rb) return;
    if (!rb.moved && Math.abs(e.clientX - rb.x0) + Math.abs(pos(e).y - rb.y0) < 5) return;
    rb.moved = true;
    const { r, headH } = pos(e);
    // 가장자리로 가면 스크롤한다
    if (e.clientY > r.bottom - 12) wrap.scrollTop += 18;
    else if (e.clientY < r.top + headH + 12) wrap.scrollTop -= 18;
    const y1 = pos(e).y;
    if (!rb.el) { rb.el = document.createElement('div'); rb.el.className = 'rubber'; document.body.appendChild(rb.el); }
    const top = Math.max(r.top + headH, r.top + headH + Math.min(rb.y0, y1) - wrap.scrollTop);
    const bottom = Math.min(r.bottom, r.top + headH + Math.max(rb.y0, y1) - wrap.scrollTop);
    const left = Math.max(r.left, Math.min(rb.x0, e.clientX)), right = Math.min(r.right, Math.max(rb.x0, e.clientX));
    Object.assign(rb.el.style, { left: left + 'px', top: top + 'px', width: Math.max(0, right - left) + 'px', height: Math.max(0, bottom - top) + 'px' });
    const n = p.items.length;
    const a = Math.max(0, Math.floor(Math.min(rb.y0, y1) / rowH)), b = Math.min(n - 1, Math.floor(Math.max(rb.y0, y1) / rowH));
    p.marked = new Set();
    p.items.forEach((x, i) => { if (!x.up && !x.hdr && ((i >= a && i <= b) || (rb.add && rb.base.has(x.name)))) p.marked.add(i); });
    if (a < n) p.cur = skipHdr(p, Math.min(b, Math.max(a, Math.floor(y1 / rowH))), y1 >= rb.y0 ? 1 : -1);
    paint(p);
  });
  document.addEventListener('mouseup', () => {
    if (!rb) return;
    const r0 = rb;
    rb = null;
    r0.el?.remove();
    if (r0.moved) eatClick = true;
    else if (!r0.add) { p.marked.clear(); paint(p); }   // 빈 곳을 누르면 표시를 푼다
  });
  // 끌어 고른 뒤 따라오는 click 이 표시를 풀지 않게 한 번 막는다
  wrap.addEventListener('click', e => { if (eatClick) { eatClick = false; e.stopPropagation(); } }, true);
  // 이름 바꾸는 중에 스크롤하면 입력칸이 사라질 수 있어 먼저 확정한다
  wrap.addEventListener('scroll', () => p.renaming?.blur());
}

// ---------------------------------------------------------------- 경로 입력 자동 완성 (탐색기)
// 경로를 입력하면 그 폴더의 하위 폴더를 아래에 보이고, ↑↓로 고르고 Tab 으로 채운다
function wireComplete(p) {
  const input = $('.path', p.el);
  let box = null, items = [], sel = -1, req = 0;
  const close = () => { box?.remove(); box = null; items = []; sel = -1; };
  const show = () => {
    if (!box) {
      box = document.createElement('div');
      box.className = 'popup suggest';
      box.addEventListener('mousedown', e => {
        const d = e.target.closest('.pitem');
        e.preventDefault();               // 입력칸 포커스를 지킨다
        if (d) { input.value = items[+d.dataset.i] + sep; update(); }
      });
      document.body.appendChild(box);
    }
    const r = $('.addr', p.el).getBoundingClientRect();
    box.style.top = r.bottom + 2 + 'px';
    box.style.minWidth = Math.min(r.width, 420) + 'px';
    box.style.maxHeight = Math.max(120, innerHeight - r.bottom - 12) + 'px';
    box.innerHTML = items.map((x, i) => `<div class="pitem${i === sel ? ' sel' : ''}" data-i="${i}">${iconHtml(x.split(sep).pop(), true, false)}<span>${esc(x.split(sep).pop())}</span></div>`).join('');
    box.style.left = Math.max(4, Math.min(r.left, innerWidth - box.offsetWidth - 4)) + 'px';
    box.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const update = async () => {
    const v = input.value, k = Math.max(v.lastIndexOf(sep), platform === 'win32' ? v.lastIndexOf('/') : -1);
    if (k < 0) return close();
    const dir = v.slice(0, k + 1), pre = nfc(v.slice(k + 1)).toLowerCase(), id = ++req;
    const dirs = (await subdirs(dir, p.data?.path)).filter(shown);
    if (id !== req || document.activeElement !== input) return;
    items = dirs.map(d => d.name).filter(n => nfc(n).toLowerCase().startsWith(pre)).slice(0, 100).map(n => dir + n);
    if (!items.length || (items.length === 1 && samePath(items[0], v))) return close();
    sel = -1;
    show();
  };
  input.addEventListener('input', update);
  // nav.js 의 Enter(이동)보다 먼저 받도록 캡처 단계에서 듣는다
  input.addEventListener('keydown', e => {
    if (!box || composing(e)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // -1 은 아무것도 고르지 않은 상태 (입력한 그대로)
      sel = e.key === 'ArrowDown' ? (sel + 1 >= items.length ? -1 : sel + 1) : (sel <= -1 ? items.length - 1 : sel - 1);
      show();
      e.preventDefault();
    } else if (e.key === 'Tab') {
      input.value = items[Math.max(0, sel)] + sep;
      update();
      e.preventDefault();
      e.stopImmediatePropagation();
    } else if (e.key === 'Enter') {
      if (sel >= 0) input.value = items[sel];
      close();
    } else if (e.key === 'Escape') {
      close();
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);
  input.addEventListener('blur', close);
}

// ---------------------------------------------------------------- 연결
function wireFinder(p) {
  wireRubber(p);
  wireComplete(p);
}

const FINDER_ACTIONS = {
  quickLook: p => toggleQuickLook(p),
};

wireFkeys();
vscode.postMessage({ type: 'ready' });      // 웹뷰 스크립트를 모두 읽은 뒤에 시작한다
