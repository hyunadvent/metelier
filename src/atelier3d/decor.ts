import { OUTFIT_UNLOCK_IDS, parseOutfit, type Outfit, type OutfitUnlockId } from './outfits';
import { isFloorId, isWallpaperId, parseWallPattern, type FloorId, type WallPattern, type WallpaperId } from './skins';
import { notifyLocalChange, notifyRemoteApplied } from '../storage/changes';
import { normalizeStamps, stampChanges, type DecorStamps } from './decorMerge';

// 화실의 꾸민 상태. 방을 만드는 함수가 이 데이터를 읽어 그리므로,
// 화실 화면과 색칠 화면 배경이 같은 꾸밈을 보여 준다 (R9).
// 꾸미기 화면은 나중에 추가된다: 그때는 이 데이터를 바꿔 저장하기만 하면 된다.

/** 벽에 그림을 걸 수 있는 자리 */
export const PICTURE_SLOTS = ['back-left', 'back-large', 'back-small-top', 'back-small-bottom', 'door-near', 'door-far'] as const;
export type PictureSlot = (typeof PICTURE_SLOTS)[number];

/** 코드로 그려 둔 기본 그림 */
export const BUILTIN_PICTURES = ['meadow', 'hills', 'pink-flowers', 'rose-flowers', 'lilac-flowers'] as const;
export type BuiltinPicture = (typeof BUILTIN_PICTURES)[number];

/** 액자에 거는 그림: 기본 그림, 또는 색칠 그림의 완성 예시 */
export type PictureRef = { kind: 'builtin'; id: BuiltinPicture } | { kind: 'painting'; paintingId: string };

/** 화분을 바꿀 수 있는 자리 */
export const PLANT_SLOTS = ['window-stand'] as const;
export type PlantSlot = (typeof PLANT_SLOTS)[number];

/** 고를 수 있는 화분 */
export const PLANT_KINDS = ['leafy', 'tulip', 'cactus'] as const;
export type PlantKind = (typeof PLANT_KINDS)[number];

export const PLANT_INFO: Record<PlantKind, { icon: string; label: string }> = {
  leafy: { icon: '🌿', label: '초록 잎' },
  tulip: { icon: '🌷', label: '튤립' },
  cactus: { icon: '🌵', label: '선인장' },
};

/** 고를 수 있는 액자. 새로 걸면 첫 번째(나무 액자)로 걸린다. */
// 뒤의 여섯은 요즘 많이 쓰는 액자: 얇은 무광 검정, 밝은 원목(오크), 짙은 원목(월넛), 띄워 거는 플로팅, 장식 많은 앤티크 금, 물결 모양
export const FRAME_KINDS = ['wood', 'white', 'gold', 'pink', 'black', 'oak', 'walnut', 'floating', 'ornate', 'wavy', 'acrylic', 'gallery-white', 'gallery-black', 'gallery-acrylic'] as const;
export type FrameKind = (typeof FRAME_KINDS)[number];
/** 화실 그림 벽에서 고르는 액자 */
export const ATELIER_FRAMES: readonly FrameKind[] = ['wood', 'white', 'gold', 'pink', 'black', 'oak', 'walnut', 'floating', 'ornate', 'wavy', 'acrylic'];
/**
 * 전시관에서 고르는 액자: 넓은 흰 여백(매트)을 두른 전시용 흰 액자와 검은 액자,
 * 여백 없이 그림을 투명한 판에 넣어 벽에 띄운 아크릴 액자. 새로 걸면 첫 번째로 걸린다.
 */
export const EXHIBIT_FRAMES: readonly FrameKind[] = ['gallery-white', 'gallery-black', 'gallery-acrylic'];

/** 액자 이름과, 고르는 버튼에 칠할 색 */
export const FRAME_INFO: Record<FrameKind, { label: string; swatch: string }> = {
  wood: { label: '나무 액자', swatch: '#d9a56c' },
  white: { label: '하얀 액자', swatch: '#f7f4ee' },
  gold: { label: '금빛 액자', swatch: '#e0b44c' },
  pink: { label: '분홍 액자', swatch: '#f7b6c8' },
  black: { label: '블랙 메탈 액자', swatch: '#2b2b2e' },
  oak: { label: '오크 원목 액자', swatch: '#e7c79a' },
  walnut: { label: '월넛 액자', swatch: '#6b4528' },
  floating: { label: '플로팅 액자', swatch: '#3a3330' },
  ornate: { label: '앤티크 금 액자', swatch: '#c99a3c' },
  wavy: { label: '물결 액자', swatch: '#c9b6f2' },
  acrylic: { label: '아크릴 액자', swatch: '#dff1f7' },
  'gallery-white': { label: '전시 흰 액자', swatch: '#fbfaf7' },
  'gallery-black': { label: '전시 검은 액자', swatch: '#1d1d1f' },
  'gallery-acrylic': { label: '전시 아크릴 액자', swatch: '#dff1f7' },
};

/**
 * 이젤 왼쪽 벽(그림 벽)에 건 완성작.
 * 위치는 벽 위의 좌표다: z 는 방의 깊이 방향(창문 쪽이 -), y 는 바닥에서의 높이. 둘 다 그림 가운데의 자리.
 */
export interface WallPicture {
  /** 벽에 건 그림마다 붙는 이름표 */
  id: string;
  /** 완성작(작품집)의 그림 */
  paintingId: string;
  frame: FrameKind;
  /** 액자 크기. 없으면 보통 */
  size?: WallPictureSizeKind;
  /** 모서리를 끌어 키우거나 줄인 배율 (크기 위에 곱한다). 없으면 1 */
  scale?: number;
  z: number;
  y: number;
}

/** 벽 그림 크기: 작게, 보통, 크게 */
export const WALL_SIZE_KINDS = ['small', 'medium', 'large'] as const;
export type WallPictureSizeKind = (typeof WALL_SIZE_KINDS)[number];
export const WALL_SIZE_INFO: Record<WallPictureSizeKind, { label: string; short: string; scale: number }> = {
  small: { label: '작게', short: '작', scale: 0.72 },
  medium: { label: '보통', short: '중', scale: 1 },
  large: { label: '크게', short: '대', scale: 1.4 },
};

/** 그림 벽에서 액자를 걸 수 있는 범위 (액자의 바깥 테두리 기준). 아래쪽은 걸레받이(높이 0.13) 바로 위, 위쪽은 천장 아래. */
export const GALLERY_WALL = { minZ: -2.1, maxZ: 7.1, minY: 0.2, maxY: 3.1 } as const;
/** 벽에 건 그림의 긴 변 (액자 테두리 빼고) */
export const WALL_PICTURE_SIZE = 0.62;
/** 액자 테두리가 그림 둘레에 더하는 폭 (양쪽 합) */
export const FRAME_BORDER = 0.13;
export const MAX_WALL_PICTURES = 16;

/** 그림의 가로세로 비율에 맞춘 그림 크기 (액자 테두리 빼고) */
export function wallPictureSize(aspect: number, size: WallPictureSizeKind = 'medium', scale = 1): { w: number; h: number } {
  const a = Number.isFinite(aspect) && aspect > 0 ? Math.min(4, Math.max(0.25, aspect)) : 1;
  const long = WALL_PICTURE_SIZE * (WALL_SIZE_INFO[size]?.scale ?? 1) * clampScale(scale);
  return a >= 1 ? { w: long, h: long / a } : { w: long * a, h: long };
}

/** 모서리로 바꾼 배율의 범위 */
export const MIN_PICTURE_SCALE = 0.3;
export const MAX_PICTURE_SCALE = 6;
/** 액자를 줄일 수 있는 가장 작은 긴 변 (미터, 액자 테두리 빼고) */
const MIN_PICTURE_LONG = 0.25;

