# Hossam VSMdir 작업 기록

AI가 다음 작업 전에 읽는 기록. 최신 항목이 위에 옴

## 2026-12-26 네트워크 PDF 다음 동영상을 본 뒤의 꺼짐 확인 (0.7.12, 코드 변경 없음)

- 까닭: 0.7.9의 네트워크 미리보기를 보던 시험용 VS Code가 한 번 꺼져 있었고 원인을 모름. 배포된 0.7.12로 같은 순서를 다시 해 봄
- 순서: 네트워크 폴더 열기 → PDF 10쪽 넘기기 → 동영상 재생하며 다섯 번 옮기기 → 다시 PDF → 키로 빠르게 넘기기 → 미리보기 닫기 → 목록 쓰기. 경로는 `\\localhost\C$`와 `\\Mac\Home`
- 조건: 서버 허용(GPU 끔), 제한 끔(GPU 끔), 서버 허용(사용자 계정, GPU 켬). 조건마다 두 경로로 5번, 큰 파일(PDF 58MB, 동영상 294MB) 1번, 이어서 10분 켜 두기
- 결과: 꺼짐·멈춤 0번, 확장 호스트 재시작 0번, `Code.exe` 오류 기록과 덤프 없음. 웹뷰 메모리는 큰 파일에서 최대 1,086MB까지 올랐다가 켜 둔 지 약 5분 뒤 270MB 아래로 내려감
- 보지 못한 것: 0.7.9에서 꺼졌던 까닭, 다른 컴퓨터의 실제 공유 폴더, 제한 끔과 GPU 켬을 함께 한 경우
- 남은 일: 없음

## 2026-12-26 전체 점검에서 찾은 나머지 결함 53건 (0.7.12)

- 사용자 요청: 0.7.11에서 남긴 47건을 한 번에 고쳐 냄. 확인하는 동안 6건(번호 55~60)을 더 찾아 함께 고침. 번호와 재현 조건은 `~/orca/workspaces/hossam-vsmdir-checklist/checklist.md`에 있음
- 이동: 늦게 온 응답을 요청 번호로 버림, 이동이 실패하면 탭과 기록을 그대로 둠, 보던 폴더가 사라지면 읽을 수 있는 상위 폴더로 감, 저절로 새로 고칠 때 스크롤을 지킴, 끊긴 네트워크 폴더에 확장 전체가 멈추지 않음
- 압축: zip은 외부 명령 대신 `lib/zip.js`로 만들고 풂. 취소, 이모지·CP949 이름, 7만 개·4GB 넘는 파일, `.gz` 하나짜리, 암호 안내
- 이름과 경로: 쓸 수 없는 이름을 미리 막음(`nameError`), `C:`·따옴표·상대 경로 입력(`resolveTyped`), 맥의 자모가 풀린 한글, 이름 맞바꾸기의 실행 취소
- 클립보드·끌어다 놓기: 못 옮긴 항목만 남김, 바깥에서 온 것은 복사, 큰 파일은 16MB씩 나눠 받고 빈 폴더도 만듦, `.app` 안으로 넣지 않음
- 삭제: 휴지통이 없는 드라이브에서는 영구 삭제할지 따로 물음
- 터미널: 프로그램이 도는 터미널에는 명령을 보내지 않음. 맥·리눅스의 새 PowerShell 터미널에서 첫 명령이 적히기만 하던 것(56)
- 화면: 작업이 끝날 때 떠 있던 입력창이 닫히던 것(55), 고대비 테마의 커서 줄과 글 파일 색(52·57), 키 없는 단추 옆의 빈 칸(58), 좁은 창의 필터·미리보기·주소 칸(52·59), 열 제목 뒤로 비치던 글자(60)
- 윈도우에서 감시하던 폴더를 지우면 알림이 끝없이 와 폴더가 다 지워지지 않던 것도 막음
- 확인(Mac): `npm test`, 새 시험이 0.7.11에서는 실패하는 것, 시험 VSIX를 설치한 실제 VS Code에서 기능 표의 모든 항목(셸은 zsh·bash·fish·PowerShell 7)
- 확인(Windows): 가상 머신에서 `test/` 전체와, 시험 VSIX를 설치한 실제 VS Code에서 기능 표의 모든 항목(셸은 cmd·PowerShell 5·PowerShell 7·Git Bash). 네트워크 미리보기는 `\\localhost`로 제한을 끈 경우와 서버를 허용한 경우 둘 다, 쉼표 든 폴더를 탐색기로 여는 것은 사용자 화면에서 봄
- 고치지 않은 것: VS Code가 준 경로는 드라이브 글자가 소문자(`c:`)로 보임. 동작에는 영향 없음
- 배포: 커밋 `3aff685` push → 워크플로 성공, `v0.7.12` 태그·버전 커밋 받음. Marketplace 목록에 0.7.12가 나오는 것, 새 설치와 0.7.11에서의 업데이트, 설치된 코드가 저장소와 같은 것을 확인함. 매뉴얼에 영구 삭제·새로 꽂은 드라이브·암호 걸린 압축 파일 안내를 더함
- 남은 일: 없음

## 2026-12-26 파일을 잃을 수 있던 결함 7건 (0.7.11)

- 사용자 요청: 앱 전체를 처음부터 끝까지 점검해 결함을 한 번에 없앰. 찾은 54건 가운데 파일을 잃거나 이름이 명령으로 실행되는 7건만 먼저 배포. 기능·결함 표는 저장소에 두지 않고 `~/orca/workspaces/hossam-vsmdir-checklist/checklist.md`에 있음
- 표시한 뒤 정렬하면 표시가 다른 파일로 옮겨 가 삭제·이동이 엉뚱한 파일에 적용되던 것: 이름으로 되찾는 `rebuild`(`media/main.js`)
- 일괄 이름 바꾸기가 이름이 그대로인 항목을 덮어쓰던 것, 도중에 실패하면 임시 이름이 남던 것: 겹침 검사에 모든 항목을 넣고 `ops.renameAll`이 실패하면 원래 이름으로 되돌림
- Git Bash 에서 이름에 `&`가 든 배치 파일을 실행하면 뒷부분이 명령으로 실행되던 것: 따옴표까지 환경 변수에 담아 `cmd`에 넘김(`lib/shell.js`). 배치 파일에 넘기는 `%F` 등은 막을 방법이 없어 멈추고 알림
- 압축·풀기: 새 압축 파일을 임시 이름으로 만든 뒤 바꾸고, 고른 항목과 같은 이름은 거부. 풀 때는 임시 폴더에 푼 뒤 `transfer`로 옮기며 겹침을 물음. 암호가 걸린 파일에서 끝없이 멈추던 것도 바로 알림
- 복사·이동: 덮어쓸 때 다 만든 뒤 바꿔치기(`place`), 실제 경로로 같은 폴더인지 판정, 상대 링크를 그대로 둠, 폴더 하나 안에서도 취소됨. 실패·취소하면 만들던 것을 지움. 합치는 폴더 안에서 파일과 폴더가 겹치면 멈춤
- 확인(Mac): `npm test`, 새 시험이 0.7.10에서는 실패하는 것, 시험 VSIX를 설치한 실제 VS Code에서 정렬 뒤 삭제 대상·겹침 질문·링크·같은 이름 압축
- 확인(Windows): 가상 머신에서 화면 없이 `test/` 전체. 실제 화면은 보지 않음
- 배포: 커밋 `4e03e69` push → 워크플로 성공, `v0.7.11` 태그·버전 커밋 받음. Marketplace 목록에 0.7.11이 나오는 것을 확인함
- 남은 일: 나머지 47건은 모아서 다음 버전에 냄

## 2026-12-26 네트워크 경로의 그림·PDF·동영상 미리보기 (0.7.10)

