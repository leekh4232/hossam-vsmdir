// 「불편한 점 보내기」 입력창(웹뷰). 제목과 내용을 받아 feedback.js 로 GitHub 이슈를 등록한다
// 웹뷰에는 보여 줄 글과 로그인 코드만 보낸다. 토큰과 device_code 는 이쪽에만 둔다
const vscode = require('vscode');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const F = require('./feedback');

const TITLE = '불편한 점 보내기';
const NOTICE = '이 앱의 GitHub 저장소에 공개 이슈로 등록됩니다. 제목과 내용, 보낸 GitHub 계정은 누구나 볼 수 있으니 비밀번호나 개인 정보는 적지 마세요.';
// 안내 글은 문자열과 링크({ url, text })의 배열이다
const MAYBE = ['이미 등록됐을 수 있습니다. 다시 보내면 같은 이슈가 두 개 생길 수 있으니 먼저 ', { url: F.ISSUES_PAGE, text: '이슈 목록' }, '을 확인하세요.'];
const openUrl = url => vscode.env.openExternal(vscode.Uri.parse(url));

async function osName() {
  if (process.platform === 'win32') return `${os.version()} (${os.release()})`;
  if (process.platform === 'darwin') {
    const v = await new Promise(done => execFile('/usr/bin/sw_vers', ['-productVersion'], (e, out) => done(e ? '' : out.trim())));
    return `macOS ${v || `(Darwin ${os.release()})`}`;
  }
  try { return /^PRETTY_NAME="?([^"\n]+)/m.exec(fs.readFileSync('/etc/os-release', 'utf8'))[1]; } catch { return `${os.type()} ${os.release()}`; }
}

class FeedbackPanel {
  constructor(context) {
    const dir = context.globalStorageUri.fsPath;
    // 원격 창(SSH·WSL)은 SecretStorage 만 이 컴퓨터와 함께 쓰고 잠금 파일은 따로라서, 로그인도 컴퓨터마다 따로 둔다
    const key = 'feedback.github' + (vscode.env.remoteName ? `@${vscode.env.remoteName}:${os.hostname()}` : '');
    this.context = context;
    this.lock = new F.WindowLock(path.join(dir, 'feedback.lock'));
    this.drafts = new F.DraftFile(path.join(dir, 'feedback-draft.json'));
    this.account = new F.Account({
      load: () => context.secrets.get(key), save: v => context.secrets.store(key, v), delete: () => context.secrets.delete(key),
    });
    this.panel = null;
    this.job = null;            // 진행 중인 보내기
    this.running = 0;           // 아직 끝나지 않은 보내기 수. 취소한 것도 토큰 갱신이 끝날 때까지는 센다
    this.login = null;          // { userCode, url }
    this.status = [];
    this.who = { text: '', signedIn: false };
    this.draft = F.EMPTY;
  }

  async open() {
    if (this.panel) return this.panel.reveal();
    if (this.opening) return;
    this.opening = true;
    try {
      if (!(await this.lock.acquire())) {
        vscode.window.showWarningMessage(`Hossam VSMdir: 다른 VS Code 창에 「${TITLE}」가 열려 있습니다. 그 창에서 이어 쓰거나, 그 창의 입력창을 닫고 다시 여세요.`);
        return;
      }
      this.about ??= `Hossam VSMdir ${this.context.extension.packageJSON.version} · ${await osName()}`;
      // 보내는 중에 닫았다가 다시 연 경우에는 진행 중인 상태를 그대로 보여 준다
      if (!this.job) {
        this.draft = this.drafts.load();
        this.status = this.draft.uncertain ? ['지난번에 보낸 글의 결과를 받지 못했습니다. ', ...MAYBE] : [];
      }
      this.create();
    } finally {
      this.opening = false;
      this.unlock();
    }
  }

