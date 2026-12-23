// 「불편한 점 보내기」 입력창. 상태는 모두 확장(lib/feedbackpanel.js)이 들고, 여기서는 받은 대로 그린다
const vscode = acquireVsCodeApi();
const $ = id => document.getElementById(id);
const fields = () => ({ title: $('title').value, body: $('body').value });
let busy = false;

const syncSend = () => { $('send').disabled = busy || !$('title').value.trim(); };

function render(m) {
  busy = m.busy;
  $('title').readOnly = $('body').readOnly = busy;
  $('login').hidden = !m.code;
  $('code').textContent = m.code || '';
  $('status').replaceChildren(...m.status.map(x => (x.url ? Object.assign(document.createElement('a'), { href: x.url, textContent: x.text }) : x)));
  $('who').textContent = m.who.text;
  $('signOut').hidden = !m.who.signedIn;
  $('signOut').disabled = busy;
  $('close').textContent = busy ? '취소' : '닫기';
  $('close').disabled = m.posting;          // 보내기 시작한 뒤에는 취소할 수 없다
  syncSend();
}

window.addEventListener('message', ({ data: m }) => {
  if (m.type === 'state') render(m);
  else if (m.type === 'fill') {
    $('title').value = m.title;
    $('body').value = m.body;
    $('about').textContent = m.about;
    syncSend();
  }
});
for (const id of ['title', 'body']) {
  $(id).addEventListener('input', () => { syncSend(); vscode.postMessage({ type: 'draft', ...fields() }); });
}
for (const id of ['copyCode', 'openLogin', 'signOut', 'close']) $(id).addEventListener('click', () => vscode.postMessage({ type: id }));
$('send').addEventListener('click', () => vscode.postMessage({ type: 'send', ...fields() }));

$('title').focus();
vscode.postMessage({ type: 'ready' });