- 사용자 요청: `security.allowedUNCHosts`에 서버를 허용해도 그림·PDF·동영상 미리보기가 나오지 않던 것(글은 나옴)을 고쳐 배포
- 원인: 웹뷰가 읽어도 되는 곳(`localResourceRoots`)이 드라이브뿐이라 네트워크 주소를 401로 막음. Windows에서만 허용한 서버를 더함(`openPanel`)
- 주의: 서버만 적은 주소(`file://서버/`)는 VS Code 안에서 `\`로 바뀌어, 하나라도 있으면 웹뷰 단계에서는 모든 네트워크 서버가 통과함(VS Code 1.151.1 코드로 봄). 허용하지 않은 서버는 VS Code 본체가 파일을 읽을 때 `allowedUNCHosts`로 막으므로 실제로 읽는 범위는 그대로임
- 와일드카드(`*.example.com`): VS Code가 서버 이름을 통째로 비교해 폴더부터 열리지 않음. 확장에서 따로 처리하지 않고 README에 적음
- 확인(Mac): `npm test`에 Windows에서만 서버가 더해지는지 보는 시험 추가
- 확인(Windows): 다른 워커가 같은 한 줄을 넣은 시험용 설치본에서 그림·PDF·동영상·글이 모두 나오는 것을 봄
- 배포: 커밋 `d299107` push → 워크플로 성공, `v0.7.10` 태그·버전 커밋 받음. Marketplace 목록에 0.7.10이 나오는 것, 릴리스 VSIX의 `extension.js`가 저장소와 같은 것을 확인함. 배포한 0.7.10 자체를 Windows에서 돌려 보지는 않음
- 남은 일: `security.restrictUNCAccess`를 꺼서 모든 서버를 연 경우에는 `allowedUNCHosts`에 적은 서버가 하나도 없으면 미리보기가 여전히 안 나옴

## 2026-12-26 막힌 네트워크 서버 안내 (0.7.9)

- 사용자 요청: Windows에서 `\\서버\공유` 경로를 열면 영어 오류만 나오던 것을 고쳐 배포
- 원인: VS Code가 설정 `security.allowedUNCHosts`에 없는 서버를 막음(`ERR_UNC_HOST_NOT_ALLOWED`). 확장은 이 목록을 바꾸지 않고, 푸는 방법과 `설정 열기` 단추가 든 알림만 띄움(`noticeBlocked`)
- 이동·트리 펼치기·복사·이동·삭제처럼 `err()`를 거치는 오류는 모두 같은 안내. 같은 서버의 알림이 떠 있으면 상태 표시줄에만 적음
- `vscode.workspace.fs`의 오류에는 code가 남지 않아 오류 문장으로 가림(`ops.blockedHost`)
- `existsSync`는 막힌 서버도 없다고 답해 즐겨찾기·최근 폴더에서 사라지고 대상 폴더 입력이 「폴더가 없습니다」로 나왔음. `ops.exists`로 바꿈
- 경로 자동 완성은 입력하는 중에 알림이 뜨지 않게 조용히 둠
- 확인(Mac): `npm test`(`test/unc.test.js` 추가), 시험 VSIX를 설치한 실제 VS Code에서 같은 오류를 흉내 내 4번 열어 알림이 하나인 것
- 확인(Windows): 다른 워커가 시험 VSIX로 이동·설정 단추·복사와 이동·허용한 뒤와 즐겨찾기·보통 폴더의 다섯 항목 통과
- 배포: 커밋 `951bc9c` push → 워크플로 성공, `v0.7.9` 태그·버전 커밋 받음. Marketplace 목록에 0.7.9가 나오는 것, 릴리스 VSIX가 시험한 것과 `package.json` 끝 줄바꿈 말고는 같은 것을 확인함. 매뉴얼 「막힐 때」에 항목을 더함

## 2026-12-26 이름이 명령으로 실행되던 문제 (0.7.8)

- 사용자 요청: Windows 결함 2건을 고쳐 배포. 파일·폴더 이름이 셸로 넘어가는 다른 곳도 함께 고침
- 보안: Windows에서 이름에 `&`가 들고 경로에 빈칸이 없는 폴더를 목록이나 트리로 보면 `&` 뒤가 명령으로 실행됐음(0.7.7에서 재현). `dirAttr`가 경로를 환경 변수로 넘김(`ops.cmdArgs`)
- `.bat`·`.cmd`를 Enter로 열면 기본 터미널이 PowerShell일 때 실행되지 않던 것, `.ps1`이 cmd에서 실행되지 않던 것을 고침
- 터미널로 보내는 이름은 `lib/shell.js`가 셸(PowerShell·cmd·그 밖)에 맞는 따옴표로 감쌈. 스크립트 열기와 `%F`·`%N`·`%D`·`%S`에 씀. macOS의 `$( )`·`` ` ``도 같은 문제였음. 제어 문자가 든 이름은 보내지 않음
- 터미널의 `state.shell`은 방금 실행한 스크립트의 셸로 남기도 해서 따옴표를 정하는 데 쓰면 안 됨. 만들 때의 셸을 기억하고, `state.shell`과 다르면 새 터미널에서 실행함(터미널이 하나 더 열릴 수 있음)
- 압축: `-`·`@`로 시작하는 이름을 `tar`가 옵션·압축 파일로 다루던 것을 고침. 실행 파일 열기: 폴더에 든 `cmd.exe`가 대신 실행되던 것을 고침
- 확인: `npm test`(`test/shell.test.js` 추가, 진짜 셸로 이름 20여 가지를 실행)를 Mac과 Windows 11에서 돌림. 실제 VS Code(Windows)에서 기본 터미널 PowerShell·cmd마다 폴더 4개의 스크립트 6개와 `F4`를 키로 실행함
- 배포: 커밋 `c9dfc59` push → 워크플로 성공, `v0.7.8` 태그·버전 커밋 받음. Marketplace에서 받아 설치한 0.7.8로 Windows 11에서 다시 확인함(PowerShell·cmd 39건씩 통과)
- 남은 일: PowerShell 7·Git Bash·fish 터미널 확인. 사용자가 명령 안에 다시 셸을 부르는 경우(`bash -c "cat %F"`)는 막지 못함

## 2026-12-26 도움말·홈페이지 주소 변경 (0.7.7)

- 사용자 요청: 옛 도메인 `hvm.hossam.kr`을 없앨 예정이라 새 주소로 바꿔 배포. 이번 버전에는 주소 변경만 넣음
- 도움말(`A.manual`)은 `https://hossam.kr/apps/hossam-vsmdir/manual.html`, `package.json` `homepage`는 `https://hossam.kr/apps/hossam-vsmdir/`
- `README.md`와 `AGENTS.md`도 VSIX에 들어가므로, 주소를 바꾼 커밋 `5eda02e`를 합친 뒤 배포함
- 확인: 실제 VS Code(Mac, 별도 프로필)에서 명령 팔레트·`F12` 메뉴·빈 곳 우클릭 세 곳이 새 주소를 여는 것, VSIX 안의 옛 주소 0건, `npm test` 9개
- 배포: 커밋 `afab154` push → 워크플로 성공, `v0.7.7` 태그·버전 커밋 받음. Marketplace와 GitHub 릴리스의 VSIX 모두 옛 주소 0건이고, Marketplace에서 받아 설치한 0.7.7에서 도움말 세 곳을 다시 확인함
- 매뉴얼(hossam-main의 `apps/hossam-vsmdir/`)의 도움말 주소 문장과 열기 창 그림을 새 주소로 바꿈
- 남은 일: Windows 확인

## 2026-12-26 결함 5건 수정 (0.7.6)

- 사용자 요청: 매뉴얼을 만들며 찾은 결함 5건을 고치고 시험한 뒤 배포. 다른 기능은 바꾸지 않음
- 포커스: 파일 탭이나 선택 창을 닫으면 VS Code가 웹뷰까지만 포커스를 돌려줘 `body`가 받음. `main.js`가 창의 `focus` 이벤트에서 목록으로 옮김. 확인 창(삭제·덮어쓰기·되돌리기·속성)은 `Esc`로 닫으면 웹뷰에도 오지 않아 `extension.js`의 `modal()`이 `focusList`를 보냄. 사이드바 트리에서 고른 경우는 그대로 트리에 남음
- 첫 PDF: 워커 스크립트를 `fetch`로 받아 blob 주소로 넘기고 `useWorkerFetch: false`. 30,049ms → 267ms. cMap 글꼴과 JPEG 2000 그림이 든 PDF도 그려짐
- 「사이드바 트리에서 고른 폴더」: 트리의 선택은 목록을 따라 움직이므로, 직접 누른 폴더(`vsmdir.treeOpen`)를 `treePick`에 따로 기억함. 지금 보는 폴더와 같거나 없어진 폴더면 항목을 넣지 않음
- MCD: 지금 폴더 → 홈 → 드라이브 순서로 30만 개까지 읽음(`ops.DirIndex`, 이름과 부모 번호만 저장). 걸러 내기를 직접 해서 선택 창에는 200개까지만 넘김. 한도와 결과 수는 제목에 표시. 30만 개에 약 12.5초, 목록 자체는 14MB, 검색 10ms 안팎, 확장 쪽 프로세스 메모리는 0.7.5와 비슷함(194MB 대 172MB)
- MCD가 새로 들어가지 않는 곳(Mac): `/System/Volumes`(같은 폴더가 두 번 나옴), `~/Library/Containers`·`~/Library/Group Containers`(다른 앱의 데이터라 권한 창이 뜸)
- 압축·풀기: 성공하면 작업을 시작할 때 표시했던 항목의 표시를 풂(`unmark`). 취소·실패하거나 트리의 파일에서 부르면 그대로 둠
- `package.json` `description`에서 `듀얼 패널`·`폴더 비교`를 뺌
- 확인(Mac, 별도 프로필): 0.7.5에서 5건을 모두 다시 만든 뒤 고친 판에서 사라진 것, 실습 1~10, `npm test` 9개
- 매뉴얼에서 결함 대처법을 빼고 그림 10개를 새로 찍음(설치 화면 2개는 0.7.6이 Marketplace에 뜬 뒤)
- 배포: 커밋 `48d656e` push → 워크플로 성공(`Published leekh.vsmdir v0.7.6.`), `v0.7.6` 태그·버전 커밋 받음. Marketplace에서 받아 설치한 0.7.6에서 5건을 다시 확인함
- 남은 일: Windows 확인, 운영체제 기본 확인 창(`window.dialogStyle: native`)에서 `Esc` 뒤 포커스 확인