  create() {
    const media = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const p = this.panel = vscode.window.createWebviewPanel('vsmdir.feedback', TITLE, vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
    p.iconPath = vscode.Uri.joinPath(media, 'vsmdir.svg');
    p.webview.onDidReceiveMessage(m => this.onMessage(m));
    p.onDidDispose(() => this.closed());
    p.webview.html = html(p.webview, media);
  }

  onMessage(m) {
    switch (m.type) {
      case 'ready': this.fill(); this.render(); this.checkAccount(); break;
      case 'draft': if (!this.job) this.edit(m); break;
      case 'send': this.send(m); break;
      case 'close': this.closeOrCancel(); break;
      case 'signOut': this.signOut(); break;
      case 'copyCode':
        if (!this.login) break;
        vscode.env.clipboard.writeText(this.login.userCode);
        this.show('코드를 복사했습니다. 브라우저에서 로그인을 마치기를 기다리는 중…');
        break;
      case 'openLogin': if (this.login) openUrl(this.login.url); break;
    }
  }

  // ---------------------------------------------------------------- 화면 상태
  post(m) { this.panel?.webview.postMessage(m); }
  fill() { this.post({ type: 'fill', title: this.draft.title, body: this.draft.body, about: this.about }); }
  render() {
    this.post({ type: 'state', busy: !!this.job, posting: !!this.job?.posting, code: this.login?.userCode, status: this.status, who: this.who });
  }
  show(...status) { this.status = status; this.render(); }

  async checkAccount() {
    const signedIn = await this.account.signedIn();
    this.who = {
      signedIn,
      text: !signedIn ? 'GitHub 로그인 안 됨 (전송할 때 로그인)' : this.account.saved ? 'GitHub 로그인됨' : 'GitHub 로그인됨 (앱을 끄면 로그아웃)',
    };
    this.render();
  }

  // ---------------------------------------------------------------- 쓰던 글
  edit({ title, body }) {
    this.draft = { ...this.draft, title, body };
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveDraft(), 500);
  }
  saveDraft() {
    clearTimeout(this.saveTimer);
    this.drafts.save(this.draft);
  }
  clearDraft() {
    this.draft = F.EMPTY;
    this.saveDraft();
    this.fill();
  }

  // ---------------------------------------------------------------- 보내기
  async send({ title, body }) {
    if (this.job || !title.trim()) return;
    this.edit({ title, body });
    if (this.draft.uncertain && !(await this.confirmAgain())) return;
    if (this.job || !this.panel) return;
    const job = this.job = new F.Job();
    this.saveDraft();
    this.show('GitHub 로그인을 확인하는 중…');
    this.running++;
    let issue, error;
    try { issue = await F.send(this.account, job, this.draft, this.about, this.drafts, code => { if (this.job === job) this.progress(code); }); }
    catch (e) {
      // 예상하지 못한 오류에는 토큰이 섞일 수 있어 내용을 보여 주지 않는다
      error = e instanceof F.FeedbackError ? e
        : job.posting ? new F.MaybeRegistered('보내는 중에 예상하지 못한 오류가 났습니다.') : new F.FeedbackError('예상하지 못한 오류로 보내지 못했습니다.');
    }
    this.running--;
    if (this.job === job) this.finish(issue, error);      // 취소한 보내기의 늦은 결과는 버린다
    this.unlock();
  }

  progress(code) {
    // 보내는 중에 입력창을 닫았는데 GitHub 가 로그인을 받지 않은 경우. 코드를 보여 줄 창이 없으므로 여기서 멈춘다
    if (code && !this.panel) throw new F.FeedbackError('GitHub 로그인을 다시 해야 해서 보내지 못했습니다. 입력창을 열어 다시 보내세요.');
    this.login = code;
    if (!code) return this.show('GitHub에 보내는 중…');
    this.show('브라우저에서 로그인을 마치기를 기다리는 중…');
    openUrl(code.url);
  }

  finish(issue, error) {
    this.job = null;
    this.login = null;
    if (issue) {
      this.clearDraft();
      this.report(['보냈습니다. ', { url: issue.url, text: `이슈 #${issue.number} 보기` }]);
    } else if (error instanceof F.MaybeRegistered) {
      this.draft = { ...this.draft, uncertain: true };
      this.report([error.message + ' ', ...MAYBE]);
    } else this.report([error.message + '\n쓴 글은 그대로 있습니다.']);
    this.checkAccount();
  }

  // 보내는 중에 입력창을 닫았으면 결과를 알림으로 알린다
  async report(status) {
    this.show(...status);
    if (this.panel) return;
    const link = status.find(x => x.url);
    const text = `Hossam VSMdir: ${status.map(x => x.text || x).join('')}`;
    const pick = await vscode.window.showInformationMessage(text, ...(link ? [link.text] : []));
    if (pick) openUrl(link.url);
  }

