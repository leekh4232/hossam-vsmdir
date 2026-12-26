// 파일·폴더 이름의 일부가 명령으로 실행되지 않는지 진짜 셸로 본다: npm test
// 이름마다 'echo HACKED>표식파일'이 실행되면 생기는 파일이 없어야 하고, 스크립트는 제대로 실행돼야 한다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const S = require('../lib/shell');
const ops = require('../lib/fsops');

const NAMES = ['평범한이름', '빈 칸', 'a&mkdir HACKED&b', 'a&mkdir^ HACKED', '가&md,HACKED', 'a^b', '%OS%', '%PATH%&x', '100%', '빈 %OS%&(1)', 'sp %OS%&(1),d=e', 'a!b!', '(괄호) [1]', "it's", '‘둥근’ “따옴표”',
  '$(mkdir HACKED)', '`mkdir HACKED`', '$HOME', 'a;mkdir HACKED', '-x', '@at', '#a', '~',
  ...(ops.isWin ? [] : ['a"b', 'a\\b', "\\'; mkdir HACKED; '", 'a|b', 'a*b?'])];
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vsmdir-shell-')));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const dirs = NAMES.map(n => { const d = path.join(root, n); fs.mkdirSync(d); return d; });
const clean = () => {
  for (const d of [root, process.cwd(), ...dirs]) assert.ok(!fs.existsSync(path.join(d, 'HACKED')), '이름이 명령으로 실행됨: ' + d);
};

const has = cmd => { try { execFileSync(ops.isWin ? 'where' : 'which', [cmd], { stdio: 'ignore' }); return true; } catch { return false; } };
// 셸을 표준 입력으로 켜서 터미널에 치는 것처럼 한 줄씩 보낸다
const SHELLS = (ops.isWin
  ? [['cmd.exe', ['/d', '/q']], ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', '-']], ['pwsh.exe', ['-NoProfile', '-Command', '-']]]
  : [['bash', []], ['zsh', ['-f']], ['sh', []], ['fish', ['--no-config']], ['pwsh', ['-NoProfile', '-Command', '-']]]).filter(([s]) => has(s));
const feed = ([sh, args], lines, env) => spawnSync(sh, args, { cwd: root, input: lines.join('\n') + '\n', env: { ...process.env, ...env }, encoding: 'utf8' });

for (const s of SHELLS) {
  const kind = S.shellKind(s[0]);
  // Windows 셸은 표준 입력의 한글을 콘솔 코드 페이지로 읽어 깨뜨리므로 영문 이름만 본다 (실제 터미널은 괜찮음)
  const usable = ops.isWin ? dirs.filter(d => /^[\x20-\x7e]+$/.test(d)) : dirs;

  test(`${s[0]}: 어떤 이름의 폴더에 있어도 스크립트만 실행`, () => {
    for (const ext of ops.isWin ? ['.bat', '.cmd', '.ps1'] : ['.sh']) {
      const out = path.join(root, `ran${ext}.txt`);
      fs.rmSync(out, { force: true });
      const lines = usable.map((d, i) => {
        const f = path.join(d, `r&un $x${ext}`);
        fs.writeFileSync(f, ops.isWin ? (ext === '.ps1' ? `Add-Content -LiteralPath $env:OUT '${i}'` : `@>>"%OUT%" echo ${i}`) : `#!/bin/sh\necho ${i} >>"$OUT"\n`, { mode: 0o755 });
        return S.scriptCommand(kind, f);
      });
      const r = feed(s, lines, { OUT: out, PSExecutionPolicyPreference: 'Bypass' });
      const ran = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim().split(/\s+/).map(Number) : [];
      assert.deepEqual(usable.filter((d, i) => !ran.includes(i)).map(d => path.basename(d)), [], ext + ' 실행 안 됨\n' + r.stderr);
      clean();
    }
  });

  test(`${s[0]}: %F·%N 은 한 덩어리의 글자로 들어감`, async () => {
    const out = path.join(root, 'args.txt');
    const js = path.join(root, 'args.js');
    fs.writeFileSync(js, `require('fs').appendFileSync(${JSON.stringify(out)}, JSON.stringify(process.argv.slice(2)) + '\\n')`);
    fs.rmSync(out, { force: true });
    const node = (kind === 'pwsh' ? '& ' : '') + S.quote(kind, process.execPath) + ' ' + S.quote(kind, js);
    const lines = usable.map(d => S.expandVars(kind, `${node} %F "%F" %N "x/%N.bak"`, { F: [d], N: [path.basename(d)], D: [], S: [] }));
    const r = feed(s, lines, { ELECTRON_RUN_AS_NODE: '1' });
    // Windows에서 VS Code의 Code.exe로 돌리면 셸이 끝나기를 기다리지 않아 늦게, 순서 없이 쓰인다
    const read = () => (fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim().split('\n') : []);
    for (let i = 0; i < 50 && read().length < usable.length; i++) await new Promise(ok => setTimeout(ok, 100));
    assert.deepEqual(read().sort(), usable.map(d => JSON.stringify([d, d, path.basename(d), `x/${path.basename(d)}.bak`])).sort(), r.stderr);
    clean();
  });
}

test('목록·트리는 이름을 실행하지 않고 숨김 항목을 찾음', async () => {
  for (const d of dirs) {
    const hid = path.join(d, ops.isWin ? '숨김.txt' : '.숨김.txt');
    fs.writeFileSync(hid, '');
    if (ops.isWin) execFileSync('attrib', ['+h', hid]);
    const name = path.basename(hid), base = path.basename(d);
    assert.equal((await ops.list(d)).entries.find(e => e.name === name).hidden, true, base);
    assert.equal((await ops.children(d)).find(e => e.name === name).hidden, true, base);
  }
  clean();
});

test("압축: '-'·'@'로 시작하는 이름을 옵션으로 다루지 않음", async () => {
  const names = ['--use-compress-program=mkdir HACKED', '-x', '@at', '보통'];
  const src = path.join(root, 'zip-src'), dst = path.join(root, 'zip-dst'), zip = path.join(root, 'a.zip');
  fs.mkdirSync(src);
  for (const n of names) fs.writeFileSync(path.join(src, n), n);
  await ops.compress(src, names, zip);
  await ops.extract(zip, dst);
  assert.deepEqual(fs.readdirSync(dst).map(n => n.normalize('NFC')).sort(), [...names].sort());
  clean();
});

test('PowerShell에서 배치 파일을 부르는 사용자 명령에도 이름을 따옴표로 넘김', { skip: !ops.isWin }, () => {
  const bin = path.join(root, 'bin'), out = path.join(root, 'batch.txt');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'vsmdirt.cmd'), '@>>"%OUT%" echo %*\r\n');
  process.env.PATH = bin + path.delimiter + process.env.PATH;
  const usable = ['a&mkdir,HACKED', 'a b&mkdir,HACKED', 'x^y', '(1)'];
  const lines = usable.flatMap(n => ['vsmdirt %F', 'echo 1 | out-null; vsmdirt "%F"', "& 'vsmdirt' '%F'"].map(c => S.expandVars('pwsh', c, { F: [n], N: [], D: [], S: [] })));
  const r = feed(SHELLS.find(([s]) => s === 'powershell.exe'), lines, { OUT: out });
  assert.deepEqual(fs.readFileSync(out, 'utf8').trim().split(/\r?\n/), usable.flatMap(n => Array(3).fill(`"${n}"`)), r.stderr);
  clean();
});