## 2026-12-26 도움말 메뉴 (0.7.5)

- 사용자 요청: 도움말 메뉴를 넣고 누르면 사용법 매뉴얼을 엶. 이번 버전에는 도움말만 넣음
- `도움말 (사용법)`(`vsmdir.manual`, `A.manual`): 명령 팔레트, `F12` 메뉴, 목록 빈 곳 우클릭. 단축키는 두 묶음 모두 비워 둠. 주소는 `https://hvm.hossam.kr/manual.html` 하나로 고정
- 이름이 비슷한 `A.help`(`단축키·메뉴 보기`)는 그대로 둠
- 확인: 실제 VS Code(Mac)에서 세 곳 모두 맞는 주소를 여는 것, 실습 1~10 전체와 `불편한 점 보내기`가 그대로인 것, `npm test` 9개 통과. 키 묶음과 메뉴를 앞 버전과 비교해 도움말 말고는 달라진 것이 없음
- 매뉴얼에 「도움말」 절과 그림 2개를 더하고 빈 곳 우클릭 그림을 새로 찍음
- 배포: 커밋 `a9309e3` push → 워크플로 성공(`Published leekh.vsmdir v0.7.5.`), `v0.7.5` 태그·버전 커밋 받음. Marketplace에는 게시 6분쯤 뒤에 0.7.5가 보였고, 거기서 받아 설치한 확장에서 도움말 메뉴를 다시 확인함
- 남은 일: Windows 확인

## 2026-12-26 그림 사용법 매뉴얼

- 사용자 요청: 학생이 따라 하며 익힐 수 있는 그림 많은 사용법 매뉴얼을 소개 페이지에 만들고 공개
- `docs/manual.html`(그림 92개, `docs/assets/manual/*.webp`), 예제 `docs/assets/vsmdir-practice.zip`(`vsmdir-연습` 폴더). 소개 페이지 맨 위 메뉴·설치 단추 옆·시작하기, README, `llms.txt`, `sitemap.xml`에 링크
- 그림은 0.7.4를 별도 `--user-data-dir`·`--extensions-dir`로 띄운 Mac의 VS Code 1.151.1에서 찍음. 창이 가려지면 웹뷰의 `requestAnimationFrame`이 멈춰 PDF가 그려지지 않으므로 `--disable-backgrounding-occluded-windows`를 붙임
- 확인: 실습 1~10을 새 프로필과 새로 푼 예제로 처음부터 다시 함. PC(1280)·휴대폰(375) 너비, 그림, 링크, 가로 넘침 확인
- 찾은 결함(0.7.6에서 고침)
  - 파일 탭을 닫고 돌아오거나 QCD·`F12` 선택 창을 `Esc`로 닫으면 목록에 포커스가 없어 키가 듣지 않음. 목록을 한 번 누르거나 `Ctrl+Alt+M` 두 번으로 풀림
  - 목록을 연 뒤 처음 보는 PDF는 약 30초 걸림. `pdf.worker.min.mjs`를 Worker로 읽지 못해 30초 뒤 대체 방식(fake worker)으로 넘어감
  - 복사·이동·풀기의 「사이드바 트리에서 고른 폴더」가 목록을 따라가 지금 보는 폴더로 나옴
  - MCD가 `/`부터 폴더 30,000개까지만 읽어 Mac에서 깊은 폴더가 나오지 않을 수 있음
  - 압축·풀기 뒤에 표시가 남아 이어서 삭제하면 표시한 파일이 지워짐
- 남은 일: Windows 화면과 동작 확인

## 2026-12-23 불편한 점 보내기 (0.7.4)

- 사용자 요청: 확장 안의 입력창에서 전송하면 `leekh4232/hossam-vsmdir`에 GitHub 이슈로 등록. 규격은 hossam-repo-sync의 `docs/feedback-spec.md`
- 여는 곳: 명령 팔레트, `F12` 메뉴, 목록 빈 곳 우클릭. 단축키는 두 묶음 모두 비워 둠(`vsmdir.keys`의 `feedback`으로 지정)
- `lib/feedback.js`(기기 로그인·갱신·등록·쓰던 글·잠금), `lib/feedbackpanel.js`(입력창 웹뷰), `media/feedback.js`·`feedback.css`. 새 의존성 없음
- 토큰은 SecretStorage에만 두고 웹뷰에 넘기지 않음. 입력창은 VS Code 창 하나에서만 열리게 잠금 파일(`globalStorage`의 `feedback.lock`)로 막아 갱신이 겹치지 않게 함
- 규격과 다른 점: 편집기 탭 닫기는 확장이 막을 수 없음. 보내는 중에 탭을 닫으면 결과를 알림으로 알리고, 그때 401이 오면 다시 로그인하지 않고 멈춤
- 가짜 서버 시험(`npm test`) 1번, 9개 통과. VSIX 만들기 1번 성공
- 남은 일: 실제 VS Code에서 입력창 모양·메뉴, 실제 로그인과 이슈 등록, 창 여러 개일 때의 잠금, Windows 확인.
- 배포: `package.json` 버전은 0.7.3으로 두고, 배포 워크플로가 0.7.4로 올림

## 2026-12-23 저장소 이름 hossam-vsmdir

- 사용자 요청: 저장소 이름을 앱 이름에 맞추고 마켓의 저장소 주소도 바꿈. `leekh4232/vsmdir` → `leekh4232/hossam-vsmdir`. 이전 주소는 GitHub가 새 주소로 넘김
- README·소개 페이지·`llms.txt`·`package.json`·작업 지침의 주소를 바꾸고 시험 없이 배포. 마켓 게시 정책은 사용자가 새 저장소 이름으로 등록함

## 2026-12-23 이름 Hossam VSMdir, 도메인 hvm.hossam.kr

- 사용자 요청: 도메인을 `hvm.hossam.kr`로, 앱 이름을 `Hossam VSMdir`로 바꾸고 시험 없이 배포
- 도메인: `docs/CNAME`·소개 페이지·`llms.txt`·`robots.txt`·`sitemap.xml`·README·`package.json` homepage·작업 지침을 바꿈. 옛 주소 `vsmdir.hossam.kr`은 DNS가 끊겨 열리지 않음
- 이름: `displayName`·설정 제목·명령 범주·사이드바와 창 제목·알림·터미널 이름·F12 메뉴·우클릭 메뉴(`Hossam VSMdir에서 열기`)를 바꿈. `새 VSMdir 창`은 명령 팔레트에서 이름이 두 번 나오지 않게 `새 창 (옆 칸)`으로 바꿈
- 그대로 둔 것: 확장 id `leekh.vsmdir`, 명령·설정 키 `vsmdir.*`, 보기 id, 저장소 이름, 저장된 상태 키, 코드 주석의 짧은 이름 `VSMdir`, 이 문서의 지난 기록
- 스크린샷 스크립트의 사이드바·탭 이름을 바꾸고(탭 너비 150 → 170px) `preview.png`를 다시 찍음
- 시험 안 함(사용자 지시). 실제 VS Code에서는 아직 확인하지 않음
- 커밋 `7bce219` push → 워크플로 성공(`Published leekh.vsmdir v0.7.2.`), `v0.7.2` 태그·버전 커밋 받음. GitHub Pages 사용자 도메인을 `hvm.hossam.kr`로 바꾸고 HTTPS 강제를 켬. 새 주소가 HTTPS로 열리는 것 확인함
- 남은 일: `package.json`의 `description`에 이미 뺀 `듀얼 패널`·`폴더 비교`가 남아 있음(이번 요청 밖이라 고치지 않음)

## 2026-12-05 파일을 창 분할 없이 열기

