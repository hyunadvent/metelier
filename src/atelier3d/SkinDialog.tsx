import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Dialog } from '../coloring/dialogs';
import { UNLOCK_COST } from '../progress/points';
import {
  DEFAULT_PATTERN_COLOR,
  FLOOR_IDS,
  FLOORS,
  ownsSkin,
  WALL_PATTERN_IDS,
  WALL_PATTERN_LAYOUT_LABELS,
  WALL_PATTERN_LAYOUTS,
  WALL_PATTERNS,
  WALLPAPER_IDS,
  WALLPAPERS,
  type FloorId,
  type WallPattern,
  type WallPatternId,
  type WallPatternLayout,
  type WallpaperId,
} from './skins';
import { floorTexture, patternSwatch, skinSwatch, wallpaperTexture } from './skinTextures';

type Kind = 'wallpaper' | 'floor';

/** 무늬 색을 빨리 고르는 몇 가지 (그 밖의 색은 색 고르기 창에서 아무 색이나) */
const PATTERN_COLORS = ['#ffffff', '#f7b6c8', '#f9d65c', '#a8d8b0', '#9fc5e8', '#c9b3ec', '#f4a66a', '#8a6a55'];
/** 무늬 색을 바꾸고 이만큼(밀리초) 지나면 벽에 입힌다 (색 고르기 창을 끄는 동안 벽을 자꾸 다시 그리지 않게) */
const PATTERN_COLOR_DELAY = 200;

interface SkinDialogProps {
  kind: Kind;
  /** 지금 쓰는 벽지(또는 바닥) */
  current: WallpaperId | FloorId;
  unlocks: readonly string[];
  points: number;
  /** 산 것을 고르면 바로 바꾼다 */
  onChoose(id: WallpaperId | FloorId): void;
  /** 사려 할 때: 받는 쪽이 로그인과 포인트를 확인하고 산다. 샀으면 true */
  onBuy(id: WallpaperId | FloorId): boolean;
  /** 벽지에 얹은 무늬 (벽지 변경에서만) */
  wallPattern?: WallPattern | null;
  /** 무늬를 바꾼다 (null 이면 무늬 없음). 무늬 색만 바꿀 때도 부른다 */
  onChooseWallPattern?(pattern: WallPattern | null): void;
  /** 무늬를 사려 할 때. 샀으면 true */
  onBuyWallPattern?(id: WallPatternId): boolean;
  onClose(): void;
}

