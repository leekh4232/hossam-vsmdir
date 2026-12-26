<div align="center">

<img src="media/icon.png" width="112" alt="">

# Hossam VSMdir

**Mdir 키보드 조작에 탐색기·Finder 같은 표 목록을 더한, VS Code 안의 파일 관리자**

폴더 트리는 왼쪽 사이드바에, 파일 목록은 편집기 탭에 열고 탭·미리보기·Git 표시까지 씁니다.

[![Marketplace](https://vsmarketplacebadges.dev/version-short/leekh.vsmdir.svg?label=Marketplace&color=0066b8)](https://marketplace.visualstudio.com/items?itemName=leekh.vsmdir)
[![Installs](https://vsmarketplacebadges.dev/installs-short/leekh.vsmdir.svg?color=0066b8)](https://marketplace.visualstudio.com/items?itemName=leekh.vsmdir)
[![Release](https://img.shields.io/github/v/release/leekh4232/hossam-vsmdir?label=release&color=3f54b5)](https://github.com/leekh4232/hossam-vsmdir/releases)
![VS Code ^1.90](https://img.shields.io/badge/VS%20Code-%5E1.90-007ACC)
![Vibe coded](https://img.shields.io/badge/vibe%20coded-Claude%20Code-d97757)
[![Homepage](https://img.shields.io/badge/%EC%86%8C%EA%B0%9C%20%ED%8E%98%EC%9D%B4%EC%A7%80-hossam.kr-24292f)](https://hossam.kr/apps/hossam-vsmdir/)
[![License MIT](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)

🌐 **소개 페이지 · [hossam.kr/apps/hossam-vsmdir/](https://hossam.kr/apps/hossam-vsmdir/)**

📖 **그림으로 따라 하는 사용법 · [hossam.kr/apps/hossam-vsmdir/manual.html](https://hossam.kr/apps/hossam-vsmdir/manual.html)**

</div>

<br>

> **바이브 코딩으로 만든 확장입니다.** 코드는 사람이 한 줄씩 쓰지 않았습니다. 이광호 강사가 원하는 동작을 말로 설명하고 Claude Code(Anthropic의 AI 코딩 에이전트)가 구현·시험했습니다. 쓰다가 이상한 점이 보이면 [불편한 점 보내기](#불편한-점-보내기)나 [이슈](https://github.com/leekh4232/hossam-vsmdir/issues)로 알려 주세요.

## 한눈에 보기

| | |
|:--|:--|
| 📂 **VS Code 작업 영역으로** | 고른 폴더를 이 창·새 창에서 VS Code 작업 영역으로 열거나 지금 작업 영역에 추가. 우클릭 메뉴 맨 위와 도구 모음 버튼 |
| 🎯 **편집기와 오가기** | 편집 중인 파일 위치로 바로 이동. VS Code 탐색기 우클릭 `Hossam VSMdir에서 열기`. 파일을 편집기 옆 칸에 열기 |
| 🔍 **폴더 안에서 검색** | 고른 폴더로 범위를 좁혀 VS Code `파일에서 찾기`를 엶. 작업 영역 밖 폴더도 됨 |
| ⌨️ **Mdir 키 그대로** | Alt+C 복사, Alt+M 이동, Alt+K 새 폴더, F10 MCD, F11 QCD. 설정 하나로 Mac Finder 단축키로 바꿈 |
| 🌳 **사이드바 폴더 트리** | 활동 막대의 Hossam VSMdir 아이콘으로 여는 사이드바 트리. VS Code 탐색기처럼 **워크스페이스** · **즐겨찾기** · **파일 시스템** 세 영역이 위아래로 놓이고 제목 줄을 눌러 접고 폄. 폴더 아래에 파일도 함께 보임. 폴더를 누르면 편집기 탭의 목록이 그 폴더로 가고, 파일을 누르면 열림. 파일을 우클릭하면 열기·잘라내기·복사·압축·이름 바꾸기·삭제 메뉴. 트리에서 `Mod+V`로 고른 폴더에 붙여넣기 |
| 🖱️ **끌어다 놓기 · 범위 선택** | 목록 안 폴더로, 탐색기·Finder에서 Hossam VSMdir로 끌어다 놓기. 줄이 없는 빈 곳(목록 아래 여백)에서 끌면 사각형으로 여러 항목 표시. 줄 위에서 끌면 파일 끌기. 표시한 항목은 배경색으로 구별 |
| ↩️ **실행 취소** | 방금 한 이동·이름 바꾸기·새 폴더·복사·압축을 `Mod+Z`(Windows Mdir 묶음은 `Alt+Backspace`)로 되돌림 |
| ✏️ **목록 안에서 이름 바꾸기** | Finder·탐색기처럼 이름 칸이 그 자리에서 입력칸으로 바뀌고 확장자 앞까지 선택됨 |
| 👁️ **훑어보기 (Quick Look)** | 목록 위에 큰 미리보기. 방향키로 넘기고 `Esc`로 닫음 |
| 🔄 **자동 새로 고침** | 다른 프로그램이 파일을 바꾸면 목록과 사이드바 트리가 바로 바뀜 |
| 🪟 **새 창 (옆 칸)** | 편집기 옆 칸에 Hossam VSMdir를 하나 더 열어 두 폴더를 나란히 봄 |
| 🧩 **그룹으로 묶기** | 종류별·수정한 날짜별(오늘·어제·지난 7일…) 묶음 머리줄로 나눠 봄 |
| 🎛️ **Mdir 화면** | 아래쪽 F1~F12 기능키 막대, 확장자별 색, 드라이브 남은 공간 표시 |
| 🧭 **경로 표시줄** | 폴더 이름마다 드롭다운으로 하위 폴더 이동. 클릭하면 경로를 직접 입력하고, 입력하는 동안 하위 폴더를 제안하며 `Tab`으로 채움 |
| 🗂️ **탭 · 이동 기록** | 목록 위에 여러 탭. 탭별로 뒤로·앞으로 기록, 마우스 뒤로·앞으로 버튼 지원 |
| 🔎 **목록 필터** | 글자 일부 또는 `*.js;*.py` 같은 패턴으로 지금 목록만 걸러 봄 |
| 👀 **미리보기 창** | 이미지·동영상·소리는 재생, PDF는 앞 10쪽, 글 파일은 앞 64KB, 폴더는 항목 개수 |
| ✏️ **일괄 이름 바꾸기** | `사진_[C3][E]` 같은 패턴이나 정규식. 실행 전 미리보기, 이름 겹침 차단 |
| 🌿 **Git 표시 · 작업** | VS Code 탐색기와 같은 색과 `M` · `U` 글자. 바뀐 파일이 든 폴더에는 `●`. 우클릭으로 변경 내용 보기·스테이징·변경 되돌리기 |
| 📏 **폴더 크기** | 하위 폴더 크기를 계산해 크기 열에 채우고 크기 순 정렬에 반영 |
| 🎨 **VS Code 모양 그대로** | 색 테마와 파일 아이콘 테마를 따름. 영역별 글꼴·크기, 격자 표시 설정 |
| 📐 **목록 열 조절** | 열 경계를 끌어 너비, 열 제목을 끌어 순서를 바꿈. 열 제목 줄 우클릭으로 만든 날짜·확장자·속성 열 표시. 설정은 기억됨 |
| 💾 **위치 기억** | 껐다 켜도 마지막 폴더와 열어 둔 탭이 그대로. 정렬은 폴더마다 기억. 사이드바 즐겨찾기 영역 아래에 최근 폴더 10개 |
| 🔗 **다른 앱 · VS Code 탐색기** | 우클릭 `다른 앱으로 열기`(Mac 앱 목록, Windows 연결 프로그램), `VS Code 탐색기에서 보기`. `.gitignore` 항목은 흐리게 |
| 💬 **불편한 점 보내기** | 확장 안의 입력창에서 쓴 글을 이 저장소의 공개 GitHub 이슈로 등록 |

## 설치

Marketplace에서 **Hossam VSMdir**를 검색하거나, 빠른 열기(`Ctrl/Cmd+P`)에서:

```
ext install leekh.vsmdir
```

## 사용 방법

처음이라면 [그림으로 따라 하는 사용법](https://hossam.kr/apps/hossam-vsmdir/manual.html)을 보세요. 예제 파일로 하는 실습 10개와 기능별 화면이 있습니다. 확장 안에서는 `F12` 메뉴, 목록 빈 곳의 우클릭 메뉴, 명령 팔레트의 **도움말 (사용법)** 으로 엽니다.

1. 왼쪽 활동 막대의 **Hossam VSMdir 아이콘**을 누르거나 `Ctrl+Alt+M`을 누릅니다. 사이드바에 세 영역으로 나뉜 폴더 트리가, 편집기 탭에 파일 목록이 열립니다. `Ctrl+Alt+M`을 다시 누르면 목록이 닫힙니다.
2. 방향키로 움직이고 `Enter`로 폴더에 들어갑니다. `Backspace`는 상위 폴더입니다.
3. `Space`나 `Insert`로 여러 항목을 표시한 뒤 복사(`Alt+C`)·이동(`Alt+M`)·삭제(`Delete`)하면 표시한 항목 전체에 적용됩니다.
4. 사이드바는 **워크스페이스** · **즐겨찾기** · **파일 시스템** 세 영역으로 나뉩니다. 영역 제목 줄을 누르면 접히고 펴지며, 경계를 끌어 높이를 바꿉니다. 트리에서 폴더를 누르면 목록이 그 폴더로 갑니다. 트리에는 파일도 함께 보이며, 파일을 누르면 목록에서 `Enter`를 누른 것처럼 열립니다. 파일을 우클릭하면 편집기로 보기 · 옆에 열기 · 기본 앱으로 열기 · Hossam VSMdir에서 열기 · 잘라내기 · 복사 · 다른 폴더로 복사·이동 · 압축(압축 파일은 풀기) · 이름 바꾸기 · 삭제 · 속성 메뉴가 나옵니다. 목록에서 폴더를 옮기면 펼쳐 둔 영역 가운데 한 곳(워크스페이스 → 파일 시스템 → 즐겨찾기 순서)이 그 폴더를 펼쳐 보여 줍니다. 복사·이동할 때는 대상 폴더를 사이드바 트리에서 고른 폴더·QCD·폴더 찾아보기·경로 입력으로 고릅니다. `Tab`으로 목록과 사이드바 트리를 오갑니다.
5. 모든 기능은 우클릭 메뉴와 `F12` 메뉴에도 있습니다. 명령 팔레트에서는 `Hossam VSMdir:`로 찾습니다. 지금 쓰는 단축키는 `F12` 또는 명령 팔레트의 `Hossam VSMdir: 단축키·메뉴 보기`에서 확인합니다.
6. 폴더를 VS Code에서 작업하려면 그 폴더(또는 폴더 안의 빈 곳)를 우클릭해 맨 위의 **VS Code 작업 영역으로 열기**를 누르거나 도구 모음의 **작업 영역** 버튼을 누릅니다. 커서가 폴더에 없으면 지금 보고 있는 폴더를 엽니다. 이 창에서 열기 · 새 창에서 열기 · 지금 작업 영역에 추가 중에서 고릅니다.
7. 편집 중인 파일이 있는 폴더로 가려면 도구 모음의 **현재 파일** 버튼이나 명령 팔레트의 `Hossam VSMdir: 편집 중인 파일 위치로 이동`을 씁니다. 반대로 VS Code 탐색기에서 폴더·파일을 우클릭해 **Hossam VSMdir에서 열기**를 누르면 Hossam VSMdir가 그 위치를 엽니다.

![오른쪽 미리보기 창에 README.md를 띄운 화면](media/readme/preview.png)

### 단축키 묶음

`vsmdir.keyPreset`으로 **Mdir**(기본)과 **Finder** 중 하나를 고릅니다. 표의 `Mod`는 Windows에서 Ctrl, Mac에서 Cmd입니다. 키가 비어 있는 동작은 도구 모음·우클릭 메뉴·`F12` 메뉴로 씁니다.

<details>
<summary><b>전체 단축키 표</b></summary>

| 동작 | Mdir | Finder |
|:--|:--|:--|
| 열기 · 폴더 들어가기 | `Enter` | `Mod+Down` · `Mod+O` |
| 상위 폴더 | `Backspace` | `Mod+Up` |
| 표시(선택) · 표시 해제 | `Space` · `Insert` / `Escape` | `Mod+A`(모두) / `Escape` · `Mod+Alt+A` |
| 편집기로 보기 · 훑어보기 | `Alt+V` · `Alt+Q` | 메뉴 · `Space` · `Mod+Y` |
| 실행 취소 | Mac `Mod+Z` · Windows `Alt+Backspace` | `Mod+Z` |
| 목록 ↔ 사이드바 트리 | `Tab` | `Tab` |
| 새 창 (옆 칸) | 메뉴 | `Mod+N` |
| 다른 앱으로 열기 · VS Code 탐색기에서 보기 · 그룹으로 묶기 | 메뉴 | 메뉴 |
| 복사 · 이동 | `Alt+C` · `Alt+M` | 메뉴 |
| 삭제(휴지통) | `Delete` · `Alt+D` | `Mod+Backspace` · `Delete` |
| 이름 바꾸기 | `Alt+R` | `Enter` |
| 새 폴더 | `Alt+K` | `Mod+Shift+N` |
| 클립보드 복사 · 잘라내기 · 붙여넣기 | `Mod+C` · 메뉴 · `Mod+V` | `Mod+C` · `Mod+X` · `Mod+V` |
| 압축 · 압축 후 원본 삭제 · 풀기 | `Ctrl+A` · `Ctrl+M` · `Ctrl+X` | 메뉴 |
| 속성 · 경로 복사 | `Alt+Enter` · 메뉴 | `Mod+I` · `Mod+Alt+C` |
| 찾기(하위 폴더까지) | `Ctrl+I` | `Mod+Shift+F` |
| MCD · QCD | `F10` · `F11` | 메뉴 |
| 경로 직접 입력 | `Ctrl+L` | `Mod+Shift+G` · `Mod+L` |
| 숨김 파일 보기 | `Ctrl+H` | `Mod+Shift+.` |
| 즐겨찾기에 추가 | `Ctrl+D` | Mac `Ctrl+Cmd+T` · Windows `Ctrl+Alt+T` |
| 뒤로 · 앞으로 | `Alt+Left` · `Alt+Right` | `Mod+[` · `Mod+]` |
| 새 탭 · 탭 닫기 | `Alt+T` · `Alt+W` | `Mod+T` · `Mod+W` |
| 다음 탭 · 이전 탭 | `Ctrl+PageDown` · `Ctrl+PageUp` | `Ctrl+Tab` · `Ctrl+Shift+Tab` |
| 목록 필터 | `Ctrl+F` | `Mod+F` |
| 미리보기 창 | `Ctrl+Q` | `Mod+Alt+P` |
| 일괄 이름 바꾸기 · 폴더 크기 | `Ctrl+R` · `Alt+S` | 메뉴 |
| 터미널 · 명령줄 | `Ctrl+T` · `/` | 메뉴 |
| VS Code 작업 영역으로 열기 · 편집 중인 파일 위치 | 메뉴 | 메뉴 |
| 이 폴더에서 검색 · 옆에 열기 | 메뉴 | 메뉴 |
| Git 변경 내용 보기 · 스테이징 · 변경 되돌리기 | 메뉴 | 메뉴 |
| 도움말 (사용법) · 불편한 점 보내기 | 메뉴 | 메뉴 |
| 폴더 트리 보이기 | 메뉴 | `Mod+Ctrl+S` |
| 탐색기·Finder에서 열기 | 메뉴 | `Mod+Alt+R` |
| 새로 고침 · 메뉴 | 메뉴 · `F12` | `F5` · `F12` |
| 사용자 명령 | `F2`~`F9` (`vsmdir.functionKeys`) | 메뉴 |

Finder 묶음의 `Mod+W`는 Hossam VSMdir 화면에 포커스가 있으면 VS Code 편집기 탭이 아니라 Hossam VSMdir 탭을 닫습니다.

</details>

키 하나만 바꾸려면 `settings.json`에 그 동작만 적습니다. 묶음의 나머지 키는 그대로 남습니다.

```jsonc
"vsmdir.keys": {
  "closeTab": "Ctrl+Shift+W",   // 여러 키는 쉼표로
  "terminal": " "               // 공백 한 칸이면 끔
}
```

### Git 작업

Git 표시가 붙은 항목을 우클릭하면 **Git 변경 내용 보기**(파일을 옆 칸에 비교 화면으로 엶) · **Git 스테이징** · **Git 변경 되돌리기**가 나옵니다. 폴더를 고르면 그 안의 바뀐 파일 전체에 적용합니다. 되돌리기는 확인을 거치며, 아직 Git에 없는 새 파일은 삭제됩니다.

### 일괄 이름 바꾸기

표시한 항목에 적용합니다. 실행 전에 바뀔 이름을 모두 보여 주고, 이미 있는 이름과 겹치면 멈춥니다.

| 패턴 | 뜻 | 예 (`IMG_0412.jpg`, 두 번째 항목) |
|:--|:--|:--|
| `[N]` | 원래 이름(확장자 빼고) | `여행_[N][E]` → `여행_IMG_0412.jpg` |
| `[E]` | 원래 확장자(점 포함) | |
| `[C]` · `[C3]` | 순번 · 세 자리 순번 | `사진_[C3][E]` → `사진_002.jpg` |

정규식 방식은 찾을 식과 바꿀 말을 차례로 입력합니다. `$1` 같은 묶음 참조를 쓸 수 있습니다.

### 불편한 점 보내기

명령 팔레트의 `Hossam VSMdir: 불편한 점 보내기`, `F12` 메뉴, 목록 빈 곳의 우클릭 메뉴에서 엽니다. 제목과 내용을 적고 **전송**을 누르면 [이 저장소의 이슈](https://github.com/leekh4232/hossam-vsmdir/issues)로 등록됩니다.

- 누구나 볼 수 있는 공개 이슈. 제목과 내용, 보낸 GitHub 계정이 공개되므로 비밀번호나 개인 정보는 쓰지 않기
- 처음 보낼 때 GitHub 로그인 필요. 브라우저에서 열린 페이지에 화면의 코드를 입력하고 허용
- 함께 보내는 정보는 앱 이름과 버전, 운영체제 이름과 버전뿐
- 로그인 정보는 VS Code의 비밀 저장소(SecretStorage)에 보관. 앱에 준 허용은 [GitHub 설정](https://github.com/settings/apps/authorizations)에서 해제

## 설정

설정 화면에서 `vsmdir`로 찾습니다.

<details>
<summary><b>화면 · 동작</b></summary>

| 설정 | 기본값 | 설명 |
|:--|:--|:--|
| `vsmdir.keyPreset` | `mdir` | `mdir` · `finder` 단축키 묶음 |
| `vsmdir.keys` | `{}` | 동작별로 덮어쓸 키. 비워 둔 동작은 묶음 값을 씀. 공백 한 칸이면 끔 |
| `vsmdir.functionKeys` | `{}` | `F2`~`F9`에 연결할 명령. `%F` 현재 파일 경로, `%N` 파일 이름, `%D` 현재 폴더, `%S` 표시한 파일들. 이름은 터미널에 맞는 따옴표로 감싸 넣음. 그 폴더의 터미널에서 실행 |
| `vsmdir.confirmDelete` | `true` | 삭제 전 확인. 삭제한 항목은 휴지통으로 감 |
| `vsmdir.openInVSCode` | 글·코드·이미지 확장자 37종 | `Enter`로 열 때 VS Code 편집기에서 여는 확장자. 나머지는 운영체제 기본 앱 |
| `vsmdir.showHidden` | `false` | 숨김 항목 표시. Windows 밖에서는 `.`으로 시작하는 이름 |
| `vsmdir.showSystem` | `false` | 시스템 항목 표시(Windows 전용) |
| `vsmdir.showGrid` | `false` | 파일 목록에 칸 구분선 표시 |
| `vsmdir.showFunctionKeyBar` | `true` | 목록 아래 F1~F12 기능키 막대 표시 |
| `vsmdir.typeColors` | `true` | 실행 파일·압축 파일·이미지·영상·문서를 확장자별 색으로 표시 |

</details>

<details>
<summary><b>글꼴</b></summary>

영역마다 글꼴과 크기를 따로 정합니다. 영역은 `toolbar`(도구 모음) · `pathbar`(경로 표시줄과 드롭다운) · `list`(파일 목록) · `status`(상태 표시줄)입니다.

| 설정 | 기본값 | 설명 |
|:--|:--|:--|
| `vsmdir.fonts.<영역>.family` | 비움 | 글꼴 이름. 비우면 VS Code 화면 글꼴. 예: `'D2Coding', 'Malgun Gothic'` |
| `vsmdir.fonts.<영역>.size` | `0` | 글꼴 크기(px). `0`이면 VS Code 기본 크기 |

</details>

## 알려진 제한

- 파일 목록에서 밖으로 끌어다 놓기(VS Code 탐색기, Hossam VSMdir 사이드바 트리, 운영체제 탐색기·Finder)는 VS Code 웹뷰가 지원하지 않습니다. 목록에서 클립보드 복사(`Mod+C`)한 뒤 Hossam VSMdir 사이드바 트리, VS Code 탐색기, 탐색기·Finder에서 붙여 넣으세요. 이 클립보드는 파일 단위로 주고받습니다.
- 탐색기·Finder에서 끌어다 놓은 항목은 원본을 옮기지 않고 복사합니다.
- PDF 미리보기는 앞 10쪽까지만 그립니다.
- 실행 취소는 Hossam VSMdir 창을 닫았다 열어도 남지만 VS Code를 다시 시작하면 사라집니다. 삭제와 덮어쓰기·합치기는 되돌리지 않습니다(삭제한 항목은 휴지통에서 되살립니다).
- 네트워크 드라이브처럼 휴지통이 없는 곳에서 삭제하면 영구 삭제할지 따로 묻습니다. 영구 삭제한 항목은 되살릴 수 없습니다.
- Windows에서 `\\서버\공유` 경로는 VS Code 설정 `security.allowedUNCHosts`에 서버 이름을 넣고 VS Code를 모두 닫았다가 다시 켜야 열립니다. 막힌 서버를 열면 이 설정을 여는 알림이 나옵니다. 서버 이름은 하나씩 정확히 적습니다(`*.example.com` 같은 와일드카드는 VS Code가 지원하지 않습니다).
- 압축을 풀 때 같은 이름이 있으면 덮어쓸지 묻습니다. 압축 파일이 깨져 다 풀지 못하면 있던 파일은 그대로 두고, 풀린 것만 `… - 일부만 풀림` 폴더에 남깁니다. 암호가 걸린 압축 파일은 풀지 못합니다.
- `/` 명령행과 기능키의 명령은 그 폴더의 터미널에서 실행합니다. 그 터미널에서 프로그램이 돌고 있으면 새 터미널을 엽니다.
- Windows에서 기본 터미널이 Git Bash이면, 빈칸 없이 `&` `|` `<` `>` `^`가 든 이름은 `/` 명령행과 기능키에서 배치 파일(`.bat`·`.cmd`)에 넘기지 않고 멈춥니다. 이름의 일부가 명령으로 실행되기 때문입니다.
- 자동 새로 고침은 지금 보고 있는 폴더 하나만 감시합니다. 네트워크 드라이브에서는 늦거나 안 될 수 있습니다. 창을 연 뒤 꽂은 드라이브는 새로 고침하면 드라이브 목록에 나옵니다.
- 사이드바 폴더 트리는 VS Code 기본 트리라서 `vsmdir.fonts.*` 글꼴 설정이 적용되지 않습니다.

## 개발자 · 라이선스

**이광호** (leekh4232@gmail.com) · [MIT](LICENSE)

Claude Code로 바이브 코딩해 만들었습니다.