- 사용자 요청: 목록에서 파일을 열 때마다 편집기가 분할되어 열림. 분할하지 않고 열게
- `openItem`(Enter·더블클릭·트리의 파일 누르기)과 `A.view`(편집기로 보기)에서 `viewColumn: ViewColumn.Beside`를 뺌. 이제 지금 편집기 칸(VSMdir 창이 있는 칸)에 미리보기 탭으로 열림
- `옆에 열기`(`A.openBeside`)와 `Git 변경 내용 보기`(`A.gitDiff`)는 그대로 옆 칸에 엶(Claude 판단: 이름과 README 설명이 옆 칸이라서 건드리지 않음)
- 문법 검사만 함. 실제 VS Code에서는 아직 확인하지 않음
- 사용자 요청으로 배포(patch)와 로컬 설치를 이어서 함. 커밋 `1402951` push → 워크플로 성공(`Published leekh.vsmdir v0.7.1.`), `v0.7.1` 태그·버전 커밋 받음. 0.7.1 VSIX를 만들어 `code --install-extension`으로 로컬에 설치함
- Marketplace 조회(flags 147)는 게시 4분 뒤까지 0.7.0이 맨 위였음. 0.7.1이 보이는지는 다시 확인해야 함

## 2026-12-04 사이드바 트리에 파일 표시, 파일 우클릭 메뉴

- 사용자 요청: 왼쪽 트리에 폴더만 보이는데 파일도 함께 보이게. 파일 우클릭 메뉴도 상황에 맞게. 수정 후 배포
- `ops.children`(폴더 먼저, 그다음 파일. 연결은 뺌)을 새로 두고 트리가 이것을 씀. 경로 드롭다운은 그대로 `ops.subdirs`
- 파일 마디는 `isFile`, `viewItem`은 `file`(압축 파일은 `fileArchive`). 누르면 목록의 Enter와 같은 `openItem`(Claude 판단: VS Code 탐색기처럼 누르면 열림. 목록 커서를 옮기는 것은 우클릭 `VSMdir에서 열기`)
- 파일 우클릭 메뉴: 편집기로 보기 · 옆에 열기 · 기본 앱으로 열기 · VSMdir에서 열기 · 잘라내기 · 복사 · 탐색기/Finder에서 보기 · 경로 복사 · 다른 폴더로 복사·이동 · 압축 · 풀기(압축 파일만) · 이름 바꾸기 · 삭제 · 특성 변경 · 속성. Git 메뉴는 넣지 않음
- 폴더 전용 메뉴(작업 영역으로 열기 · 이 폴더에서 검색 · 터미널 · 붙여넣기)는 파일에서 숨김
- 목록용 동작을 그대로 쓰려고 `onTreeFile`을 둠: 트리의 파일에서 부르면 `treeFile`을 세워 `selection()`·`cwd()`가 그 파일과 그 폴더를 가리키게 하고, 동작이 첫 `await`에 닿으면 푼다. 파일을 바꾸는 동작이 끝나면 트리를 다시 그림
- 트리에서 이름 바꾸기는 목록 안 입력칸이 아니라 입력 상자로 함(목록이 그 폴더를 보고 있지 않을 수 있음)
- 파일을 고른 상태의 붙여넣기(`Mod+V`)·복사 대상은 그 파일이 있는 폴더. 파일에 끌어다 놓으면 그 폴더로 들어감
- 목록 폴더의 감시는 파일이 생기거나 없어질 때도 트리를 다시 그림(전에는 폴더만)
- 가짜 vscode 모듈로 표시 순서·숨김 제외·`viewItem`·누르면 열기·보기·경로 복사·Finder에서 보기·이름 바꾸기·삭제(취소·확인)·압축을 시험함. 실제 VS Code에서는 아직 확인하지 않음
- 커밋 `12e6594` push → 워크플로 성공, `v0.7.0` 태그·버전 커밋 받음. Marketplace 조회(검증 중인 버전까지 보이는 flags 147)에서 0.6.0은 검증 끝, 0.7.0은 올라가 검증 대기 중이었음. 버전만 보는 조회(flags 1)는 한동안 0.5.1로 남아 있었음

## 2026-12-04 사이드바를 세 영역으로 (접고 펴기)

- 사용자 요청: 제목 줄 버튼으로 바꿔 보던 사이드바를 VS Code 탐색기의 `탐색기`·`개요`처럼 위아래로 접고 펴는 영역으로. 워크스페이스 · 즐겨찾기 · 파일 시스템 세 영역
- 보기 `vsmdir.tree` 하나를 `vsmdir.tree.ws`·`vsmdir.tree.fav`·`vsmdir.tree.fs` 셋으로 나눔. 접고 펴기·높이 조절·순서 바꾸기는 VS Code가 해 줌
- `즐겨찾기`·`드라이브` 묶음 마디는 없앰(영역 제목이 대신함). `최근 폴더`는 즐겨찾기 영역 맨 아래 묶음으로 둠(Claude 판단, 사용자 확인 전)
- 목록 폴더 표시(`reveal`)는 펼쳐진 영역 중 워크스페이스 → 파일 시스템 → 즐겨찾기 순서로 그 폴더가 있는 첫 영역 한 곳에만 함(세 영역이 한꺼번에 펼쳐지지 않게, Claude 판단)
- 명령 `vsmdir.treeModeFs`·`vsmdir.treeModeWs`, 문맥 키 `vsmdir.treeMode`, globalState `treeMode`는 뺌. 메뉴·키 조건은 `view =~ /^vsmdir\.tree\./`
- `Tab`(목록 → 트리)은 고른 폴더가 있는 영역 → 펼쳐진 첫 영역으로 포커스. 붙여넣기·복사 대상의 "트리에서 고른 폴더"는 어느 영역이든 마지막으로 고른 폴더
- 가짜 vscode 모듈로 보기 3개·맨 위 마디·reveal 우선순위·포커스를 시험함. 실제 VS Code에서는 아직 확인하지 않음
- 스크린샷 스크립트의 사이드바 흉내 html을 세 영역으로 고치고 `preview.png`를 다시 찍음
- 사용자 요청으로 VSIX를 만들어 로컬 VS Code에 설치함(`code --install-extension`). 이어서 문서 갱신 → 커밋 → 배포 요청을 받음(`minor build`)
- 커밋 `42c152e` push → 워크플로 성공, `v0.6.0` 태그·버전 커밋 받음

## 2026-12-03 배포 워크플로 액션을 Node 24 버전으로

- 사용자 요청: GitHub Actions Node 20 경고 없애기
- `actions/checkout` v4→v7, `actions/setup-node` v4→v7, `actions/upload-artifact` v4→v7, `softprops/action-gh-release` v2→v3. 모두 `runs.using: node24`
- 릴리스 설명 확인: 이 워크플로가 쓰는 입력값(`node-version`·`cache: npm`·`name`·`path`·`if-no-files-found`·`tag_name`·`files`·`generate_release_notes`)은 그대로. checkout v6부터 인증 정보를 따로 저장하지만 이후 `git push`는 그대로 동작해야 함
- NotePDF 저장소(`~/workspace/notepdf`, 확장 ID `leekh.ipynb-pdf-converter`)도 같은 네 액션을 같은 버전으로 올림
- 사용자 요청으로 두 저장소에 빈 `patch build` 커밋을 올려 검증: 두 워크플로 모두 성공, 로그에 Node 20 경고 없음, 버전 커밋·태그 push 정상, GitHub 릴리스에 VSIX 1개씩. Marketplace에 VSMdir 0.5.1 · NotePDF 0.23.1 확인

## 2026-12-03 v0.5.0 배포

- 사용자 확인: 표시 항목 배경색 괜찮음. 문서 갱신 후 커밋·배포 요청
- 커밋 `89dcbc3`(`minor build`) push → 워크플로 성공, `v0.5.0` 태그·버전 커밋 받음, Marketplace에 0.5.0 보임(반영까지 약 5분)
- 사용자 확인: 새 VSMdir 창 잘 작동함

## 2026-12-03 사용자 확인 반영: 범위 선택은 빈 곳에서만

- 사용자 확인: 범위 선택이 파일 끌기와 헷갈림. Tab 오가기와 자동 새로 고침은 잘 됨. 새 VSMdir 창은 여는 방법을 몰라 확인 못 함
- 범위 선택을 Finder 목록 보기처럼 줄이 없는 빈 곳에서만 시작하게 바꿈. 줄 위에서 끌면 어느 칸이든 파일 끌기
- 목록이 꽉 차도 빈 곳이 남게 표 아래에 48px 여백(`.wrap table { margin-bottom }`)
- 웹뷰 시험 31항목 통과
- 사용자 요청: 표시한(범위 선택한) 항목의 배경색을 다르게. `tr.row.mark td`에 표시 글자색(`gitDecoration-modifiedResourceForeground`)을 16% 섞은 배경, 마우스를 올리면 24%, 커서 줄은 30%. 목록에 포커스가 있을 때 커서 줄은 VS Code 선택 색이 우선함
- 남은 일: 새 VSMdir 창(`F12` 메뉴·목록 빈 곳 우클릭·명령 팔레트·Finder 묶음 `Mod+N`) 사용자 확인

## 2026-12-03 Finder·탐색기·Mdir 경험 18종과 복사·이동 대상에 트리 폴더

