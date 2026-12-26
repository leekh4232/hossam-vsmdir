# Hossam VSMdir 작업 지침

Mdir 스타일 파일 관리자 VS Code 확장. 빌드 단계 없는 순수 JS(`extension.js`, `lib/*.js`, `media/*.js`)

- 지금까지 한 작업과 남은 일은 `HISTORY.md`에 있음. 작업 전에 먼저 읽음
- 작업을 마치면 `HISTORY.md`에 날짜별로 바뀐 내용과 남은 일을 덧붙임

## 구조

| 파일 | 역할 |
|:--|:--|
| `extension.js` | 명령 등록, 웹뷰 패널, 사이드바 트리 연결, 파일 작업(복사·이동·삭제·이름 바꾸기·일괄 이름 바꾸기·폴더 크기), 미리보기 데이터, 끌어다 놓기, 설정 감시 |
| `lib/fsops.js` | 목록·하위 폴더·숨김/시스템 속성(Windows는 `dir /a:h`·`/a:s`), 드라이브, OS 클립보드, 폴더 크기, MCD 폴더 목록(`DirIndex`) |
| `lib/zip.js` | zip 만들기(`create`)·풀기(`extract`). 외부 명령 없이 처리해 이름(이모지·CP949)과 명령 길이의 제약이 없음. zip64·링크·권한·시각을 다룸. `refused: true` 오류(암호, 위험한 이름)는 `tar`로 다시 시도하지 않음. `vscode`를 쓰지 않음 |
| `lib/shell.js` | 터미널로 보내는 명령에 파일 이름을 셸에 맞게 감싸 넣음(스크립트 실행, `%F`·`%N`·`%D`·`%S`). 이름을 명령 문자열에 직접 이어 붙이지 않고 늘 이것을 씀. `vscode`를 쓰지 않음 |
| `lib/git.js` | 내장 `vscode.git` API로 파일별 Git 상태, 스테이징·되돌리기 대상, 비교 대상 |
| `lib/icontheme.js` | 현재 파일 아이콘 테마 JSON을 읽어 웹뷰용 CSS 생성 |
| `lib/tree.js` | 사이드바(활동 막대 `vsmdir-bar`)의 폴더 트리 보기 셋 `vsmdir.tree.ws`(워크스페이스)·`vsmdir.tree.fav`(즐겨찾기, 최근 폴더 묶음)·`vsmdir.tree.fs`(파일 시스템). VS Code 기본 트리(`TreeDataProvider`)라서 탐색기처럼 위아래로 놓이고 제목 줄로 접고 폄. 폴더 아래에 하위 폴더와 파일을 함께 보임(파일 마디는 `isFile`, 누르면 `openItem`). 목록 폴더 따라 펼치기(`reveal`, 펼쳐진 보기 중 `ws`→`fs`→`fav` 순서로 한 곳), 끌어다 놓기 |
| `lib/keypresets.js` | 단축키 묶음 `MDIR`·`FINDER`. `vsmdir.keys`는 사용자가 덮어쓴 값만 담음 |
| `lib/feedback.js` | 불편한 점 보내기의 로그인·토큰 갱신·이슈 등록·쓰던 글·창 사이 잠금. `vscode`를 쓰지 않음. 규격은 https://github.com/leekh4232/hossam-repo-sync/blob/main/docs/feedback-spec.md 이며 문구와 오류 처리를 앱마다 똑같이 맞춤 |
| `lib/feedbackpanel.js` | 불편한 점 보내기 입력창(별도 웹뷰, `media/feedback.js`·`feedback.css`). 토큰과 `device_code`는 웹뷰에 넘기지 않음. 입력창이 열려 있는 동안 잠금 파일을 쥐어 VS Code 창 하나에서만 열림 |
| `media/main.js` | 웹뷰 본체: 패널(하나)·목록 그리기·키 처리·메시지 처리 |
| `media/nav.js` | 경로 표시줄(드롭다운), 끌어다 놓기 |
| `media/extra.js` | 탭·이동 기록, 필터, 미리보기 창, 폴더 크기 표시, Git 표시 |
| `media/finder.js` | 목록 안 이름 바꾸기, 훑어보기, 끌어 범위 선택, 경로 자동 완성, 그룹으로 묶기(머리줄 `hdr` 항목), 확장자별 색, 기능키 막대, 남은 공간. 마지막에 `ready`를 보냄 |
| `media/main.css` | 웹뷰 스타일 |

