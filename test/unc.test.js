// VS Code가 막은 네트워크 서버(\\서버\공유)의 안내가 어디서나 나오고 쌓이지 않는지 본다: npm test
// vscode 는 가짜 객체로, 막힌 서버는 VS Code의 Node 가 내는 것과 같은 오류를 던지는 fs 로 바꿔 어느 운영체제에서나 돈다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const UNC = '\\\\localhost\\C$\\Users';
const blocked = p => String(p).includes('\\\\localhost');
const uncError = () => Object.assign(new Error("UNC host 'localhost' access is not allowed"), { code: 'ERR_UNC_HOST_NOT_ALLOWED' });
for (const k of ['accessSync', 'statSync']) { const f = fs[k]; fs[k] = (p, ...a) => { if (blocked(p)) throw uncError(); return f(p, ...a); }; }
{ const f = fs.existsSync; fs.existsSync = p => !blocked(p) && f(p); }
for (const k of ['readdir', 'stat', 'lstat', 'access', 'mkdir', 'cp', 'rename']) {
  const f = fs.promises[k];
  fs.promises[k] = async (p, ...a) => { if (blocked(p) || (['cp', 'rename'].includes(k) && blocked(a[0]))) throw uncError(); return f(p, ...a); };
}

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-unc-')));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
fs.writeFileSync(path.join(root, 'a.txt'), 'a');

const config = { allowedUNCHosts: ['server1'] };
const h = require('./host').start(root, {
  store: { paths: [root], favorites: [UNC, root] }, config,
  delete: async () => { throw new Error("Unknown (FileSystemError): UNC host 'localhost' access is not allowed. Please update the 'security.allowedUNCHosts' setting if you want to allow this host."); },
});
const { vscode, cmds, shown, ran, statuses, posted, treeViews } = h;
const onMessage = m => h.onMessage(m);

const tick = () => new Promise(r => setTimeout(r, 30));
// 떠 있는 알림을 닫는다(pick 을 주면 그 단추를 누른다)
const close = async pick => { h.answer(pick); statuses.length = 0; await tick(); };
const only = () => {
  assert.equal(shown.length, 1);
  assert.match(shown[0].msg, /'localhost'.*security\.allowedUNCHosts.*모두 닫았다가 다시 켜세요/);
  assert.deepEqual(shown[0].buttons, ['설정 열기']);
};
const cur = p => onMessage({ type: 'state', active: 0, panes: [{ path: root, cur: { path: p, name: path.basename(p) }, marked: [] }] });

test('막힌 서버에서 처음 열면 안내하고 보던 폴더에서 시작한다', async () => {
  await cmds['vsmdir.openInVSMdir'](vscode.Uri.file(UNC + path.sep + 'b.txt'));
  await onMessage({ type: 'ready' });
  only();
  assert.equal(posted.find(m => m.type === 'init').paths[0], root);
  await close();
});

test('경로를 넣어 이동하면 한국어로 알리고, 되풀이해도 알림은 하나다', async () => {
  for (let i = 0; i < 3; i++) await onMessage({ type: 'list', pane: 0, path: UNC });
  only();
  assert.equal(statuses.length, 2);
  assert.equal(posted.findLast(m => m.type === 'error').message, "VS Code가 네트워크 서버 'localhost'에 접근하는 것을 막았습니다");
  await close();
  await onMessage({ type: 'list', pane: 0, path: UNC });
  only();       // 닫은 뒤에 다시 시도하면 다시 알린다
  await close();
});

test('단추는 그 설정을 열기만 한다', async () => {
  await onMessage({ type: 'list', pane: 0, path: UNC });
  ran.length = 0;
  await close('설정 열기');
  assert.deepEqual(ran, [['workbench.action.openSettings', '@id:security.allowedUNCHosts']]);
});

test('트리: 즐겨찾기에서 사라지지 않고, 펼치면 알린다. 다시 그릴 때는 알리지 않는다', async () => {
  const fav = treeViews['vsmdir.tree.fav'].treeDataProvider;
  const node = (await fav.getChildren()).flatMap(n => n.kids || [n]).find(n => n.path === UNC);
  assert.ok(node);
  assert.deepEqual(await fav.getChildren(node), []);
  assert.equal(shown.length, 0);
  treeViews['vsmdir.tree.fav.expand']({ element: node });
  await tick();
  only();
  await close();
});

test('복사·이동: 막힌 서버로 보내거나 막힌 서버에서 가져와도 알린다', async () => {
  await cur(path.join(root, 'a.txt'));
  h.input = UNC;
  h.quickPick = x => x.type;
  for (const k of ['copy', 'move']) { await cmds['vsmdir.' + k](); await tick(); only(); await close(); }
  await onMessage({ type: 'drop', paths: [UNC + '\\b.txt'], dest: root, mode: 'copy' });
  await tick();
  only();
  await close();
  assert.ok(fs.existsSync(path.join(root, 'a.txt')));
});

test('삭제: vscode.workspace.fs 의 오류(code 없음)도 같은 안내', async () => {
  await cur(UNC + '\\b.txt');
  await cmds['vsmdir.delete']();
  await tick();
  only();
  await close();
});

test('다른 오류는 전과 같다', async () => {
  await onMessage({ type: 'list', pane: 0, path: path.join(root, '없음') });
  assert.equal(shown.length, 0);
  assert.match(posted.findLast(m => m.type === 'error').message, /ENOENT/);
  h.input = path.join(root, '없음');
  await cur(path.join(root, 'a.txt'));
  await cmds['vsmdir.copy']();
  await tick();
  assert.match(shown[0].msg, /폴더가 없습니다/);
  await close();
});

test('미리보기: 허용한 서버를 Windows에서만 웹뷰가 읽을 곳에 더한다', async () => {
  const ops = require('../lib/fsops'), { isWin } = ops;
  const hosts = async win => {
    ops.isWin = win;
    await cmds['vsmdir.newWindow']();
    return h.panelOptions.localResourceRoots.filter(u => u.authority);
  };
  try {
    assert.deepEqual(await hosts(true), [{ scheme: 'file', authority: 'server1', path: '/' }]);
    assert.deepEqual(await hosts(false), []);
    // 막지 않게 설정했으면 허용 목록이 비어 있어도 네트워크 경로를 읽을 수 있어야 한다. 웹뷰는 서버를 가리지 못해 하나면 된다
    config.allowedUNCHosts = [];
    assert.deepEqual(await hosts(true), []);
    config.restrictUNCAccess = false;
    assert.equal((await hosts(true)).length, 1);
    assert.ok(h.panelOptions.localResourceRoots.some(u => u.fsPath === 'Z:\\'));      // 창을 연 뒤에 꽂을 드라이브
  } finally { ops.isWin = isWin; }
});