- 사용자 요청: Finder·Windows 탐색기 경험을 VS Code 안으로 가져오고 Mdir 경험도 함께 넣음. 21개 제안을 팝업 선택 화면으로 보여 주고 18개를 채택받음(채택 안 함: Finder 태그 색, 아이콘 보기, 열 보기)
- 목록 → 사이드바 트리 끌어다 놓기 대안: 복사·이동 대상 고르기(`pickFolder`) 맨 위에 `사이드바 트리에서 고른 폴더`
- 창 여러 개(새 VSMdir 창, `ViewColumn.Beside`): `extension.js`의 `views` Map이 창마다 상태·감시를 들고 `panel`·`state`는 마지막으로 앞에 있던 창. `onMessage(p, m)`은 보낸 창으로 답함. 탭 제목은 폴더 이름. 설정·아이콘 테마·Git 변경은 모든 창에 보냄
- 자동 새로 고침: 창마다 보고 있는 폴더 하나를 `fs.watch`로 감시해 `refresh`(`noFocus`). 폴더가 생기거나 없어지면 1초 뒤 사이드바 트리 다시 그림. 이름 바꾸는 중이면 새로 고침을 미룸
- 실행 취소(`undo`): 이동·이름 바꾸기·일괄 이름 바꾸기·새 폴더·새 파일·복사·압축을 기록(최근 50개, 메모리에만). 복사·새 항목은 휴지통으로, 이동은 되돌려 옮김. 덮어쓰기·합치기, 삭제, 압축 풀기는 되돌리지 않고 안내만 함. `ops.transfer`에 `log` 인자를 더함
  - 키: Finder `Mod+Z`, Mdir은 Mac `Mod+Z`·Windows `Alt+Backspace`(Windows Mdir의 `Ctrl+Z`가 속성 바꾸기라서)
- 목록 안 이름 바꾸기: 하나만 고르면 `inlineRename` 메시지 → 웹뷰가 이름 칸을 입력칸으로 바꿈(확장자 앞까지 선택). Enter·다른 곳 누르기는 확정(`renameTo`), Esc 취소. 여러 개면 예전처럼 입력 상자
- 훑어보기(`quickLook`): 미리보기 응답을 목록 위 큰 창(`#ql`)에 그림. 미리보기 창 id(양수)와 겹치지 않게 음수 id. Finder 묶음 `Space`·`Mod+Y`(예전 `view` 키를 옮김), Mdir 묶음 `Alt+Q`
- 끌어 범위 선택: 빈 곳이나 이름 밖 칸에서 mousedown → 사각형. 이름을 잡으면 예전처럼 파일 끌기. Cmd/Ctrl은 더하기. 빈 곳 클릭은 표시 해제
- 상태 표시줄: 표시 크기를 KB·MB·GB로, 오른쪽에 남은 공간(`fs.statfs`). 드라이브 선택 상자에도 남은 공간
- 폴더별 정렬 기억(`folderSort`, 300개), 기억 없는 폴더는 이름순. 사이드바 fs 보기에 `최근 폴더` 묶음(10개, 묶음만 다시 그림). 묶음 순서는 즐겨찾기 → 최근 폴더 → 드라이브(목록 폴더를 찾을 때는 드라이브가 먼저, 최근 폴더는 찾지 않음)
- 경로 입력 자동 완성: 입력하면 하위 폴더 제안, ↑↓ 고르기, Tab 채우기, Esc 닫기
- 그룹으로 묶기(`groupBy`, 모든 창 공통·기억): 종류 · 수정한 날짜(오늘·어제·지난 7일·지난 30일·올해·그 이전). 머리줄은 `p.items`의 `hdr` 항목이며 커서·표시가 건너뜀
- 다른 앱으로 열기: Mac은 JXA(`NSWorkspace.URLsForApplicationsToOpenURL`, macOS 12 이상)로 앱 목록 + 찾아보기, Windows는 `rundll32 shell32.dll,OpenAs_RunDLL`
- VS Code 탐색기에서 보기(`revealInExplorer`, 작업 영역 안만), `.gitignore` 항목 흐리게(`repo.checkIgnore`, 3000개까지)
- Tab: 목록 → 사이드바 트리(`focusTree`), 트리 → 목록(`vsmdir.focusList`, keybinding `focusedView == vsmdir.tree`)
- Mdir 화면: 기능키 막대(`#fkeys`, 설정 `vsmdir.showFunctionKeyBar`), 확장자별 색(실행·압축·이미지·영상소리·문서, 터미널 ANSI 색, `vsmdir.typeColors`, Git 색이 있으면 Git 우선)
- 웹뷰 새 파일 `media/finder.js`. `ready`를 마지막 스크립트 끝에서 보내도록 옮김(스크립트를 다 읽기 전에 `init`이 오던 위험 제거)
- 시험: 웹뷰 흉내 html + Chrome headless 29항목, 가짜 vscode 모듈로 확장 21항목, Mac 앱 목록·최근 폴더 묶음 확인. 모두 통과
- 남은 일: 실제 VS Code에서 (1) 범위 선택이 파일 끌기와 헷갈리지 않는지 (2) 훑어보기 `Space`(Finder 묶음) (3) 트리에서 Tab으로 목록 복귀 (4) 새 창 두 개를 오갈 때 사이드바 트리가 앞 창을 따라가는지 (5) Windows `Alt+Backspace`·연결 프로그램 창 (6) 폴더 감시가 큰 폴더·네트워크 드라이브에서 무리 없는지 확인 필요

## 2026-12-03 편집기 제목 줄 버튼 컬러 아이콘

- 사용자 보고: md 파일을 열어 둔 채 VSMdir 버튼을 누르면 마크다운 미리보기가 뜸. 다른 파일에서는 정상
- 원인: 코드 충돌이 아니라 아이콘 혼동. 내장 마크다운 확장이 md 파일에서만 `markdown.showPreviewToSide`(`$(open-preview)`, `navigation@1`) 버튼을 띄우는데, 이 아이콘이 VSMdir의 흑백 아이콘(세로로 나뉜 사각형 + 가로줄)과 거의 같음. `vsmdir.toggle`에는 파일 종류별 분기가 없음
- `vsmdir.toggle` 아이콘을 컬러 `media/vsmdir-color.svg`(파란 바탕 두 패널, 노랑·흰색·하늘색 줄) 하나로 바꾸고 `vsmdir-light.svg`·`vsmdir-dark.svg`를 지움. 웹뷰 탭 아이콘(`vsmdir.svg`)은 그대로 둠
- 남은 일: 실제 VS Code에서 md 파일을 연 채 버튼 두 개가 구별되는지 사용자 확인 필요

## 2026-12-03 사이드바 트리에 붙여넣기

- 사용자 요청: 목록에서 `Cmd+C` 한 뒤 VS Code 탐색기에는 붙여넣어지는데 VSMdir 트리에는 안 됨
- `vsmdir.treePaste` 명령과 단축키(`Ctrl+V`·Mac `Cmd+V`, `focusedView == vsmdir.tree`)를 더함. 트리에서 고른 폴더(`trees.selection()`)를 `A.paste`에 넘김. 트리 우클릭 메뉴에 `붙여넣기`(`vsmdir.paste`)도 넣음
- `A.paste`의 대상은 `arg.path`(트리 폴더)가 먼저. 붙여넣은 뒤 트리를 새로 그림(펼침 상태는 기억으로 유지)
- 단축키는 `vsmdir.keys` 묶음이 아니라 `package.json` keybindings 에 둠(트리는 웹뷰가 아니라 VS Code 키 처리를 받음)
- 가짜 vscode 모듈로 트리 선택 폴더에 운영체제 클립보드 파일이 복사되는지 확인함


- 사용자 확인: 목록 → VS Code 탐색기 끌어다 놓기는 `CodeFiles`·`ResourceURLs`를 넣어도 안 됨. VSMdir `Cmd+C` → 탐색기 `Cmd+V`, 트리 클릭 후 방향키, 보기 전환 후 펼침 유지는 잘 됨
- 웹뷰에서 시작한 끌기는 웹뷰 밖(탐색기·사이드바 트리·운영체제)으로 나가지 못한다고 봄. 실험으로 넣은 `CodeFiles`·`ResourceURLs`는 지움
- README·`llms.txt`의 알려진 제한에 목록 밖으로 끌어 내기 불가와 `Mod+C` → VS Code 탐색기 붙여넣기를 적음
- 사이드바 트리의 끌어다 놓기 처리(`TreeDragAndDropController`)는 탐색기·Finder → 트리, 트리 → 트리 용으로 남겨 둠(실제 확인 기록 없음)

## 2026-12-03 사용자 확인 반영: 트리 기억·포커스·스크린샷 자동화·탐색기 연동

