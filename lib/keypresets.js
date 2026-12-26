// 단축키 프리셋. 설정 vsmdir.keyPreset 으로 고르고, vsmdir.keys 에 적은 항목만 그 위에 덮어쓴다.
// Mod 는 Windows에서 Ctrl, Mac에서 Cmd 다
const MDIR = {
  open: 'Enter', parent: 'Backspace', mark: 'Space, Insert', clearMarks: 'Escape', selectAll: '',
  view: 'Alt+V', copy: 'Alt+C', move: 'Alt+M', delete: 'Delete, Alt+D, Cmd+Backspace', rename: 'Alt+R',
  mkdir: 'Alt+K', newFile: '', attrib: 'Ctrl+Z', clipCopy: 'Mod+C', clipCut: '', paste: 'Mod+V',
  compress: 'Ctrl+A', compressMove: 'Ctrl+M', extract: 'Ctrl+X',
  mcd: 'F10', qcd: 'F11', find: 'Ctrl+I', cmdline: '/', terminal: 'Ctrl+T', menu: 'F12',
  props: 'Alt+Enter', copyPath: '', reveal: '', openTerminalHere: '', openWorkspace: '', revealActive: '', searchInFolder: '', openBeside: '', gitDiff: '', gitStage: '', gitDiscard: '', refresh: '',
  fkey2: 'F2', fkey3: 'F3', fkey4: 'F4', fkey5: 'F5', fkey6: 'F6', fkey7: 'F7', fkey8: 'F8', fkey9: 'F9',
  editPath: 'Ctrl+L', toggleTree: '', toggleHidden: 'Ctrl+H', toggleSystem: '', addFavorite: 'Ctrl+D', toggleGrid: '',
  back: 'Alt+Left', forward: 'Alt+Right', newTab: 'Alt+T', openInNewTab: '', closeTab: 'Alt+W', nextTab: 'Ctrl+PageDown', prevTab: 'Ctrl+PageUp', filter: 'Ctrl+F', togglePreview: 'Ctrl+Q', batchRename: 'Ctrl+R', folderSizes: 'Alt+S',
  // 실행 취소: Windows에서 Ctrl+Z 는 Mdir의 속성 바꾸기라 Windows 기본 실행 취소 키인 Alt+Backspace 를 쓴다
  undo: process.platform === 'darwin' ? 'Mod+Z' : 'Alt+Backspace', quickLook: 'Alt+Q', openWith: '', revealInExplorer: '',
  newWindow: '', groupBy: '', focusTree: 'Tab', manual: '', feedback: '',
};

// Mac Finder 단축키를 따른다. Finder에 없는 기능은 Mdir 키를 남겨 두지 않고 비운다(메뉴·도구 모음으로 쓴다)
const FINDER = {
  ...Object.fromEntries(Object.keys(MDIR).map(k => [k, ''])),
  open: 'Mod+Down, Mod+O',            // 열기 (Finder에서 Return 은 이름 바꾸기)
  parent: 'Mod+Up',                    // 상위 폴더
  rename: 'Enter',                     // 이름 바꾸기
  view: '',                            // 훑어보기는 quickLook (아래)
  selectAll: 'Mod+A',                  // 모두 선택
  clearMarks: 'Escape, Mod+Alt+A',     // 선택 해제
  delete: 'Mod+Backspace, Delete',     // 휴지통으로 이동
  mkdir: 'Mod+Shift+N',                // 새 폴더
  clipCopy: 'Mod+C', clipCut: 'Mod+X', paste: 'Mod+V',
  props: 'Mod+I',                      // 정보 가져오기
  copyPath: 'Mod+Alt+C',               // 경로 이름 복사
  find: 'Mod+Shift+F',                 // 하위 폴더까지 찾기 (Mod+F 는 목록 필터)
  editPath: 'Mod+Shift+G, Mod+L',      // 폴더로 이동
  toggleHidden: 'Mod+Shift+.',         // 숨김 파일 보기
  toggleTree: 'Mod+Ctrl+S',            // 사이드바 보기·숨기기
  // 사이드바에 추가 (Mac: Ctrl+Cmd+T. Windows에서는 Mod+Ctrl 이 Ctrl 하나가 되어 새 탭 Ctrl+T 와 겹치므로 Ctrl+Alt+T)
  addFavorite: process.platform === 'darwin' ? 'Mod+Ctrl+T' : 'Ctrl+Alt+T',
  reveal: 'Mod+Alt+R',
  menu: 'F12',
  refresh: 'F5',
  back: 'Mod+[', forward: 'Mod+]', newTab: 'Mod+T', closeTab: 'Mod+W', nextTab: 'Ctrl+Tab', prevTab: 'Ctrl+Shift+Tab', filter: 'Mod+F', togglePreview: 'Mod+Alt+P',
  undo: 'Mod+Z', quickLook: 'Space, Mod+Y', newWindow: 'Mod+N', focusTree: 'Tab',
};

const PRESETS = { mdir: MDIR, finder: FINDER };

// 실제로 쓸 키: 프리셋 + 사용자가 vsmdir.keys 에 직접 적은 값
function effectiveKeys(cfg) {
  const base = PRESETS[cfg.get('keyPreset')] || MDIR;
  const i = cfg.inspect('keys') || {};
  const user = { ...(i.globalValue || {}), ...(i.workspaceValue || {}), ...(i.workspaceFolderValue || {}) };
  return { ...base, ...user };
}

module.exports = { MDIR, FINDER, PRESETS, effectiveKeys };