export function clampScale(scale: number | undefined): number {
  return typeof scale === 'number' && Number.isFinite(scale) ? Math.min(MAX_PICTURE_SCALE, Math.max(MIN_PICTURE_SCALE, scale)) : 1;
}

/**
 * 가운데 자리를 그대로 두고 액자를 키우거나 줄일 수 있는 배율의 범위 (지금 크기에 곱하는 값).
 * 키울 때는 천장·바닥(위아래 끝)과 벽의 양 끝을 넘지 않는다. 줄일 때는 긴 변이 너무 작아지지 않게 한다.
 * w, h: 지금 그림 크기 (테두리 빼고), border: 테두리가 더하는 폭 (양쪽 합)
 */
export function resizeRange(
  center: { z: number; y: number },
  w: number,
  h: number,
  border: number,
  range: { minZ: number; maxZ: number; minY: number; maxY: number },
): { min: number; max: number } {
  const roomY = Math.min(center.y - range.minY, range.maxY - center.y) * 2 - border;
  const roomZ = Math.min(center.z - range.minZ, range.maxZ - center.z) * 2 - border;
  const max = Math.max(1, Math.min(roomY / h, roomZ / w));
  const min = Math.min(1, MIN_PICTURE_LONG / Math.max(w, h));
  return { min, max };
}

/** 액자가 그림 벽 밖으로 나가지 않도록 그림 가운데의 자리를 고친다. */
export function clampOnWall(z: number, y: number, w: number, h: number): { z: number; y: number } {
  const hw = (w + FRAME_BORDER) / 2;
  const hh = (h + FRAME_BORDER) / 2;
  const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  return {
    z: clamp(z, GALLERY_WALL.minZ + hw, GALLERY_WALL.maxZ - hw),
    y: clamp(y, GALLERY_WALL.minY + hh, GALLERY_WALL.maxY - hh),
  };
}

