/**
 * @fileoverview The native application menu. Commands that act on the drawing are forwarded to
 * the focused page as {@link MenuCommand}s; file and window commands run here.
 */

import { app, BrowserWindow, dialog, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import type { MenuCommand } from '../shared/ipc';
import { openFolderFromMenu, openFolderInWindow } from './ipc';
import { clearRecent, clearRecentFolders, onRecentChange, recentFiles, recentFolders } from './recent';
import { APP_NAME, createWindow, docFor, iconPath, openDocPath, sendMenu, showOpenDialog } from './windows';

export const ORIGINAL_REPO = 'https://github.com/lsj4232/KR_PATENT_SKILL';
export const REPO = 'https://github.com/Lamed-D/patent_drawing_tool';

const focused = () => BrowserWindow.getFocusedWindow();
const cmd = (label: string, command: MenuCommand, accelerator?: string): MenuItemConstructorOptions => ({
  label,
  accelerator,
  click: () => sendMenu(focused(), command)
});

function showAbout() {
  const win = focused();
  const opts: Electron.MessageBoxOptions = {
    type: 'info',
    title: `${APP_NAME} 정보`,
    message: `${APP_NAME} ${app.getVersion()}`,
    detail:
      '특허 도면용 블록도·흐름도 에디터 (.pbd)\n\n' +
      'MIT License\n' +
      'Copyright (c) 2026 patent_drawing_tool contributors\n\n' +
      '원본: KR_PATENT_SKILL — patent-block-diagram-app (MIT)\n' +
      'Copyright (c) 2026 KR_PATENT_SKILL contributors\n' +
      `${ORIGINAL_REPO}\n\n` +
      `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}`,
    buttons: ['확인', '원본 프로젝트 열기'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    icon: iconPath()
  };
  void (win ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts)).then(({ response }) => {
    if (response === 1) void shell.openExternal(ORIGINAL_REPO);
  });
}

export function buildMenu(): void {
  const isMac = process.platform === 'darwin';
  const short = (p: string) => (p.length > 90 ? `…${p.slice(-88)}` : p);
  const recent = recentFiles();
  const recentItems: MenuItemConstructorOptions[] = [
    ...(recent.length
      ? recent.map((p) => ({ label: short(p), click: () => void openDocPath(p) }))
      : [{ label: '(최근 파일 없음)', enabled: false }]),
    { type: 'separator' },
    { label: '목록 지우기', enabled: recent.length > 0, click: clearRecent }
  ];
  const folders = recentFolders();
  const folderItems: MenuItemConstructorOptions[] = [
    ...(folders.length
      ? folders.map((p) => ({
          label: short(p),
          click: () => {
            const win = focused() ?? createWindow().win;
            void openFolderInWindow(win, p);
          }
        }))
      : [{ label: '(최근 폴더 없음)', enabled: false }]),
    { type: 'separator' },
    { label: '목록 지우기', enabled: folders.length > 0, click: clearRecentFolders }
  ];

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: '파일(&F)',
      submenu: [
        { label: '새 창', accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
        { label: '열기…', accelerator: 'CmdOrCtrl+O', click: () => void showOpenDialog(focused()) },
        { label: '폴더 열기…', accelerator: 'CmdOrCtrl+Shift+O', click: () => void openFolderFromMenu(focused()) },
        { label: '최근 파일 열기', submenu: recentItems },
        { label: '최근 폴더 열기', submenu: folderItems },
        { type: 'separator' },
        cmd('저장', 'save', 'CmdOrCtrl+S'),
        cmd('다른 이름으로 저장…', 'save-as', 'CmdOrCtrl+Shift+S'),
        {
          label: '파일 위치 열기',
          click: () => {
            const p = docFor(focused())?.path;
            if (p) shell.showItemInFolder(p);
          }
        },
        { type: 'separator' },
        {
          label: '내보내기',
          submenu: [
            cmd('PNG — 출원용 (3×)', 'export-png-3', 'CmdOrCtrl+E'),
            cmd('PNG — 검토용 (2×)', 'export-png-2'),
            cmd('SVG (벡터)', 'export-svg', 'CmdOrCtrl+Shift+E')
          ]
        },
        { type: 'separator' },
        isMac ? { role: 'close', label: '창 닫기' } : { role: 'quit', label: '끝내기' }
      ]
    },
    {
      label: '편집(&E)',
      submenu: [
        cmd('실행 취소', 'undo', 'CmdOrCtrl+Z'),
        cmd('다시 실행', 'redo', isMac ? 'Cmd+Shift+Z' : 'Ctrl+Y'),
        { type: 'separator' },
        cmd('잘라내기', 'cut', 'CmdOrCtrl+X'),
        cmd('복사', 'copy', 'CmdOrCtrl+C'),
        cmd('붙여넣기', 'paste', 'CmdOrCtrl+V'),
        cmd('캡처 이미지 붙여넣기', 'paste-image', 'CmdOrCtrl+Shift+V'),
        cmd('삭제', 'delete'),
        { type: 'separator' },
        cmd('모두 선택', 'select-all', 'CmdOrCtrl+A'),
        { type: 'separator' },
        cmd('이미지 넣기…', 'insert-image', 'CmdOrCtrl+Shift+I')
      ]
    },
    {
      label: '정렬(&A)',
      submenu: [
        cmd('왼쪽 맞춤', 'align-left'),
        cmd('가운데 맞춤 (세로축)', 'align-center'),
        cmd('오른쪽 맞춤', 'align-right'),
        { type: 'separator' },
        cmd('위쪽 맞춤', 'align-top'),
        cmd('중간 맞춤 (가로축)', 'align-middle'),
        cmd('아래쪽 맞춤', 'align-bottom'),
        { type: 'separator' },
        cmd('가로 등간격 분배', 'distribute-h'),
        cmd('세로 등간격 분배', 'distribute-v'),
        { type: 'separator' },
        cmd('90° 회전', 'rotate', 'CmdOrCtrl+R'),
        { type: 'separator' },
        cmd('맨 앞으로', 'bring-front', 'CmdOrCtrl+]'),
        cmd('맨 뒤로', 'send-back', 'CmdOrCtrl+[')
      ]
    },
    {
      label: '보기(&V)',
      submenu: [
        cmd('사이드바', 'toggle-sidebar', 'CmdOrCtrl+Shift+L'),
        { type: 'separator' },
        cmd('확대', 'zoom-in', 'CmdOrCtrl+='),
        cmd('축소', 'zoom-out', 'CmdOrCtrl+-'),
        cmd('100%', 'zoom-reset', 'CmdOrCtrl+0'),
        cmd('도면 전체 보기', 'zoom-fit', 'CmdOrCtrl+9'),
        { type: 'separator' },
        cmd('격자 표시', 'toggle-grid', "CmdOrCtrl+'"),
        cmd('스마트 가이드', 'toggle-guides', 'CmdOrCtrl+;'),
        { type: 'separator' },
        cmd('용지 회전 (내보내기: 없음 → 90° → 270°)', 'page-rotate'),
        { type: 'separator' },
        { role: 'togglefullscreen', label: '전체 화면' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const, label: '개발자 도구' }])
      ]
    },
    ...(isMac ? [{ role: 'windowMenu' as const }] : []),
    {
      label: '도움말(&H)',
      submenu: [
        cmd('단축키·사용법', 'shortcuts', 'F1'),
        { type: 'separator' },
        { label: '프로젝트 홈페이지', click: () => void shell.openExternal(REPO) },
        { label: '원본 프로젝트 (KR_PATENT_SKILL)', click: () => void shell.openExternal(ORIGINAL_REPO) },
        { type: 'separator' },
        { label: `${APP_NAME} 정보`, click: showAbout }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

onRecentChange(buildMenu);
