// 「불편한 점 보내기」의 로그인 답 처리·토큰 갱신·「결과를 모름」을 가짜 서버로 본다: npm test
// 실제 GitHub 에는 연결하지 않는다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const F = require('../lib/feedback');

const DEVICE = { device_code: 'dev-secret', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 };
const TOKENS = { access_token: 'new-access', expires_in: 28800, refresh_token: 'new-refresh', refresh_token_expires_in: 15897600 };
const CREATED = { number: 7, html_url: 'https://github.com/leekh4232/hossam-vsmdir/issues/7' };
const DRAFT = { title: ' 제목 ', body: '내용\n', uncertain: false };
const LOST = Object.assign(new Error('끊김'), { connected: true });
const NOT_SENT = Object.assign(new Error('끊김'), { connected: false });
const ok = d => ({ status: 200, headers: {}, text: JSON.stringify(d) });
const reply = (status, d = {}, headers = {}) => ({ status, headers, text: JSON.stringify(d) });

// answers 를 차례로 돌려주는 가짜 서버. saved 는 보관한 토큰
function setup(answers, saved) {
  const s = { calls: [], waits: [], drafts: [], codes: [], value: saved && JSON.stringify(saved) };
  const store = { load: async () => s.value, save: async v => { s.value = v; }, delete: async () => { s.value = undefined; } };
  s.account = new F.Account(store, async (url, body, headers) => {
    s.calls.push({ url, body, headers });
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return a;
  });
  s.job = new F.Job();
  s.job.wait = async sec => { s.waits.push(sec); s.job.check(); };
  s.send = (draft = DRAFT) => F.send(s.account, s.job, draft, '앱 1.0 · OS 1', { save: d => s.drafts.push(d) }, c => s.codes.push(c));
  return s;
}
const stored = (minutes, access = 'old-access') => ({ access, accessUntil: Date.now() + minutes * 60000, refresh: 'old-refresh', refreshUntil: Date.now() + 1e9 });

test('기기 로그인: 기다림·slow_down·끊김을 지나 등록까지 이어진다', async () => {
  const s = setup([ok(DEVICE), ok({ error: 'authorization_pending' }), ok({ error: 'slow_down', interval: 12 }), LOST, reply(503), ok(TOKENS), reply(201, CREATED)]);
  assert.deepEqual(await s.send(), { number: 7, url: CREATED.html_url });
  assert.deepEqual(s.waits, [5, 5, 12, 17, 22]);
  assert.deepEqual(s.codes, [{ userCode: 'ABCD-1234', url: DEVICE.verification_uri }, null]);
  assert.equal(JSON.parse(s.value).access, 'new-access');
  const post = s.calls.at(-1);
  assert.equal(post.headers.Authorization, 'Bearer new-access');
  assert.deepEqual(JSON.parse(post.body), { title: '제목', body: '내용\n\n---\n\n앱 1.0 · OS 1' });
  assert.deepEqual(s.drafts, [{ ...DRAFT, uncertain: true }, F.EMPTY]);
});

test('기기 로그인: 중단해야 하는 답이면 멈추고 device_code 를 드러내지 않는다', async () => {
  for (const [error, text] of [['expired_token', /시간이 지났습니다/], ['access_denied', /취소했습니다/], ['device_flow_disabled', /꺼져 있습니다/],
    ['incorrect_client_credentials', /맞지 않습니다/], ['something_else', /something_else/]]) {
    const s = setup([ok(DEVICE), ok({ error })]);
    await assert.rejects(s.send(), e => text.test(e.message) && !e.message.includes('dev-secret') && !(e instanceof F.MaybeRegistered));
    assert.equal(s.calls.length, 2);
  }
  const bad = setup([ok({ ...DEVICE, verification_uri: 'https://example.com/' })]);
  await assert.rejects(bad.send(), F.FeedbackError);
  assert.deepEqual(bad.codes, []);
});

test('취소한 뒤에 도착한 토큰은 버리고 등록하지 않는다', async () => {
  const s = setup([ok(DEVICE), ok(TOKENS)]);
  const post = s.account.post;
  s.account.post = async (...a) => { const r = await post(...a); if (s.calls.length === 2) s.job.cancel(); return r; };
  await assert.rejects(s.send(), F.Cancelled);
  assert.equal(s.value, undefined);
  assert.equal(s.calls.length, 2);
});