- 웹뷰 스크립트는 `main.js` → `nav.js` → `extra.js` → `finder.js` 순서로 읽는 일반 스크립트이며 전역을 공유함. `nav.js`가 `main.js`의 `vscode`를 쓰므로 순서를 바꾸지 않음. `ready` 메시지는 모든 스크립트를 읽은 뒤 `finder.js` 끝에서 보냄
- Hossam VSMdir 창(웹뷰 패널)은 여러 개 열 수 있음(새 창 (옆 칸)). `extension.js`의 `views` Map이 창마다 상태·폴더 감시를 들고, `panel`·`state`는 마지막으로 앞에 있던 창을 가리킴. 창에서 온 메시지에는 그 창으로 답함
- 표시(`p.marked`)와 커서(`p.cur`)는 `p.items`의 번호임. 목록을 다시 늘어놓을 때는 `build`를 바로 부르지 않고 이름으로 되찾는 `rebuild`를 씀
- 폴더 이동은 웹뷰의 `go`가 요청 번호(`p.req`)를 붙여 보내고, 번호가 다른 `list`·`error` 응답은 버림. 탭 이름과 이동 기록은 응답이 성공한 뒤에 바꿈. 확장 쪽 응답은 `sendList`를 거침
- 저절로 하는 새로 고침은 스크롤을 그대로 두고, 포커스가 목록 화면에 있을 때만 목록에 줌(`document.hasFocus()`). 입력창이 떠 있을 때 포커스를 빼앗으면 입력창이 닫힘
- 경로를 입력받으면 `ops.resolveTyped`, 새 이름을 받으면 `ops.nameError`를 거침. 오류 문장은 `ops.errorText`로 한국어로 바꿈. 확장 쪽에서 있는지 볼 때는 끊긴 네트워크에 멈추지 않게 `await ops.exists`를 씀
- 맥·리눅스의 PowerShell은 켜지는 동안 받은 Enter를 줄바꿈으로 읽어 명령이 실행되지 않음. 새 터미널에는 `whenReady`를 기다렸다가 보냄
- `p.items`에 그룹 머리줄(`hdr: true`)이 섞일 수 있음. 커서 이동·표시·열기에서 `hdr`를 건너뜀(`skipHdr`)
- 웹뷰 CSP가 인라인 `style="…"` 속성을 막음. 스타일은 클래스나 `el.style.setProperty`·CSSOM으로 줌
- 목록 우클릭 메뉴는 `data-vscode-context`(`webviewSection`: `item`·`background`)와 `package.json`의 `webview/context` 메뉴로 만듦. 트리 우클릭 메뉴는 `view/item/context`(`view =~ /^vsmdir\.tree\./`, `viewItem`: `folder`·`favorite`·`workspace`, 파일은 `file`·`fileArchive`, 묶음 마디는 `group`). 트리의 파일에서 부른 명령은 `onTreeFile`이 `treeFile`을 잠깐 세워 `selection()`·`cwd()`가 그 파일을 가리키게 함. 그래서 목록용 동작(`A.*`)은 대상을 첫 `await` 전에 정해야 함
- 듀얼 패널·폴더 비교는 2026-12-03에 사용자 결정으로 뺌. 웹뷰의 `panes` 배열은 길이 1로 남겨 둠
- 새 동작을 넣을 때는 `package.json`(명령·`vsmdir.keys` 속성·메뉴), `lib/keypresets.js`(두 묶음 모두), `extension.js` 또는 웹뷰의 동작 표를 함께 고침

## 시험

- 문법 검사: `for f in extension.js lib/*.js media/*.js; do node --check $f; done`
- 불편한 점 보내기: `npm test` (가짜 서버. 실제 GitHub에는 연결하지 않음)
- 막힌 네트워크 서버 안내: 역시 `npm test`(`test/unc.test.js`, 가짜 `vscode`와 `fs`)
- 복사·이동·압축·이름 바꾸기가 실패하거나 취소돼도 파일을 잃지 않는지: 역시 `npm test`(`test/files.test.js`는 진짜 폴더, `test/commands.test.js`는 명령까지). 덮어쓰는 기능을 새로 만들 때는 `lib/fsops.js`의 `transfer`·`compress`·`renameAll`을 거치고 여기에 시험을 더함
- 목록 화면의 표시·이동·포커스·끌어다 놓기·모양: 역시 `npm test`(`test/webview.test.js`, 화면 없는 Chrome·Edge)
- 경로·이름 규칙과 zip: 역시 `npm test`(`test/paths.test.js`, `test/zip.test.js`)
- 이름이 명령으로 실행되지 않는지: 역시 `npm test`(`test/shell.test.js`). 있는 셸을 진짜로 띄우며, Windows에서는 `ELECTRON_RUN_AS_NODE=1`로 `Code.exe test\shell.test.js`를 돌려도 됨
- 확장 쪽 동작은 `vscode` 모듈을 가짜 객체로 바꾼 `test/host.js`로 `extension.js`를 불러와 시험함
- 웹뷰는 `acquireVsCodeApi`를 흉내 내는 html에 `media/*.js`를 넣고 Chrome headless로 화면을 찍어 확인했음
- 실제 VS Code 확인: `code --extensionDevelopmentPath=<이 폴더>`로 개발용 창을 띄운 뒤 `Developer: Reload Window`

## README와 소개 페이지

