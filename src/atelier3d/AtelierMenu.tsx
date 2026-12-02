import { useEffect, useRef, useState } from 'react';
import { useAtelierBgm } from '../app/bgm';

interface AtelierMenuProps {
  /** "가구 추가" 를 골랐을 때 */
  onAddFurniture(): void;
  /** "방 배치 초기화" 를 골랐을 때 (확인은 받는 쪽이 묻는다) */
  onResetLayout(): void;
  /** 액션 아이콘을 숨겨 둔 상태인가 */
  iconsHidden: boolean;
  /** 액션 아이콘 숨기기 / 보이기 */
  onToggleIcons(): void;
  /** 지금 1인칭으로 보고 있는가 */
  firstPerson: boolean;
  /** 1인칭 / 3인칭 바꾸기 */
  onTogglePerson(): void;
  /** 지금 화면을 사진으로 찍기 */
  onScreenshot(): void;
  /** 붓 구매 창 열기 */
  onBrushShop(): void;
  /** 벽지 변경·바닥 변경 창 열기. 없으면(전시관) 메뉴에 나오지 않는다 */
  onWallpaper?(): void;
  onFloor?(): void;
  /** 전시관 확장·축소 (전시관에서만 나온다) */
  onExpandExhibit?(): void;
  /** 메뉴에 보일 것: 확장을 사기 전·줄여 둔 때는 확장, 넓혀 둔 때는 축소 */
  exhibitSize?: 'expand' | 'shrink';
}

/** 화실 왼쪽 위의 메뉴 버튼과 펼쳐지는 메뉴 */
export function AtelierMenu({ onAddFurniture, onResetLayout, iconsHidden, onToggleIcons, firstPerson, onTogglePerson, onScreenshot, onBrushShop, onWallpaper, onFloor, onExpandExhibit, exhibitSize = 'expand' }: AtelierMenuProps) {
  const [open, setOpen] = useState(false);
  // 화실 배경 음악: 이 메뉴가 떠 있는 동안(화실·전시관) 튼다
  const bgm = useAtelierBgm();
  const root = useRef<HTMLDivElement>(null);

  // 메뉴 밖을 누르거나 Esc 를 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="atelier3d__menu" ref={root}>
      <button
        type="button"
        className="atelier3d__menu-button"
        aria-label="메뉴"
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid="atelier-menu"
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      {open && (
        <ul className="atelier3d__menu-list" role="menu">
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="atelier3d__menu-item"
              data-testid="menu-add-furniture"
              onClick={() => {
                setOpen(false);
                onAddFurniture();
              }}
            >
              <span aria-hidden="true">🪑</span> 가구 추가
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="atelier3d__menu-item"
              data-testid="menu-brush-shop"
              onClick={() => {
                setOpen(false);
                onBrushShop();
              }}
            >
              <span aria-hidden="true">🖌️</span> 붓 구매
            </button>
          </li>
          {onWallpaper && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="atelier3d__menu-item"
                data-testid="menu-wallpaper"
                onClick={() => {
                  setOpen(false);
                  onWallpaper();
                }}
              >
                <span aria-hidden="true">🧱</span> 벽지 변경
              </button>
            </li>
          )}
          {onExpandExhibit && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="atelier3d__menu-item"
                data-testid="menu-expand-exhibit"
                onClick={() => {
                  setOpen(false);
                  onExpandExhibit();
                }}
              >
                <span aria-hidden="true">{exhibitSize === 'shrink' ? '↙️' : '🏛️'}</span> {exhibitSize === 'shrink' ? '전시관 축소' : '전시관 확장'}
              </button>
            </li>
          )}
          {onFloor && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="atelier3d__menu-item"
                data-testid="menu-floor"
                onClick={() => {
                  setOpen(false);
                  onFloor();
                }}
              >
                <span aria-hidden="true">🪵</span> 바닥 변경
              </button>
            </li>
          )}
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="atelier3d__menu-item"
              data-testid="menu-reset-layout"
              onClick={() => {
                setOpen(false);
                onResetLayout();
              }}
            >
              <span aria-hidden="true">🔄</span> 방 배치 초기화
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="atelier3d__menu-item"
              data-testid="menu-bgm"
              onClick={() => {
                setOpen(false);
                bgm.toggle();
              }}
            >
              <span aria-hidden="true">{bgm.on ? '🔇' : '🎵'}</span> {bgm.on ? '배경 음악 끄기' : '배경 음악 켜기'}
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="atelier3d__menu-item"
              data-testid="menu-toggle-icons"
              onClick={() => {
                setOpen(false);
                onToggleIcons();
              }}
            >
              <span aria-hidden="true">{iconsHidden ? '👀' : '🙈'}</span> {iconsHidden ? '액션 아이콘 보이기' : '액션 아이콘 숨기기'}
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="atelier3d__menu-item"
              data-testid="menu-toggle-person"
              onClick={() => {
                setOpen(false);
                onTogglePerson();
              }}
            >
              <span aria-hidden="true">{firstPerson ? '🐰' : '👁️'}</span> {firstPerson ? '3인칭으로 보기' : '1인칭으로 보기'}
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="atelier3d__menu-item"
              data-testid="menu-screenshot"
              onClick={() => {
                setOpen(false);
                onScreenshot();
              }}
            >
              <span aria-hidden="true">📸</span> 스크린샷
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