test('갱신: 만료 5분 전부터 한 번만 하고 새 값 둘을 저장한다', async () => {
  const fresh = setup([], stored(6));
  assert.equal(await fresh.account.token(), 'old-access');
  const s = setup([ok(TOKENS)], stored(4));
  assert.deepEqual(await Promise.all([s.account.token(), s.account.token()]), ['new-access', 'new-access']);
  assert.equal(s.calls.length, 1);
  assert.equal(new URLSearchParams(s.calls[0].body).get('refresh_token'), 'old-refresh');
  assert.equal(JSON.parse(s.value).refresh, 'new-refresh');
});

test('갱신: 거절은 토큰을 버리고, 연결 실패는 그대로 둔다', async () => {
  const refused = setup([ok({ error: 'bad_refresh_token' })], stored(1));
  assert.equal(await refused.account.token(), null);
  assert.equal(refused.value, undefined);
  const lost = setup([NOT_SENT], stored(1));
  await assert.rejects(lost.send(), F.FeedbackError);
  assert.equal(JSON.parse(lost.value).refresh, 'old-refresh');
});

test('결과를 모름: 응답 없음·5xx·번호 없는 2xx 는 표시를 남기고 다시 보내지 않는다', async () => {
  for (const answer of [LOST, reply(502), reply(201, {}), { status: 201, headers: {}, text: '{"numb' }]) {
    const s = setup([answer], stored(60));
    await assert.rejects(s.send(), F.MaybeRegistered);
    assert.equal(s.calls.length, 1);
    assert.deepEqual(s.drafts, [{ ...DRAFT, uncertain: true }]);
    assert.equal(s.job.cancel(), false);
  }
});

test('확실한 실패: 보내기 전 표시로 되돌리고, 앞선 「결과를 모름」은 지우지 않는다', async () => {
  for (const [answer, text] of [[NOT_SENT, /연결하지 못해/], [reply(403, { message: 'nope' }), /권한.*\n.*nope/], [reply(403, {}, { 'x-ratelimit-remaining': '0' }), /조금 뒤에/],
    [reply(429), /조금 뒤에/], [reply(404), /저장소를 찾지 못했거나/], [reply(410), /받지 않습니다/], [reply(422), /제목이나 내용/]]) {
    for (const uncertain of [false, true]) {
      const s = setup([answer], stored(60));
      await assert.rejects(s.send({ ...DRAFT, uncertain }), e => text.test(e.message) && !(e instanceof F.MaybeRegistered));
      assert.equal(s.drafts.at(-1).uncertain, uncertain);
    }
  }
});

test('401: 다시 로그인해 한 번만 재시도한다', async () => {
  const s = setup([reply(401), ok(DEVICE), ok(TOKENS), reply(201, CREATED)], stored(60));
  assert.equal((await s.send()).number, 7);
  const again = setup([reply(401), ok(DEVICE), ok(TOKENS), reply(401)], stored(60));
  await assert.rejects(again.send(), F.FeedbackError);
  assert.equal(again.calls.length, 4);
});

test('보내는 중에 입력창을 닫고 401 이 오면 브라우저를 열지 않고 멈춘다', async t => {
  const opened = [], infos = [];
  let onClose;
  const webview = { onDidReceiveMessage() {}, postMessage() {}, asWebviewUri: u => u, cspSource: '' };
  const vscode = {
    env: { openExternal: u => opened.push(u) },
    Uri: { joinPath: (...a) => a.join('/'), parse: u => u },
    ViewColumn: { Active: -1 },
    window: {
      createWebviewPanel: () => ({ webview, onDidDispose: f => { onClose = f; }, dispose: () => onClose() }),
      showInformationMessage: async text => { infos.push(text); },
    },
  };
  const load = Module._load;
  t.mock.method(Module, '_load', function (id, ...rest) { return id === 'vscode' ? vscode : load.call(this, id, ...rest); });
  const { FeedbackPanel } = require('../lib/feedbackpanel');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-feedback-'));
  const p = new FeedbackPanel({ globalStorageUri: { fsPath: dir }, extensionUri: '', secrets: {}, extension: { packageJSON: { version: '1.0' } } });
  t.after(() => { p.dispose(); fs.rmSync(dir, { recursive: true, force: true }); });

  const s = setup([reply(401), ok(DEVICE)], stored(60));
  const post = s.account.post;
  s.account.post = (...a) => { if (!s.calls.length) p.panel.dispose(); return post(...a); };
  p.account = s.account;
  await p.open();
  await p.send({ title: '제목', body: '내용' });
  assert.deepEqual(opened, []);
  assert.match(infos.at(-1), /다시 해야 해서.*\n쓴 글은 그대로 있습니다/);
  assert.deepEqual(fs.readdirSync(dir), ['feedback-draft.json']);
  assert.deepEqual(p.drafts.load(), { title: '제목', body: '내용', uncertain: false });
});