/** 벽 위의 사각형 (가운데와 그림 크기) */
export interface WallRect {
  z: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 새 그림을 걸 빈자리를 찾는다. 다른 액자와 겹치지 않는 자리 가운데 prefer 에 가장 가까운 곳.
 * 빈자리가 없으면 prefer 를 벽 안으로 고친 자리를 돌려준다.
 */
export function findFreeSpot(existing: WallRect[], w: number, h: number, prefer: { z: number; y: number }): { z: number; y: number } {
  const gap = 0.1;
  const overlaps = (z: number, y: number) =>
    existing.some(
      (r) => Math.abs(r.z - z) < (r.w + w) / 2 + FRAME_BORDER + gap && Math.abs(r.y - y) < (r.h + h) / 2 + FRAME_BORDER + gap,
    );
  const start = clampOnWall(prefer.z, prefer.y, w, h);
  if (!overlaps(start.z, start.y)) return start;
  let best: { z: number; y: number } | null = null;
  let bestDistance = Infinity;
  const step = 0.05;
  for (let z = GALLERY_WALL.minZ; z <= GALLERY_WALL.maxZ; z += step) {
    for (let y = GALLERY_WALL.minY; y <= GALLERY_WALL.maxY; y += step) {
      const p = clampOnWall(z, y, w, h);
      if (Math.abs(p.z - z) > 1e-9 || Math.abs(p.y - y) > 1e-9) continue;
      const d = Math.hypot(p.z - start.z, (p.y - start.y) * 1.5);
      if (d < bestDistance && !overlaps(p.z, p.y)) {
        best = p;
        bestDistance = d;
      }
    }
  }
  return best ?? start;
}

export interface AtelierDecor {
  version: 1;
  pictures: Record<PictureSlot, PictureRef>;
  plants: Record<PlantSlot, PlantKind>;
  /** 그림 벽에 건 완성작들 */
  wall: WallPicture[];
  /** 나만의 물감 (화실 책상의 팔레트에서 만든다. 색칠할 때 "내 물감" 에서 고른다). 없으면 비어 있다. */
  colors?: string[];
  /**
   * 전시관 벽에 건 작품들. z 는 네 벽을 한 줄로 펼친 자리 (exhibition.ts), y 는 높이.
   * 전시관을 열기 전에는 없다.
   */
  exhibit?: WallPicture[];
  /** 포인트로 연 것들 ('exhibition': 전시관, 'brush-good'·'brush-gogh': 산 붓, 'wall-…'·'floor-…': 산 벽지·바닥). 한 번 열면 닫히지 않는다. */
  unlocks?: UnlockId[];
  /** 화실 벽지 (없으면 처음의 크림 회벽) */
  wallpaper?: WallpaperId;
  /** 화실 벽지에 바둑판처럼 얹은 무늬와 그 색 (없으면 무늬 없음) */
  wallPattern?: WallPattern;
  /** 화실 바닥 (없으면 처음의 나무 마루) */
  floor?: FloorId;
  /** 캐릭터 의상 (outfits.ts). 없으면 기본 원피스만 */
  outfit?: Outfit;
  /** 전시관 확장을 산 뒤 다시 처음 크기로 줄여 두었다 (메뉴의 축소/확장으로 바꾼다) */
  exhibitSmall?: true;
  /**
   * 덤으로 받은 색칠 포인트 (운영자가 DB 에서 넣어 준다. 앱은 쓰지 않고 읽기만 한다).
   * 완성한 그림에서 얻은 포인트에 더한다.
   */
  bonusPoints?: number;
  /**
   * 그림마다 색칠 포인트를 받은 횟수. 같은 그림을 처음부터 다시 칠해 완성하면 또 한 번 쌓인다.
   * 작품집은 그림마다 한 장만 남으므로 횟수를 여기에 적어 둔다 (progress/points.ts).
   * 적혀 있지 않은 그림은 작품집에 있으면 한 번으로 본다 (이 기록을 두기 전에 완성한 그림).
   */
  earned?: Record<string, number>;
  /**
   * 숨결을 불어넣은 그림 (그림 ID). 전시관에 걸면 그림 속이 움직인다 (atelier3d/alivePicture.ts).
   * 빼면 원래의 움직이지 않는 그림으로 돌아간다. 그림 파일과 작품집은 건드리지 않는다.
   * 어떻게 움직일지는 그림마다 ALIVE_RECIPES 에 적어 두며, 적어 두지 않은 그림은 들어 있어도 움직이지 않는다.
   */
  alive?: string[];
  /**
   * 숨결의 붓 (한 번 쓰는 붓): 산 개수와 쓴 개수. 가진 개수는 bought - used (다 쓰기 전에는 더 살 수 없다).
   * 숨결의 붓으로 한 그림을 칠하기 시작하면 그 그림에 묶이고(painting), 그 그림에만 쓸 수 있다.
   * 그 그림을 끝까지 칠해 완성하면 (마지막을 다른 붓으로 칠해도) 한 개를 쓰고 그 그림에 숨결이 깃든다 (alive).
   * 산 개수와 쓴 개수는 줄지 않는 값이라 기기 사이에서는 큰 값으로 합친다. 쓴 포인트는 산 개수로 셈한다 (progress/points.ts).
   */
  breathBrushes?: BreathBrushes;
  /**
   * 옮긴 물건의 바닥 위 자리. 옮기지 않은 물건은 적지 않는다 (처음 자리에 있다).
   * 가구 추가로 늘린 복사본은 "crate--k3f9a" 처럼 종류 뒤에 이름표를 붙인 열쇠로 적는다.
   */
  props?: Partial<Record<string, PropPlace>>;
}

/**
 * 끌어서 옮길 수 있는 화실의 물건: 바닥에 놓인 것은 모두 옮길 수 있다 (벽에 붙은 문·걸이대·액자는 빼고).
 * 의자·방석·찻상·책장·이젤·책상처럼 쓰임이 있는 물건은 옮기면 앉는 자리와 누르는 표시도 따라간다.
 */
export const PROP_IDS = [
  'boxes',
  'plant-big',
  'crate',
  'basket',
  'stool',
  'pouf',
  'easel',
  'desk',
  'cart',
  'plant-stand',
  'tea-table',
  'tea-cushion',
  'bookshelf',
  'drawer',
  'speaker',
  'rug',
] as const;
export type PropId = (typeof PROP_IDS)[number];
/**
 * 처음 화실에는 없고 가구 추가로만 놓는 가구와 화분.
 * 화실에 놓으면 복사본("sofa--k3f9a")처럼 저장한다.
 */
export const EXTRA_KINDS = [
  'plant-tall',
  'cactus',
  'flower-pot',
  'tulip-box',
  'mini-tree',
  'floor-lamp',
  'armchair',
  'sofa',
  'side-table',
  'book-stack',
  'bean-bag',
  'round-rug',
  'globe',
  'canvas-stack',
  'paint-bucket',
  'watering-can',
  'yarn-basket',
  'small-easel',
  'radio',
  'teddy',
  'wood-stool',
  'coat-stand',
  'cat-bed',
  'xmas-tree',
  // 전시관 가구 (전시관에서만 놓는다)
  'statue-figure',
  'statue-bust',
  'statue-horse',
  'statue-bird',
] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];
/** 물건의 종류: 처음부터 있던 물건 + 가구 추가로만 놓는 것 */
export type PropKind = PropId | ExtraKind;
export const ALL_PROP_KINDS: readonly PropKind[] = [...PROP_IDS, ...EXTRA_KINDS];
/** 바닥 위의 자리 (방 가운데가 0). r 은 돌린 각도 (라디안, 없으면 0). gone 이면 치운 물건 (방 배치 초기화로 돌아온다). */
export interface PropPlace {
  x: number;
  z: number;
  r?: number;
  gone?: true;
  /** 조명을 꺼 두었다 (조명 가구만. 없으면 켜져 있다) */
  off?: true;
  /** 다른 가구의 평평한 윗면에 올려 두었다: 그 가구의 열쇠 */
  on?: string;
}
/** 물건 둘레의 원 하나 (물건 안쪽 좌표: 돌리지 않았을 때 x 오른쪽, z 앞) */
export interface PropCircle {
  x: number;
  z: number;
  r: number;
}
export interface PropInfo {
  label: string;
  home: PropPlace;
  /** 바닥에 차지하는 직사각형의 반 너비(x)·반 깊이(z). 벽 밖으로 나가지 않게 하는 데 쓴다. */
  half: [number, number];
  /** 캐릭터와 부딪히는 원들. 비어 있으면 위로 걸어 다닌다 (깔개, 방석). */
  circles: PropCircle[];
  /** 끌지 않고 꾹 눌러야 고를 수 있다 (바닥처럼 넓어서 톡 누르면 그 위로 걷는다) */
  holdToSelect?: boolean;
  /** 치울 수 있다: 앉거나 누르는 쓰임이 없는 물건 (복사본은 늘 치울 수 있다) */
  removable?: boolean;
  /** 가구 추가로 하나 더 놓을 수 있다 (의자·방석의 복사본은 앉는 쓰임 없이 꾸밈으로만 놓인다) */
  copyable?: boolean;
  /** 가구 추가 창의 갈래 */
  group?: 'furniture' | 'plant' | 'small' | 'sculpture';
  /** 놓는 방: 없으면 화실, 'exhibit' 면 전시관 가구 (그 방의 가구 추가 창에만 나온다) */
  area?: 'exhibit';
  /** 앉을 수 있는 가구 (가구 추가로 놓은 것): 물건 안쪽 좌표의 앉는 자리와 높이, 자세 */
  seat?: PropSeat;
  /** 옆으로 누울 수 있는 가구 (소파): 물건 안쪽 좌표의 몸 가운데 자리와 누울 면의 높이. 앉기 표시 옆에 눕기 표시가 하나 더 뜬다 */
  lie?: PropLie;
  /** 켜고 끌 수 있는 조명 */
  light?: boolean;
  /** 평평한 윗면: 높이 y 와 물건 안쪽 좌표의 반 너비·반 깊이. 작은 물건을 올려놓을 수 있다. */
  surface?: { y: number; half: [number, number] };
}
/** 앉는 자리: 물건 안쪽 좌표 (x, z), 엉덩이 높이 y. lounge 면 살짝 누워 기댄다. 앞(+z)을 보고 앉는다. */
export interface PropSeat {
  x: number;
  z: number;
  y: number;
  pose: 'rest' | 'lounge' | 'lie';
}
/** 눕는 자리: 물건 안쪽 좌표 (x, z) 와 누울 면의 높이 y. 앞(+z)을 보고 머리를 -x 쪽에 두고 옆으로 눕는다 */
export interface PropLie {
  x: number;
  z: number;
  y: number;
}
const ROUND = (r: number): PropCircle[] => [{ x: 0, z: 0, r }];
/** 가구 추가로만 놓는 것: 늘 늘릴 수 있고, 처음 자리는 없다 */
function extra(label: string, group: PropInfo['group'], half: [number, number], circles: PropCircle[]): PropInfo {
  return { label, home: { x: 0, z: 0 }, half, circles, copyable: true, group };
}
/** 물건마다 처음 자리, 차지하는 바닥, 부딪히는 원 */
export const PROP_INFO: Record<PropKind, PropInfo> = {
  boxes: { label: '상자', home: { x: -3.5, z: -0.75 }, half: [0.32, 0.25], circles: ROUND(0.5), removable: true, copyable: true, group: 'small', surface: { y: 0.6, half: [0.24, 0.18] } },
  'plant-big': { label: '큰 화분', home: { x: -3.45, z: 0.55 }, half: [0.33, 0.33], circles: ROUND(0.55), removable: true, copyable: true, group: 'plant' },
  crate: { label: '나무 상자', home: { x: -3.5, z: 1.85 }, half: [0.36, 0.26], circles: ROUND(0.5), removable: true, copyable: true, group: 'small', surface: { y: 0.4, half: [0.28, 0.18] } },
  basket: { label: '바구니', home: { x: -2.45, z: -1.55 }, half: [0.32, 0.32], circles: ROUND(0.42), removable: true, copyable: true, group: 'small' },
  // 이젤(-0.35, -1.55, 0.24 돌림) 정면으로 1.32 앞
  stool: { label: '의자', home: { x: -0.35 + Math.sin(0.24) * 1.32, z: -1.55 + Math.cos(0.24) * 1.32 }, half: [0.33, 0.33], circles: ROUND(0.42), copyable: true, group: 'furniture', seat: { x: 0, z: 0, y: 0.6, pose: 'rest' }, surface: { y: 0.6, half: [0.2, 0.2] } },
  pouf: { label: '방석', home: { x: 2.95, z: 0.35 }, half: [0.47, 0.47], circles: ROUND(0.5), copyable: true, group: 'furniture', seat: { x: 0, z: 0, y: 0.29, pose: 'rest' }, surface: { y: 0.29, half: [0.3, 0.3] } },
  easel: { label: '이젤', home: { x: -0.35, z: -1.55 }, half: [0.7, 0.55], circles: [{ x: 0, z: -0.1, r: 0.85 }] },
  desk: {
    label: '책상',
    home: { x: -2.75, z: -2.52 },
    half: [1.25, 0.43],
    circles: [
      { x: -0.65, z: -0.03, r: 0.85 },
      { x: 0.65, z: -0.03, r: 0.85 },
    ],
    surface: { y: 0.9, half: [1.15, 0.36] },
  },
  cart: { label: '물감 수레', home: { x: 1.2, z: -2.48 }, half: [0.35, 0.24], circles: ROUND(0.5), removable: true, copyable: true, group: 'furniture', surface: { y: 0.88, half: [0.28, 0.18] } },
  'plant-stand': { label: '화분 받침대', home: { x: 0.5, z: -2.58 }, half: [0.25, 0.25], circles: ROUND(0.4) },
  'tea-table': { label: '찻상', home: { x: 2.15, z: -2.28 }, half: [0.4, 0.4], circles: ROUND(0.52), surface: { y: 0.42, half: [0.27, 0.27] } },
  'tea-cushion': { label: '찻상 방석', home: { x: 2.15, z: -1.52 }, half: [0.35, 0.35], circles: [], copyable: true, group: 'furniture', seat: { x: 0, z: 0, y: 0.11, pose: 'rest' }, surface: { y: 0.11, half: [0.25, 0.25] } },
  bookshelf: {
    label: '책장',
    home: { x: 3.73, z: -1.65 },
    half: [0.27, 0.98],
    circles: [
      { x: 0.07, z: -0.5, r: 0.62 },
      { x: 0.07, z: 0.5, r: 0.62 },
    ],
  },
  // 오른쪽 벽에 등을 붙인 서랍장 (-90도 돌려 방 안쪽을 본다). 위에 스피커와 작은 화분이 놓인다.
  drawer: { label: '서랍장', home: { x: 3.72, z: 1.78, r: -Math.PI / 2 }, half: [0.46, 0.25], circles: ROUND(0.5), removable: true, copyable: true, group: 'furniture', surface: { y: 0.8, half: [0.42, 0.2] } },
  // 서랍장 위의 스피커: 액션 아이콘을 누르면 배경 음악을 켜고 끈다
  speaker: { label: '스피커', home: { x: 3.72, z: 1.68, r: -Math.PI / 2, on: 'drawer' }, half: [0.2, 0.12], circles: ROUND(0.24), removable: true, copyable: true, group: 'small' },
  rug: { label: '깔개', home: { x: 0.35, z: 0.05 }, half: [2.0, 1.4], circles: [], holdToSelect: true, removable: true, copyable: true, group: 'furniture' },
  // ── 가구 추가로만 놓는 것 (처음 자리는 쓰지 않는다) ──
  'plant-tall': extra('고무나무', 'plant', [0.3, 0.3], ROUND(0.38)),
  cactus: extra('선인장', 'plant', [0.2, 0.2], ROUND(0.3)),
  'flower-pot': extra('꽃 화분', 'plant', [0.22, 0.22], ROUND(0.3)),
  'tulip-box': extra('튤립 화단', 'plant', [0.4, 0.17], ROUND(0.4)),
  'mini-tree': extra('작은 나무', 'plant', [0.32, 0.32], ROUND(0.4)),
  'floor-lamp': { ...extra('스탠드 조명', 'furniture', [0.24, 0.24], ROUND(0.3)), light: true },
  armchair: { ...extra('안락의자', 'furniture', [0.46, 0.42], ROUND(0.55)), seat: { x: 0, z: 0.04, y: 0.45, pose: 'rest' } },
  sofa: {
    ...extra('소파', 'furniture', [0.95, 0.42], [
      { x: -0.5, z: 0, r: 0.5 },
      { x: 0.5, z: 0, r: 0.5 },
    ]),
    seat: { x: 0.42, z: 0.05, y: 0.45, pose: 'rest' },
    // 방석 위에 옆으로 누워 노란 쿠션 쪽(-x)에 머리를 둔다
    lie: { x: 0, z: 0.06, y: 0.445 },
  },
  'side-table': { ...extra('사이드 테이블', 'furniture', [0.3, 0.3], ROUND(0.36)), surface: { y: 0.56, half: [0.22, 0.22] } },
  'book-stack': extra('책 더미', 'small', [0.22, 0.18], ROUND(0.28)),
  'bean-bag': { ...extra('빈백', 'furniture', [0.46, 0.46], ROUND(0.5)), seat: { x: 0, z: 0.1, y: 0.34, pose: 'lounge' } },
  'round-rug': { ...extra('둥근 깔개', 'furniture', [0.9, 0.9], []), holdToSelect: true },
  globe: extra('지구본', 'small', [0.2, 0.2], ROUND(0.28)),
  'canvas-stack': extra('캔버스 더미', 'small', [0.38, 0.22], ROUND(0.42)),
  'paint-bucket': extra('물감 통', 'small', [0.18, 0.18], ROUND(0.24)),
  'watering-can': extra('물뿌리개', 'small', [0.26, 0.13], ROUND(0.25)),
  'yarn-basket': extra('털실 바구니', 'small', [0.28, 0.28], ROUND(0.34)),
  'small-easel': extra('작은 이젤', 'small', [0.32, 0.3], ROUND(0.38)),
  radio: extra('라디오', 'small', [0.22, 0.1], ROUND(0.24)),
  teddy: extra('곰 인형', 'small', [0.22, 0.2], ROUND(0.28)),
  'wood-stool': { ...extra('나무 스툴', 'furniture', [0.24, 0.24], ROUND(0.3)), surface: { y: 0.5, half: [0.15, 0.15] } },
  'coat-stand': extra('옷걸이', 'furniture', [0.28, 0.28], ROUND(0.32)),
  'cat-bed': extra('고양이 방석', 'small', [0.36, 0.36], ROUND(0.4)),
  'xmas-tree': extra('크리스마스 트리', 'plant', [0.42, 0.42], ROUND(0.48)),
  // 전시관: 흰 받침 위의 검은 조각상들 (사람 둘, 동물 둘)
  'statue-figure': { ...extra('인물 조각상', 'sculpture', [0.32, 0.32], ROUND(0.42)), area: 'exhibit' },
  'statue-bust': { ...extra('흉상 받침대', 'sculpture', [0.3, 0.3], ROUND(0.4)), area: 'exhibit' },
  'statue-horse': { ...extra('말 조각상', 'sculpture', [0.34, 0.28], ROUND(0.44)), area: 'exhibit' },
  'statue-bird': { ...extra('새 조각상', 'sculpture', [0.26, 0.26], ROUND(0.36)), area: 'exhibit' },
};