`apps/`로 시작하는 파일은 [hossam-main](https://github.com/leekh4232/hossam-main) 저장소에 있고, 그 저장소의 `main`에 push하면 공개됨. `scripts/screenshot.mjs`는 아직 이 저장소의 `docs/assets/preview.png`에 쓰므로, 찍은 뒤 `apps/hossam-vsmdir/assets/`로 옮겨 넣음

| 파일 | 용도 |
|:--|:--|
| `README.md` | Marketplace와 GitHub에 보이는 설명. 한눈에 보기 표, 사용 방법, 단축키 표(`<details>`), 설정 표 |
| `apps/hossam-vsmdir/index.html` | 소개 페이지 https://hossam.kr/apps/hossam-vsmdir/. 기능 카드는 짝수 개(지금 8개) |
| `apps/hossam-vsmdir/manual.html` | 그림 사용법 매뉴얼 https://hossam.kr/apps/hossam-vsmdir/manual.html . 그림은 `apps/hossam-vsmdir/assets/manual/*.webp`, 예제는 `apps/hossam-vsmdir/assets/vsmdir-practice.zip`. 메뉴 이름·단축키·화면이 바뀌면 함께 고침 |
| `apps/hossam-vsmdir/llms.txt` | AI · 크롤러용. 기능·키·요구 버전이 바뀌면 `llms.txt`와 `index.html`의 JSON-LD도 맞춤 |
| `media/readme/*.png` · `apps/hossam-vsmdir/assets/*.png` | 스크린샷. 같은 그림을 두 곳에 둠 |

- 기능·단축키·설정이 바뀌면 README의 표와 소개 페이지 카드를 함께 고침. 단축키 원본은 `lib/keypresets.js`, 설정 원본은 `package.json`의 `contributes.configuration`
- 바이브 코딩(Claude Code)으로 만든 확장이라는 안내를 README와 소개 페이지에서 빼지 않음
- 스크린샷에는 실제 사용자 이름·폴더가 보이지 않게 예시 데이터로 꾸민 화면을 씀
- **커밋 전에 매번 `npm run screenshot`을 실행해 `preview.png`(두 곳)를 다시 찍고 함께 커밋함** (사용자 요청). `scripts/screenshot.mjs`가 예시 데이터로 사이드바 + 실제 웹뷰 스크립트를 Chrome headless로 찍음. 화면 구성이 바뀌면 이 스크립트의 사이드바 흉내 html도 고침
- README는 PNG만 참조함(vsce가 README 안의 SVG 이미지를 거부함)
- `docs/**`·`media/readme/**`·`scripts/**`·`CLAUDE.md`·`HISTORY.md`는 `.vscodeignore`로 VSIX에서 빠짐

## 배포

- **`main`에 push한 커밋 메시지에 `build`가 들어가면 Marketplace 배포가 시작됨** (`.github/workflows/build-and-publish.yml`). `rebuild` 같은 단어에도 걸리니 배포하지 않을 때는 이 글자를 넣지 않음
- 메시지에 `major`·`minor`가 있으면 그 단위로, 없으면 `patch`로 버전을 올림. 예: `feat: folder compare (minor build)`
- 버전 올림 커밋(`chore: release vX.Y.Z [skip ci]`)과 태그는 워크플로가 만듦. 배포 뒤에는 `git pull`로 받아 둠
- 인증은 Marketplace Trusted Publishing(`vsce publish --oidc`). PAT 시크릿은 쓰지 않음. 정책은 게시자 `leekh`에 저장소 `leekh4232/hossam-vsmdir`·워크플로 `build-and-publish.yml`로 등록되어 있음. 워크플로 파일 이름을 바꾸면 정책도 고침
- `--oidc`는 `@vscode/vsce` 4.x부터 있음. 3.x로 내리지 않음
- 배포는 사용자가 요청할 때만 함. 배포 뒤 Marketplace에 새 버전이 보이는지 확인함
- codicon 글꼴과 pdf.js는 `npm run vendor`(`vscode:prepublish`)가 `node_modules`에서 `media/codicons/`·`media/pdfjs/`로 복사함(`.gitignore` 대상). 처음 받은 뒤에는 `npm ci && npm run vendor`를 실행함. VSIX는 `--no-dependencies`로 만들어 `node_modules`를 넣지 않음

## 수정사항 문서 반영

> 앱 수정사항은 README.md와 앱 소개 웹 페이지까지만 반영함. HossamApps 카드와 블로그 글은 고치지 않고 총괄 팀장 똘똘이에게 넘김(2026-12-18 주인 결정)

고칠 두 곳과 똘똘이에게 넘길 한 곳은 아래와 같음

- README.md: 저장소 맨 위의 `README.md`
- 앱 소개 웹 페이지: https://hossam.kr/apps/hossam-vsmdir/ , 원본은 [hossam-main](https://github.com/leekh4232/hossam-main) 저장소의 `apps/hossam-vsmdir/` 폴더(2026-12-26에 이 저장소의 `docs/`에서 옮김)
- 블로그의 HossamApps 페이지: https://blog.hossam.kr/apps/ , 원본은 [hossam-main](https://github.com/leekh4232/hossam-main) 저장소의 `apps.json`에 있는 「Hossam VSMdir」 카드와 카드 그림 `assets/apps/vsmdir.jpg` (고치지 않고 똘똘이에게 넘김)