- 사용자 확인 결과: 숨김 폴더 표시, 전환 버튼, 시작 시 목록 자동 열림은 괜찮음. 목록 ↔ 사이드바 트리 끌어다 놓기는 안 됨. 트리를 눌러도 방향키가 목록에서 움직임
- 트리 보기 전환 시 초기화되던 문제: `lib/tree.js`가 보기(`fs`·`ws`)마다 펼친 폴더(`opened`), 접은 묶음(`closedGroups`), 마지막으로 고른 폴더(`lastSel`)를 기억해 `getTreeItem`의 펼침 상태와 reveal 에 씀. VS Code는 보기를 바꿀 때 사라진 마디의 펼침 상태를 버리므로 직접 기억해야 함. 기억은 창을 다시 열면 사라짐
- 트리 클릭 포커스: 목록 웹뷰가 `list` 응답마다 `focusPane()`으로 포커스를 가져가 VS Code 포커스도 웹뷰로 넘어갔음. 트리에서 고른 경우 `noFocus`를 `go` → `list` 요청·응답(그리고 처음 열 때 `init`)에 실어 보내 포커스를 주지 않음
- 스크린샷 자동화: `scripts/screenshot.mjs`(`npm run screenshot`). 예시 데이터로 VS Code 모양(활동 막대·사이드바 트리·탭)을 흉내 낸 html 안에 실제 `media/*.js` 웹뷰를 iframe으로 띄워 Chrome headless로 2040×960을 찍고 `media/readme/preview.png`·`docs/assets/preview.png`에 씀. CLAUDE.md에 커밋 전 매번 실행 규칙을 넣음
  - 흉내 응답이 너무 빠르면 `extra.js`를 읽기 전에 `init`이 와서 `initTabs is not defined`가 남. 페이지 `load` 뒤에 답하게 함
- VS Code 탐색기로 끌어다 놓기(사용자 요청): 탐색기는 바깥 끌기 자료 중 `Files`·`CodeFiles`·`ResourceURLs`가 있으면 받아 복사함(VS Code 1.10x 소스 확인). 목록 `dragstart`에 `CodeFiles`(경로 JSON)·`ResourceURLs`(URI JSON)를 더함
  - 웹뷰 호스트(`pre/index.html`)는 웹뷰 안으로 들어오는 끌기만 처리하고 밖으로 나가는 끌기는 다루지 않음. Chromium이 다른 출처 iframe에서 시작한 끌기를 바깥 문서에 넘기지 않으면 효과가 없음. 목록 → 사이드바 트리가 안 된 것도 같은 이유로 보임. 실제 확인 필요
  - 대안: VSMdir `Cmd/Ctrl+C`는 운영체제 클립보드에 파일 URL(Finder와 같은 형식)을 올리고, VS Code 탐색기 붙여넣기는 운영체제 클립보드의 파일을 붙여넣음(`explorer.confirmPasteNative`). 실제 확인 필요
- 남은 일: 실제 VS Code에서 (1) 목록 → VS Code 탐색기 끌어다 놓기 (2) VSMdir 복사 → 탐색기 붙여넣기 (3) 목록 → 사이드바 트리 끌어다 놓기 (4) 트리 클릭 후 방향키 (5) 보기 전환 후 펼침 유지 확인

## 2026-12-03 사이드바 트리 전환 버튼 (파일 시스템 · 작업 영역)

- 사용자 요청: 사이드바에 탭을 두어 전체 파일 시스템 트리와 VS Code 작업 영역 트리를 나눔
- VS Code 기본 트리 보기에는 탭을 그릴 수 없어서, 보기 하나(`vsmdir.tree`)의 제목 줄 버튼 두 개(`vsmdir.treeModeWs`·`vsmdir.treeModeFs`)로 내용을 바꿈. 지금 보기는 보기 제목(`view.title`)에 나옴
- `fs`: `드라이브`·`즐겨찾기` 묶음 마디(`contextValue` `group`, 펼친 채) 아래에 폴더. 작업 영역 폴더는 더 이상 즐겨찾기 쪽에 넣지 않음
- `ws`: 작업 영역 폴더만. 작업 영역이 없으면 `viewsWelcome`으로 폴더 열기·전체 파일 시스템 보기 링크를 보임(`vsmdir.treeMode` 문맥 키)
- 고른 보기는 globalState `treeMode`에 기억함. 처음에는 작업 영역이 있으면 `ws`, 없으면 `fs`. 작업 영역 폴더가 바뀌면 트리를 새로 그림
- 목록 폴더 따라 펼치기는 지금 보기에서만 함. `ws`에서 작업 영역 밖 폴더로 가면 트리 선택이 그대로 남음
- 보기 두 개(`vsmdir.favorites`·`vsmdir.folders`)는 없앰. 우클릭 메뉴 조건은 `view == vsmdir.tree && viewItem != group`
- 가짜 vscode 모듈로 두 보기의 마디 구성, 전환·기억, 묶음을 거치는 reveal 마디 줄, 작업 영역 밖 폴더를 시험함


- 사용자 결정: 즐겨찾기·폴더 트리는 왼쪽 사이드바, 도구 모음·파일 목록은 편집기 탭에 둠. 듀얼 모드는 뺌
- 사이드바는 VS Code 기본 트리로 만듦(`lib/tree.js`). 활동 막대 컨테이너 `vsmdir-bar`에 보기 두 개 `vsmdir.favorites`(작업 폴더·즐겨찾기)·`vsmdir.folders`(드라이브). 아이콘은 파일 아이콘 테마를 VS Code가 그림
- 트리 폴더를 누르면 `vsmdir.treeOpen`이 목록을 그 폴더로 옮김(포커스는 트리에 남김). 목록이 폴더를 옮기면 `trees.reveal`로 트리를 펼쳐 선택함(드라이브 보기 우선, 보기가 보일 때만)
- 트리 마디 id는 `뿌리 경로|경로`. 같은 폴더가 여러 뿌리 아래(홈과 바탕 화면, `/`와 `/Volumes/…`)에 나와도 id가 겹치지 않게 함
- 활동 막대 아이콘으로 사이드바를 열면 목록이 없을 때 목록을 엶(포커스는 사이드바). 사이드바를 닫던 처리는 뺌. `Ctrl+Alt+M`은 사이드바가 안 보이면 함께 엶. `toggleTree`는 사이드바 열기·닫기로 바뀜
- 트리 우클릭 메뉴는 `webview/context`의 `treeItem`에서 `view/item/context`로 옮김(`viewItem`: `folder`·`favorite`·`workspace`)
- 트리 끌어다 놓기: `TreeDragAndDropController`로 `text/uri-list`를 주고받음. 놓으면 같은 드라이브는 이동, 다른 드라이브는 복사(수정 키 구분 없음)
- 뺀 것: `vsmdir.layout`, `toggleLayout`·`compare` 명령, `switchPane` 키, 복사·이동의 "반대쪽 패널" 대상, 웹뷰의 트리·폴더 비교 코드와 CSS, `vsmdir.fonts.tree.*`, 스크린샷 `dual.png`(README·소개 페이지)
- README·소개 페이지(카드 8개 유지: 사이드바 폴더 트리·경로 표시줄과 끌어다 놓기·목록 열 조절로 바꿈)·`llms.txt`·CLAUDE.md 구조 표를 고침
- 시험: 가짜 vscode 모듈로 트리 뿌리·하위 폴더·reveal 마디 줄·트리 클릭·사이드바 열림 시 목록 열기·`toggleTree`를 확인함. 웹뷰는 흉내 html로 패널 하나와 트리 버튼의 `toggleTree` 전송을 확인함
- 남은 일
  - 실제 VS Code에서 확인 필요: 목록 ↔ 사이드바 트리 사이 끌어다 놓기(웹뷰와 기본 트리 사이라 동작 여부 모름), 숨김 폴더 안으로 들어갔을 때 트리 표시, 트리 클릭 시 포커스
  - `preview.png` 스크린샷이 예전 구조(웹뷰 안 트리·비교·듀얼 버튼)를 보여 줌. 사이드바가 보이는 실제 VS Code 화면으로 다시 찍어야 함

## 2026-12-03 실행 버튼을 활동 막대 하나로

- 사용자 결정: 편집기 제목 줄 아이콘과 상태 표시줄 버튼을 빼고 활동 막대 아이콘(과 `Ctrl+Alt+M`)으로만 엶
- `editor/title` 메뉴, `vsmdir.toggle`의 아이콘, `media/vsmdir-color.svg`, 상태 표시줄 코드, `onStartupFinished`를 지움. 활동 막대 보기는 보기가 열릴 때 확장이 켜지므로 시작 시 활성화가 필요 없음
- README·소개 페이지·`llms.txt`의 여는 방법을 활동 막대 기준으로 고침
- 검토 중: 폴더 트리·즐겨찾기를 사이드바로, 도구 모음·파일 목록을 편집기 탭으로 나누고 듀얼 모드를 빼는 구조. 빠지는 기능은 폴더 비교, `Tab` 패널 전환, `vsmdir.layout`, 복사·이동의 "반대쪽 패널" 대상, 두 패널 사이 끌어다 놓기