/** 전시관에 놓는 가구인가 */
export function isExhibitProp(kind: PropKind): boolean {
  return PROP_INFO[kind].area === 'exhibit';
}
/** 물건을 놓을 수 있는 바닥 (방의 벽 안쪽). 물건이 차지하는 직사각형이 이 안에 들어가야 한다. */
export const PROP_FLOOR = { minX: -4, maxX: 4, minZ: -3, maxZ: 7.5 } as const;
/** 전시관 바닥 (exhibitWall.ts 의 EXHIBIT 와 같은 자리: z 40~48) */
export const EXHIBIT_PROP_FLOOR = { minX: -4, maxX: 4, minZ: 40, maxZ: 48 };
/** 전시관 문 앞: 드나드는 길 */
export const EXHIBIT_PROP_DOOR = { minX: -0.9, maxX: 0.9, maxZ: 41.4 };

/** 전시관을 넓히면 가구를 놓을 수 있는 바닥도 넓힌다 (exhibitWall.ts 의 setExhibitExpanded 가 부른다) */
export function setExhibitPropFloor(halfW: number, minZ: number, maxZ: number): void {
  EXHIBIT_PROP_FLOOR.minX = -halfW;
  EXHIBIT_PROP_FLOOR.maxX = halfW;
  EXHIBIT_PROP_FLOOR.minZ = minZ;
  EXHIBIT_PROP_FLOOR.maxZ = maxZ;
}
/** 문 앞: 드나드는 길이라 물건을 둘 수 없다 */
export const PROP_DOOR = { minX: 0.6, maxX: 2.2, minZ: 5.9 } as const;
/** 물건을 한 번 톡 누르면 이만큼 돌아간다 */
export const PROP_TURN = Math.PI / 4;