/** 화실 메뉴의 '벽지 변경' · '바닥 변경': 무늬를 보고 고르거나 색칠 포인트로 산다. 벽지는 색 변경과 무늬 변경 두 탭이다 */
export function SkinDialog({ kind, current, unlocks, points, onChoose, onBuy, wallPattern = null, onChooseWallPattern, onBuyWallPattern, onClose }: SkinDialogProps) {
  const [tab, setTab] = useState<'color' | 'pattern'>('color');
  const ids: readonly (WallpaperId | FloorId)[] = kind === 'wallpaper' ? WALLPAPER_IDS : FLOOR_IDS;
  const infoOf = (id: WallpaperId | FloorId) => (kind === 'wallpaper' ? WALLPAPERS[id as WallpaperId] : FLOORS[id as FloorId]);
  /** 무늬 그림 (창을 열 때 한 번 그린다) */
  const swatches = useMemo(() => {
    const out: Record<string, string> = {};
    for (const id of ids) {
      const t = kind === 'wallpaper' ? wallpaperTexture(id as WallpaperId) : floorTexture(id as FloorId);
      out[id] = skinSwatch(t);
      t.dispose();
    }
    return out;
  }, [ids, kind]);
  /** 한 번 더 누르면 사는 것 (잘못 눌러 포인트를 쓰지 않게) */
  const [asking, setAsking] = useState<string | null>(null);

  const press = (id: WallpaperId | FloorId) => {
    const info = infoOf(id);
    if (ownsSkin(info, unlocks)) {
      onChoose(id);
      return;
    }
    if (asking !== id) {
      setAsking(id);
      return;
    }
    setAsking(null);
    if (onBuy(id)) onChoose(id);
  };

  const showTabs = kind === 'wallpaper' && onChooseWallPattern !== undefined;
  return (
    <Dialog title={kind === 'wallpaper' ? '🧱 벽지 변경' : '🪵 바닥 변경'} onClose={onClose}>
      {showTabs && (
        <div className="skin-tabs" role="tablist">
          <button type="button" role="tab" className="skin-tabs__tab" aria-selected={tab === 'color'} data-testid="skin-tab-color" onClick={() => setTab('color')}>
            🎨 색 변경
          </button>
          <button type="button" role="tab" className="skin-tabs__tab" aria-selected={tab === 'pattern'} data-testid="skin-tab-pattern" onClick={() => setTab('pattern')}>
            🌸 무늬 변경
          </button>
        </div>
      )}
      {showTabs && tab === 'pattern' ? (
        <PatternPanel
          wall={current as WallpaperId}
          unlocks={unlocks}
          points={points}
          pattern={wallPattern}
          onChoose={onChooseWallPattern!}
          onBuy={onBuyWallPattern ?? (() => false)}
        />
      ) : (
        <>
          <p className="dialog__text">
            누르면 바로 바뀌어요. 새 색은 색칠 포인트로 사요. (지금 {points}포인트)
          </p>
          <ul className="skin-list" data-testid={`skin-${kind}`}>
            {ids.map((id) => {
              const info = infoOf(id);
              const has = ownsSkin(info, unlocks);
              const cost = info.unlock ? UNLOCK_COST[info.unlock] : 0;
              return (
                <li key={id}>
                  <button type="button" className="skin-list__item" aria-pressed={current === id} data-skin={id} onClick={() => press(id)}>
                    <img className="skin-list__swatch" src={swatches[id]} alt="" />
                    <strong>{info.label}</strong>
                    <span className="skin-list__text">{info.description}</span>
                    <span className={`skin-list__price${has ? ' skin-list__price--owned' : ''}`}>
                      {current === id ? '✓ 쓰는 중' : has ? '쓰기' : asking === id ? '한 번 더 누르면 사요' : `🎨 ${cost}포인트`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Dialog>
  );
}

interface PatternPanelProps {
  /** 지금 벽지 색 (무늬 그림의 바탕) */
  wall: WallpaperId;
  unlocks: readonly string[];
  points: number;
  pattern: WallPattern | null;
  onChoose(pattern: WallPattern | null): void;
  onBuy(id: WallPatternId): boolean;
}

/** 무늬 변경 탭: 무늬 없음과 무늬 10가지, 무늬 색 (처음은 흰색, 아무 색이나 고른다), 배치 (처음은 바둑판) */
function PatternPanel({ wall, unlocks, points, pattern, onChoose, onBuy }: PatternPanelProps) {
  const [color, setColor] = useState(pattern?.color ?? DEFAULT_PATTERN_COLOR);
  const [layout, setLayout] = useState<WallPatternLayout>(pattern?.layout ?? 'grid');
  /** 바둑판은 적지 않는다 */
  const make = (id: WallPatternId): WallPattern => ({ id, color, ...(layout !== 'grid' ? { layout } : {}) });
  /** 무늬 그림은 색 고르기를 따라 조금 늦게 다시 그린다 (끄는 동안 멈칫하지 않게) */
  const shownColor = useDeferredValue(color);
  const [asking, setAsking] = useState<WallPatternId | null>(null);

  const base = useMemo(() => wallpaperTexture(wall), [wall]);
  useEffect(() => () => base.dispose(), [base]);
  const plain = useMemo(() => skinSwatch(base), [base]);
  const swatches = useMemo(() => {
    const out: Partial<Record<WallPatternId, string>> = {};
    for (const id of WALL_PATTERN_IDS) out[id] = patternSwatch(base, { id, color: shownColor, layout });
    return out;
  }, [base, shownColor, layout]);

  // 무늬를 얹어 두었으면, 색이나 배치를 바꾸고 잠시 뒤 벽에도 입힌다
  useEffect(() => {
    if (!pattern || (pattern.color === color && (pattern.layout ?? 'grid') === layout)) return;
    const timer = window.setTimeout(() => onChoose({ id: pattern.id, color, ...(layout !== 'grid' ? { layout } : {}) }), PATTERN_COLOR_DELAY);
    return () => window.clearTimeout(timer);
  }, [color, layout, pattern, onChoose]);

  const press = (id: WallPatternId) => {
    const info = WALL_PATTERNS[id];
    if (ownsSkin(info, unlocks)) {
      onChoose(make(id));
      return;
    }
    if (asking !== id) {
      setAsking(id);
      return;
    }
    setAsking(null);
    if (onBuy(id)) onChoose(make(id));
  };

  return (
    <>
      <p className="dialog__text">
        벽지 색 위에 무늬를 놓아요. 새 무늬는 색칠 포인트로 사고, 색과 배치는 마음대로 바꿔요. (지금 {points}포인트)
      </p>
      <div className="pattern-colors pattern-layouts" role="radiogroup" aria-label="무늬 배치" data-testid="pattern-layouts">
        <span className="pattern-colors__label">배치</span>
        {WALL_PATTERN_LAYOUTS.map((l) => (
          <button key={l} type="button" role="radio" className="pattern-layouts__chip" aria-checked={layout === l} data-layout={l} onClick={() => setLayout(l)}>
            {WALL_PATTERN_LAYOUT_LABELS[l]}
          </button>
        ))}
      </div>
      <div className="pattern-colors" data-testid="pattern-colors">
        <span className="pattern-colors__label">무늬 색</span>
        {PATTERN_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className="pattern-colors__chip"
            style={{ background: c }}
            aria-label={`무늬 색 ${c}`}
            aria-pressed={color === c}
            onClick={() => setColor(c)}
          />
        ))}
        <label className="pattern-colors__any" title="아무 색이나 골라요">
          <input type="color" value={color} aria-label="무늬 색 고르기" data-testid="pattern-color-input" onChange={(e) => setColor(e.target.value.toLowerCase())} />
          <span>🎨 다른 색</span>
        </label>
      </div>
      <ul className="skin-list" data-testid="skin-wall-pattern">
        <li>
          <button type="button" className="skin-list__item" aria-pressed={pattern === null} data-pattern="none" onClick={() => onChoose(null)}>
            <img className="skin-list__swatch" src={plain} alt="" />
            <strong>없음</strong>
            <span className="skin-list__text">무늬 없이 벽지 색만</span>
            <span className="skin-list__price skin-list__price--owned">{pattern === null ? '✓ 쓰는 중' : '쓰기'}</span>
          </button>
        </li>
        {WALL_PATTERN_IDS.map((id) => {
          const info = WALL_PATTERNS[id];
          const has = ownsSkin(info, unlocks);
          const cost = info.unlock ? UNLOCK_COST[info.unlock] : 0;
          const using = pattern?.id === id;
          return (
            <li key={id}>
              <button type="button" className="skin-list__item" aria-pressed={using} data-pattern={id} onClick={() => press(id)}>
                <img className="skin-list__swatch" src={swatches[id]} alt="" />
                <strong>{info.label}</strong>
                <span className="skin-list__text">{info.description}</span>
                <span className={`skin-list__price${has ? ' skin-list__price--owned' : ''}`}>
                  {using ? '✓ 쓰는 중' : has ? '쓰기' : asking === id ? '한 번 더 누르면 사요' : `🎨 ${cost}포인트`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