  // 앞서 보낸 글이 등록됐는지 모를 때, 그래도 다시 보낼지 묻는다
  async confirmAgain() {
    const page = '이슈 목록 보기', again = '다시 보내기', clear = '등록됐으니 글 지우기';
    const pick = await vscode.window.showWarningMessage('앞서 보낸 글이 이미 등록됐을 수 있습니다.',
      { modal: true, detail: '다시 보내면 같은 이슈가 두 개 생길 수 있습니다. 이슈 목록에서 먼저 확인하세요.' },
      ...[page, again, clear].map(title => ({ title })), { title: '취소', isCloseAffordance: true });
    if (pick?.title === page) openUrl(F.ISSUES_PAGE);
    else if (pick?.title === clear) { this.clearDraft(); this.show(); }
    return pick?.title === again;
  }

  async signOut() {
    if (this.job) return;
    let done = '이 컴퓨터의 로그인 정보를 지웠습니다. ';
    try { await this.account.signOut(); } catch { done = '이 컴퓨터의 자격 증명 저장소에서 로그인 정보를 지우지 못했습니다. '; }
    this.show(done + '앱에 준 허용까지 거두려면 ', { url: F.REVOKE_PAGE, text: 'GitHub 설정' }, '에서 해제하세요.');
    this.checkAccount();
  }

  // ---------------------------------------------------------------- 취소와 닫기
  // 진행 중인 보내기를 취소하고 쓰던 글을 남긴다. 이미 보내기 시작했으면 아무것도 바꾸지 않고 false
  stop() {
    if (this.job) {
      if (!this.job.cancel()) return false;     // 글은 보내기 직전에 「등록됐는지 모름」으로 적어 두었다
      this.job = null;
      this.login = null;
    }
    this.saveDraft();
    return true;
  }

  closeOrCancel() {
    if (!this.job) return this.panel?.dispose();
    this.show(this.stop() ? '취소했습니다. 쓴 글은 그대로 있습니다.' : '이미 GitHub에 보내는 중입니다. 결과를 받은 뒤에 닫을 수 있습니다.');
  }

  // 편집기 탭을 닫는 것은 확장이 막을 수 없다. 보내는 중이었으면 결과를 받을 때까지 잠금을 쥐고 기다린다
  closed() {
    this.panel = null;
    if (!this.stop()) vscode.window.showInformationMessage('Hossam VSMdir: 이미 GitHub에 보내는 중입니다. 결과를 받으면 알려 드립니다.');
    this.unlock();
  }
  unlock() { if (!this.panel && !this.opening && !this.running) this.lock.release(); }

  // VS Code 를 끄거나 창을 다시 불러올 때. 잠금을 쥔 적이 없는 창은 쓰던 글을 건드리지 않는다
  dispose() {
    if (this.panel) this.stop();
    this.lock.release();
  }
}

function html(webview, media) {
  const u = f => webview.asWebviewUri(vscode.Uri.joinPath(media, f));
  const nonce = crypto.randomBytes(16).toString('hex');
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${u('feedback.css')}">
<title>${TITLE}</title>
</head><body>
<h1>${TITLE}</h1>
<p class="notice">${NOTICE}</p>
<label for="title">제목</label>
<input id="title" maxlength="${F.TITLE_MAX}" placeholder="한 줄로 줄인 제목">
<label for="body">내용</label>
<textarea id="body" placeholder="무엇을 하다가 어떤 점이 불편했는지 적어 주세요."></textarea>
<p class="muted">함께 보내는 정보(이것뿐입니다): <span id="about"></span></p>
<div id="login" hidden>
  <p>GitHub 로그인이 필요합니다. 브라우저에서 열린 페이지에 이 코드를 입력하고 허용하면 이어서 보냅니다.</p>
  <div class="row"><strong id="code"></strong><span class="gap"></span>
    <button id="copyCode">코드 복사</button><button id="openLogin">브라우저 다시 열기</button></div>
</div>
<p id="status" role="status"></p>
<div class="row"><span id="who" class="muted"></span><button id="signOut" hidden>로그아웃</button><span class="gap"></span>
  <button id="close">닫기</button><button id="send" class="primary" disabled>전송</button></div>
<script nonce="${nonce}" src="${u('feedback.js')}"></script>
</body></html>`;
}

module.exports = { FeedbackPanel };