/** 각도를 -π~π 로 */
export function normalizeTurn(r: number): number {
  const t = Math.PI * 2;
  const v = ((((r + Math.PI) % t) + t) % t) - Math.PI;
  return Math.abs(v) < 1e-6 ? 0 : v;
}

/** 돌린 물건이 차지하는 바닥의 반 너비·반 깊이 (방의 x·z 방향) */
export function propExtent(id: PropKind, turn = 0): { hx: number; hz: number } {
  const [w, d] = PROP_INFO[id].half;
  const c = Math.abs(Math.cos(turn));
  const s = Math.abs(Math.sin(turn));
  return { hx: c * w + s * d, hz: s * w + c * d };
}

/** 물건 안쪽 좌표 (dx, dz) 가 방의 어디인가: 물건 자리 (x, z) 에서 turn 만큼 돌려서 */
export function propLocalToRoom(x: number, z: number, turn: number, dx: number, dz: number): { x: number; z: number } {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return { x: x + dx * c + dz * s, z: z - dx * s + dz * c };
}

/** 물건이 바닥 밖이나 벽 속, 문 앞으로 들어가지 않게 자리를 고친다 (각도는 따로) */
export function clampProp(id: PropKind, x: number, z: number, turn = 0): PropPlace {
  const { hx, hz } = propExtent(id, turn);
  // 방보다 큰 쪽은 가운데에 둔다
  const fit = (v: number, min: number, max: number) => (min > max ? (min + max) / 2 : Math.min(max, Math.max(min, v)));
  if (isExhibitProp(id)) {
    // 전시관: 벽 안쪽, 문 앞(-z 쪽 가운데)은 비운다
    const F = EXHIBIT_PROP_FLOOR;
    const D = EXHIBIT_PROP_DOOR;
    let ex = fit(x, F.minX + hx, F.maxX - hx);
    let ez = fit(z, F.minZ + hz, F.maxZ - hz);
    const left = D.minX - hx;
    const right = D.maxX + hx;
    const bottom = D.maxZ + hz;
    if (ex > left && ex < right && ez < bottom) {
      const pushes = [
        { d: ex - left, x: left, z: ez },
        { d: right - ex, x: right, z: ez },
        { d: bottom - ez, x: ex, z: bottom },
      ].sort((a, b) => a.d - b.d);
      ex = pushes[0].x;
      ez = pushes[0].z;
    }
    return { x: ex, z: ez };
  }
  let cx = fit(x, PROP_FLOOR.minX + hx, PROP_FLOOR.maxX - hx);
  let cz = fit(z, PROP_FLOOR.minZ + hz, PROP_FLOOR.maxZ - hz);
  const left = PROP_DOOR.minX - hx;
  const right = PROP_DOOR.maxX + hx;
  const top = PROP_DOOR.minZ - hz;
  if (cx > left && cx < right && cz > top) {
    // 문 앞에 들어오면 가장 가까운 가장자리로 밀어낸다 (밀린 곳도 방 안이어야 한다)
    const pushes = [
      { d: cx - left, x: left, z: cz, ok: left >= PROP_FLOOR.minX + hx },
      { d: right - cx, x: right, z: cz, ok: right <= PROP_FLOOR.maxX - hx },
      { d: cz - top, x: cx, z: top, ok: true },
    ]
      .filter((p) => p.ok)
      .sort((a, b) => a.d - b.d);
    cx = pushes[0].x;
    cz = pushes[0].z;
  }
  return { x: cx, z: cz };
}

/**
 * 가구끼리 겹치는지 볼 때 원을 줄이는 비율. 부딪히는 원은 캐릭터가 비켜 걸을 여유까지 넣어 크므로,
 * 가구끼리는 실제 모양에 가깝게 줄여서 본다 (나란히 붙여 놓을 수 있게).
 */
export const PROP_OVERLAP_SCALE = 0.65;

/**
 * 물건을 (x, z, turn) 에 두면 다른 가구와 겹치는가.
 * 부딪히는 원이 없는 납작한 것(깔개, 방석)은 무엇과도 겹치지 않는다 (가구 밑에 깔 수 있다).
 * @param self 자기 자신의 열쇠 (자기 원은 뺀다)
 * @param others 화실의 부딪히는 원들 (치운 물건은 아주 멀리 있다)
 */
export function propOverlaps(
  kind: PropKind,
  self: string,
  x: number,
  z: number,
  turn: number,
  others: readonly { x: number; z: number; r: number; propId?: string }[],
): boolean {
  for (const c of PROP_INFO[kind].circles) {
    const at = propLocalToRoom(x, z, turn, c.x, c.z);
    for (const o of others) {
      if (o.propId === self) continue;
      if (Math.hypot(o.x - at.x, o.z - at.z) < (c.r + o.r) * PROP_OVERLAP_SCALE) return true;
    }
  }
  return false;
}

/** 다른 가구 위에 올릴 수 있는 물건: 작은 소품과 화분 (깔개처럼 넓은 것은 빼고) */
export function canStackProp(kind: PropKind): boolean {
  const info = PROP_INFO[kind];
  return (info.group === 'small' || info.group === 'plant') && !info.holdToSelect && Math.max(...info.half) <= 0.45;
}

/** 방의 (x, z) 가 가구 (px, pz, turn) 의 윗면 안인가 */
export function onSurface(kind: PropKind, px: number, pz: number, turn: number, x: number, z: number): boolean {
  const surface = PROP_INFO[kind].surface;
  if (!surface) return false;
  // 물건 안쪽 좌표로 되돌린다 (propLocalToRoom 의 거꾸로)
  const dx = x - px;
  const dz = z - pz;
  const c = Math.cos(turn);
  const sn = Math.sin(turn);
  const lx = dx * c - dz * sn;
  const lz = dx * sn + dz * c;
  return Math.abs(lx) <= surface.half[0] && Math.abs(lz) <= surface.half[1];
}

/** 물건이 부딪히는 원들을 모두 감싸는 반지름 (물건 가운데 기준) */
export function propReach(id: PropKind): number {
  return PROP_INFO[id].circles.reduce((m, c) => Math.max(m, Math.hypot(c.x, c.z) + c.r), 0);
}

/**
 * 캐릭터 가까이에서 물건을 놓을 수 있는 가장 가까운 자리.
 * 캐릭터와 겹치지 않을 만큼 떨어져서, 바라보는 쪽부터 둘레를 돌며 찾는다.
 * 방 안(벽·문 앞 제외)이고 다른 물건과 겹치지 않아야 한다. 없으면 null.
 * @param obstacles 다른 물건과 가구의 원 (propId 가 같은 것은 자기 자신이라 뺀다)
 */
