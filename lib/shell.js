// 터미널로 보내는 명령에 파일·폴더 이름을 안전하게 넣는다 (vscode API에 의존하지 않음)
// 이름에 든 &, $( ), `, %, ' 같은 글자가 명령으로 해석되면 안 된다

const fs = require('fs');
const path = require('path');

// 셸 이름이나 실행 파일 경로 → 따옴표 규칙이 같은 묶음
function shellKind(shell) {
  const name = String(shell).split(/[\\/]/).pop().toLowerCase();
  if (/^(pwsh|powershell)/.test(name)) return 'pwsh';
  return /^cmd(\.exe)?$/.test(name) ? 'cmd' : 'posix';
}

const isWin = process.platform === 'win32';
const BATCH = /\.(bat|cmd)$/i;

// inside: 명령에서 이름이 들어갈 자리를 이미 감싸고 있는 따옴표 (없으면 '')
function quote(kind, s, inside = '') {
  // 터미널은 제어 문자를 키 입력으로 받는다 (예: Ctrl+C 뒤의 글자가 새 명령이 됨)
  if (/[\x00-\x1f\x7f-\x9f]/.test(s)) throw new Error('이름에 제어 문자가 있어 터미널에서 실행할 수 없습니다');
  if (kind === 'cmd') {
    // 따옴표 안에서는 %이름%이 환경 변수로 바뀌므로 %만 따옴표 밖에서 ^로 막는다
    // 바로 앞의 \ 도 함께 내보낸다. 많은 프로그램이 \" 를 글자 " 로 읽는다
    const body = s.replace(/\\*%/g, m => `"${m.slice(0, -1)}^%"`);
    return inside === '"' ? body : `"${body}"`;
  }
  if (kind === 'pwsh') {
    // PowerShell은 둥근 따옴표도 곧은 따옴표와 똑같이 다룬다
    if (inside === '"') return s.replace(/[`$"“”„]/g, '`$&');
    const body = s.replace(/['‘’‚‛]/g, '$&$&');
    return inside ? body : `'${body}'`;
  }
  // \ 도 따옴표 밖에 두어야 fish 에서도 뜻이 같다
  return `${inside}'${s.replace(/['\\]/g, "'\\$&'")}'${inside}`;
}

// 스크립트 파일을 실행하는 명령
function scriptCommand(kind, file) {
  const q = quote(kind, file), percentBatch = file.includes('%') && BATCH.test(file);
  // Git Bash 가 배치 파일을 넘겨받는 cmd 는 이름에 든 & 뒤를 명령으로 실행한다. 큰따옴표까지 환경 변수에 담아 넘긴다
  if (kind === 'posix' && isWin && BATCH.test(file)) return `VSMDIR_FILE=${quote(kind, `"${file}"`)} cmd //d //v:off //c %VSMDIR_FILE%`;
  // PowerShell이 배치 파일을 넘겨받는 cmd 는 경로의 %이름%을 다시 바꾼다. 환경 변수로 넘기면 그대로 남는다
  if (kind === 'pwsh' && percentBatch) return `$env:VSMDIR_FILE = ${q}; cmd /c '""%VSMDIR_FILE%""'`;
  if (kind === 'pwsh') return `& ${q}`;
  // cmd 는 따옴표를 끊어 쓴 배치 파일 이름을 제대로 찾지 못한다. %가 있으면 따옴표 없이 글자마다 ^로 막는다
  if (kind === 'cmd' && percentBatch) return file.replace(/[^\p{L}\p{N}_\\:.]/gu, '^$&');
  return /\.ps1$/i.test(file) ? `powershell -File ${q}` : q;
}

// 명령의 끝에 이름을 붙이면 그 이름을 cmd 가 다시 읽는지. PowerShell은 'code'(code.cmd) 같은 배치 파일에
// 빈칸 없는 이름을 따옴표 없이 넘기므로, 이름에 든 &가 cmd 에서 명령으로 실행된다. Git Bash 도 같다
function goesToCmd(kind, before) {
  const m = /^[\s&]*(?:"([^"]*)"|'([^']*)'|([^\s"']*))/.exec(before.split(/[;|(){}\n]|&&/).pop()), name = m[1] ?? m[2] ?? m[3];
  if (/^cmd(\.exe)?$/i.test(path.win32.basename(name)) || BATCH.test(name)) return true;
  if (kind === 'posix') return false;          // Git Bash 는 확장자를 뺀 이름으로 배치 파일을 찾지 않는다
  const exts = path.extname(name) ? ['', '.com', '.exe', '.bat', '.cmd'] : ['.com', '.exe', '.bat', '.cmd'];
  const dirs = /[\\/]/.test(name) ? [''] : (process.env.PATH || '').split(path.delimiter);
  for (const d of dirs) for (const e of exts) {
    if (name && fs.existsSync(path.join(d, name + e))) return BATCH.test(name + e);
  }
  return false;
}

// 사용자 명령의 %F·%N·%D·%S 를 바꾼다. values: { F, N, D, S } 저마다 이름 배열
function expandVars(kind, cmd, values) {
  let inside = '';
  return cmd.replace(/%([FNDS])|["']/g, (m, v, at) => {
    if (!v) {
      // cmd 는 작은따옴표를 보통 글자로 다룬다
      if (m === inside) inside = '';
      else if (!inside && !(kind === 'cmd' && m === "'")) inside = m;
      return m;
    }
    // %N 은 '%N.bak' 처럼 이어 쓰므로 평범한 이름은 따옴표 없이 넣는다
    if (v === 'N' && values.N.every(n => /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u.test(n))) return values.N.join(' ');
    const toCmd = isWin && kind !== 'cmd' && goesToCmd(kind, cmd.slice(0, at));
    // Git Bash 는 빈칸이 있는 이름만 따옴표로 감싸 넘기고, 따옴표를 더할 방법이 없다
    if (toCmd && kind === 'posix' && values[v].some(s => /[&|<>^]/.test(s) && !/\s/.test(s))) throw new Error('빈칸 없이 & | < > ^ 가 든 이름은 Git Bash에서 배치 파일에 넘길 수 없습니다. 기본 터미널을 PowerShell이나 명령 프롬프트로 바꿔 주세요');
    const extra = toCmd && kind === 'pwsh' ? '"' : '';
    return values[v].map(s => quote(kind, extra + s + extra, inside)).join(' ');
  });
}

module.exports = { shellKind, quote, scriptCommand, expandVars };