const gitBash = path.join(process.env.ProgramFiles || '', 'Git', 'bin', 'bash.exe');
test('Git Bash 에서 배치 파일을 실행해도 이름은 실행되지 않음', { skip: !ops.isWin || !fs.existsSync(gitBash) }, () => {
  const out = path.join(root, 'gitbash.txt'), usable = dirs.filter(d => /^[\x20-\x7e]+$/.test(d));
  const lines = usable.map((d, i) => {
    const f = path.join(d, 'g&it %x%.cmd');
    fs.writeFileSync(f, `@>>"%OUT%" echo ${i}`);
    return S.scriptCommand('posix', f);
  });
  const r = feed([gitBash, []], lines, { OUT: out });
  assert.deepEqual(fs.readFileSync(out, 'utf8').trim().split(/\s+/).map(Number), usable.map((d, i) => i), r.stderr);
  clean();
  for (const c of ['./t.cmd %F', '"/c/빈 칸/t.bat" "%F"', 'cmd //c %F']) {
    assert.throws(() => S.expandVars('posix', c, { F: ['a&mkdir,HACKED'], N: [], D: [], S: [] }), /Git Bash/);
    S.expandVars('posix', c, { F: ['R&D 자료'], N: [], D: [], S: [] });
  }
});

test('명령에 쓴 이름은 다시 바꾸지 않고, 평범한 %N 은 따옴표 없이 넣음', () => {
  const v = { F: ['/a/%N'], N: ['a.txt'], D: ['/a'], S: ['/a/1', '/a/2'] };
  assert.equal(S.expandVars('posix', 'cp %F %N.bak; ls %S', v), "cp '/a/%N' a.txt.bak; ls '/a/1' '/a/2'");
  assert.equal(S.expandVars('posix', 'ls %F', { ...v, F: [] }), 'ls ');
  assert.throws(() => S.quote('posix', 'a\x03b'), /제어 문자/);
});