export function findPropSpot(
  id: PropKind,
  from: { x: number; z: number },
  heading: number,
  obstacles: readonly { x: number; z: number; r: number; propId?: string }[],
  turn = 0,
): { x: number; z: number } | null {
  const reach = propReach(id);
  const CHARACTER = 0.35;
  const start = Math.max(reach, 0.3) + CHARACTER + 0.15;
  const STEPS = 24;
  for (let d = start; d < 9; d += 0.2) {
    for (let k = 0; k <= STEPS / 2; k++) {
      for (const side of k === 0 || k === STEPS / 2 ? [1] : [1, -1]) {
        const a = heading + side * ((k * Math.PI * 2) / STEPS);
        const x = from.x + Math.sin(a) * d;
        const z = from.z + Math.cos(a) * d;
        const fit = clampProp(id, x, z, turn);
        if (Math.abs(fit.x - x) > 1e-6 || Math.abs(fit.z - z) > 1e-6) continue;
        if (reach > 0 && obstacles.some((o) => o.propId !== id && Math.hypot(o.x - x, o.z - z) < o.r + reach)) continue;
        return { x, z };
      }
    }
  }
  return null;
}

/** 가구 추가로 늘린 복사본은 모두 이만큼까지 */
export const MAX_PROP_COPIES = 40;
const COPY_KEY = /^([a-z-]+?)--([a-z0-9]{1,12})$/;

/** 물건 열쇠의 종류: 처음부터 있던 물건은 그대로, 복사본("crate--k3f9a")은 앞의 종류. 모르는 열쇠면 null. */
export function propKind(key: string): PropKind | null {
  if ((PROP_IDS as readonly string[]).includes(key)) return key as PropId;
  const m = COPY_KEY.exec(key);
  if (!m) return null;
  const kind = m[1] as PropKind;
  return (ALL_PROP_KINDS as readonly string[]).includes(kind) && PROP_INFO[kind].copyable ? kind : null;
}

/** 가구 추가로 늘린 복사본인가 */
export function isPropCopy(key: string): boolean {
  return !(PROP_IDS as readonly string[]).includes(key) && propKind(key) !== null;
}

/** 꾸밈에 적힌 복사본들 */
export function propCopyKeys(decor: AtelierDecor): string[] {
  return Object.keys(decor.props ?? {}).filter(isPropCopy);
}

/** 새 복사본의 열쇠 (겹치지 않게) */
export function newPropCopyKey(kind: PropKind, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (;;) {
    const key = `${kind}--${Math.random().toString(36).slice(2, 8)}`;
    if (!used.has(key) && propKind(key) === kind) return key;
  }
}

/** 물건의 지금 자리 (옮기지 않았으면 처음 자리) */
export function propPlace(decor: AtelierDecor, id: string): PropPlace {
  return decor.props?.[id] ?? PROP_INFO[propKind(id) ?? 'boxes'].home;
}

function parseProps(raw: unknown): Partial<Record<string, PropPlace>> {
  const out: Partial<Record<string, PropPlace>> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  let copies = 0;
  for (const key of Object.keys(raw)) {
    const kind = propKind(key);
    if (!kind) continue;
    const copy = isPropCopy(key);
    if (copy && copies >= MAX_PROP_COPIES) continue;
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v !== 'object' || v === null) continue;
    const { x, z } = v as { x?: unknown; z?: unknown };
    if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z)) continue;
    const { r } = v as { r?: unknown };
    const turn = typeof r === 'number' && Number.isFinite(r) ? normalizeTurn(r) : 0;
    // 치운 표시는 처음부터 있던, 치울 수 있는 물건만 받는다 (복사본은 치우면 지운다)
    const gone = !copy && (v as { gone?: unknown }).gone === true && PROP_INFO[kind].removable === true;
    const off = PROP_INFO[kind].light === true && (v as { off?: unknown }).off === true;
    const onRaw = (v as { on?: unknown }).on;
    const on = canStackProp(kind) && typeof onRaw === 'string' && onRaw !== key && propKind(onRaw) !== null && PROP_INFO[propKind(onRaw)!].surface ? onRaw : null;
    out[key] = { ...clampProp(kind, x, z, turn), ...(turn ? { r: turn } : {}), ...(gone ? { gone: true as const } : {}), ...(off ? { off: true as const } : {}), ...(on ? { on } : {}) };
    if (copy) copies++;
  }
  return out;
}

/** 나만의 물감은 이만큼까지 */
export const MAX_CUSTOM_COLORS = 12;
const HEX_COLOR = /^#[0-9a-f]{6}$/;

/** 저장된 나만의 물감을 읽는다: #rrggbb 만, 겹치지 않게, 정해진 수까지 */
export function parseCustomColors(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const hex = item.toLowerCase();
    if (!HEX_COLOR.test(hex) || out.includes(hex)) continue;
    out.push(hex);
    if (out.length >= MAX_CUSTOM_COLORS) break;
  }
  return out;
}

export const DEFAULT_DECOR: AtelierDecor = {
  version: 1,
  pictures: {
    'back-left': { kind: 'builtin', id: 'hills' },
    'back-large': { kind: 'builtin', id: 'meadow' },
    'back-small-top': { kind: 'builtin', id: 'pink-flowers' },
    'back-small-bottom': { kind: 'builtin', id: 'rose-flowers' },
    'door-near': { kind: 'painting', paintingId: 'sunny-kitten' },
    'door-far': { kind: 'builtin', id: 'lilac-flowers' },
  },
  plants: { 'window-stand': 'leafy' },
  wall: [],
};

const PAINTING_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const WALL_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** 벽 그림을 걸 수 있는 범위 (가운데 자리 기준. 그림 크기를 모르므로 넉넉하게) */
interface WallRange {
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

/** 전시관 벽 (네 벽을 한 줄로 펼친 자리, exhibition.ts 와 같다) */
export const EXHIBIT_RANGE: WallRange = { minZ: 0, maxZ: 64, minY: 0.3, maxY: 3.3 };

/** 포인트로 열 수 있는 것 */
const BASE_UNLOCK_IDS = [
  'exhibition',
  // 전시관 확장 (벽마다 2배)
  'exhibit-expand',
  'brush-good',
  'brush-gogh',
  // 벽지 색 (skins.ts)
  'wall-blush',
  'wall-mint',
  'wall-sky',
  'wall-lavender',
  'wall-peach',
  'wall-lemon',
  'wall-sage',
  'wall-aqua',
  'wall-cloud',
  // 벽지 무늬 (skins.ts)
  'pattern-dots',
  'pattern-hearts',
  'pattern-stars',
  'pattern-flowers',
  'pattern-diamonds',
  'pattern-clouds',
  'pattern-leaves',
  'pattern-moons',
  'pattern-clovers',
  'pattern-paws',
  // 바닥 색 (skins.ts)
  'floor-whitewash',
  'floor-honey',
  'floor-gray',
  'floor-walnut',
] as const;
/** 포인트로 여는 것 (의상은 outfits.ts 의 "outfit-<id>") */
export type BaseUnlockId = (typeof BASE_UNLOCK_IDS)[number];
export type UnlockId = BaseUnlockId | OutfitUnlockId;
export const UNLOCK_IDS: readonly UnlockId[] = [...BASE_UNLOCK_IDS, ...OUTFIT_UNLOCK_IDS];

/** 덤 포인트: 0 이상의 정수만 (너무 큰 값은 자른다) */
/** 포인트를 받은 횟수를 적어 둘 그림 수 (끝없이 늘지 않게) */
export const MAX_EARNED_IDS = 200;
/** 한 그림에서 받을 수 있는 횟수 */
export const MAX_EARNED_TIMES = 9999;

/** 그림마다 포인트를 받은 횟수 */
export function parseEarned(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_EARNED_IDS) break;
    if (!PAINTING_ID.test(id)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) continue;
    out[id] = Math.min(MAX_EARNED_TIMES, Math.floor(value));
  }
  return out;
}