## 2026-12-03 상태 표시줄 버튼·활동 막대 아이콘

- 사용자 요청: 편집기 제목 줄 버튼은 열린 편집기가 없으면 안 보이므로 항상 보이는 자리에도 둠
- 상태 표시줄 왼쪽에 `$(split-horizontal) VSMdir` 버튼(`vsmdir.toggle`). 상태 표시줄은 SVG를 못 써서 컬러 아이콘이 아닌 codicon임
- 활동 막대 아이콘 다시 추가(예전에 사용자 요청으로 뺐다가 이번에 다시 요청함). 보기 컨테이너 `vsmdir-bar`, 빈 트리 보기 `vsmdir.launcher`. 보기가 보이면 VSMdir 탭을 열고 `workbench.action.closeSidebar`로 사이드바를 닫음. 아이콘은 `media/vsmdir.svg`(활동 막대는 단색으로 칠함)
- 상태 표시줄이 시작부터 보이도록 `activationEvents`에 `onStartupFinished`를 넣음. 예전에는 명령을 처음 쓸 때 활성화됨
- 가짜 vscode 모듈로 활성화 시 상태 표시줄 표시, 트리 보기 등록, 보기가 보일 때 패널 생성 → 사이드바 닫기 순서를 시험함
- README·소개 페이지·`llms.txt`의 여는 방법을 고침
- 남은 일: 실제 VS Code에서 활동 막대 아이콘 클릭 시 사이드바가 잠깐 깜빡이는지, 마지막에 VSMdir 사이드바를 연 채 끄고 다시 켜면 시작하자마자 VSMdir가 열리는지 확인 필요

## 2026-12-03 작업 폴더 이전

- E: 드라이브(USB 스틱 SSD)가 고장 나 파일 내용이 무작위 바이트로 바뀌는 일이 생김(볼륨 상태 `Full Repair Needed`, NTFS 복구 이벤트 다수). 저장소를 `C:\Users\itwill\vscode-ext`에 새로 받아 거기서 작업함
- E: 쪽 복사본은 `lib/icontheme.js`·`LICENSE`·워크플로 파일 내용과 Git 객체 여러 개가 깨져 있어 쓰지 않음

## 2026-12-03 압축 파일 탐색 제거·가상 스크롤·Git 객체 복구

### 압축 파일 안 탐색 제거

- 사용자 결정: 메모리를 많이 쓰고 앱이 추구하는 방향과 달라 zip·tar·tgz·7z·rar 안 탐색 기능 전체를 뺌. `lib/archive.js` 삭제
- 압축 파일에서 `Enter`·더블클릭하면 운영체제 기본 앱으로 엶. 압축(`compress`)·풀기(`extract`, `fsops.extract` = bsdtar)는 그대로 둠
- 가상 경로 처리(열기·옆에 열기·복사·미리보기·하위 폴더·읽기 전용 막기·작업 영역·검색·Git)를 모두 걷어냄. 예전에 저장한 압축 파일 안 탭 경로는 시작할 때 빠짐
- 같은 날 먼저 tar·tgz를 디스크에서 스트림으로 읽게 고쳐 메모리를 줄였으나(300MB tar 322MB → 53MB, tgz 903MB → 88MB), 기능을 빼면서 그 코드도 함께 사라짐
- README·소개 페이지(기능 카드는 `미리보기 · 압축`으로 바꿔 8개 유지)·`llms.txt`·`package.json` 설명·CLAUDE.md 구조 표에서 압축 파일 탐색을 뺌
- 가짜 vscode 모듈로 init(탭 경로 정리)·목록·zip 목록 거부·미리보기·열 저장·zip 열기(openExternal)·복사를 시험함
- 스크린샷 `preview.png`(README·소개 페이지)를 압축 파일이 없는 예시 화면으로 다시 찍음. 예시 폴더 `C:\Projects\vsmdir-demo`, 아이콘 테마 office-material, 1600×753 화면을 배율 1.275로 찍어 2040×960. 웹뷰 스크립트에 확장 응답을 흉내 내는 html을 붙여 Chrome headless로 찍음(html은 저장소에 두지 않음)

### 목록 가상 스크롤

- 화면에 보이는 줄과 위아래 40줄만 DOM으로 만들고 나머지는 빈 줄(`tr.vpad`) 높이로 채움. 그려 둔 범위 안에서 스크롤하면 다시 만들지 않음(더블클릭 유지)
- 줄 높이(`rowH`)는 그린 줄 전체의 평균으로 잼. 한 줄로 재면 `..` 줄과 높이가 달라 오차가 쌓였음
- 커서 이동은 `revealRow`가 위치를 계산해 스크롤함. 폴더 크기 표시는 `tr.row[data-i]`로 찾고, 그려지지 않은 줄이면 건너뜀
- 5만 개 폴더: DOM 노드 650,245 → 1,036, 처음 그리기 9.5초 → 2.5초(남은 시간은 정렬·메시지 전달). End·Home·PageDown·휠·필터·더블클릭을 Chrome headless로 확인함

### Git 저장소

- 로컬 `.git/objects`의 느슨한 객체 7개(파일 내용 blob)가 깨져 있었음(`git fsck`로 확인). GitHub 원본을 따로 받아 같은 해시의 객체로 바꿔 넣음. 깨진 파일은 세션 임시 폴더에 옮겨 둠
- 복구 뒤 `git fsck --full` 오류 없음

## 2026-12-03 목록 열 너비·순서·표시 (긴급 수정)

- 원인: 열 너비가 CSS의 % 고정값이었고 너비 조절·순서 변경 기능이 없었음. 좁은 패널에서 유형 열을 숨기던 컨테이너 규칙도 뺌(이제 사용자가 고름)
- `main.js`의 `COLS`·`cols`: 열마다 px 너비, 순서, 표시 여부. 두 패널이 함께 씀. 끝에 빈 열 `c-fill`이 남는 자리를 채우고, 합이 넓으면 가로 스크롤
- 열 제목 오른쪽 끝(`.rz`) 끌기 = 너비(최소 40px), 제목 끌기 = 순서, 클릭 = 정렬(끌기 직후 200ms 안 클릭은 무시), 열 제목 줄 우클릭 = 열 목록 팝업(`openPopup` 재사용, 이름 열은 끌 수 없음, 기본값 되돌리기)
- 새 열: 만든 날짜(`birthtimeMs`), 확장자, 속성(R·H·S). `fsops.list`가 `ctime`·`ro`를 함께 보냄
- 저장: 웹뷰가 `columns` 메시지 → `globalState('columns')`, init 으로 돌려줌. 모르는 열·중복은 버리고 새 열은 기본값으로 붙임
- Chrome headless로 너비 끌기·순서 끌기·정렬 클릭·우클릭 메뉴·열 켜기·저장 메시지·저장값 복원을 확인함. 실제 VS Code에서 열 제목 우클릭 때 VS Code 메뉴가 안 뜨는지(`preventDefault`)는 아직 확인하지 않음

## 2026-12-03 VS Code 연동·PDF·7z/rar

### VS Code 연동

- `revealActive` 편집 중인 파일 위치로 이동: 도구 모음 `현재 파일` 버튼과 팔레트. VSMdir 창이 앞에 있으면 `activeTextEditor`가 비므로 `onDidChangeActiveTextEditor`로 마지막 파일을 기억하고, 없으면 탭 그룹의 파일 탭을 씀
- 창이 닫혀 있을 때는 `pendingReveal`을 init 의 `paths[0]`·`focus`로 넘겨 그 폴더로 시작함(따로 go를 보내면 저장된 경로의 목록 응답과 순서가 꼬일 수 있음)
- `openInVSMdir`: VS Code 탐색기 우클릭(`explorer/context`) `VSMdir에서 열기`. 팔레트에서는 숨김
- `searchInFolder`: `workbench.action.findInFiles`에 `filesToInclude`로 폴더 절대 경로를 넘김. 우클릭 메뉴(폴더 항목·빈 곳·트리) 두 번째 자리
- `openBeside`: 표시한 파일(없으면 커서 파일)을 옆 칸에 고정 탭으로 엶. 기존 `편집기로 보기`는 커서 파일 하나를 미리보기 탭으로 엶
- Git: `gitDiff`(작업 트리 변경은 인덱스↔파일, 스테이징만 된 것은 HEAD↔인덱스, 새 파일은 그냥 엶), `gitStage`(`repo.add`), `gitDiscard`(모달 확인 뒤 `repo.clean`, 새 파일은 삭제됨). 폴더를 고르면 그 아래 바뀐 파일 전체. 우클릭 메뉴는 웹뷰 컨텍스트 `hasGit`일 때만 보임

### PDF·압축 파일