/** 숨결을 불어넣은 그림은 이만큼까지 적는다 */
export const MAX_ALIVE = 200;

export function parseAlive(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const id of raw) {
    if (out.size >= MAX_ALIVE) break;
    if (typeof id === 'string' && PAINTING_ID.test(id)) out.add(id);
  }
  return [...out];
}

export interface BreathBrushes {
  bought: number;
  used: number;
  /** 숨결의 붓으로 칠하기 시작한 그림. 이 그림에만 쓸 수 있고, 이 그림을 완성하면 붓을 다 쓴다 */
  painting?: string;
}

/** 숨결의 붓은 이만큼까지 살 수 있다 */
export const MAX_BREATH_BRUSHES = 9999;

export function parseBreathBrushes(raw: unknown): BreathBrushes | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(MAX_BREATH_BRUSHES, Math.floor(v)) : 0);
  const bought = count((raw as { bought?: unknown }).bought);
  const used = Math.min(bought, count((raw as { used?: unknown }).used));
  const painting = (raw as { painting?: unknown }).painting;
  if (bought <= 0) return null;
  return typeof painting === 'string' && PAINTING_ID.test(painting) && used < bought ? { bought, used, painting } : { bought, used };
}

/** 지금 가진 숨결의 붓 개수 */
export function breathBrushesHeld(decor: Pick<AtelierDecor, 'breathBrushes'>): number {
  const b = decor.breathBrushes;
  return b ? Math.max(0, b.bought - b.used) : 0;
}

/** 숨결의 붓을 살 수 있는가: 한 번에 하나만 가진다 (가진 것을 다 써야 또 산다) */
export function canBuyBreathBrush(decor: Pick<AtelierDecor, 'breathBrushes'>): boolean {
  return breathBrushesHeld(decor) <= 0 && (decor.breathBrushes?.bought ?? 0) < MAX_BREATH_BRUSHES;
}

/** 숨결의 붓을 하나 산다 (포인트는 산 개수로 셈하므로 따로 빼지 않는다). 이미 가지고 있으면 그대로 */
export function buyBreathBrush(decor: AtelierDecor): AtelierDecor {
  if (!canBuyBreathBrush(decor)) return decor;
  const b = decor.breathBrushes ?? { bought: 0, used: 0 };
  return { ...decor, breathBrushes: { bought: b.bought + 1, used: b.used } };
}

/** 숨결의 붓을 쓰기 시작한 그림 (그 그림에만 쓸 수 있다). 가진 붓이 없거나 아직 쓰지 않았으면 null */
export function breathBrushPainting(decor: Pick<AtelierDecor, 'breathBrushes'>): string | null {
  return breathBrushesHeld(decor) > 0 ? (decor.breathBrushes?.painting ?? null) : null;
}

/** 이 그림에서 숨결의 붓을 쓸 수 있는가: 가지고 있고, 아직 쓰지 않았거나 이 그림에 쓰는 중이다 */
export function canUseBreathBrushIn(decor: Pick<AtelierDecor, 'breathBrushes'>, paintingId: string): boolean {
  const painting = breathBrushPainting(decor);
  return breathBrushesHeld(decor) > 0 && (painting === null || painting === paintingId);
}

/**
 * 숨결의 붓으로 이 그림을 칠하기 시작했다: 붓을 이 그림에 묶는다 (이제 이 그림에만 쓴다).
 * 쓸 수 없거나 이미 이 그림에 묶여 있으면 받은 꾸밈을 그대로 돌려준다.
 */
export function startBreathBrush(decor: AtelierDecor, paintingId: string): AtelierDecor {
  if (!PAINTING_ID.test(paintingId) || !canUseBreathBrushIn(decor, paintingId) || breathBrushPainting(decor) === paintingId) return decor;
  return { ...decor, breathBrushes: { ...decor.breathBrushes!, painting: paintingId } };
}

/**
 * 숨결의 붓을 쓴 그림을 다 칠했다: 붓 하나를 쓰고 그 그림에 숨결을 불어넣는다 (붓이 묶인 그림은 풀린다).
 * 가진 붓이 없거나, 붓이 다른 그림에 묶여 있으면 받은 꾸밈을 그대로 돌려준다.
 * 이미 숨결이 깃든 그림이면 붓을 쓰지 않고, 이 그림에 묶여 있었으면 풀어 준다 (다른 그림에 쓸 수 있게).
 */
export function breatheIntoPainting(decor: AtelierDecor, paintingId: string): AtelierDecor {
  if (!canUseBreathBrushIn(decor, paintingId)) return decor;
  const b = decor.breathBrushes!;
  const alive = setPaintingAlive(decor, paintingId, true);
  if (alive === decor) return b.painting ? { ...decor, breathBrushes: { bought: b.bought, used: b.used } } : decor;
  return { ...alive, breathBrushes: { bought: b.bought, used: b.used + 1 } };
}

/** 숨결을 불어넣은 그림인가 (전시관에 걸면 움직인다) */
export function isPaintingAlive(decor: Pick<AtelierDecor, 'alive'>, paintingId: string): boolean {
  return decor.alive?.includes(paintingId) ?? false;
}

/**
 * 그림에 숨결을 불어넣거나(on) 거둔다(off). 거두면 움직이지 않는 그림으로 돌아간다.
 * 바뀐 것이 없으면 받은 꾸밈을 그대로 돌려준다.
 */
export function setPaintingAlive(decor: AtelierDecor, paintingId: string, on: boolean): AtelierDecor {
  const now = isPaintingAlive(decor, paintingId);
  if (now === on || !PAINTING_ID.test(paintingId)) return decor;
  const alive = on ? [...(decor.alive ?? []), paintingId] : (decor.alive ?? []).filter((id) => id !== paintingId);
  if (alive.length > MAX_ALIVE) return decor;
  const next: AtelierDecor = { ...decor, alive };
  if (alive.length === 0) delete next.alive;
  return next;
}

/** 그림을 완성해 포인트를 받았다고 적는다 (한 번 더 쌓는다) */
export function addEarned(decor: AtelierDecor, paintingId: string, alreadyCounted = 0): AtelierDecor {
  const earned = { ...decor.earned };
  if (!PAINTING_ID.test(paintingId) || (!(paintingId in earned) && Object.keys(earned).length >= MAX_EARNED_IDS)) return decor;
  // alreadyCounted: 적어 두지 않았어도 이미 받은 것으로 치는 횟수 (횟수를 적기 전에 완성해 작품집에 있는 그림은 1)
  earned[paintingId] = Math.min(MAX_EARNED_TIMES, Math.max(earned[paintingId] ?? 0, alreadyCounted) + 1);
  return { ...decor, earned };
}

export function parseBonus(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(1_000_000, Math.floor(raw));
}

/** 전시관이 지금 넓혀져 있는가: 확장을 샀고, 다시 줄여 두지 않았다 */
export function exhibitExpandedOf(decor: Pick<AtelierDecor, 'unlocks' | 'exhibitSmall'>): boolean {
  return (decor.unlocks?.includes('exhibit-expand') ?? false) && !decor.exhibitSmall;
}

function parseUnlocks(raw: unknown): UnlockId[] {
  if (!Array.isArray(raw)) return [];
  return UNLOCK_IDS.filter((id) => raw.includes(id));
}