- PDF 미리보기: `pdfjs-dist` 6.x legacy 빌드를 `scripts/vendor.mjs`가 `media/pdfjs/`로 복사(cmaps·standard_fonts·wasm 포함). 웹뷰가 처음 PDF를 볼 때 `import()`로 불러와 앞 10쪽을 캔버스에 그림
- CSP에 `script-src ${cspSource} 'wasm-unsafe-eval'`, `worker-src blob: ${cspSource}`, `connect-src ${cspSource}`를 더함. 리소스가 다른 출처라 pdf.js가 blob 워커로 감싸서 띄움
- pdf.js 6에는 `PDFDocumentProxy.destroy`가 없음. 로딩 작업(`getDocument()` 반환값)의 `destroy()`를 씀
- 7z·rar: `lib/archive.js`가 `ops.extract`(Windows `System32\tar.exe`, macOS `tar` = bsdtar)로 `%TEMP%\vsmdir\x-<이름>-<mtime>`에 통째로 풀고 그 폴더를 목록으로 씀. 2GB 넘으면 거부, 암호 파일은 오류 안내
- VSIX 크기 2.66MB(pdf.js 포함)

### 시험

- 가짜 vscode·Git API로 `revealActive`(창 닫힘 → init 경로·focus), `openInVSMdir`, `searchInFolder`, `gitDiff` 세 경우, `gitStage`·`gitDiscard`(폴더 안 파일 포함, 취소·확인), 저장소 밖 경로를 시험함
- 한글 이름 7z를 Bandizip으로 만들어 목록·하위 폴더·꺼내기를 확인함. 깨진 rar는 오류 문구 확인. 정상 rar는 만들 도구가 없어 시험하지 못함
- PDF: 확장과 같은 CSP, 다른 포트의 리소스 서버(다른 출처 흉내)에서 실제 `renderPdf` 코드로 한글 PDF 2쪽을 그려 캔버스 그림을 확인함
- 실제 VS Code에서는 아직 확인하지 않음. 특히 VS Code 웹뷰 리소스에서 pdf.js 워커가 뜨는지, 작업 영역 밖 폴더 검색이 되는지는 실제 창에서 봐야 함

## 2026-12-03 명령 팔레트 단축키 안내

- VS Code 단축키로 등록한 것은 `vsmdir.toggle`(`Ctrl+Alt+M`) 하나뿐임. 팔레트의 `VSMdir: 열기/닫기` 옆에 이 키가 이미 표시됨
- 웹뷰 안의 키는 VS Code 단축키가 아니라서 팔레트에 표시할 수 없음. 대신 `vsmdir.help` 이름을 `단축키·메뉴 보기`로 바꿈. 창이 닫혀 있으면 먼저 열고 F12 메뉴(실제 키 표시)를 띄움
- 팔레트에서 겹치는 `VSMdir 열기`(`vsmdir.show`)와 `메뉴`(`vsmdir.menu`)를 숨김. 명령과 키는 그대로임
- `openWorkspace`는 VSMdir 창이 활성일 때만 팔레트에 보이게 함

## 2026-12-03 VS Code 작업 영역으로 열기 (v0.2.0)

- 새 동작 `openWorkspace`(`VS Code 작업 영역으로 열기`). 누르면 빠른 선택 창에서 이 창에서 열기 · 새 창에서 열기 · 지금 작업 영역에 추가 중에서 고름(이미 작업 영역에 있는 폴더는 추가 항목을 숨김)
- 대상은 `folderArg`와 같음: 트리의 폴더 → 커서의 폴더 → 지금 폴더. 압축 파일 안의 폴더는 막음
- 우클릭 메뉴 맨 위(`0_workspace` 그룹)에 넣음: 목록의 폴더 항목, 목록의 빈 곳, 폴더 트리 항목
- 도구 모음의 새로 고침 다음에 `작업 영역` 버튼. 기본 단축키는 두 묶음 모두 비워 둠
- 가짜 vscode 모듈로 항목·빈 곳·트리·도구 모음·파일 위 커서·압축 파일 경우를 시험함. 실제 VS Code에서는 아직 확인하지 않음

## 2026-12-03 첫 배포 (v0.1.1)

### 배포 결과

- Marketplace `leekh.vsmdir` 0.1.1, GitHub Release `v0.1.1`, 소개 페이지 https://vsmdir.hossam.kr 확인함
- 첫 배포는 vsce 3.9.2에 `--oidc` 옵션이 없어 실패함. `@vscode/vsce`를 4.1.1로 올려 해결함
- 0.1.0은 배포되지 않음(실패한 실행이 버전 올림을 커밋하지 않음)

### 배포 준비

- 게시자 `hossam` → `leekh`, 저장소 `leekh4232/vsmdir`(공개), 소개 페이지 `vsmdir.hossam.kr`로 정함
- README(높임말 본문 + 개조식 표), 소개 페이지 `docs/index.html`, `llms.txt`·`robots.txt`·`sitemap.xml`·`CNAME` 작성함. NotePDF(`E:\notepdf`) 구성을 본뜸
- README와 소개 페이지에 바이브 코딩(Claude Code) 안내를 넣음
- 확장 아이콘 `media/icon.png`는 HTML로 그려 Chrome headless로 찍음. 스크린샷 2장(`dual.png`·`preview.png`)은 예시 폴더(`C:\Projects\vsmdir-demo`)로 꾸민 화면을 찍음
- codicon을 `node_modules` 직접 참조에서 `media/codicons/` 복사본 참조로 바꿈(`scripts/vendor.mjs`)
- 배포 워크플로는 NotePDF 것을 가져와 lint·typecheck·build 대신 `node --check`를 넣음

## 2026-12-03 이전 기능 개발 (v0.1.0까지)

### 기본

- 편집기 탭 하나의 웹뷰 패널(`vsmdir`). 편집기 제목 줄 아이콘과 `Ctrl+Alt+M`으로 열고 닫음. 활동 막대 아이콘·강제 전체 화면은 사용자 요청으로 뺌(활동 막대 아이콘은 2026-12-03에 다시 넣음)
- 단일·듀얼 패널. 듀얼로 바꾸면 오른쪽 패널이 왼쪽과 같은 경로를 엶
- 마지막 위치와 탭을 globalState에 기억함

### 탐색

- 경로 표시줄: 폴더별 드롭다운, 클릭하면 경로 입력, 왼쪽에 트리·뒤로·앞으로·상위 버튼
- 폴더 트리: 패널마다 여닫음. 위쪽 즐겨찾기(작업 폴더 기본 등록, 홈·바탕 화면·문서·다운로드·사진)와 아래쪽 드라이브 트리가 따로 스크롤됨. 깊이별 들여쓰기 안내선(`.ind` span, CSP 때문에 인라인 style 못 씀)
- 숨김·시스템 항목은 기본 숨김, 각각 켜고 끔

### 파일 작업

- Mdir 키(복사·이동·삭제·이름·새 폴더·압축·풀기·MCD·QCD·찾기·속성 등)와 마우스
- 두 패널 사이, 탐색기·Finder에서 VSMdir로 끌어다 놓기. VSMdir에서 밖으로는 웹뷰가 지원하지 않아 OS 클립보드로 대신함
- "탐색기에서 열기"는 폴더 자체를 엶(상위 폴더에서 선택된 채로 열리던 문제 고침)

### 설정

- 단축키 묶음 `vsmdir.keyPreset`(`mdir`·`finder`)과 덮어쓰기용 `vsmdir.keys`. Finder 묶음의 Windows용 즐겨찾기 추가는 새 탭 키와 겹쳐 `Ctrl+Alt+T`로 둠
- 격자 표시, 영역별(도구 모음·경로 표시줄·트리·목록·상태 표시줄) 글꼴·크기
- 아이콘은 VS Code 파일 아이콘 테마를 따름

### 추가 기능 9종

- 뒤로·앞으로 기록, 목록 필터, 미리보기 창, 압축 파일 안 탐색(zip·tar·tgz, 읽기 전용), 폴더 비교, 일괄 이름 바꾸기, 패널별 탭, Git 상태 표시, 폴더 크기 계산

## 남은 일

- Git 표시, 미리보기, 탐색기에서 끌어다 놓기, 우클릭 메뉴는 실제 VS Code에서 사용자가 확인한 기록이 없음. 문제 보고가 오면 이 항목부터 의심함
- GitHub Actions의 Node 20 경고: 2026-12-03에 VSMdir·NotePDF 모두 올리고 배포로 확인함
- 알려진 제한: PDF 미리보기는 앞 10쪽까지, Finder 묶음 `Mod+W`는 VSMdir 탭을 닫음
- 시험용 코드(가짜 vscode 모듈 시험, 웹뷰 흉내 html, 스크린샷용 demo html)는 임시 폴더에만 있었고 저장소에 없음. 스크린샷을 다시 찍으려면 새로 만들어야 함