function parseWall(raw: unknown, range: WallRange = GALLERY_WALL): WallPicture[] {
  if (!Array.isArray(raw)) return [];
  const wall: WallPicture[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (wall.length >= MAX_WALL_PICTURES) break;
    if (typeof item !== 'object' || item === null) continue;
    const v = item as Record<string, unknown>;
    if (typeof v.id !== 'string' || !WALL_ID.test(v.id) || seen.has(v.id)) continue;
    if (typeof v.paintingId !== 'string' || !PAINTING_ID.test(v.paintingId)) continue;
    if (typeof v.z !== 'number' || typeof v.y !== 'number' || !Number.isFinite(v.z) || !Number.isFinite(v.y)) continue;
    const frame = (FRAME_KINDS as readonly unknown[]).includes(v.frame) ? (v.frame as FrameKind) : 'wood';
    const size = (WALL_SIZE_KINDS as readonly unknown[]).includes(v.size) && v.size !== 'medium' ? (v.size as WallPictureSizeKind) : undefined;
    const scale = typeof v.scale === 'number' && Number.isFinite(v.scale) && Math.abs(v.scale - 1) > 1e-3 ? clampScale(v.scale) : undefined;
    // 그림의 비율을 여기서는 모르므로, 가장 작은 그림이어도 벽 안에 들도록만 고친다
    const z = Math.min(range.maxZ, Math.max(range.minZ, v.z));
    const y = Math.min(range.maxY, Math.max(range.minY, v.y));
    seen.add(v.id);
    wall.push({ id: v.id, paintingId: v.paintingId, frame, ...(size ? { size } : {}), ...(scale ? { scale } : {}), z, y });
  }
  return wall;
}
const STORAGE_KEY = 'metelier.decor';
/** 꾸밈을 마지막으로 바꾼 때 (동기화가 어느 쪽이 새것인지 가리는 데 쓴다). 한 번도 바꾸지 않았으면 없다. */
const UPDATED_KEY = 'metelier.decor.updatedAt';
/** 조각마다 바꾼 때의 기록 (decorMerge.ts). 다른 기기의 꾸밈과 조각 단위로 합치는 데 쓴다. */
const STAMPS_KEY = 'metelier.decor.stamps';

function parsePicture(raw: unknown): PictureRef | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (value.kind === 'builtin' && (BUILTIN_PICTURES as readonly unknown[]).includes(value.id)) {
    return { kind: 'builtin', id: value.id as BuiltinPicture };
  }
  if (value.kind === 'painting' && typeof value.paintingId === 'string' && PAINTING_ID.test(value.paintingId)) {
    return { kind: 'painting', paintingId: value.paintingId };
  }
  return null;
}

/** 저장된 값을 믿을 수 있는 꾸밈 데이터로 고친다. 빠졌거나 잘못된 자리는 기본값으로 채운다. */
export function normalizeDecor(raw: unknown): AtelierDecor {
  const source =
    typeof raw === 'object' && raw !== null
      ? (raw as {
          pictures?: unknown;
          plants?: unknown;
          wall?: unknown;
          colors?: unknown;
          props?: unknown;
          exhibit?: unknown;
          unlocks?: unknown;
          wallpaper?: unknown;
          wallPattern?: unknown;
          floor?: unknown;
          outfit?: unknown;
          exhibitSmall?: unknown;
          bonusPoints?: unknown;
          earned?: unknown;
          alive?: unknown;
          breathBrushes?: unknown;
        })
      : {};
  const saved = source.pictures ?? {};
  const pictures = { ...DEFAULT_DECOR.pictures };
  const plants = { ...DEFAULT_DECOR.plants };
  if (typeof source.plants === 'object' && source.plants !== null) {
    for (const slot of PLANT_SLOTS) {
      const kind = (source.plants as Record<string, unknown>)[slot];
      if ((PLANT_KINDS as readonly unknown[]).includes(kind)) plants[slot] = kind as PlantKind;
    }
  }
  if (typeof saved === 'object' && saved !== null) {
    for (const slot of PICTURE_SLOTS) {
      const picture = parsePicture((saved as Record<string, unknown>)[slot]);
      if (picture) pictures[slot] = picture;
    }
  }
  const colors = parseCustomColors(source.colors);
  const props = parseProps(source.props);
  const exhibit = parseWall(source.exhibit, EXHIBIT_RANGE);
  const unlocks = parseUnlocks(source.unlocks);
  const breathBrushes = parseBreathBrushes(source.breathBrushes);
  return {
    version: 1,
    pictures,
    plants,
    wall: parseWall(source.wall),
    ...(colors.length ? { colors } : {}),
    ...(Object.keys(props).length ? { props } : {}),
    ...(exhibit.length ? { exhibit } : {}),
    ...(unlocks.length ? { unlocks } : {}),
    ...(isWallpaperId(source.wallpaper) && source.wallpaper !== 'plaster' ? { wallpaper: source.wallpaper } : {}),
    ...(parseWallPattern(source.wallPattern) ? { wallPattern: parseWallPattern(source.wallPattern) } : {}),
    ...(isFloorId(source.floor) && source.floor !== 'wood' ? { floor: source.floor } : {}),
    ...(Object.keys(parseOutfit(source.outfit)).length ? { outfit: parseOutfit(source.outfit) } : {}),
    ...(source.exhibitSmall === true ? { exhibitSmall: true as const } : {}),
    ...(parseBonus(source.bonusPoints) ? { bonusPoints: parseBonus(source.bonusPoints) } : {}),
    ...(Object.keys(parseEarned(source.earned)).length ? { earned: parseEarned(source.earned) } : {}),
    ...(parseAlive(source.alive).length ? { alive: parseAlive(source.alive) } : {}),
    ...(breathBrushes ? { breathBrushes } : {}),
  };
}

export function loadDecor(): AtelierDecor {
  try {
    return normalizeDecor(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return normalizeDecor(null);
  }
}

/**
 * 꾸밈을 저장한다.
 * @param fromSync 동기화가 서버에서 받아 쓰는 중이면 그때의 시각. 바뀌었다고 알리지 않는다.
 */
export function saveDecor(decor: AtelierDecor, fromSync?: { updatedAt: number; stamps: DecorStamps }): void {
  const now = Date.now();
  // 직접 꾸민 것이면 바뀐 조각을 기록하고, 동기화가 쓰는 것이면 합친 기록을 그대로 둔다
  const stamps = fromSync ? fromSync.stamps : stampChanges(loadDecor(), decor, loadDecorStamps(), now);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(decor));
    localStorage.setItem(UPDATED_KEY, String(fromSync?.updatedAt ?? now));
    localStorage.setItem(STAMPS_KEY, JSON.stringify(stamps));
  } catch {
    // 저장할 수 없는 환경이면 이번 접속 동안만 유지된다.
  }
  if (fromSync) notifyRemoteApplied(new Set(['decor']));
  else notifyLocalChange('decor', 'main');
}

/** 조각마다 바꾼 때의 기록 */
export function loadDecorStamps(): DecorStamps {
  try {
    return normalizeStamps(JSON.parse(localStorage.getItem(STAMPS_KEY) ?? 'null'));
  } catch {
    return normalizeStamps(null);
  }
}

/** 꾸밈을 마지막으로 바꾼 때. 한 번도 바꾸지 않았으면 0 */
export function decorUpdatedAt(): number {
  try {
    const value = Number(localStorage.getItem(UPDATED_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/** 꾸밈을 처음 상태로 되돌린다 (다른 사람이 같은 브라우저에서 로그인할 때). */
export function resetDecor(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(UPDATED_KEY);
    localStorage.removeItem(STAMPS_KEY);
  } catch {
    // 지울 수 없으면 그대로 둔다.
  }
}
