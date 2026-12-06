import * as THREE from 'three';
import type { AliveMaps } from './alivePicture';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import {
  clampOnWall,
  clampProp,
  isPropCopy,
  isExhibitProp,
  propCopyKeys,
  propKind,
  propLocalToRoom,
  DEFAULT_DECOR,
  PROP_INFO,
  propPlace,
  type PropId,
  type PropKind,
  FRAME_BORDER,
  GALLERY_WALL,
  resizeRange,
  wallPictureSize,
  type AtelierDecor,
  type FrameKind,
  type PictureRef,
  type PictureSlot,
  type PlantKind,
  type PlantSlot,
  type WallPicture,
} from './decor';
import type { WallImage } from './wallImages';
import { WALLPAPERS, type FloorId, type WallPattern, type WallpaperId } from './skins';
import { FLOOR_TILE, floorTexture, patternTileScale, WALLPAPER_TILE, wallpaperTexture } from './skinTextures';
import type { Box3D, Ground, WalkArea } from './movement';
import { curtainGeometry, lathe, roundedBox, smoothProfile } from './shapes';
import {
  bookSpineTexture,
  edgeShadeTexture,
  flowerPainting,
  landscapePainting,
  linenTexture,
  petalTexture,
  plasterTexture,
  radialTexture,
  rugTexture,
  seededRandom,
  skyTexture,
  woodFloorTexture,
} from './textures';

export type Hotspot3DId = 'easel' | 'stool' | 'window' | 'bookshelf' | 'plant' | 'camera' | 'gallery-wall' | 'palette' | 'speaker' | 'exhibit-door' | 'exhibit-back';

/** 그림 벽에 걸 그림 한 점: 자리와 액자, 그리고 불러온 그림 */
export interface WallPictureView {
  picture: WallPicture;
  image: WallImage;
  /** 생명이 깃든 그림의 움직임 지도 (alivePicture.ts). 전시관에서만 쓴다 */
  alive?: AliveMaps | null;
}

/** 캐릭터가 자리를 잡고 하는 활동: 그림 그리기, 차 마시기, 책 읽기, 가구 추가로 놓은 의자·소파에서 쉬기 */
export type Activity = 'paint' | 'tea' | 'read' | 'rest';

/** 활동을 하는 자리 */
export interface Seat {
  /** 앉기 전에 걸어가서 서는 자리 */
  approach: Ground;
  /** 앉았을 때 엉덩이가 놓이는 자리 */
  seat: THREE.Vector3;
  /** 앉았을 때 바라보는 방향 (y 축 회전) */
  heading: number;
}

export interface Hotspot3D {
  id: Hotspot3DId;
  label: string;
  icon: string;
  /** 표시를 띄울 자리 */
  position: THREE.Vector3;
  /** false 면 아직 준비 중인 활동 */
  available: boolean;
}

/**
 * 3D 화실. 화실 화면(3인칭 시점)과 색칠 화면 배경(이젤 앞 시점)이 같은 함수로 방을 만든다 (R9).
 * 단위는 미터, 바닥은 y = 0, 창문이 있는 벽은 -z 쪽이다.
 * 방은 사방과 천장이 막혀 있어, 방 밖은 창문으로만 보인다. 캐릭터는 방 끝에서 끝까지 걸을 수 있다.
 */
export interface AtelierRoom extends WalkArea {
  group: THREE.Group;
  /** 카메라가 머물 수 있는 범위 (방 안쪽). 이 밖으로 나가면 벽 너머가 보인다. */
  cameraBox: Box3D;
  /** 입장할 때 걸어 들어오는 출발점과 도착점 */
  entry: Ground;
  spawn: Ground;
  /** 활동별 자리: 이젤 앞 의자, 창가 방석, 책장 옆 방석 */
  seats: Record<Activity, Seat>;
  /** 책을 고르러 가서 서는 책장 앞 */
  bookshelfFront: Ground;
  /** 이젤 위의 캔버스 판. 색칠 화면에서는 이 판 자리에 종이가 겹쳐진다. */
  board: THREE.Mesh;
  /** 캔버스 판의 가로세로 비율을 그림에 맞춘다. */
  setBoardAspect(aspect: number): void;
  /** 이젤의 캔버스에 그림을 올린다 (칠하던 그림). null 이면 빈 캔버스. 텍스처는 부르는 쪽이 정리한다. */
  setBoardPicture(texture: THREE.Texture | null, aspect?: number): void;
  hotspots: Hotspot3D[];
  /** 그 자리의 화분을 다른 화분으로 바꾼다 (꾸미기). */
  setPlant(slot: PlantSlot, kind: PlantKind): void;
  /** 그림 벽(이젤 왼쪽 벽)의 안쪽 면의 x */
  galleryWallX: number;
  /** 그림 벽에 건 그림들을 새로 건다. 그림의 텍스처는 부르는 쪽이 갖고 있다가 정리한다. */
  setWallPictures(items: WallPictureView[]): void;
  /** 옮길 수 있는 물건을 바닥의 (x, z) 로 옮긴다. 바닥 밖으로는 나가지 않게 고친 자리를 돌려준다. */
  moveProp(id: string, x: number, z: number, turn?: number): { x: number; z: number };
  /** 물건의 지금 자리 */
  propPosition(id: string): { x: number; z: number; r: number };
  /** 물건을 치우거나(보이지 않고 부딪히지 않는다) 다시 놓는다 */
  setPropGone(id: string, gone: boolean): void;
  /** 가구 추가로 늘린 복사본을 놓는다 ("crate--abc123"). 이미 있거나 만들 수 없으면 false. */
  addPropCopy(key: string): boolean;
  /** 조명 가구를 켜거나 끈다 (조명이 아니면 아무 일도 하지 않는다) */
  setPropLight(key: string, on: boolean): void;
  /** 조명 가구가 켜져 있는가 */
  isPropLightOn(key: string): boolean;
  /** 복사본을 치운다 (처음부터 있던 물건은 setPropGone 으로 치운다) */
  removePropCopy(key: string): void;
  /** 물건을 다른 가구 윗면 높이 y 에 올린다 (0 이면 바닥). 올린 물건은 바닥에서 부딪히지 않는다. */
  setPropElevation(key: string, y: number): void;
  /** 물건이 올라가 있는 높이 (바닥이면 0) */
  propElevation(key: string): number;
  /** 지금 화실에 있는 물건들의 열쇠 (복사본 포함) */
  propKeys(): string[];
  /** 가구 모형을 하나 따로 만든다 (화실에 놓지 않는다. 가구 추가 창의 그림을 그리는 데 쓴다). 만들 수 없는 종류면 null. */
  makePropModel(kind: PropKind): THREE.Group | null;
  /** 옮길 수 있는 물건들 (누른 곳 찾기에 쓴다). 물건마다 userData.propId 가 있다. */
  propObjects: THREE.Object3D[];
  /** 고른 물건을 살짝 들어 올리고 바닥에 고리를 둘러 보여 준다. null 이면 내려놓는다. */
  highlightProp(id: string | null): void;
  /** 벽에 건 그림을 옮긴다. 벽 밖으로 나가지 않게 고친 자리를 돌려준다. */
  moveWallPicture(id: string, z: number, y: number): { z: number; y: number } | null;
  /** 벽에 건 그림의 크기 (액자 테두리 빼고) */
  wallPictureRect(id: string): { z: number; y: number; w: number; h: number } | null;
  /** 광선이 맞히는 벽 그림. 없으면 null. */
  wallPictureAt(raycaster: THREE.Raycaster): string | null;
  /** 고른 그림을 살짝 앞으로 내밀어 표시한다. */
  highlightWallPicture(id: string | null): void;
  /** 모서리를 끄는 동안 그림을 ratio 배로 키워(줄여) 보여 준다. 1 이면 원래대로 */
  previewWallPictureScale(id: string, ratio: number): void;
  /** 액자 네 모서리의 방 안 자리 (왼쪽 아래부터 시계 반대 방향) */
  wallPictureCorners(id: string): THREE.Vector3[] | null;
  /** 가운데를 그대로 두고 키우거나 줄일 수 있는 배율의 범위 (지금 크기 기준) */
  wallPictureResizeRange(id: string): { min: number; max: number } | null;
  /** 전시관으로 가는 투명 문 (누르면 전시관으로 간다) */
  exhibitDoor: THREE.Object3D;
  /** 문 앞에 서는 자리 (전시관에서 돌아오면 여기에 선다) */
  exhibitDoorFront: Ground;
  /** 전시관을 열었는가: 닫혀 있으면 뿌연 유리에 줄을 쳐 막아 둔다 */
  setExhibitOpen(open: boolean): void;
  /** 전시관 가구를 담은 묶음 (전시관 쪽에 붙인다) */
  exhibitPropGroup: THREE.Group;
  /** 벽지와 바닥을 바꾼다 (꾸미기) */
  setWallpaper(id: WallpaperId, pattern?: WallPattern | null): void;
  setFloor(id: FloorId): void;
  /** 움직이는 것(창밖 꽃잎, 등불의 흔들림)을 한 프레임만큼 진행한다. */
  update(dt: number): void;
  dispose(): void;
}

/** 외곽선을 그리지 않을 재질로 표시한다 (투명한 것, 빛 번짐, 그림자 얼룩처럼 형태가 없는 것). */
/** 액자 네 모서리의 방 안 자리 (왼쪽 아래부터 시계 반대 방향). 액자 앞면보다 조금 앞 */
export function pictureCorners(item: { group: THREE.Group; w: number; h: number; border: number }): THREE.Vector3[] {
  item.group.updateMatrixWorld(true);
  const hw = (item.w + item.border) / 2;
  const hh = (item.h + item.border) / 2;
  return [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([x, y]) => item.group.localToWorld(new THREE.Vector3(x, y, 0.07)));
}

export function noOutline<T extends THREE.Material>(material: T): T {
  material.userData.outlineParameters = { visible: false };
  return material;
}

/** 화실을 그리는 렌더러의 공통 설정: 부드러운 그림자와, 밝은 곳이 하얗게 날아가지 않는 색 처리 */
export function configureRenderer(renderer: THREE.WebGLRenderer): void {
  // 외곽선 효과가 화면을 두 번 그리므로, 고해상도 화면에서도 1.5배까지만 그린다
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;
}

/**
 * 물체 둘레에 가는 갈색 선을 두르는 효과. 색칠 그림의 선화와 어울리는 일러스트 느낌을 낸다.
 * renderer.render 대신 이 효과의 render 로 그린다.
 */
export function createOutline(renderer: THREE.WebGLRenderer): OutlineEffect {
  return new OutlineEffect(renderer, { defaultThickness: 0.0022, defaultColor: [0.42, 0.3, 0.22], defaultAlpha: 0.85 });
}

// 방 크기. 뒤쪽(-z)에 창문 벽이, 앞쪽(+z)에 문이 있는 벽이 있다.
const ROOM = { halfW: 4, back: -3, front: 7.5, height: 3.3 };
const WINDOW = { x0: 0.25, x1: 3.6, y0: 0.72, y1: 2.98 };
/** 이젤이 처음 놓인 방향 (자리는 decor 의 PROP_INFO.easel.home) */
const EASEL = { turn: 0.24 };
const BOARD_HEIGHT = 0.78;
/** 앞벽에 있는 문의 가운데 x */
const DOOR_X = 1.4;
/** 전시관으로 가는 투명 문: 앞벽을 바라볼 때 오른쪽 끝 (액자 두 점 너머, -x 쪽 구석 가까이) */
const EXHIBIT_DOOR = { x: -3.05, halfW: 0.4, height: 2.25 };

const WOOD = 0xd9a56c;
const WOOD_DARK = 0xb9793f;
const WOOD_LIGHT = 0xe9bf8c;
const CREAM = 0xfff6ea;
/** 전시관 조각상 색: 검정에 가까운 짙은 색 (흰 받침 위에서 또렷하게 보인다) */
const STATUE = 0x1b1a19;
/** 받침돌처럼 조각상의 어두운 부분을 조금 밝게 (모양이 뭉개지지 않게) */
const STATUE_LIGHT = 0x2c2a28;
const LEAF = [0x7cb86a, 0x8fc97c, 0x6aa85a, 0x9bd08a];
const BLOSSOM = [0xf9c5d8, 0xfbd3e1, 0xf7b3cc, 0xfde0ea];
const PASTELS = [0x6fb7e9, 0xf48fb1, 0xf9d65c, 0x7cb86a, 0xb388eb, 0xf4a24c, 0x5cc8b8, 0xfff8e7, 0xf9c5d8, 0x9fc5e8];

/**
 * 기획 참고 이미지(docs/reference/atelier-room.webp)의 화실을 코드로 만든 3D 방.
 * 모양은 도형과 곡면을 조합하고, 텍스처는 캔버스에 그려서 만든다.
 * 실제 3D 모델(GLB)이 준비되면 소품별로 모델을 불러오도록 바꾸면 된다.
 * @param decor 꾸민 상태. 같은 값을 주면 화실 화면과 색칠 화면 배경이 똑같이 그려진다.
 */
export function buildAtelierRoom(decor: AtelierDecor = DEFAULT_DECOR): AtelierRoom {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const materials = new Map<string, THREE.Material>();
  const random = seededRandom(11);

  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  /** 같은 색과 설정의 재질은 하나를 함께 쓴다. */
  const mat = (color: number, options: THREE.MeshStandardMaterialParameters = {}): THREE.Material => {
    const { map, ...rest } = options;
    const key = `${color}:${map?.uuid ?? ''}:${JSON.stringify(rest)}`;
    let m = materials.get(key);
    if (!m) {
      m = keep(new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...options }));
      materials.set(key, m);
    }
    return m;
  };
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = group): THREE.Mesh => {
    keep(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const at = <T extends THREE.Object3D>(object: T, x: number, y: number, z: number): T => {
    object.position.set(x, y, z);
    return object;
  };
  /** 모서리가 둥근 상자 */
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, parent?: THREE.Object3D, radius = 0.015) =>
    at(add(roundedBox(w, h, d, radius), mat(color), parent), x, y, z);
  const cylinder = (rTop: number, rBottom: number, h: number, color: number, x: number, y: number, z: number, parent?: THREE.Object3D) =>
    at(add(new THREE.CylinderGeometry(rTop, rBottom, h, 24), mat(color), parent), x, y, z);
  const ball = (r: number, color: number, x: number, y: number, z: number, parent?: THREE.Object3D) =>
    at(add(new THREE.SphereGeometry(r, 18, 12), mat(color), parent), x, y, z);
  /** 단면을 돌려 만든 둥근 물건 */
  const turned = (profile: [number, number][], material: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) =>
    at(add(lathe(profile), material, parent), x, y, z);
  function addGroup(x: number, y: number, z: number, parent: THREE.Object3D): THREE.Group {
    const g = at(new THREE.Group(), x, y, z);
    parent.add(g);
    return g;
  }

  // ── 텍스처 ─────────────────────────────────────
  const { halfW, back, front, height } = ROOM;
  const depth = front - back;
  const midZ = (front + back) / 2;
  const floorTex = keep(woodFloorTexture(halfW, depth / 4.5));
  const wallTex = keep(plasterTexture(3, 1.2));
  const sideWallTex = keep(plasterTexture(3.4, 1.2));
  const linen = keep(linenTexture(6));
  const spine = keep(bookSpineTexture());
  const shade = keep(edgeShadeTexture());
  const blob = keep(radialTexture('rgba(90, 55, 25, 0.42)', 'rgba(90, 55, 25, 0)'));
  const wallMat = mat(0xffffff, { map: wallTex, roughness: 0.95 });
  const sideWallMat = mat(0xffffff, { map: sideWallTex, roughness: 0.95 });
  const fabric = (color: number) => mat(color, { map: linen, roughness: 1 });

  /** 바닥에 깔리는 부드러운 그림자: 가구가 바닥에 붙어 보이게 한다. */
  const shadeMat = noOutline(keep(new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })));
  /** 벽과 바닥, 벽과 벽이 만나는 구석의 음영 */
  const edgeMat = noOutline(keep(new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  const edge = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number, rz = 0) => {
    const plane = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), edgeMat);
    plane.position.set(x, y, z);
    plane.rotation.set(rx, ry, rz, 'YXZ');
    plane.renderOrder = 1;
    group.add(plane);
  };

  /** 잎이 달린 화분. 납작한 잎 여러 장을 방사형으로 꽂는다. */
  const plant = (x: number, y: number, z: number, s: number, parent?: THREE.Object3D, leaves = 16) => {
    const g = addGroup(x, y, z, parent ?? group);
    turned(
      [[0, 0], [0.17 * s, 0], [0.2 * s, 0.03 * s], [0.25 * s, 0.34 * s], [0.27 * s, 0.38 * s], [0.24 * s, 0.4 * s], [0.22 * s, 0.3 * s], [0, 0.3 * s]],
      mat(0xf7f3ec, { roughness: 0.6 }),
      0, 0, 0, g,
    );
    // 흙: 화분 안쪽 바닥보다 위에 떠 있어 겹치지 않는다
    cylinder(0.21 * s, 0.21 * s, 0.02 * s, 0x7a5a3f, 0, 0.35 * s, 0, g).castShadow = false;
    for (let k = 0; k < leaves; k++) {
      const ring = k / leaves;
      const a = k * 2.4;
      const lean = 0.25 + ring * 1.05;
      const len = (0.34 + random() * 0.2) * s;
      const leaf = add(new THREE.SphereGeometry(1, 10, 8), mat(LEAF[k % LEAF.length]), g);
      leaf.scale.set(len * 0.42, len, len * 0.1);
      // 잎의 뿌리 쪽이 화분 가운데에 오도록 기울여 놓는다
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.38 * s, 0);
      pivot.rotation.set(0, a, 0);
      const arm = new THREE.Group();
      arm.rotation.x = lean;
      leaf.position.y = len * 0.95;
      g.add(pivot);
      pivot.add(arm);
      arm.add(leaf);
    }
    return g;
  };
  /** 아래로 늘어지는 덩굴 */
  const vine = (x: number, y: number, z: number, length: number, parent?: THREE.Object3D) => {
    const sway = random() * 6;
    for (let k = 0; k * 0.075 < length; k++) {
      const leaf = ball(0.05 - k * 0.0012, LEAF[k % LEAF.length], x + Math.sin(k * 1.3 + sway) * 0.04, y - k * 0.075, z + Math.cos(k * 1.7 + sway) * 0.025, parent);
      leaf.scale.set(1, 0.7, 0.45);
      leaf.rotation.z = Math.sin(k * 2.1) * 0.8;
      leaf.castShadow = false;
    }
  };
  /** 벽에 건 액자. normal 은 그림이 바라보는 방향 (+1: 방 앞쪽, -1: 방 뒤쪽) */
  const frame = (x: number, y: number, z: number, w: number, h: number, picture: THREE.Texture, normal: 1 | -1 = 1) => {
    keep(picture);
    box(w + 0.13, h + 0.13, 0.06, WOOD, x, y, z + normal * 0.03, undefined, 0.02);
    box(w + 0.04, h + 0.04, 0.062, 0xfffaf2, x, y, z + normal * 0.032, undefined, 0.004);
    const canvas = add(new THREE.PlaneGeometry(w, h), mat(0xffffff, { map: picture, roughness: 1 }));
    canvas.castShadow = false;
    canvas.position.set(x, y, z + normal * 0.065);
    if (normal < 0) canvas.rotation.y = Math.PI;
  };

  // ── 바닥, 벽, 천장 ─────────────────────────────
  const floorMat = mat(0xffffff, { map: floorTex, roughness: 0.7 }) as THREE.MeshStandardMaterial;
  const floor = add(new THREE.BoxGeometry(halfW * 2, 0.2, depth), floorMat);
  floor.position.set(0, -0.1, midZ);
  floor.castShadow = false;
  // 천장: 벽지를 바꾸면 같은 색 계열로 바뀐다 (다른 크림색 물건과 재질을 함께 쓰지 않는다)
  const ceilingMat = keep(new THREE.MeshStandardMaterial({ color: CREAM, roughness: 0.82 }));
  at(add(new THREE.BoxGeometry(halfW * 2 + 0.4, 0.2, depth + 0.4), ceilingMat), 0, height + 0.1, midZ);
  // ── 벽지와 바닥 (꾸미기: skins.ts) ──────────────
  let wallSkin: THREE.Texture | null = null;
  let floorSkin: THREE.Texture | null = null;
  /** 벽지를 바꾼다: 네 벽 모두 같은 색과 무늬, 천장도 같은 색 계열로 (무늬 한 장의 크기는 미터로 정한다) */
  const setWallpaper = (id: WallpaperId, pattern?: WallPattern | null) => {
    const t = wallpaperTexture(id, pattern);
    const k = patternTileScale(pattern);
    const [tw, th] = [WALLPAPER_TILE[0] * k, WALLPAPER_TILE[1] * k];
    ceilingMat.color.setHex(WALLPAPERS[id].ceiling);
    t.repeat.set(1 / tw, 1 / th);
    for (const m of [wallMat, sideWallMat] as THREE.MeshStandardMaterial[]) {
      m.map = t;
      m.needsUpdate = true;
    }
    wallSkin?.dispose();
    wallSkin = t;
  };
  /** 바닥을 바꾼다 (바닥 판 하나에 무늬를 되풀이해 깐다) */
  const setFloor = (id: FloorId) => {
    const t = floorTexture(id);
    const [tw, th] = FLOOR_TILE;
    t.repeat.set((halfW * 2) / tw, depth / th);
    floorMat.map = t;
    floorMat.needsUpdate = true;
    floorSkin?.dispose();
    floorSkin = t;
  };
  setWallpaper(decor.wallpaper ?? 'plaster', decor.wallPattern);
  setFloor(decor.floor ?? 'wood');
  disposables.push({ dispose: () => (wallSkin?.dispose(), floorSkin?.dispose()) });
  // 창문이 있는 뒷벽: 창 둘레를 네 조각으로 막는다
  const winW = WINDOW.x1 - WINDOW.x0;
  const winH = WINDOW.y1 - WINDOW.y0;
  const winX = (WINDOW.x0 + WINDOW.x1) / 2;
  const winY = (WINDOW.y0 + WINDOW.y1) / 2;
  /**
   * 벽 한 조각. 무늬 좌표를 방 안의 실제 길이(미터)로 맞춘다: 창문 둘레처럼 여러 조각으로 나눈 벽도
   * 무늬(벽지 줄무늬 등)가 조각마다 늘어나거나 어긋나지 않고 한 장처럼 이어진다.
   */
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number, material = wallMat) => {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const pos = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + x;
      const wy = pos.getY(i) + y;
      const wz = pos.getZ(i) + z;
      if (Math.abs(normal.getZ(i)) > 0.5) uv.setXY(i, wx, wy);
      else if (Math.abs(normal.getX(i)) > 0.5) uv.setXY(i, wz, wy);
      else uv.setXY(i, wx, wz);
    }
    uv.needsUpdate = true;
    return at(add(geometry, material), x, y, z);
  };
  wall(WINDOW.x0 + halfW, height, 0.2, (-halfW + WINDOW.x0) / 2, height / 2, back - 0.1);
  wall(halfW - WINDOW.x1, height, 0.2, (halfW + WINDOW.x1) / 2, height / 2, back - 0.1);
  wall(winW, WINDOW.y0, 0.2, winX, WINDOW.y0 / 2, back - 0.1);
  wall(winW, height - WINDOW.y1, 0.2, winX, (height + WINDOW.y1) / 2, back - 0.1);
  wall(0.2, height, depth + 0.4, -halfW - 0.1, height / 2, midZ, sideWallMat);
  wall(0.2, height, depth + 0.4, halfW + 0.1, height / 2, midZ, sideWallMat);
  // 앞벽: 전시관 문 자리를 비운다
  {
    const left = EXHIBIT_DOOR.x - EXHIBIT_DOOR.halfW;
    const right = EXHIBIT_DOOR.x + EXHIBIT_DOOR.halfW;
    wall(left + halfW + 0.2, height, 0.2, (-halfW - 0.2 + left) / 2, height / 2, front + 0.1);
    wall(halfW - right + 0.2, height, 0.2, (right + halfW + 0.2) / 2, height / 2, front + 0.1);
    wall(right - left, height - EXHIBIT_DOOR.height, 0.2, EXHIBIT_DOOR.x, (height + EXHIBIT_DOOR.height) / 2, front + 0.1);
  }
  // 걸레받이
  box(WINDOW.x0 + halfW, 0.13, 0.04, WOOD_LIGHT, (-halfW + WINDOW.x0) / 2, 0.065, back + 0.02);
  box(halfW - WINDOW.x1, 0.13, 0.04, WOOD_LIGHT, (halfW + WINDOW.x1) / 2, 0.065, back + 0.02);
  box(0.04, 0.13, depth, WOOD_LIGHT, -halfW + 0.02, 0.065, midZ);
  box(0.04, 0.13, depth, WOOD_LIGHT, halfW - 0.02, 0.065, midZ);
  box(EXHIBIT_DOOR.x - EXHIBIT_DOOR.halfW + halfW, 0.13, 0.04, WOOD_LIGHT, (-halfW + EXHIBIT_DOOR.x - EXHIBIT_DOOR.halfW) / 2, 0.065, front - 0.02);
  box(halfW - EXHIBIT_DOOR.x - EXHIBIT_DOOR.halfW, 0.13, 0.04, WOOD_LIGHT, (halfW + EXHIBIT_DOOR.x + EXHIBIT_DOOR.halfW) / 2, 0.065, front - 0.02);
  // 구석의 음영: 바닥 가장자리와 벽 위쪽(천장 밑)
  const band = 0.6;
  edge(halfW * 2, band, 0, 0.02, back + band / 2, -Math.PI / 2, 0);
  edge(halfW * 2, band, 0, 0.02, front - band / 2, -Math.PI / 2, Math.PI);
  edge(depth, band, -halfW + band / 2, 0.02, midZ, -Math.PI / 2, Math.PI / 2);
  edge(depth, band, halfW - band / 2, 0.02, midZ, -Math.PI / 2, -Math.PI / 2);
  edge(halfW * 2, band, 0, height - band / 2, back + 0.012, 0, 0);
  edge(halfW * 2, band, 0, height - band / 2, front - 0.012, 0, Math.PI);
  edge(depth, band, -halfW + 0.012, height - band / 2, midZ, 0, Math.PI / 2);
  edge(depth, band, halfW - 0.012, height - band / 2, midZ, 0, -Math.PI / 2);

  // ── 창문, 커튼 ─────────────────────────────────
  box(winW + 0.26, 0.13, 0.26, WOOD, winX, WINDOW.y1 + 0.045, back - 0.04);
  box(winW + 0.56, 0.09, 0.46, WOOD, winX, WINDOW.y0 - 0.03, back + 0.07, undefined, 0.03);
  for (const x of [WINDOW.x0, WINDOW.x1]) box(0.13, winH, 0.14, WOOD, x, winY, back - 0.04);
  box(0.1, winH, 0.12, WOOD, winX, winY, back - 0.04);
  box(winW, 0.08, 0.1, WOOD, winX, WINDOW.y0 + winH * 0.62, back - 0.04);
  for (const x of [WINDOW.x0 + winW * 0.25, WINDOW.x0 + winW * 0.75]) box(0.045, winH, 0.07, WOOD, x, winY, back - 0.04);
  // 커튼 봉과 고리
  cylinder(0.022, 0.022, winW + 1.5, WOOD_DARK, winX, WINDOW.y1 + 0.2, back + 0.2).rotation.z = Math.PI / 2;
  for (const x of [winX - winW / 2 - 0.75, winX + winW / 2 + 0.75]) ball(0.045, WOOD_DARK, x, WINDOW.y1 + 0.2, back + 0.2);
  // 얇은 커튼: 햇빛을 막지 않도록 그림자는 드리우지 않는다
  const sheer = noOutline(
    keep(new THREE.MeshStandardMaterial({ color: 0xfffaf3, map: linen, transparent: true, opacity: 0.86, roughness: 1, side: THREE.DoubleSide })),
  );
  const curtainTop = WINDOW.y1 + 0.18;
  const leftCurtain = add(curtainGeometry(0.8, curtainTop - 0.06, { folds: 5, depth: 0.045 }), sheer);
  leftCurtain.position.set(WINDOW.x0 - 0.12, curtainTop, back + 0.2);
  leftCurtain.castShadow = false;
  const rightCurtain = add(curtainGeometry(0.85, curtainTop - 0.06, { folds: 5, depth: 0.045, tieAt: 0.5, tieWidth: 0.34, tieSide: 1 }), sheer);
  rightCurtain.position.set(WINDOW.x1 + 0.08, curtainTop, back + 0.2);
  rightCurtain.castShadow = false;
  box(0.36, 0.06, 0.12, 0xf9c5d8, WINDOW.x1 + 0.32, curtainTop * 0.5 + 0.03, back + 0.2, undefined, 0.02);

  // ── 창밖: 하늘, 언덕, 벚나무 ───────────────────
  const outside = <T extends THREE.Mesh>(m: T): T => {
    noOutline(m.material as THREE.Material);
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  };
  const sky = outside(add(new THREE.PlaneGeometry(110, 46), noOutline(keep(new THREE.MeshBasicMaterial({ map: keep(skyTexture()), toneMapped: false })))));
  sky.position.set(winX, 14, back - 26);
  outside(at(add(new THREE.BoxGeometry(110, 0.4, 30), mat(0xbfe3a8)), winX, -0.4, back - 14.5));
  outside(ball(7, 0xcdeab2, winX - 6, -4.2, back - 14));
  outside(ball(9, 0xb7dd9e, winX + 8, -5.6, back - 16));
  outside(ball(12, 0xc6e6ad, winX - 1, -9.2, back - 22));
  [
    [-1.6, -3.6, 1.0],
    [0.9, -4.8, 1.25],
    [3.2, -3.8, 0.95],
    [-4.4, -6.5, 1.2],
    [5.8, -6.2, 1.3],
  ].forEach(([tx, tz, s], t) => {
    const tree = addGroup(winX + tx, 0, back + tz, group);
    const trunk = outside(turned([[0.28 * s, 0], [0.2 * s, 0.6 * s], [0.16 * s, 1.8 * s], [0.13 * s, 2.7 * s], [0, 2.7 * s]], mat(0x9b6b4a), 0, 0, 0, tree));
    trunk.rotation.z = (t % 2 ? 1 : -1) * 0.05;
    for (const [dir, len] of [[-1, 1.3], [1, 1.2]]) {
      const branch = outside(cylinder(0.05 * s, 0.09 * s, len * s, 0x9b6b4a, dir * 0.42 * s, 2.5 * s, 0, tree));
      branch.rotation.z = -dir * 0.9;
    }
    // 큰 꽃 덩어리 위에 작은 덩어리를 얹어 뭉게뭉게 보이게 한다
    const puffs = [
      [0, 3.0, 0, 1.1],
      [-0.95, 2.6, 0.15, 0.82],
      [0.95, 2.65, -0.1, 0.88],
      [0.3, 3.75, -0.2, 0.78],
      [-0.5, 3.5, 0.25, 0.68],
      [1.45, 2.05, 0.2, 0.58],
      [-1.4, 2.0, -0.2, 0.6],
    ];
    puffs.forEach(([bx, by, bz, r], k) => {
      outside(ball(r * s, BLOSSOM[(k + t) % 3], bx * s, by * s, bz * s, tree));
      for (let j = 0; j < 5; j++) {
        const a = j * 1.26 + k;
        const rr = r * (0.34 + random() * 0.12);
        outside(ball(rr * s, BLOSSOM[(j + k) % 4], (bx + Math.cos(a) * r * 0.85) * s, (by + Math.sin(a * 1.7) * r * 0.6) * s, (bz + Math.sin(a) * r * 0.85) * s, tree));
      }
    });
  });
  // 창 바로 밖으로 뻗은 꽃가지: 햇빛 길목에 있어 방 안에 아롱진 그림자를 만든다
  const bough = addGroup(winX + 0.85, 2.95, back - 1.0, group);
  const stem = cylinder(0.035, 0.06, 2.6, 0x9b6b4a, 0, 0, 0, bough);
  stem.rotation.z = 1.25;
  for (let k = 0; k < 34; k++) {
    const along = (random() - 0.5) * 2.5;
    const puff = ball(0.1 + random() * 0.13, BLOSSOM[k % 4], along, along * 0.33 + (random() - 0.5) * 0.9, (random() - 0.5) * 0.5, bough);
    puff.receiveShadow = false;
  }
  // 구름
  [
    [-3.5, 9.5, 1.5],
    [4.5, 11.5, 1.9],
    [0.5, 13.5, 1.3],
  ].forEach(([cx, cy, s]) => {
    for (const [dx, dy, r] of [[0, 0, 1], [1, -0.1, 0.75], [-1, -0.15, 0.7], [0.45, 0.4, 0.7], [-0.5, 0.35, 0.6]]) {
      const cloud = outside(add(new THREE.SphereGeometry(r * s, 14, 10), noOutline(keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })))));
      cloud.position.set(winX + cx + dx * s, cy + dy * s, back - 24);
      cloud.scale.z = 0.3;
    }
  });
  // 흩날리는 꽃잎
  const PETALS = 150;
  const petalPos = new Float32Array(PETALS * 3);
  const petalSeed = new Float32Array(PETALS * 2);
  for (let k = 0; k < PETALS; k++) {
    petalPos[k * 3] = winX + (random() - 0.5) * 9;
    petalPos[k * 3 + 1] = random() * 6;
    petalPos[k * 3 + 2] = back - 0.7 - random() * 6;
    petalSeed[k * 2] = random() * Math.PI * 2;
    petalSeed[k * 2 + 1] = 0.25 + random() * 0.35;
  }
  const petalGeometry = keep(new THREE.BufferGeometry());
  petalGeometry.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
  const petals = new THREE.Points(
    petalGeometry,
    noOutline(keep(new THREE.PointsMaterial({ map: keep(petalTexture()), size: 0.13, transparent: true, depthWrite: false, alphaTest: 0.05 }))),
  );
  petals.frustumCulled = false;
  group.add(petals);

  // ── 뒷벽 왼쪽: 선반, 액자 ──────────────────────
  const shelfY = 2.52;
  box(3.9, 0.06, 0.34, WOOD, -2.0, shelfY, back + 0.17, undefined, 0.02);
  for (const x of [-3.6, -2.0, -0.4]) {
    const bracket = add(new THREE.CylinderGeometry(0.22, 0.22, 0.045, 12, 1, false, 0, Math.PI / 2), mat(WOOD_DARK));
    bracket.rotation.set(Math.PI, 0, Math.PI / 2);
    bracket.position.set(x, shelfY - 0.03, back + 0.02);
  }
  // 선반 위: 책, 등불, 화분과 덩굴
  let bx = -3.85;
  [0.3, 0.26, 0.33, 0.28, 0.31, 0.25, 0.3, 0.27].forEach((h, k) => {
    const w = 0.065 + (k % 3) * 0.015;
    const book = at(add(roundedBox(w, h, 0.22, 0.008), mat(PASTELS[(k * 3 + 1) % PASTELS.length], { map: spine })), bx + w / 2, shelfY + 0.03 + h / 2, back + 0.17);
    if (k === 7) book.rotation.z = -0.22;
    bx += w + 0.008;
  });
  const lantern = addGroup(-2.55, shelfY + 0.03, back + 0.18, group);
  box(0.21, 0.03, 0.21, 0x6b5340, 0, 0.015, 0, lantern, 0.008);
  const flame = add(roundedBox(0.15, 0.24, 0.15, 0.02), mat(0xffe2a6, { emissive: 0xffc56b, emissiveIntensity: 1.6 }), lantern);
  flame.position.y = 0.15;
  flame.castShadow = false;
  for (const [lx, lz] of [[-0.085, -0.085], [0.085, -0.085], [-0.085, 0.085], [0.085, 0.085]]) box(0.02, 0.26, 0.02, 0x6b5340, lx, 0.15, lz, lantern, 0.004);
  turned([[0.13, 0], [0.13, 0.02], [0.05, 0.07], [0.03, 0.1], [0, 0.1]], mat(0x6b5340), 0, 0.28, 0, lantern);
  const ring = add(new THREE.TorusGeometry(0.03, 0.006, 6, 16), mat(0x6b5340), lantern);
  ring.position.y = 0.41;
  // 등불의 빛 번짐
  const glowSprite = new THREE.Sprite(
    keep(
      new THREE.SpriteMaterial({
        map: keep(radialTexture('rgba(255, 214, 150, 0.9)', 'rgba(255, 190, 110, 0)')),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    ),
  );
  glowSprite.scale.setScalar(1.25);
  glowSprite.position.set(-2.55, shelfY + 0.2, back + 0.22);
  group.add(glowSprite);
  const glow = new THREE.PointLight(0xffd9a0, 2.4, 3.5);
  glow.position.set(-2.55, shelfY + 0.2, back + 0.36);
  group.add(glow);
  plant(-1.95, shelfY + 0.03, back + 0.18, 0.42, undefined, 10);
  plant(-1.2, shelfY + 0.03, back + 0.18, 0.5, undefined, 10);
  plant(-0.5, shelfY + 0.03, back + 0.18, 0.36, undefined, 9);
  vine(-1.3, shelfY, back + 0.33, 0.8);
  vine(-1.08, shelfY, back + 0.33, 0.5);
  vine(-0.42, shelfY, back + 0.33, 0.62);
  vine(-3.9, shelfY + 0.2, back + 0.3, 0.95);
  // 선반 아래: 풍경화 두 점과 꽃 그림 두 점
  /** 액자에 걸 그림의 텍스처 */
  const pictureTexture = (ref: PictureRef): THREE.Texture => {
    if (ref.kind === 'painting') {
      const texture = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}paintings/${ref.paintingId}/reference.png`);
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    }
    switch (ref.id) {
      case 'meadow':
        return landscapePainting(8);
      case 'hills':
        return landscapePainting(3, false);
      case 'pink-flowers':
        return flowerPainting('#f9c5d8', 2);
      case 'rose-flowers':
        return flowerPainting('#f48fb1', 9);
      case 'lilac-flowers':
        return flowerPainting('#d9c8ee', 14);
    }
  };
  /** 그림을 걸 수 있는 자리마다 액자를 만들고, 꾸밈 데이터가 정한 그림을 넣는다. */
  const hang = (slot: PictureSlot, x: number, y: number, z: number, w: number, h: number, normal: 1 | -1 = 1) =>
    frame(x, y, z, w, h, pictureTexture(decor.pictures[slot]), normal);
  hang('back-left', -3.78, 1.72, back, 0.3, 0.86);
  hang('back-large', -2.5, 1.72, back, 1.55, 1.0);
  hang('back-small-top', -1.2, 2.02, back, 0.4, 0.52);
  hang('back-small-bottom', -1.2, 1.36, back, 0.4, 0.52);

  // ── 옮길 수 있는 물건: 바닥에 놓인 것은 모두 (decor.props 의 자리와 각도, 바닥 음영도 함께) ──
  const propGroups = new Map<string, THREE.Group>();
  const propContact = (parent: THREE.Object3D, w: number, d: number) => {
    const plane = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, d)), shadeMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, 0.021, 0);
    plane.renderOrder = 1;
    parent.add(plane);
  };
  /** 전시관 가구는 이 묶음에 둔다: 전시관 묶음에 붙여 전시관에 있을 때만 보인다 */
  const exhibitPropGroup = new THREE.Group();
  exhibitPropGroup.name = 'exhibit-props';
  const propGroup = (id: string) => {
    const at = propPlace(decor, id);
    const kind = propKind(id);
    const g = addGroup(at.x, 0, at.z, kind && isExhibitProp(kind) ? exhibitPropGroup : group);
    g.rotation.y = at.r ?? 0;
    g.visible = !at.gone;
    g.userData.propId = id;
    propGroups.set(id, g);
    return g;
  };
  // ── 작업 책상 (뒷벽 왼쪽) ──────────────────────
  const desk = propGroup('desk');
  box(2.5, 0.08, 0.82, WOOD, 0, 0.86, 0, desk, 0.03);
  box(2.3, 0.12, 0.05, WOOD_DARK, 0, 0.76, 0.34, desk);
  box(2.3, 0.12, 0.05, WOOD_DARK, 0, 0.76, -0.34, desk);
  for (const [lx, lz] of [[-1.15, -0.33], [1.15, -0.33], [-1.15, 0.33], [1.15, 0.33]]) box(0.09, 0.82, 0.09, WOOD_DARK, lx, 0.41, lz, desk, 0.02);
  box(2.3, 0.05, 0.6, WOOD_LIGHT, 0, 0.28, 0, desk, 0.02);
  propContact(desk, 2.9, 1.2);
  // 붓통 세 개
  [
    [-1.05, 0.02, 0xfdfdfd],
    [-0.82, -0.12, 0xf3ece0],
    [0.02, -0.14, 0xcfe3f5],
  ].forEach(([jx, jz, c], j) => {
    turned([[0, 0], [0.07, 0], [0.078, 0.02], [0.086, 0.2], [0.09, 0.22], [0.08, 0.22], [0.076, 0.03], [0, 0.03]], mat(c, { roughness: 0.5 }), jx, 0.9, jz, desk);
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7 + j;
      const lean = 0.22;
      const brush = addGroup(jx + Math.cos(a) * 0.03, 0.93, jz + Math.sin(a) * 0.03, desk);
      brush.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
      cylinder(0.009, 0.007, 0.3, WOOD_DARK, 0, 0.15, 0, brush);
      cylinder(0.012, 0.012, 0.04, 0xcfd4dc, 0, 0.31, 0, brush);
      turned([[0.012, 0], [0.018, 0.03], [0.012, 0.06], [0, 0.085]], mat(PASTELS[(k + j * 2) % 7]), 0, 0.33, 0, brush);
    }
  });
  // 유리 꽃병과 꽃다발
  const vase = addGroup(-0.42, 0.9, -0.05, desk);
  const glass = noOutline(keep(new THREE.MeshStandardMaterial({ color: 0xdff1f7, transparent: true, opacity: 0.5, roughness: 0.15, side: THREE.DoubleSide })));
  turned([[0, 0], [0.1, 0], [0.13, 0.04], [0.145, 0.16], [0.12, 0.3], [0.085, 0.38], [0.105, 0.44]], glass, 0, 0, 0, vase).castShadow = false;
  turned([[0, 0.01], [0.095, 0.01], [0.125, 0.05], [0.135, 0.15], [0, 0.15]], mat(0xbfe3f2, { transparent: true, opacity: 0.55, roughness: 0.2 }), 0, 0, 0, vase).castShadow = false;
  for (const [sx, sz, lean] of [[-0.03, 0, -0.12], [0.03, 0.02, 0.12], [0, -0.03, 0.02], [0.02, 0.03, -0.05]]) {
    cylinder(0.007, 0.007, 0.6, 0x6aa85a, sx, 0.32, sz, vase).rotation.z = lean;
  }
  // 수국처럼 작은 꽃이 모인 송이
  [
    [0, 0.74, 0, 0.15, 0xf9c5d8],
    [-0.18, 0.63, 0.05, 0.13, 0xffffff],
    [0.18, 0.65, 0.03, 0.13, 0xf48fb1],
    [0.05, 0.61, 0.17, 0.12, 0xcfe3f5],
    [-0.06, 0.61, -0.16, 0.12, 0xffffff],
    [-0.25, 0.49, -0.06, 0.1, 0xcfe3f5],
    [0.26, 0.51, -0.08, 0.1, 0xffffff],
    [0.1, 0.86, -0.04, 0.1, 0xffffff],
    [-0.1, 0.84, 0.06, 0.1, 0xf48fb1],
  ].forEach(([fx, fy, fz, r, c]) => {
    ball(r * 0.78, c, fx, fy, fz, vase);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4;
      const up = 0.25 + ((k * 0.37) % 1) * 1.1;
      ball(r * 0.36, c, fx + Math.cos(a) * Math.sin(up) * r * 0.75, fy + Math.cos(up) * r * 0.75, fz + Math.sin(a) * Math.sin(up) * r * 0.75, vase).castShadow = false;
    }
  });
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9;
    const leaf = ball(1, LEAF[k % 4], Math.cos(a) * 0.24, 0.47 + (k % 3) * 0.03, Math.sin(a) * 0.24, vase);
    leaf.scale.set(0.11, 0.035, 0.055);
    leaf.rotation.set(0, -a, 0.5);
  }
  // 고양이 장식
  const cat = addGroup(0.42, 0.9, -0.08, desk);
  turned(smoothProfile([[0, 0], [0.1, 0.005], [0.125, 0.07], [0.105, 0.17], [0.06, 0.22], [0, 0.23]]), mat(0xfffaf2, { roughness: 0.55 }), 0, 0, 0, cat);
  ball(0.1, 0xfffaf2, 0, 0.29, 0.02, cat).scale.set(1.08, 0.95, 0.95);
  ball(0.05, 0xf4a24c, 0.05, 0.345, -0.005, cat);
  ball(0.06, 0xf4a24c, -0.075, 0.13, 0.04, cat);
  ball(0.045, 0x8b6748, 0.08, 0.09, -0.03, cat);
  for (const ex of [-0.058, 0.058]) {
    const ear = add(new THREE.ConeGeometry(0.036, 0.075, 10), mat(ex > 0 ? 0xf4a24c : 0xfffaf2), cat);
    ear.position.set(ex, 0.395, 0.02);
    ear.rotation.z = -ex * 4;
    // 웃는 눈: 납작한 반원
    const eye = add(new THREE.TorusGeometry(0.017, 0.005, 6, 12, Math.PI), mat(0x5b4636), cat);
    eye.position.set(ex * 0.72, 0.3, 0.115);
    ball(0.016, 0xf9a8bf, ex * 1.1, 0.27, 0.1, cat).scale.z = 0.4;
  }
  ball(0.011, 0xf48fb1, 0, 0.275, 0.125, cat);
  const tail = add(new THREE.TorusGeometry(0.07, 0.018, 8, 16, Math.PI * 1.2), mat(0xf4a24c), cat);
  tail.position.set(0.1, 0.07, -0.06);
  tail.rotation.set(Math.PI / 2, 0, 0.6);
  // 팔레트와 물감 튜브
  const paletteShape = new THREE.Shape();
  paletteShape.absellipse(0, 0, 0.3, 0.21, 0, Math.PI * 2);
  const thumb = new THREE.Path();
  thumb.absellipse(0.17, -0.08, 0.04, 0.03, 0, Math.PI * 2);
  paletteShape.holes.push(thumb);
  const paletteBoard = add(new THREE.ExtrudeGeometry(paletteShape, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 28 }), mat(0xf0dcc0), desk);
  paletteBoard.rotation.set(-Math.PI / 2, 0, 0.25);
  paletteBoard.position.set(0.92, 0.905, 0.1);
  [0xf48fb1, 0xf9d65c, 0x7cb86a, 0x6fb7e9, 0xb388eb, 0xf4a24c, 0xffffff, 0x5cc8b8, 0xe2574c].forEach((c, k) => {
    const a = 0.6 + (k / 9) * Math.PI * 1.55;
    const dab = ball(0.042, c, 0.92 + Math.cos(a) * 0.2, 0.932, 0.1 - Math.sin(a) * 0.14, desk);
    dab.scale.set(1 + (k % 3) * 0.25, 0.3, 1);
    dab.castShadow = false;
  });
  [0x6fb7e9, 0xf9d65c, 0xf48fb1].forEach((c, k) => {
    const tube = addGroup(0.18 + k * 0.08, 0.925, 0.27, desk);
    tube.rotation.set(0, 0.3 * k - 0.2, Math.PI / 2);
    turned([[0.004, 0], [0.026, 0.02], [0.026, 0.13], [0.012, 0.15], [0.012, 0.17], [0, 0.17]], mat(c, { roughness: 0.4 }), 0, -0.08, 0, tube);
  });

  // ── 책상 앞 바닥: 종이 바구니, 상자, 화분, 나무 상자 ──
  const makeBasket = (basket: THREE.Group) => {
    turned([[0, 0], [0.23, 0], [0.25, 0.03], [0.3, 0.4], [0.32, 0.44], [0.29, 0.44], [0.27, 0.05], [0, 0.05]], mat(0xcfa26b, { map: linen }), 0, 0, 0, basket);
    for (const y of [0.1, 0.2, 0.3, 0.4]) {
      const hoop = add(new THREE.TorusGeometry(0.255 + y * 0.14, 0.012, 6, 28), mat(0xb9874c), basket);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = y;
    }
    [
      [-0.1, 0.05, 0.2],
      [0.08, -0.06, -0.18],
      [0.02, 0.12, 0.05],
      [-0.02, -0.1, -0.3],
      [0.12, 0.06, 0.25],
    ].forEach(([rx, rz, lean]) => {
      const roll = cylinder(0.05, 0.05, 0.66, 0xfdfbf5, rx, 0.5, rz, basket);
      roll.rotation.set(lean * 0.6, 0, lean);
    });
    propContact(basket, 0.95, 0.95);
  };
  makeBasket(propGroup('basket'));
  const makeBoxes = (boxes: THREE.Group) => {
    box(0.62, 0.3, 0.46, 0x7f9fc6, 0, 0.15, 0, boxes, 0.02).rotation.y = 0.12;
    box(0.64, 0.05, 0.48, 0x94b2d6, 0, 0.3, 0, boxes, 0.015).rotation.y = 0.12;
    box(0.56, 0.24, 0.42, 0x9fbde0, 0.02, 0.45, 0, boxes, 0.02).rotation.y = -0.1;
    box(0.58, 0.05, 0.44, 0xe9f0f8, 0.02, 0.58, 0, boxes, 0.015).rotation.y = -0.1;
    propContact(boxes, 1.0, 0.85);
  };
  makeBoxes(propGroup('boxes'));
  const makeBigPlant = (bigPlant: THREE.Group) => {
    plant(0, 0, 0, 1.15, bigPlant, 22);
    propContact(bigPlant, 1.2, 1.2);
  };
  makeBigPlant(propGroup('plant-big'));
  const makeCrate = (crateHolder: THREE.Group) => {
    const crate = addGroup(0, 0, 0, crateHolder);
    crate.rotation.y = 0.08;
    for (const y of [0.07, 0.2, 0.33]) {
      box(0.7, 0.1, 0.03, WOOD_LIGHT, 0, y, 0.24, crate);
      box(0.7, 0.1, 0.03, WOOD_LIGHT, 0, y, -0.24, crate);
      box(0.03, 0.1, 0.48, WOOD_LIGHT, 0.335, y, 0, crate);
      box(0.03, 0.1, 0.48, WOOD_LIGHT, -0.335, y, 0, crate);
    }
    for (const [px, pz] of [[-0.32, -0.23], [0.32, -0.23], [-0.32, 0.23], [0.32, 0.23]]) box(0.05, 0.4, 0.05, WOOD, px, 0.2, pz, crate);
    box(0.64, 0.02, 0.44, WOOD, 0, 0.02, 0, crate);
    propContact(crateHolder, 1.05, 0.85);
  };
  makeCrate(propGroup('crate'));

  // ── 이젤 ───────────────────────────────────────
  /** 젖혀진 부분 안에서 캔버스 판의 앞뒤 자리와 아래 끝 (선반 턱 위) */
  const BOARD_Z = 0.13;
  const BOARD_BOTTOM = 0.07;
  const easelHolder = propGroup('easel');
  const easel = addGroup(0, 0, 0, easelHolder);
  easel.rotation.y = EASEL.turn;
  for (const x of [-0.42, 0.42]) {
    const leg = box(0.07, 1.95, 0.06, WOOD, x * 1.15, 0.95, 0.12, easel, 0.015);
    leg.rotation.set(-0.1, 0, x > 0 ? 0.1 : -0.1);
  }
  box(0.07, 1.95, 0.06, WOOD_DARK, 0, 0.95, -0.44, easel, 0.015).rotation.x = 0.28;
  box(0.86, 0.06, 0.05, WOOD_DARK, 0, 0.42, 0.09, easel);
  // 뒤로 살짝 젖혀진 부분: 받침 선반, 기둥, 캔버스 판
  // 캔버스 판은 다리보다 앞에 둔다: 다리보다 더 젖혀져 있어 뒤에 두면 위쪽이 다리에 가린다.
  // 판의 아래는 선반 턱보다, 위는 고정쇠보다 떨어뜨려 판의 앞면이 아무것에도 가리지 않게 한다.
  const tilt = addGroup(0, 0.88, 0.1, easel);
  tilt.rotation.x = -0.13;
  box(1.4, 0.06, 0.24, WOOD, 0, 0, 0.08, tilt, 0.02);
  box(1.4, 0.035, 0.03, WOOD_DARK, 0, 0.045, 0.185, tilt);
  box(0.09, 1.4, 0.05, WOOD_DARK, 0, 0.64, -0.04, tilt);
  const clamp = box(0.34, 0.1, 0.1, WOOD, 0, 0, BOARD_Z - 0.03, tilt, 0.02);
  const board = add(new THREE.BoxGeometry(1, 1, 0.035), mat(0xfffdf8, { roughness: 1 }), tilt);
  const setBoardAspect = (aspect: number) => {
    let h = BOARD_HEIGHT;
    let w = h * aspect;
    if (w > 1.3) {
      w = 1.3;
      h = w / aspect;
    }
    board.scale.set(w, h, 1);
    board.position.set(0, BOARD_BOTTOM + h / 2, BOARD_Z);
    clamp.position.y = BOARD_BOTTOM + h + 0.05;
  };
  setBoardAspect(4 / 3);
  // 캔버스 앞면에 붙이는 그림. 판의 크기를 따라가도록 판에 붙인다 (판의 앞면은 +z).
  const boardPictureMaterial = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }));
  const boardPicture = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), boardPictureMaterial);
  boardPicture.position.z = 0.0185;
  boardPicture.visible = false;
  board.add(boardPicture);
  const setBoardPicture = (texture: THREE.Texture | null, aspect?: number) => {
    boardPictureMaterial.map = texture;
    boardPictureMaterial.needsUpdate = true;
    boardPicture.visible = texture !== null;
    setBoardAspect(texture && aspect ? aspect : 4 / 3);
  };
  propContact(easelHolder, 1.7, 1.5);

  // ── 의자: 캔버스 정면에 놓는다 ─────────────────
  const makeStool = (stool: THREE.Group) => {
    // 통통한 방석
    turned(smoothProfile([[0, 0.47], [0.2, 0.47], [0.3, 0.485], [0.325, 0.53], [0.3, 0.575], [0.2, 0.595], [0, 0.6]]), fabric(0xfff3df), 0, 0, 0, stool);
    cylinder(0.29, 0.27, 0.05, WOOD, 0, 0.45, 0, stool);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = cylinder(0.03, 0.036, 0.46, WOOD_DARK, Math.cos(a) * 0.21, 0.22, Math.sin(a) * 0.21, stool);
      leg.rotation.set(Math.sin(a) * 0.13, 0, -Math.cos(a) * 0.13);
    }
    const brace = add(new THREE.TorusGeometry(0.2, 0.014, 6, 24), mat(WOOD_DARK), stool);
    brace.rotation.x = Math.PI / 2;
    brace.position.y = 0.17;
    propContact(stool, 0.95, 0.95);
  };
  makeStool(propGroup('stool'));

  // ── 깔개 ───────────────────────────────────────
  // 윗면에만 무늬를 입힌다 (상자의 면 순서: +x, -x, +y, -y, +z, -z)
  const rugSide = mat(0xf3dde6);
  const rugTop = mat(0xffffff, { map: keep(rugTexture()), roughness: 1 });
  const rugGeometry = keep(new THREE.BoxGeometry(4.0, 0.016, 2.8));
  const makeRug = (holder: THREE.Group) => {
    const rug = new THREE.Mesh(rugGeometry, [rugSide, rugSide, rugTop, rugSide, rugSide, rugSide]);
    rug.position.set(0, 0.008, 0);
    rug.receiveShadow = true;
    holder.add(rug);
  };
  makeRug(propGroup('rug'));

  // ── 물감 수레, 창가 화분 ───────────────────────
  const makeCart = (cart: THREE.Group) => {
    for (const [cx, cz] of [[-0.3, -0.19], [0.3, -0.19], [-0.3, 0.19], [0.3, 0.19]]) {
      cylinder(0.014, 0.014, 0.92, 0xe9e6e0, cx, 0.5, cz, cart);
      ball(0.035, 0x8d8a85, cx, 0.035, cz, cart);
    }
    [0.16, 0.5, 0.86].forEach((y, tier) => {
      box(0.66, 0.03, 0.44, 0xfaf8f4, 0, y, 0, cart);
      for (const z of [0.21, -0.21]) box(0.66, 0.07, 0.02, 0xfaf8f4, 0, y + 0.04, z, cart, 0.008);
      for (const x of [0.32, -0.32]) box(0.02, 0.07, 0.44, 0xfaf8f4, x, y + 0.04, 0, cart, 0.008);
      for (let k = 0; k < 6; k++) {
        const h = 0.13 + ((k + tier) % 3) * 0.03;
        const px = -0.25 + (k % 3) * 0.25 + (k > 2 ? 0.1 : 0);
        const pz = k > 2 ? 0.09 : -0.09;
        // 물감 병: 몸통, 어깨, 뚜껑
        turned([[0, 0], [0.036, 0], [0.04, 0.01], [0.04, h * 0.72], [0.022, h * 0.9], [0.022, h], [0, h]], mat(PASTELS[(k * 2 + tier * 3) % 7], { roughness: 0.45 }), px, y + 0.015, pz, cart);
        cylinder(0.024, 0.024, 0.03, 0xffffff, px, y + 0.03 + h, pz, cart);
      }
    });
    propContact(cart, 1.0, 0.8);
  };
  makeCart(propGroup('cart'));
  const stand = propGroup('plant-stand');
  turned([[0, 0.78], [0.22, 0.78], [0.25, 0.8], [0.22, 0.82], [0, 0.82]], mat(WOOD), 0, 0, 0, stand);
  turned([[0.2, 0], [0.2, 0.025], [0.05, 0.06], [0.03, 0.4], [0.045, 0.74], [0.09, 0.78], [0, 0.78]], mat(WOOD_DARK), 0, 0, 0, stand);
  // 받침대 위의 화분: 꾸밈 데이터가 정한 화분을 놓고, 꾸미기로 바꿀 수 있다
  const standPlant = addGroup(0, 0.82, 0, stand);
  const potProfile = (s: number): [number, number][] => [
    [0, 0],
    [0.17 * s, 0],
    [0.2 * s, 0.03 * s],
    [0.25 * s, 0.34 * s],
    [0.27 * s, 0.38 * s],
    [0.24 * s, 0.4 * s],
    // 안쪽 바닥은 흙보다 아래에 둔다 (같은 높이면 두 면이 겹쳐 깜빡인다)
    [0.22 * s, 0.3 * s],
    [0, 0.3 * s],
  ];
  const growPlant = (kind: PlantKind) => {
    standPlant.clear();
    const s = 0.62;
    const soilY = 0.36 * s;
    if (kind === 'leafy') {
      plant(0, 0, 0, s, standPlant, 14);
      return;
    }
    if (kind === 'tulip') {
      // 분홍 화분에 튤립 다섯 송이
      turned(potProfile(s), mat(0xf7c9b8, { roughness: 0.6 }), 0, 0, 0, standPlant);
      cylinder(0.21 * s, 0.21 * s, 0.02 * s, 0x7a5a3f, 0, soilY - 0.006, 0, standPlant).castShadow = false;
      const colors = [0xf48fb1, 0xf9d65c, 0xf2788f, 0xfbd3e1, 0xf4a24c];
      colors.forEach((color, k) => {
        const a = (k / colors.length) * Math.PI * 2;
        const lean = k === 0 ? 0 : 0.22;
        const off = k === 0 ? 0 : 0.05;
        const tall = 0.52 + (k % 3) * 0.07;
        const stemGroup = addGroup(Math.cos(a) * off, soilY, Math.sin(a) * off, standPlant);
        stemGroup.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
        cylinder(0.008, 0.01, tall, 0x6aa85a, 0, tall / 2, 0, stemGroup);
        // 꽃봉오리: 위가 살짝 오므라진 컵 모양
        turned(
          [[0, 0], [0.03, 0.006], [0.056, 0.05], [0.058, 0.095], [0.04, 0.135], [0.022, 0.15], [0, 0.15]],
          mat(color, { roughness: 0.6 }),
          0,
          tall - 0.01,
          0,
          stemGroup,
        );
        // 길쭉한 잎
        const leaf = ball(1, LEAF[k % LEAF.length], 0.03, tall * 0.36, 0, stemGroup);
        leaf.scale.set(0.035, tall * 0.34, 0.012);
        leaf.rotation.set(0, a, -0.28);
      });
      return;
    }
    // 하늘색 화분에 둥근 선인장
    turned(potProfile(s), mat(0xa9cdee, { roughness: 0.6 }), 0, 0, 0, standPlant);
    cylinder(0.21 * s, 0.21 * s, 0.02 * s, 0xd9c9a8, 0, soilY - 0.006, 0, standPlant).castShadow = false;
    const body = ball(1, 0x6fae62, 0, soilY + 0.2, 0, standPlant);
    body.scale.set(0.15, 0.23, 0.15);
    for (let k = 0; k < 8; k++) {
      // 세로 골과 가시
      const a = (k / 8) * Math.PI * 2;
      const rib = ball(1, 0x5b9a50, Math.cos(a) * 0.118, soilY + 0.2, Math.sin(a) * 0.118, standPlant);
      rib.scale.set(0.04, 0.205, 0.04);
      for (let j = 0; j < 4; j++) {
        const r = 0.15 - Math.abs(j - 1.5) * 0.012;
        ball(0.011, 0xfffaf2, Math.cos(a) * r, soilY + 0.08 + j * 0.08, Math.sin(a) * r, standPlant).castShadow = false;
      }
    }
    const arm = ball(1, 0x6fae62, 0.17, soilY + 0.18, 0.02, standPlant);
    arm.scale.set(0.07, 0.1, 0.07);
    // 꼭대기의 분홍 꽃
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const petal = ball(0.035, 0xf48fb1, Math.cos(a) * 0.04, soilY + 0.44, Math.sin(a) * 0.04, standPlant);
      petal.scale.y = 0.55;
    }
    ball(0.024, 0xf9d65c, 0, soilY + 0.455, 0, standPlant);
  };
  growPlant(decor.plants['window-stand']);
  propContact(stand, 0.7, 0.7);

  // ── 창가 찻상 ──────────────────────────────────
  const tea = propGroup('tea-table');
  turned([[0, 0.37], [0.37, 0.37], [0.4, 0.395], [0.37, 0.42], [0, 0.42]], mat(WOOD), 0, 0, 0, tea);
  turned([[0.2, 0], [0.19, 0.03], [0.07, 0.09], [0.05, 0.3], [0.1, 0.37], [0, 0.37]], mat(WOOD_DARK), 0, 0, 0, tea);
  // 찻잔과 받침, 찻주전자
  turned([[0, 0.42], [0.075, 0.42], [0.085, 0.43], [0, 0.432]], mat(0xffffff, { roughness: 0.3 }), -0.1, 0, 0.06, tea);
  turned([[0, 0.43], [0.03, 0.43], [0.05, 0.47], [0.056, 0.5], [0.05, 0.5], [0.045, 0.47], [0, 0.445]], mat(0xffffff, { roughness: 0.3, side: THREE.DoubleSide }), -0.1, 0, 0.06, tea);
  cylinder(0.045, 0.04, 0.004, 0xc98f5a, -0.1, 0.49, 0.06, tea).castShadow = false;
  const pot = addGroup(0.14, 0.42, -0.06, tea);
  turned(smoothProfile([[0, 0], [0.07, 0.005], [0.11, 0.06], [0.1, 0.12], [0.06, 0.15], [0, 0.155]]), mat(0xf9c5d8, { roughness: 0.35 }), 0, 0, 0, pot);
  ball(0.018, 0xf9c5d8, 0, 0.165, 0, pot);
  const handle = add(new THREE.TorusGeometry(0.045, 0.01, 8, 16, Math.PI), mat(0xf9c5d8, { roughness: 0.35 }), pot);
  handle.position.set(-0.1, 0.08, 0);
  handle.rotation.z = Math.PI / 2;
  const spout = cylinder(0.01, 0.018, 0.09, 0xf9c5d8, 0.12, 0.09, 0, pot);
  spout.rotation.z = -0.9;
  propContact(tea, 0.9, 0.9);
  // 찻상 앞 방석: 창을 바라보고 앉는 자리
  const makeZabuton = (zabuton: THREE.Group) => {
    turned(smoothProfile([[0, 0], [0.26, 0.004], [0.34, 0.03], [0.35, 0.07], [0.3, 0.1], [0.1, 0.11], [0, 0.105]]), fabric(0xf9c5d8), 0, 0, 0, zabuton);
    ball(0.03, 0xe58aa0, 0, 0.105, 0, zabuton).scale.y = 0.4;
    propContact(zabuton, 0.9, 0.9);
  };
  makeZabuton(propGroup('tea-cushion'));

  // ── 책장 (오른쪽 벽) ───────────────────────────
  const shelf = propGroup('bookshelf');
  const shelfLen = 1.9;
  const shelfH = 2.55;
  box(0.5, shelfH, 0.06, WOOD, 0, shelfH / 2, -shelfLen / 2, shelf);
  box(0.5, shelfH, 0.06, WOOD, 0, shelfH / 2, shelfLen / 2, shelf);
  box(0.04, shelfH, shelfLen, WOOD_DARK, 0.23, shelfH / 2, 0, shelf);
  box(0.56, 0.07, shelfLen + 0.12, WOOD, 0, shelfH + 0.01, 0, shelf, 0.02);
  for (let row = 0; row < 6; row++) {
    const y = 0.06 + row * 0.49;
    box(0.5, 0.05, shelfLen, WOOD, 0, y, 0, shelf);
    if (row === 5) continue;
    let z = -shelfLen / 2 + 0.06;
    for (let k = 0; z < shelfLen / 2 - 0.16; k++) {
      const seed = (row * 7 + k * 13) % 11;
      const w = 0.06 + (seed % 4) * 0.018;
      const h = 0.27 + (seed % 5) * 0.03;
      // 넷째 칸 가운데는 토끼 인형, 셋째 칸 끝은 꽃병 자리로 비워 둔다
      const reserved = (row === 3 && z > -0.25 && z < 0.3) || (row === 2 && z > 0.45);
      if (seed === 5 || reserved) {
        z += 0.12;
        continue;
      }
      const book = at(add(roundedBox(0.3 - (seed % 3) * 0.02, h, w, 0.008), mat(PASTELS[(row * 3 + k) % PASTELS.length], { map: spine })), -0.05, y + 0.025 + h / 2, z + w / 2);
      shelf.add(book);
      // 가끔 기대어 선 책
      if (seed === 9) book.rotation.x = 0.16;
      z += w + 0.01;
    }
  }
  // 토끼 인형
  const plush = addGroup(-0.08, 0.06 + 3 * 0.49 + 0.025, 0.03, shelf);
  plush.rotation.y = -Math.PI / 2;
  turned(smoothProfile([[0, 0], [0.08, 0.005], [0.105, 0.07], [0.08, 0.16], [0, 0.19]]), fabric(0xfffaf2), 0, 0, 0, plush);
  ball(0.09, 0xfffaf2, 0, 0.25, 0.01, plush);
  for (const ex of [-0.04, 0.04]) {
    const ear = add(new THREE.CapsuleGeometry(0.022, 0.11, 4, 8), mat(0xfffaf2), plush);
    ear.position.set(ex, 0.385, 0);
    ear.rotation.z = -ex * 3;
    ball(0.011, 0x5b4636, ex * 0.75, 0.26, 0.088, plush);
    ball(0.035, 0xfffaf2, ex * 2.1, 0.05, 0.075, plush);
    ball(0.03, 0xfffaf2, ex * 2.3, 0.14, 0.05, plush);
  }
  // 분홍 리본
  for (const side of [-1, 1]) {
    const bow = ball(0.035, 0xf48fb1, side * 0.035, 0.175, 0.085, plush);
    bow.scale.set(1.1, 0.75, 0.45);
  }
  ball(0.016, 0xe5709a, 0, 0.175, 0.095, plush);
  // 흰 꽃을 꽂은 작은 꽃병
  const smallVase = addGroup(-0.06, 0.06 + 2 * 0.49 + 0.025, 0.7, shelf);
  turned([[0, 0], [0.045, 0], [0.065, 0.04], [0.06, 0.09], [0.035, 0.13], [0.045, 0.15]], mat(0xdff1f7, { roughness: 0.25, side: THREE.DoubleSide }), 0, 0, 0, smallVase);
  [[0, 0.25, 0], [0.06, 0.21, 0.03], [-0.06, 0.21, -0.02], [0.02, 0.2, -0.06], [-0.02, 0.28, 0.04], [0.05, 0.27, -0.03]].forEach(([fx, fy, fz]) => {
    cylinder(0.004, 0.004, fy - 0.08, 0x6aa85a, fx * 0.5, (fy + 0.08) / 2, fz * 0.5, smallVase).castShadow = false;
    ball(0.034, 0xffffff, fx, fy, fz, smallVase);
    ball(0.012, 0xf9d65c, fx, fy + 0.025, fz + 0.012, smallVase).castShadow = false;
  });
  // 책장 위: 작은 액자와 덩굴 화분
  box(0.04, 0.3, 0.26, WOOD, 0, shelfH + 0.2, 0.45, shelf).rotation.z = 0.15;
  box(0.045, 0.22, 0.18, 0xf9c5d8, -0.005, shelfH + 0.2, 0.45, shelf).rotation.z = 0.15;
  plant(0, shelfH + 0.045, -0.45, 0.45, shelf, 10);
  vine(-0.22, shelfH, -0.6, 0.7, shelf);
  vine(-0.22, shelfH, -0.3, 0.45, shelf);
  propContact(shelf, 1.0, 2.3);

  // ── 방석 ───────────────────────────────────────
  const makePouf = (pouf: THREE.Group) => {
    turned(smoothProfile([[0, 0], [0.3, 0.005], [0.43, 0.05], [0.47, 0.14], [0.42, 0.24], [0.28, 0.29], [0.06, 0.285], [0, 0.27]]), fabric(0xf9d65c), 0, 0, 0, pouf);
    ball(0.045, 0xe9bd3e, 0, 0.275, 0, pouf).scale.y = 0.45;
    propContact(pouf, 1.25, 1.25);
  };
  makePouf(propGroup('pouf'));

  // ── 문 (앞벽) ──────────────────────────────────
  const door = addGroup(DOOR_X, 0, front, group);
  box(1.24, 2.26, 0.1, WOOD_DARK, 0, 1.13, -0.03, door, 0.02);
  box(1.0, 2.1, 0.08, WOOD, 0, 1.05, -0.07, door, 0.02);
  for (const [py, ph] of [[1.52, 0.9], [0.52, 0.72]]) box(0.74, ph, 0.03, WOOD_LIGHT, 0, py, -0.11, door, 0.012);
  ball(0.045, 0xf2c94c, -0.37, 1.02, -0.15, door);
  cylinder(0.02, 0.02, 0.06, 0xf2c94c, -0.37, 1.02, -0.12, door).rotation.x = Math.PI / 2;
  box(1.3, 0.016, 0.7, 0xc98f6a, 0, 0.008, -0.5, door, 0.006).castShadow = false;
  box(1.1, 0.018, 0.5, 0xe3b08a, 0, 0.01, -0.5, door, 0.006).castShadow = false;
  // 문 옆: 옷걸이와 액자 (완성한 그림을 거는 자리)
  const rack = addGroup(DOOR_X + 1.25, 0, front - 0.04, group);
  box(0.7, 0.1, 0.04, WOOD, 0, 1.75, 0, rack, 0.015);
  for (const hx of [-0.24, 0, 0.24]) {
    cylinder(0.014, 0.014, 0.1, WOOD_DARK, hx, 1.75, -0.06, rack).rotation.x = Math.PI / 2;
    ball(0.024, WOOD_DARK, hx, 1.75, -0.11, rack);
  }
  const apron = add(curtainGeometry(0.36, 0.66, { folds: 2, depth: 0.02 }), keep(new THREE.MeshStandardMaterial({ color: 0xf7b6c8, map: linen, roughness: 1, side: THREE.DoubleSide })), rack);
  apron.position.set(-0.24, 1.75, -0.09);
  // 걸이대에 끈으로 걸어 둔 카메라. 누르면 사진을 골라 색칠 그림으로 만든다.
  const CAMERA_HOOK = 0.24;
  const CAMERA_SCALE = 1.3;
  const cam = addGroup(CAMERA_HOOK, 1.75 - 0.39 * CAMERA_SCALE, -0.085, rack);
  cam.scale.setScalar(CAMERA_SCALE);
  cam.rotation.z = -0.05;
  // 끈: 고리에서 몸통 양쪽으로 내려온다
  for (const side of [-1, 1]) {
    const strap = box(0.012, 0.36, 0.006, 0x8a5a3c, side * 0.055, 0.215, 0.012, cam, 0.002);
    strap.rotation.z = side * 0.3;
    strap.castShadow = false;
    ball(0.011, 0xcfd3d6, side * 0.1, 0.055, 0.01, cam);
  }
  // 몸통: 민트색 몸통에 크림색 윗부분
  box(0.24, 0.13, 0.07, 0x8fd3c1, 0, -0.01, 0, cam, 0.022);
  box(0.245, 0.04, 0.074, CREAM, 0, 0.04, 0, cam, 0.016);
  box(0.07, 0.035, 0.05, CREAM, -0.02, 0.07, 0, cam, 0.012);
  // 셔터와 감기 손잡이
  cylinder(0.015, 0.015, 0.016, 0xf48fb1, 0.075, 0.066, 0, cam);
  cylinder(0.02, 0.02, 0.012, 0xcfd3d6, -0.085, 0.064, 0, cam);
  // 렌즈: 방 안쪽을 향한다
  const lens = (r: number, len: number, color: number, z: number) => {
    const m = cylinder(r, r, len, color, 0, -0.012, z, cam);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  lens(0.052, 0.03, 0xf2f2f0, -0.045);
  lens(0.043, 0.03, 0x5b4636, -0.062);
  lens(0.03, 0.006, 0x3b5a7a, -0.079).castShadow = false;
  ball(0.009, 0xffffff, 0.012, 0, -0.082, cam).castShadow = false;
  // 플래시와 뷰파인더
  box(0.04, 0.022, 0.006, 0xfff3c4, 0.08, 0.036, -0.038, cam, 0.004).castShadow = false;
  box(0.026, 0.018, 0.006, 0x5b4636, -0.02, 0.07, -0.026, cam, 0.004).castShadow = false;
  // ── 전시관으로 가는 투명 문 ─────────────────────
  // 검은 금속 틀에 유리. 문 너머로 어둑한 전시관이 비친다.
  // 열기 전에는 유리가 뿌옇고, 문 앞에 붉은 줄을 친 기둥 두 개가 막고 있다.
  const exhibitDoor = addGroup(EXHIBIT_DOOR.x, 0, front, group);
  const doorMetal = mat(0x2a2a2c, { roughness: 0.4, metalness: 0.6 });
  {
    const { halfW: dw, height: dh } = EXHIBIT_DOOR;
    box(0.06, dh, 0.24, 0x2a2a2c, -dw + 0.03, dh / 2, 0.08, exhibitDoor, 0.004).material = doorMetal;
    box(0.06, dh, 0.24, 0x2a2a2c, dw - 0.03, dh / 2, 0.08, exhibitDoor, 0.004).material = doorMetal;
    box(dw * 2, 0.06, 0.24, 0x2a2a2c, 0, dh - 0.03, 0.08, exhibitDoor, 0.004).material = doorMetal;
    // 손잡이: 세로 막대
    box(0.025, 0.46, 0.03, 0x2a2a2c, dw - 0.16, 1.02, -0.06, exhibitDoor, 0.004).material = doorMetal;
    // 문 너머의 전시관: 짙은 바닥, 하얀 벽, 위에서 비추는 빛
    const behind = new THREE.CanvasTexture(
      (() => {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 320;
        const g = c.getContext('2d')!;
        const wallGrad = g.createLinearGradient(0, 0, 0, 230);
        wallGrad.addColorStop(0, '#2b2927');
        wallGrad.addColorStop(0.22, '#d9d5cf');
        wallGrad.addColorStop(1, '#efebe5');
        g.fillStyle = wallGrad;
        g.fillRect(0, 0, 128, 230);
        const light = g.createRadialGradient(64, 70, 4, 64, 90, 90);
        light.addColorStop(0, 'rgba(255, 246, 225, 0.9)');
        light.addColorStop(1, 'rgba(255, 246, 225, 0)');
        g.fillStyle = light;
        g.fillRect(0, 0, 128, 230);
        // 멀리 걸린 액자 하나
        g.fillStyle = '#1d1d1f';
        g.fillRect(40, 92, 48, 38);
        g.fillStyle = '#fdfcf8';
        g.fillRect(44, 96, 40, 30);
        g.fillStyle = '#9fb7c7';
        g.fillRect(50, 101, 28, 20);
        const floorGrad = g.createLinearGradient(0, 230, 0, 320);
        floorGrad.addColorStop(0, '#3d2f26');
        floorGrad.addColorStop(1, '#5a4535');
        g.fillStyle = floorGrad;
        g.fillRect(0, 230, 128, 90);
        return c;
      })(),
    );
    behind.colorSpace = THREE.SRGBColorSpace;
    keep(behind);
    const view = new THREE.Mesh(keep(new THREE.PlaneGeometry(dw * 2, dh)), noOutline(keep(new THREE.MeshBasicMaterial({ map: behind, toneMapped: false }))));
    view.position.set(0, dh / 2, 0.32);
    view.rotation.y = Math.PI;
    exhibitDoor.add(view);
  }
  const doorGlass = noOutline(
    keep(new THREE.MeshStandardMaterial({ color: 0xe3f1f4, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.25, depthWrite: false })),
  );
  const pane = add(new THREE.PlaneGeometry(EXHIBIT_DOOR.halfW * 2 - 0.1, EXHIBIT_DOOR.height - 0.08), doorGlass, exhibitDoor);
  pane.position.set(0, (EXHIBIT_DOOR.height - 0.06) / 2, 0.02);
  pane.rotation.y = Math.PI;
  pane.castShadow = false;
  pane.renderOrder = 2;
  // 닫혀 있을 때: 문 앞의 기둥 두 개와 붉은 줄, 자물쇠 표
  const barrier = addGroup(0, 0, -0.42, exhibitDoor);
  for (const bx of [-0.5, 0.5]) {
    cylinder(0.13, 0.15, 0.04, 0xc9a13b, bx, 0.02, 0, barrier);
    cylinder(0.025, 0.025, 0.86, 0xc9a13b, bx, 0.45, 0, barrier);
    ball(0.045, 0xc9a13b, bx, 0.9, 0, barrier);
  }
  const rope = add(
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.5, 0.86, 0), new THREE.Vector3(0, 0.62, 0), new THREE.Vector3(0.5, 0.86, 0)), 16, 0.022, 8),
    mat(0xb3263a, { roughness: 0.7 }),
    barrier,
  );
  rope.castShadow = false;
  box(0.26, 0.17, 0.015, CREAM, 0, 0.6, -0.01, barrier, 0.01);
  box(0.06, 0.06, 0.02, 0xc9a13b, 0, 0.6, -0.02, barrier, 0.008);
  const setExhibitOpen = (open: boolean) => {
    barrier.visible = !open;
    doorGlass.opacity = open ? 0.22 : 0.72;
    doorGlass.color.set(open ? 0xe3f1f4 : 0xf4f1ec);
    doorGlass.roughness = open ? 0.08 : 0.6;
  };
  setExhibitOpen(decor.unlocks?.includes('exhibition') ?? false);

  hang('door-near', DOOR_X - 1.5, 1.7, front, 0.8, 0.6, -1);
  hang('door-far', DOOR_X - 2.9, 1.7, front, 0.5, 0.66, -1);

  // ── 그림 벽 (이젤 왼쪽 벽): 완성한 그림을 액자에 넣어 건다 ──
  const wallGroup = new THREE.Group();
  group.add(wallGroup);
  /** 벽 그림마다 만든 것들. 그림을 다시 걸 때 정리한다. */
  const wallItems = new Map<string, { group: THREE.Group; w: number; h: number; border: number; trash: { dispose(): void }[] }>();
  /** 액자 종류마다의 모양: 테두리 재질, 모서리의 둥글기, 그림 둘레의 가는 띠(있으면) */
  /**
   * 액자 모양.
   * border: 테두리 폭(양쪽 합, 없으면 기본), bead: 안쪽 띠, outerBead: 바깥 띠,
   * float: 그림이 액자 안에 떠 있는 것처럼 둘레에 어두운 틈을 둔다, wavy: 바깥 둘레가 물결 모양
   */
  const FRAME_LOOKS: Record<
    FrameKind,
    { color: number; roughness: number; metalness?: number; radius: number; bead?: number; outerBead?: number; border?: number; float?: boolean; wavy?: boolean; acrylic?: boolean }
  > = {
    // 따뜻한 원목
    wood: { color: WOOD, roughness: 0.75, radius: 0.02 },
    // 반듯하고 깔끔한 흰 액자
    white: { color: 0xf7f4ee, roughness: 0.45, radius: 0.008 },
    // 그림 둘레에 진한 금색 띠를 두른 금빛 액자
    gold: { color: 0xe0b44c, roughness: 0.35, metalness: 0.55, radius: 0.012, bead: 0xb8862b },
    // 모서리가 아주 둥근 분홍 액자
    pink: { color: 0xf7b6c8, roughness: 0.6, radius: 0.04 },
    // 아주 얇은 무광 검정 금속
    black: { color: 0x2b2b2e, roughness: 0.55, metalness: 0.4, radius: 0.003, border: 0.05 },
    // 폭이 넓은 밝은 원목
    oak: { color: 0xe7c79a, roughness: 0.8, radius: 0.012, border: 0.2 },
    // 짙은 호두나무
    walnut: { color: 0x6b4528, roughness: 0.6, radius: 0.01, border: 0.11 },
    // 얇은 테두리 안에 그림이 떠 있는 플로팅 액자
    floating: { color: 0x3a3330, roughness: 0.5, radius: 0.004, border: 0.12, float: true },
    // 넓은 금빛 테두리에 안팎으로 띠를 두른 앤티크 액자
    ornate: { color: 0xd4a548, roughness: 0.3, metalness: 0.65, radius: 0.02, border: 0.22, bead: 0x9c6f22, outerBead: 0xb8862b },
    // 둘레가 물결치는 파스텔 액자
    wavy: { color: 0xc9b6f2, roughness: 0.55, radius: 0, border: 0.16, wavy: true },
    // 투명한 아크릴 판 안에 그림이 들어 있고, 네 귀퉁이를 은색 나사로 벽에 띄워 고정한다
    acrylic: { color: 0xe6f4f8, roughness: 0.05, radius: 0.012, border: 0.1, acrylic: true },
    // 전시관 액자 (화실 벽에서는 고르지 않는다): 얇은 무광 흰색과 검은색
    'gallery-white': { color: 0xfbfaf7, roughness: 0.5, radius: 0.003, border: 0.06 },
    'gallery-black': { color: 0x1d1d1f, roughness: 0.5, radius: 0.003, border: 0.06 },
    'gallery-acrylic': { color: 0xe6f4f8, roughness: 0.05, radius: 0.006, border: 0.06, acrylic: true },
  };
  /** 바깥 둘레가 물결치는 액자 테두리 (가운데에 그림 자리 구멍) */
  const wavyFrame = (outerW: number, outerH: number, holeW: number, holeH: number, depth: number) => {
    const shape = new THREE.Shape();
    const amp = 0.022;
    const bump = 0.075;
    const pts: THREE.Vector2[] = [];
    const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(2, Math.round(len / bump));
      const steps = n * 8;
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const wave = (Math.sin(t * n * Math.PI * 2 - Math.PI / 2) + 1) / 2;
        pts.push(new THREE.Vector2(x0 + (x1 - x0) * t + nx * amp * wave, y0 + (y1 - y0) * t + ny * amp * wave));
      }
    };
    const hw = outerW / 2 - 0.022;
    const hh = outerH / 2 - 0.022;
    edge(-hw, -hh, hw, -hh, 0, -1);
    edge(hw, -hh, hw, hh, 1, 0);
    edge(hw, hh, -hw, hh, 0, 1);
    edge(-hw, hh, -hw, -hh, -1, 0);
    shape.setFromPoints(pts);
    const hole = new THREE.Path();
    hole.moveTo(-holeW / 2, -holeH / 2);
    hole.lineTo(-holeW / 2, holeH / 2);
    hole.lineTo(holeW / 2, holeH / 2);
    hole.lineTo(holeW / 2, -holeH / 2);
    hole.closePath();
    shape.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
    geometry.translate(0, 0, -depth / 2);
    return geometry;
  };
  const floatGapMaterial = mat(0x2a2422);
  /** 아크릴 판: 살짝 푸른 기가 도는 투명하고 반들거리는 판 */
  const acrylicMaterial = keep(
    new THREE.MeshStandardMaterial({ color: 0xe6f4f8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  /** 아크릴 판을 고정하는 은색 나사 머리 */
  const screwMaterial = keep(new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.25, metalness: 0.85 }));
  const frameMaterials = new Map<number, THREE.Material>();
  const frameMaterial = (color: number, roughness: number, metalness = 0): THREE.Material => {
    const key = color * 1000 + Math.round(roughness * 100) * 10 + Math.round(metalness * 9);
    let m = frameMaterials.get(key);
    if (!m) {
      m = keep(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
      frameMaterials.set(key, m);
    }
    return m;
  };
  const matMaterial = mat(0xfffaf2);
  const clearWall = () => {
    for (const item of wallItems.values()) {
      wallGroup.remove(item.group);
      item.trash.forEach((t) => t.dispose());
    }
    wallItems.clear();
  };
  /** 액자 하나. 그림 앞면이 방 안쪽(+x)을 바라보도록 세운다. */
  const buildWallPicture = ({ picture, image }: WallPictureView) => {
    const { w, h } = wallPictureSize(image.aspect, picture.size, picture.scale);
    const g = new THREE.Group();
    g.rotation.y = Math.PI / 2;
    g.userData.wallId = picture.id;
    const trash: { dispose(): void }[] = [];
    const part = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number, shadow = true) => {
      trash.push(geometry);
      const m = new THREE.Mesh(geometry, material);
      m.position.z = z;
      m.castShadow = shadow;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    // 액자 테두리, 그 안의 흰 여백, 그림
    const look = FRAME_LOOKS[picture.frame] ?? FRAME_LOOKS.wood;
    const border = look.border ?? FRAME_BORDER;
    const frameMat = frameMaterial(look.color, look.roughness, look.metalness);
    if (look.acrylic) {
      // 그림 뒤의 흰 받침, 그 앞을 덮는 투명한 아크릴 판(그림보다 나중에 그려 그림이 비쳐 보이게), 네 귀퉁이의 나사
      part(roundedBox(w + 0.02, h + 0.02, 0.01, 0.003), matMaterial, 0.045);
      const sheet = part(roundedBox(w + border, h + border, 0.022, look.radius), acrylicMaterial, 0.062, false);
      sheet.renderOrder = 2;
      const cx = (w + border) / 2 - 0.028;
      const cy = (h + border) / 2 - 0.028;
      for (const [sx, sy] of [[-cx, -cy], [cx, -cy], [-cx, cy], [cx, cy]]) {
        const screw = part(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 16), screwMaterial, 0.078);
        screw.rotation.x = Math.PI / 2;
        screw.position.set(sx, sy, 0.078);
      }
    } else {
      if (look.wavy) part(wavyFrame(w + border, h + border, w + 0.02, h + 0.02, 0.05), frameMat, 0.025);
      else part(roundedBox(w + border, h + border, 0.05, look.radius), frameMat, 0.025);
      // 그림 둘레의 흰 여백. 플로팅 액자는 그림이 떠 보이도록 어두운 틈
      part(roundedBox(w + 0.04, h + 0.04, 0.052, 0.004), look.float ? floatGapMaterial : matMaterial, look.float ? 0.022 : 0.027);
    }
    if (look.outerBead !== undefined) {
      // 바깥 둘레를 따라 도드라진 띠
      const ob = frameMaterial(look.outerBead, 0.3, 0.6);
      const t = 0.018;
      const ow = w + border - t;
      const oh = h + border - t;
      for (const [sw, sh, x, y] of [
        [ow + t, t, 0, oh / 2],
        [ow + t, t, 0, -oh / 2],
        [t, oh + t, ow / 2, 0],
        [t, oh + t, -ow / 2, 0],
      ]) {
        part(roundedBox(sw, sh, 0.064, 0.006), ob, 0.032).position.set(x, y, 0.032);
      }
    }
    if (look.bead !== undefined) {
      // 테두리 안쪽을 따라 도드라진 띠
      const bead = frameMaterial(look.bead, 0.3, 0.6);
      const t = 0.014;
      const bw = w + 0.04 + t;
      const bh = h + 0.04 + t;
      for (const [sw, sh, x, y] of [
        [bw + t, t, 0, bh / 2],
        [bw + t, t, 0, -bh / 2],
        [t, bh + t, bw / 2, 0],
        [t, bh + t, -bw / 2, 0],
      ]) {
        part(roundedBox(sw, sh, 0.062, 0.005), bead, 0.031).position.set(x, y, 0.031);
      }
    }
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: image.texture, roughness: 1 });
    trash.push(canvasMat);
    part(new THREE.PlaneGeometry(w, h), canvasMat, 0.0545, false);
    // 벽에 닿는 그림자
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(w + border + 0.1, h + border + 0.1), shadeMat);
    trash.push(shadowPlane.geometry);
    shadowPlane.position.set(0, -0.03, 0.003);
    shadowPlane.renderOrder = 1;
    g.add(shadowPlane);
    const p = clampOnWall(picture.z, picture.y, w, h);
    g.position.set(-halfW, p.y, p.z);
    wallGroup.add(g);
    wallItems.set(picture.id, { group: g, w, h, border, trash });
  };
  let highlighted: string | null = null;

  // ── 조명 ───────────────────────────────────────
  group.add(new THREE.HemisphereLight(0xfff6e8, 0xe9c9a4, 1.25));
  group.add(new THREE.AmbientLight(0xfff3e4, 0.55));
  // 방 안을 은은하게 밝히는 등 (그림자 없음)
  for (const z of [0.8, 4.2]) {
    const fill = new THREE.PointLight(0xffe7c8, z < 2 ? 6 : 5, 0, 1.6);
    fill.position.set(0.3, height - 0.5, z);
    group.add(fill);
  }
  // 창밖에서 들어오는 햇빛
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.7);
  sun.position.set(winX + 4.2, 7.2, back - 6.5);
  sun.target.position.set(winX - 1.7, 0, 0.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -9;
  sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  sun.shadow.blurSamples = 16;
  group.add(sun, sun.target);

  // ── 가구 추가로만 놓는 가구와 화분 (모두 바닥 가운데가 0, 앞이 +z) ──
  /** 천을 씌운 둥근 상자 (소파, 의자) */
  const softBox = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, parent: THREE.Object3D, radius = 0.06) =>
    at(add(roundedBox(w, h, d, radius), fabric(color), parent), x, y, z);
  /** 흙이 담긴 화분 */
  const potWithSoil = (r: number, h: number, color: number, parent: THREE.Object3D) => {
    turned(
      [[0, 0], [r * 0.76, 0], [r * 0.8, h * 0.06], [r, h * 0.88], [r * 1.07, h * 0.9], [r * 1.07, h], [r * 0.93, h], [r * 0.9, h * 0.94], [0, h * 0.94]],
      mat(color, { roughness: 0.7 }),
      0, 0, 0, parent,
    );
    cylinder(r * 0.88, r * 0.88, 0.02, 0x7a5a3f, 0, h * 0.9, 0, parent).castShadow = false;
  };
  /** 길쭉한 잎 하나: 줄기 끝 (x, y, z) 에서 a 쪽으로 뻗고 lift 만큼 들린다 */
  const leafAt = (x: number, y: number, z: number, a: number, len: number, width: number, lift: number, color: number, parent: THREE.Object3D) => {
    const leaf = ball(1, color, x + Math.cos(a) * len * 0.8, y, z + Math.sin(a) * len * 0.8, parent);
    leaf.scale.set(len, 0.03, width);
    leaf.rotation.set(0, -a, lift);
    return leaf;
  };
  /** 다리 넷 */
  const legs = (w: number, d: number, h: number, r: number, color: number, parent: THREE.Object3D) => {
    for (const [lx, lz] of [[-w, -d], [w, -d], [-w, d], [w, d]]) cylinder(r, r * 0.8, h, color, lx, h / 2, lz, parent);
  };

  function extraMakers(): Partial<Record<PropKind, (g: THREE.Group) => void>> {
    return {
      // 고무나무: 테라코타 화분에 줄기 하나, 넓은 잎이 층층이
      'plant-tall': (g) => {
        potWithSoil(0.22, 0.4, 0xd98e5f, g);
        cylinder(0.022, 0.03, 1.05, 0x7d5f43, 0, 0.88, 0, g);
        for (let k = 0; k < 12; k++) {
          const a = k * 2.3;
          const y = 0.62 + k * 0.085;
          leafAt(Math.cos(a) * 0.03, y, Math.sin(a) * 0.03, a, 0.2 - k * 0.006, 0.09, 0.35, LEAF[k % LEAF.length], g);
        }
        propContact(g, 0.8, 0.8);
      },
      // 선인장: 통통한 몸통에 팔 둘, 꼭대기에 분홍 꽃
      cactus: (g) => {
        potWithSoil(0.17, 0.24, 0xe07b53, g);
        const body = ball(0.12, 0x5f9e57, 0, 0.44, 0, g);
        body.scale.set(1, 1.75, 1);
        for (const side of [-1, 1]) {
          cylinder(0.035, 0.035, 0.12, 0x5f9e57, side * 0.14, 0.42 + (side > 0 ? 0.05 : 0), 0, g).rotation.z = side * -Math.PI / 2;
          const arm = ball(0.05, 0x6aa85a, side * 0.2, 0.5 + (side > 0 ? 0.05 : 0), 0, g);
          arm.scale.set(1, 1.8, 1);
        }
        ball(0.035, 0xf48fb1, 0, 0.66, 0, g).scale.y = 0.6;
        propContact(g, 0.6, 0.6);
      },
      // 꽃 화분: 줄기 끝마다 동글동글한 꽃
      'flower-pot': (g) => {
        potWithSoil(0.18, 0.26, 0xf4a6b8, g);
        const colors = [0xf48fb1, 0xf9d65c, 0xffffff, 0xb388eb, 0xf4a24c];
        for (let k = 0; k < 7; k++) {
          const a = k * 2.4;
          const r = k === 0 ? 0 : 0.09;
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const h = 0.18 + (k % 3) * 0.06;
          cylinder(0.008, 0.008, h, 0x6aa85a, x, 0.24 + h / 2, z, g);
          ball(0.05, colors[k % colors.length], x, 0.24 + h + 0.02, z, g).scale.y = 0.7;
          ball(0.018, 0xf9d65c, x, 0.24 + h + 0.05, z, g);
          leafAt(x, 0.3, z, a, 0.08, 0.035, 0.5, LEAF[k % LEAF.length], g);
        }
        propContact(g, 0.6, 0.6);
      },
      // 튤립 화단: 나무 상자에 튤립 다섯 송이
      'tulip-box': (g) => {
        box(0.78, 0.24, 0.3, WOOD_LIGHT, 0, 0.12, 0, g, 0.02);
        box(0.72, 0.03, 0.24, 0x7a5a3f, 0, 0.235, 0, g, 0.01).castShadow = false;
        [0xf48fb1, 0xf9d65c, 0xe2574c, 0xffffff, 0xb388eb].forEach((c, k) => {
          const x = -0.28 + k * 0.14;
          const h = 0.22 + (k % 2) * 0.06;
          cylinder(0.009, 0.009, h, 0x6aa85a, x, 0.24 + h / 2, 0, g);
          turned([[0, 0], [0.04, 0.01], [0.05, 0.05], [0.045, 0.09], [0.03, 0.1], [0, 0.07]], mat(c), x, 0.23 + h, 0, g);
          leafAt(x, 0.3, 0, k % 2 ? Math.PI / 2 : -Math.PI / 2, 0.09, 0.03, 0.9, LEAF[k % LEAF.length], g);
        });
        propContact(g, 1.0, 0.55);
      },
      // 작은 나무: 하얀 화분에 줄기와 동그란 잎 뭉치
      'mini-tree': (g) => {
        potWithSoil(0.2, 0.3, CREAM, g);
        cylinder(0.03, 0.045, 0.55, 0x8a6a4a, 0, 0.55, 0, g);
        [
          [0, 0.98, 0, 0.24],
          [-0.15, 0.86, 0.06, 0.17],
          [0.15, 0.88, -0.04, 0.18],
          [0.02, 0.85, 0.16, 0.15],
        ].forEach(([x, y, z, r], k) => ball(r, LEAF[k % LEAF.length], x, y, z, g));
        propContact(g, 0.75, 0.75);
      },
      // 스탠드 조명: 받침, 기둥, 따뜻하게 빛나는 갓
      'floor-lamp': (g) => {
        cylinder(0.17, 0.19, 0.04, WOOD_DARK, 0, 0.02, 0, g);
        cylinder(0.016, 0.016, 1.42, 0xcfa575, 0, 0.73, 0, g);
        // 갓과 전구는 조명마다 따로 켜고 끄므로 재질을 함께 쓰지 않는다
        const shadeLit = keep(new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.82, side: THREE.DoubleSide, emissive: 0xffd9a0, emissiveIntensity: 0.9 }));
        const bulbLit = keep(new THREE.MeshStandardMaterial({ color: 0xfff3c4, roughness: 0.82, emissive: 0xffd98a, emissiveIntensity: 2.4 }));
        turned([[0.21, 1.38], [0.13, 1.68], [0.125, 1.68], [0.2, 1.38]], shadeLit, 0, 0, 0, g);
        ball(0.05, 0xfff3c4, 0, 1.45, 0, g).material = bulbLit;
        // 둘레를 따뜻하게 비추는 빛 (그림자는 만들지 않는다). 켜면 둘레가 눈에 띄게 환해진다
        const light = new THREE.PointLight(0xffd59a, 7, 6.5, 1.3);
        light.position.set(0, 1.42, 0);
        g.add(light);
        g.userData.setLight = (on: boolean) => {
          shadeLit.emissiveIntensity = on ? 0.9 : 0;
          bulbLit.emissiveIntensity = on ? 2.4 : 0;
          light.visible = on;
          g.userData.lightOn = on;
        };
        g.userData.setLight(true);
        propContact(g, 0.6, 0.6);
      },
      // 안락의자: 분홍 천 의자
      armchair: (g) => {
        legs(0.33, 0.28, 0.1, 0.025, WOOD_DARK, g);
        softBox(0.86, 0.22, 0.74, 0xf3b6c8, 0, 0.21, 0, g);
        softBox(0.64, 0.12, 0.6, 0xf9c5d8, 0, 0.37, 0.04, g, 0.05);
        softBox(0.86, 0.6, 0.18, 0xf3b6c8, 0, 0.6, -0.28, g);
        for (const side of [-1, 1]) softBox(0.15, 0.36, 0.74, 0xf3b6c8, side * 0.36, 0.44, 0, g, 0.06);
        propContact(g, 1.15, 1.05);
      },
      // 소파: 하늘색 2인용
      sofa: (g) => {
        legs(0.82, 0.3, 0.1, 0.025, WOOD_DARK, g);
        softBox(1.86, 0.22, 0.8, 0x9fc5e8, 0, 0.21, 0, g);
        for (const x of [-0.42, 0.42]) softBox(0.8, 0.13, 0.62, 0xb7d6f0, x, 0.38, 0.05, g, 0.05);
        softBox(1.86, 0.58, 0.2, 0x9fc5e8, 0, 0.6, -0.3, g);
        for (const side of [-1, 1]) softBox(0.16, 0.36, 0.8, 0x9fc5e8, side * 0.85, 0.44, 0, g, 0.06);
        // 쿠션 하나
        softBox(0.3, 0.28, 0.1, 0xf9d65c, -0.58, 0.55, -0.15, g, 0.05).rotation.z = 0.15;
        propContact(g, 2.2, 1.1);
      },
      // 사이드 테이블: 둥근 상판에 작은 꽃병과 책
      'side-table': (g) => {
        cylinder(0.17, 0.19, 0.03, WOOD_DARK, 0, 0.015, 0, g);
        cylinder(0.025, 0.03, 0.5, WOOD_DARK, 0, 0.27, 0, g);
        cylinder(0.3, 0.29, 0.04, WOOD, 0, 0.54, 0, g);
        turned([[0, 0], [0.04, 0], [0.05, 0.05], [0.03, 0.12], [0.035, 0.15], [0, 0.15]], mat(0x9fd3d6, { roughness: 0.3 }), -0.1, 0.56, 0, g);
        ball(0.03, 0xf48fb1, -0.1, 0.74, 0, g);
        box(0.16, 0.03, 0.12, 0xb388eb, 0.1, 0.575, 0.03, g, 0.005).rotation.y = 0.3;
        propContact(g, 0.75, 0.75);
      },
      // 책 더미
      'book-stack': (g) => {
        let y = 0;
        [0x6fb7e9, 0xf48fb1, 0xf9d65c, 0x7cb86a, 0xb388eb, 0xf4a24c].forEach((c, k) => {
          const h = 0.05 + (k % 3) * 0.012;
          const book = box(0.34 - k * 0.025, h, 0.25 - k * 0.012, c, 0, y + h / 2, 0, g, 0.008);
          book.rotation.y = (k % 2 ? 1 : -1) * (0.08 + k * 0.03);
          // 책장 사이로 보이는 종이 (책 안쪽 좌표)
          box(0.32 - k * 0.025, h * 0.7, 0.01, 0xfff8e7, 0, 0, (0.25 - k * 0.012) / 2, book, 0.002).castShadow = false;
          y += h;
        });
        propContact(g, 0.55, 0.45);
      },
      // 서랍장: 서랍 셋에 손잡이, 위에 작은 화분
      drawer: (g) => {
        legs(0.38, 0.17, 0.08, 0.025, WOOD_DARK, g);
        box(0.9, 0.72, 0.46, WOOD_LIGHT, 0, 0.44, 0, g, 0.025);
        for (const y of [0.2, 0.44, 0.68]) {
          box(0.8, 0.2, 0.03, 0xfff3df, 0, y, 0.235, g, 0.012);
          ball(0.022, WOOD_DARK, 0, y, 0.26, g);
        }
        plant(0.27, 0.8, 0, 0.32, g, 8);
        propContact(g, 1.1, 0.7);
      },
      // 빈백: 몽실한 보라 쿠션
      'bean-bag': (g) => {
        turned(smoothProfile([[0, 0], [0.38, 0.01], [0.47, 0.14], [0.44, 0.32], [0.3, 0.46], [0.12, 0.47], [0, 0.42]]), fabric(0xc7a5ee), 0, 0, 0, g);
        ball(0.2, 0xb995e6, 0.02, 0.44, -0.16, g).scale.set(1.6, 0.6, 0.9);
        propContact(g, 1.1, 1.1);
      },
      // 둥근 깔개: 노랑·하양·분홍 동심원
      'round-rug': (g) => {
        const ring = (r: number, h: number, color: number) => {
          const m = at(add(new THREE.CylinderGeometry(r, r, h, 48), mat(color, { roughness: 1 }), g), 0, h / 2, 0);
          m.castShadow = false;
        };
        ring(0.9, 0.014, 0xf9d65c);
        ring(0.66, 0.016, 0xfff3df);
        ring(0.36, 0.018, 0xf48fb1);
      },
      // 지구본: 나무 받침 위의 파란 공
      globe: (g) => {
        cylinder(0.12, 0.14, 0.04, WOOD_DARK, 0, 0.02, 0, g);
        cylinder(0.015, 0.015, 0.36, WOOD_DARK, 0, 0.2, 0, g);
        const holder = addGroup(0, 0.5, 0, g);
        holder.rotation.z = 0.4;
        ball(0.17, 0x6fb7e9, 0, 0, 0, holder);
        [[0.4, 0.3], [2.2, -0.2], [3.6, 0.5], [5, -0.4]].forEach(([lon, lat]) => {
          const land = ball(0.07, 0x7cb86a, Math.cos(lon) * Math.cos(lat) * 0.15, Math.sin(lat) * 0.15, Math.sin(lon) * Math.cos(lat) * 0.15, holder);
          land.scale.set(1, 0.6, 1);
        });
        const hoop = add(new THREE.TorusGeometry(0.2, 0.01, 6, 32, Math.PI * 1.2), mat(0xcfa575), holder);
        hoop.rotation.y = Math.PI / 2;
        hoop.rotation.z = -Math.PI * 0.6;
        propContact(g, 0.5, 0.5);
      },
      // 캔버스 더미: 벽에 기대 놓은 그림 셋
      'canvas-stack': (g) => {
        [
          [0, 0.62, 0.48, -0.12, 0x9fc5e8],
          [0.06, 0.52, 0.42, -0.04, 0xf9c5d8],
          [-0.08, 0.44, 0.36, 0.04, 0xf9d65c],
        ].forEach(([x, w, h, z, c]) => {
          const canvas = addGroup(x, 0, z, g);
          canvas.rotation.x = -0.16;
          box(w, h, 0.03, 0xfffdf8, 0, h / 2, 0, canvas, 0.006);
          box(w * 0.8, h * 0.7, 0.01, c, 0, h / 2, 0.018, canvas, 0.004).castShadow = false;
          ball(h * 0.12, 0xffffff, w * 0.18, h * 0.62, 0.022, canvas).scale.z = 0.2;
        });
        propContact(g, 0.9, 0.55);
      },
      // 물감 통: 흘러내린 물감 자국
      'paint-bucket': (g) => {
        turned([[0, 0], [0.12, 0], [0.14, 0.26], [0.13, 0.26], [0.115, 0.02], [0, 0.02]], mat(0xf4f1ea, { side: THREE.DoubleSide, roughness: 0.5 }), 0, 0, 0, g);
        cylinder(0.125, 0.125, 0.01, 0x6fb7e9, 0, 0.23, 0, g).castShadow = false;
        for (const a of [0.3, 1.4, 2.6]) box(0.04, 0.09, 0.01, 0x6fb7e9, Math.cos(a) * 0.137, 0.21, Math.sin(a) * 0.137, g, 0.005).rotation.y = -a + Math.PI / 2;
        const handle = add(new THREE.TorusGeometry(0.13, 0.006, 6, 24, Math.PI), mat(0x9a9a9a), g);
        handle.position.y = 0.26;
        // 붓 하나
        const brush = addGroup(0.03, 0.2, 0, g);
        brush.rotation.z = -0.35;
        cylinder(0.008, 0.008, 0.26, WOOD_DARK, 0, 0.13, 0, brush);
        propContact(g, 0.45, 0.45);
      },
      // 물뿌리개
      'watering-can': (g) => {
        turned([[0, 0], [0.11, 0], [0.12, 0.02], [0.12, 0.18], [0.1, 0.2], [0, 0.2]], mat(0x8fd3c1, { roughness: 0.45 }), 0, 0, 0, g);
        const spout = cylinder(0.012, 0.024, 0.26, 0x8fd3c1, 0.16, 0.16, 0, g);
        spout.rotation.z = -0.9;
        cylinder(0.035, 0.02, 0.04, 0x7cc4b2, 0.27, 0.25, 0, g).rotation.z = -0.9;
        const handle = add(new THREE.TorusGeometry(0.08, 0.012, 8, 20, Math.PI), mat(0x7cc4b2), g);
        handle.position.set(-0.04, 0.2, 0);
        propContact(g, 0.55, 0.35);
      },
      // 털실 바구니: 털실 뭉치와 뜨개바늘
      'yarn-basket': (g) => {
        turned([[0, 0], [0.2, 0], [0.22, 0.02], [0.26, 0.2], [0.27, 0.22], [0.25, 0.22], [0.235, 0.03], [0, 0.03]], mat(0xcfa26b, { map: linen }), 0, 0, 0, g);
        [
          [-0.08, 0.2, 0.02, 0xf48fb1],
          [0.08, 0.21, -0.03, 0x9fc5e8],
          [0, 0.24, 0.09, 0xf9d65c],
          [0.02, 0.27, -0.06, 0xffffff],
        ].forEach(([x, y, z, c]) => ball(0.085, c, x, y, z, g).material = fabric(c));
        for (const side of [-1, 1]) {
          const needle = cylinder(0.006, 0.006, 0.36, 0xcfd4dc, side * 0.03, 0.36, 0, g);
          needle.rotation.z = side * 0.35;
        }
        propContact(g, 0.65, 0.65);
      },
      // 작은 이젤: 세 다리 위에 작은 그림
      'small-easel': (g) => {
        for (const side of [-1, 1]) {
          const leg = box(0.04, 0.9, 0.04, WOOD, side * 0.16, 0.45, 0.04, g, 0.008);
          leg.rotation.set(-0.08, 0, side * -0.16);
        }
        const back = box(0.04, 0.9, 0.04, WOOD_DARK, 0, 0.43, -0.16, g, 0.008);
        back.rotation.x = 0.3;
        box(0.42, 0.03, 0.08, WOOD, 0, 0.36, 0.08, g, 0.008);
        const art = addGroup(0, 0.38, 0.06, g);
        art.rotation.x = -0.1;
        box(0.4, 0.32, 0.025, 0xfffdf8, 0, 0.16, 0, art, 0.005);
        box(0.32, 0.12, 0.01, 0x9fd3a0, 0, 0.08, 0.015, art, 0.003).castShadow = false;
        ball(0.05, 0xf9d65c, 0.09, 0.23, 0.016, art).scale.z = 0.2;
        propContact(g, 0.7, 0.6);
      },
      // 라디오: 주황 몸통, 스피커, 손잡이
      radio: (g) => {
        box(0.42, 0.24, 0.16, 0xf4a24c, 0, 0.12, 0, g, 0.04);
        const speaker = cylinder(0.075, 0.075, 0.02, 0xfff3df, -0.08, 0.12, 0.08, g);
        speaker.rotation.x = Math.PI / 2;
        for (const y of [0.16, 0.12, 0.08]) box(0.1, 0.012, 0.01, 0xd98e3f, 0.1, y, 0.082, g, 0.003).castShadow = false;
        const dial = cylinder(0.02, 0.02, 0.02, 0x8a6a4a, 0.16, 0.19, 0.08, g);
        dial.rotation.x = Math.PI / 2;
        const handle = add(new THREE.TorusGeometry(0.13, 0.012, 6, 20, Math.PI), mat(0x8a6a4a), g);
        handle.position.y = 0.24;
        const antenna = cylinder(0.004, 0.004, 0.3, 0xcfd4dc, 0.17, 0.36, 0, g);
        antenna.rotation.z = -0.4;
        propContact(g, 0.55, 0.35);
      },
      // 스피커: 크림색 나무 몸통에 격자 천과 금빛 테·손잡이 (마샬 스타일). 누르면 배경 음악을 켜고 끈다.
      speaker: (g) => {
        const CREAM = 0xf6efe2;
        const GOLD = 0xcaa04f;
        for (const [lx, lz] of [[-0.16, -0.08], [0.16, -0.08], [-0.16, 0.08], [0.16, 0.08]]) cylinder(0.016, 0.014, 0.022, 0x4a4036, lx, 0.011, lz, g);
        box(0.4, 0.23, 0.2, CREAM, 0, 0.145, 0, g, 0.014);
        // 앞면 격자 천: 살짝 도드라진 베이지 판에 가로줄
        box(0.35, 0.18, 0.012, 0xb5a991, 0, 0.14, 0.1, g, 0.008).castShadow = false;
        for (let k = 0; k < 8; k++) box(0.336, 0.007, 0.005, 0xa2957c, 0, 0.065 + k * 0.021, 0.107, g, 0.002).castShadow = false;
        // 금빛 글자판 (Marshall 필기체 자리)
        box(0.2, 0.036, 0.01, GOLD, 0, 0.138, 0.109, g, 0.008).castShadow = false;
        // 앞면을 두르는 금빛 가는 테
        for (const [w, h, y] of [[0.372, 0.008, 0.237], [0.372, 0.008, 0.043]]) box(w, h, 0.012, GOLD, 0, y, 0.1, g, 0.003).castShadow = false;
        // 위판: 금빛 손잡이 셋과 작은 스위치
        for (const x of [-0.07, 0, 0.07]) cylinder(0.017, 0.017, 0.024, GOLD, x, 0.272, -0.035, g);
        box(0.02, 0.014, 0.055, GOLD, 0.14, 0.267, -0.02, g, 0.005);
        // 몸통 아래위를 두르는 금빛 테
        for (const y of [0.035, 0.252]) box(0.405, 0.012, 0.205, GOLD, 0, y, 0, g, 0.005).castShadow = false;
        propContact(g, 0.55, 0.32);
      },
      // 곰 인형
      teddy: (g) => {
        const fur = fabric(0xd9a56c);
        const part = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
          const m = ball(r, 0xd9a56c, x, y, z, g);
          m.material = fur;
          m.scale.set(sx, sy, sz);
          return m;
        };
        part(0.14, 0, 0.15, 0, 1, 1.05, 0.9);
        part(0.11, 0, 0.36, 0.01);
        for (const side of [-1, 1]) {
          part(0.04, side * 0.08, 0.45, 0);
          part(0.05, side * 0.13, 0.2, 0.05, 1, 1.4, 1);
          part(0.055, side * 0.08, 0.05, 0.1, 1, 0.8, 1.3);
          ball(0.012, 0x3b2a20, side * 0.04, 0.39, 0.1, g);
        }
        ball(0.045, 0xfff3df, 0, 0.34, 0.1, g).scale.z = 0.7;
        ball(0.015, 0x3b2a20, 0, 0.35, 0.135, g);
        // 리본
        for (const side of [-1, 1]) ball(0.03, 0xf48fb1, side * 0.035, 0.27, 0.09, g).scale.set(1.3, 0.8, 0.6);
        propContact(g, 0.5, 0.45);
      },
      // 나무 스툴: 다리 셋
      'wood-stool': (g) => {
        cylinder(0.2, 0.19, 0.05, WOOD, 0, 0.47, 0, g);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          const leg = cylinder(0.022, 0.028, 0.48, WOOD_DARK, Math.cos(a) * 0.13, 0.23, Math.sin(a) * 0.13, g);
          leg.rotation.set(Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15);
        }
        propContact(g, 0.6, 0.6);
      },
      // 옷걸이: 기둥 위에 고리, 모자와 목도리
      // 전시관: 흰 받침 위에 선 검은 인물상 (한 팔을 높이 든 길쭉한 사람)
      'statue-figure': (g) => {
        const plinth = mat(0xf7f6f2, { roughness: 0.7 });
        const stone = mat(STATUE, { roughness: 0.42, metalness: 0.3 });
        box(0.56, 0.92, 0.56, 0xf7f6f2, 0, 0.46, 0, g, 0.01).material = plinth;
        box(0.6, 0.03, 0.6, 0xe9e7e2, 0, 0.935, 0, g, 0.006);
        const top = 0.95;
        // 다리 둘과 발판
        cylinder(0.11, 0.12, 0.04, STATUE, 0, top + 0.02, 0, g).material = stone;
        for (const side of [-1, 1]) {
          const leg = cylinder(0.032, 0.045, 0.62, STATUE, side * 0.05, top + 0.34, 0, g);
          leg.material = stone;
          leg.rotation.z = side * 0.06;
        }
        // 몸통: 위로 갈수록 가늘어지는 길쭉한 몸
        const body = turned(smoothProfile([[0, 0], [0.085, 0.02], [0.1, 0.2], [0.08, 0.42], [0.05, 0.5], [0, 0.52]]), stone, 0, top + 0.62, 0, g);
        body.scale.set(1, 1, 0.7);
        // 고개를 살짝 숙인 머리
        ball(0.065, STATUE, 0.01, top + 1.22, 0.02, g).material = stone;
        // 한 팔은 머리 위로 높이 들고, 한 팔은 몸 옆으로 내린다
        const up = cylinder(0.022, 0.03, 0.52, STATUE, 0.09, top + 1.28, 0, g);
        up.material = stone;
        up.rotation.z = -0.22;
        ball(0.03, STATUE, 0.15, top + 1.54, 0, g).material = stone;
        const down = cylinder(0.022, 0.03, 0.46, STATUE, -0.12, top + 0.86, 0, g);
        down.material = stone;
        down.rotation.z = -0.18;
        propContact(g, 0.8, 0.8);
      },
      // 전시관: 흰 받침 위의 작은 검은 흉상
      'statue-bust': (g) => {
        const plinth = mat(0xf7f6f2, { roughness: 0.7 });
        const stone = mat(STATUE, { roughness: 0.4, metalness: 0.3 });
        box(0.5, 1.02, 0.5, 0xf7f6f2, 0, 0.51, 0, g, 0.01).material = plinth;
        const top = 1.02;
        // 받침돌, 어깨, 목, 머리
        box(0.2, 0.06, 0.16, STATUE_LIGHT, 0, top + 0.03, 0, g, 0.01);
        const shoulders = turned(smoothProfile([[0, 0], [0.13, 0], [0.12, 0.07], [0.06, 0.13], [0, 0.14]]), stone, 0, top + 0.06, 0, g);
        shoulders.scale.set(1, 1, 0.65);
        cylinder(0.035, 0.04, 0.08, STATUE, 0, top + 0.22, 0, g).material = stone;
        const head = ball(0.075, STATUE, 0, top + 0.32, 0.005, g);
        head.material = stone;
        head.scale.set(0.9, 1.15, 1);
        propContact(g, 0.7, 0.7);
      },
      // 전시관: 흰 받침 위에 선 검은 말 (옆에서 보이는 말상, 머리는 +x 쪽)
      'statue-horse': (g) => {
        const plinth = mat(0xf7f6f2, { roughness: 0.7 });
        const stone = mat(STATUE, { roughness: 0.42, metalness: 0.3 });
        box(0.66, 0.74, 0.5, 0xf7f6f2, 0, 0.37, 0, g, 0.01).material = plinth;
        box(0.7, 0.03, 0.54, 0xe9e7e2, 0, 0.755, 0, g, 0.006);
        const top = 0.77;
        // 다리 넷 (앞다리는 조금 가늘다)
        for (const side of [-1, 1]) {
          for (const [x, rTop, rBottom] of [[-0.14, 0.032, 0.038], [0.15, 0.028, 0.034]] as const) {
            const leg = cylinder(rTop, rBottom, 0.4, STATUE, x, top + 0.2, side * 0.08, g);
            leg.material = stone;
            leg.rotation.z = x < 0 ? 0.05 : -0.04;
          }
        }
        // 몸통: 둥근 통에 앞가슴과 엉덩이를 공으로 붙여 말 몸매를 만든다
        const body = box(0.46, 0.25, 0.22, STATUE, 0, top + 0.52, 0, g, 0.1);
        body.material = stone;
        const rump = ball(0.13, STATUE, -0.2, top + 0.53, 0, g);
        rump.material = stone;
        rump.scale.set(1, 1, 0.85);
        const chest = ball(0.12, STATUE, 0.18, top + 0.5, 0, g);
        chest.material = stone;
        chest.scale.set(1, 1, 0.85);
        // 목: 앞가슴에서 비스듬히 위로
        const neck = cylinder(0.055, 0.09, 0.34, STATUE, 0.25, top + 0.69, 0, g);
        neck.material = stone;
        neck.rotation.z = -0.52;
        // 머리: 코끝을 조금 숙인 길쭉한 머리
        const head = box(0.23, 0.11, 0.1, STATUE, 0.42, top + 0.84, 0, g, 0.045);
        head.material = stone;
        head.rotation.z = -0.22;
        const muzzle = ball(0.05, STATUE, 0.52, top + 0.81, 0, g);
        muzzle.material = stone;
        muzzle.scale.set(1, 0.85, 0.85);
        // 귀 둘: 머리 위에 짧게 선다
        for (const side of [-1, 1]) {
          const ear = cylinder(0.002, 0.016, 0.045, STATUE, 0.355, top + 0.93, side * 0.033, g);
          ear.material = stone;
          ear.rotation.z = -0.1;
        }
        // 갈기는 목 뒤쪽을 따라 얇게, 꼬리는 엉덩이에서 아래로
        const mane = box(0.24, 0.045, 0.03, STATUE_LIGHT, 0.235, top + 0.755, 0, g, 0.015);
        mane.rotation.z = -0.52;
        const tail = cylinder(0.014, 0.042, 0.3, STATUE_LIGHT, -0.3, top + 0.42, 0, g);
        tail.rotation.z = 0.75;
        propContact(g, 0.9, 0.7);
      },
      // 전시관: 흰 받침 위에 앉은 검은 새 (부리는 +x 쪽)
      'statue-bird': (g) => {
        const plinth = mat(0xf7f6f2, { roughness: 0.7 });
        const stone = mat(STATUE, { roughness: 0.4, metalness: 0.3 });
        box(0.46, 0.88, 0.46, 0xf7f6f2, 0, 0.44, 0, g, 0.01).material = plinth;
        box(0.5, 0.03, 0.5, 0xe9e7e2, 0, 0.895, 0, g, 0.006);
        const top = 0.91;
        // 받침돌
        box(0.26, 0.05, 0.2, STATUE_LIGHT, 0, top + 0.025, 0, g, 0.01);
        // 다리 둘
        for (const side of [-1, 1]) {
          const leg = cylinder(0.01, 0.011, 0.11, STATUE, 0.02, top + 0.1, side * 0.035, g);
          leg.material = stone;
        }
        // 몸통: 앞이 들린 달걀 모양
        const body = ball(0.13, STATUE, 0, top + 0.24, 0, g);
        body.material = stone;
        body.scale.set(1.3, 0.95, 0.9);
        body.rotation.z = 0.2;
        // 접은 날개 둘을 몸 옆에 붙인다
        for (const side of [-1, 1]) {
          const wing = ball(0.105, STATUE, -0.02, top + 0.25, side * 0.1, g);
          wing.material = stone;
          wing.scale.set(1.45, 0.72, 0.4);
          wing.rotation.z = 0.22;
        }
        // 머리와 부리
        const head = ball(0.082, STATUE, 0.15, top + 0.39, 0, g);
        head.material = stone;
        const beak = cylinder(0.001, 0.028, 0.1, STATUE_LIGHT, 0.25, top + 0.375, 0, g);
        beak.rotation.z = -Math.PI / 2 + 0.12;
        // 꼬리: 뒤로 뻗어 살짝 들린다
        const tail = box(0.26, 0.04, 0.11, STATUE, -0.24, top + 0.28, 0, g, 0.02);
        tail.material = stone;
        tail.rotation.z = 0.3;
        propContact(g, 0.65, 0.65);
      },
      // 크리스마스 트리: 빨간 화분에 세 겹 초록 잎, 알록달록 장식 공과 반짝이는 꼬마전구, 꼭대기의 금별, 아래 선물 상자
      'xmas-tree': (g) => {
        turned([[0, 0], [0.2, 0], [0.23, 0.22], [0.25, 0.25], [0, 0.25]], mat(0xc8343c, { roughness: 0.6 }), 0, 0, 0, g);
        cylinder(0.05, 0.06, 0.18, WOOD_DARK, 0, 0.33, 0, g);
        const green = [0x2f8a4e, 0x37995a, 0x3fa864];
        const tiers: [number, number, number][] = [
          [0.48, 0.62, 0.42],
          [0.38, 0.55, 0.78],
          [0.27, 0.46, 1.1],
        ];
        tiers.forEach(([r, h, y], k) => {
          const cone = add(new THREE.ConeGeometry(r, h, 24), mat(green[k], { roughness: 0.8 }), g);
          cone.position.set(0, y + h / 2 - 0.05, 0);
        });
        const colors = [0xe8505b, 0xf9d65c, 0x6fb7e9, 0xffffff, 0xb388eb, 0xf4a24c];
        let n = 0;
        tiers.forEach(([r, h, y]) => {
          for (let k = 0; k < 7; k++) {
            const a = (k / 7) * Math.PI * 2 + y * 3;
            const t = 0.25 + (k % 3) * 0.22;
            const rr = r * (1 - t) * 0.98;
            ball(0.035, colors[n++ % colors.length], Math.sin(a) * rr, y + h * t - 0.05, Math.cos(a) * rr, g);
          }
        });
        // 꼬마전구: 저절로 빛나는 작은 알
        const bulbs = [0xfff3a0, 0xffd0e0, 0xc8f0ff];
        for (let k = 0; k < 18; k++) {
          const tier = tiers[k % 3];
          const a = k * 1.7;
          const t = 0.1 + ((k * 0.37) % 0.8);
          const rr = tier[0] * (1 - t);
          const bulb = ball(0.018, bulbs[k % 3], Math.sin(a) * rr, tier[2] + tier[1] * t - 0.05, Math.cos(a) * rr, g);
          bulb.material = mat(bulbs[k % 3], { emissive: bulbs[k % 3], emissiveIntensity: 0.9 });
          bulb.castShadow = false;
        }
        // 꼭대기의 금별
        const star = new THREE.Shape();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 === 0 ? 0.12 : 0.05;
          const a = (k / 10) * Math.PI * 2 + Math.PI / 2;
          if (k === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        const starMesh = add(new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008 }), mat(0xf6c445, { roughness: 0.3, metalness: 0.6, emissive: 0x8a6410, emissiveIntensity: 0.4 }), g);
        starMesh.position.set(0, 1.62, -0.015);
        // 트리 아래 선물 상자 둘
        box(0.2, 0.16, 0.2, 0x6fb7e9, 0.3, 0.08, 0.2, g, 0.01);
        box(0.21, 0.03, 0.04, 0xffffff, 0.3, 0.165, 0.2, g, 0.005);
        box(0.16, 0.13, 0.16, 0xf48fb1, -0.28, 0.065, 0.25, g, 0.01);
        box(0.04, 0.14, 0.17, 0xf9d65c, -0.28, 0.07, 0.25, g, 0.005);
        propContact(g, 0.95, 0.95);
      },
      'coat-stand': (g) => {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          const foot = box(0.3, 0.03, 0.04, WOOD_DARK, Math.cos(a) * 0.13, 0.03, Math.sin(a) * 0.13, g, 0.01);
          foot.rotation.y = -a;
        }
        cylinder(0.022, 0.026, 1.6, WOOD, 0, 0.82, 0, g);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          const hook = cylinder(0.01, 0.01, 0.14, WOOD_DARK, Math.cos(a) * 0.06, 1.52, Math.sin(a) * 0.06, g);
          hook.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
        }
        ball(0.03, WOOD_DARK, 0, 1.64, 0, g);
        // 밀짚모자와 분홍 목도리
        turned([[0, 0], [0.17, 0], [0.17, 0.01], [0.09, 0.015], [0.08, 0.08], [0, 0.085]], mat(0xf2d38a), 0.1, 1.5, 0, g).rotation.z = -0.4;
        const scarf = box(0.08, 0.5, 0.02, 0xf48fb1, -0.08, 1.25, 0.03, g, 0.01);
        scarf.material = fabric(0xf48fb1);
        scarf.rotation.z = 0.12;
        propContact(g, 0.6, 0.6);
      },
      // 고양이 방석: 동그란 방석에 잠든 고양이
      'cat-bed': (g) => {
        const rim = add(new THREE.TorusGeometry(0.27, 0.09, 10, 32), fabric(0xf9c5d8), g);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.09;
        cylinder(0.27, 0.27, 0.06, 0xfff3df, 0, 0.04, 0, g).material = fabric(0xfff3df);
        const cat = addGroup(0, 0.1, 0, g);
        const body = ball(0.13, 0xb9b4ad, 0, 0.06, 0, cat);
        body.scale.set(1.2, 0.6, 0.9);
        ball(0.075, 0xb9b4ad, 0.13, 0.08, 0.05, cat);
        for (const side of [-1, 1]) {
          const ear = add(new THREE.ConeGeometry(0.025, 0.05, 8), mat(0xb9b4ad), cat);
          ear.position.set(0.14 + side * 0.03, 0.15, 0.05 - side * 0.02);
        }
        const tail = add(new THREE.TorusGeometry(0.12, 0.022, 6, 16, Math.PI), mat(0xa9a39b), cat);
        tail.rotation.x = Math.PI / 2;
        tail.position.set(-0.02, 0.03, 0.02);
        propContact(g, 0.8, 0.8);
      },
    };
  }

  /** 여러 개 놓을 수 있는 가구를 만드는 함수 (가구 추가로 늘린 복사본도 이걸로 만든다) */
  const PROP_MAKERS: Partial<Record<PropKind, (g: THREE.Group) => void>> = {
    boxes: makeBoxes,
    'plant-big': makeBigPlant,
    crate: makeCrate,
    basket: makeBasket,
    cart: makeCart,
    rug: makeRug,
    stool: makeStool,
    pouf: makePouf,
    'tea-cushion': makeZabuton,
    ...extraMakers(),
  };
  /** 복사본을 하나 만든다 (부딪히는 원은 propObstacles 쪽에서 붙인다) */
  const buildCopy = (key: string): THREE.Group | null => {
    const kind = propKind(key);
    const make = kind ? PROP_MAKERS[kind] : undefined;
    if (!make || propGroups.has(key)) return null;
    const g = propGroup(key);
    make(g);
    // 조명은 저장된 대로 켜거나 끈다
    if (typeof g.userData.setLight === 'function') g.userData.setLight(propPlace(decor, key).off !== true);
    return g;
  };
  // 오른쪽 벽의 서랍장과 그 위의 스피커 (처음부터 있는 물건이지만 만드는 법은 복사본과 같다)
  buildCopy('drawer');
  buildCopy('speaker');
  for (const key of propCopyKeys(decor)) buildCopy(key);
  /** 옮길 수 있는 물건의 장애물 (물건을 옮기면 같이 옮긴다) */
  const circlesOf = (key: string) => PROP_INFO[propKind(key)!].circles.map((local) => ({ x: 0, z: 0, r: local.r, propId: key, local }));
  const propObstacles = [...propGroups.keys()].flatMap(circlesOf);
  /** 고를 수 있는 물건들 (복사본을 놓거나 치우면 늘고 준다) */
  const propObjects: THREE.Object3D[] = [...propGroups.values()];
  let liftedProp: string | null = null;
  // 고른 물건 아래에 깔리는 고리 (숨 쉬듯 커졌다 작아진다)
  const ringMat = noOutline(keep(new THREE.MeshBasicMaterial({ color: 0xff8fb8, transparent: true, opacity: 0.85, depthWrite: false })));
  const selectRing = new THREE.Mesh(keep(new THREE.RingGeometry(0.86, 1, 48)), ringMat);
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.renderOrder = 2;
  selectRing.visible = false;
  let ringSize = 1;

  // 쓰임이 있는 물건: 옮기면 앉는 자리, 서는 자리, 누르는 표시, 부딪히는 원도 따라간다.
  const paintSeat: Seat = { approach: { x: 0, z: 0 }, seat: new THREE.Vector3(0, 0.6, 0), heading: 0 };
  const teaSeat: Seat = { approach: { x: 0, z: 0 }, seat: new THREE.Vector3(0, 0.11, 0), heading: Math.PI };
  const readSeat: Seat = { approach: { x: 0, z: 0 }, seat: new THREE.Vector3(0, 0.29, 0), heading: 0 };
  /** 쉬는 자리: 앉을 가구를 고를 때마다 화면 쪽에서 채운다 */
  const restSeat: Seat = { approach: { x: 0, z: 0 }, seat: new THREE.Vector3(0, 0.45, 0), heading: 0 };
  const bookshelfFront = { x: 0, z: 0 };
  /** 물건마다 따라가는 표시: 물건 안쪽 좌표 (x, 높이, z) */
  const tiedSpots: { id: PropId; local: [number, number, number]; spot: THREE.Vector3 }[] = [
    { id: 'easel', local: [0, 2.12, 0], spot: new THREE.Vector3() },
    { id: 'stool', local: [0, 0.9, 0], spot: new THREE.Vector3() },
    { id: 'tea-table', local: [0, 0.95, 0], spot: new THREE.Vector3() },
    { id: 'plant-stand', local: [0, 1.9, 0], spot: new THREE.Vector3() },
    { id: 'bookshelf', local: [-0.28, 1.75, 0], spot: new THREE.Vector3() },
    { id: 'desk', local: [0.92, 1.12, 0.1], spot: new THREE.Vector3() },
    // 스피커는 서랍장 위에 있어 표시도 그만큼 높다
    { id: 'speaker', local: [0, 1.34, 0], spot: new THREE.Vector3() },
  ];
  const spotOf = (id: PropId) => tiedSpots.find((t) => t.id === id)!.spot;
  /** 물건의 지금 자리와 각도 */
  const placeOf = (id: string) => {
    const g = propGroups.get(id)!;
    return { x: g.position.x, z: g.position.z, r: g.rotation.y };
  };
  const roomPoint = (id: string, dx: number, dz: number) => {
    const at = placeOf(id);
    return propLocalToRoom(at.x, at.z, at.r, dx, dz);
  };
  const placeTied = () => {
    for (const o of propObstacles) {
      const p = roomPoint(o.propId, o.local.x, o.local.z);
      // 치운 물건은 부딪히지 않게 방 밖으로 보낸다
      // 치운 물건과 다른 가구 위에 올린 물건은 바닥에서 부딪히지 않게 방 밖으로 보낸다
      const g = propGroups.get(o.propId)!;
      const away = !g.visible || (g.userData.baseY ?? 0) > 0;
      o.x = away ? 999 : p.x;
      o.z = away ? 999 : p.z;
    }
    for (const t of tiedSpots) {
      const p = roomPoint(t.id, t.local[0], t.local[2]);
      t.spot.set(p.x, t.local[1], p.z);
    }
    // 의자에 앉으면 어디에 있든 이젤을 바라본다
    const stoolAt = placeOf('stool');
    const easelAt = placeOf('easel');
    paintSeat.approach = { x: stoolAt.x + 0.78, z: stoolAt.z + 0.3 };
    paintSeat.seat.set(stoolAt.x, 0.6, stoolAt.z);
    paintSeat.heading = Math.atan2(easelAt.x - stoolAt.x, easelAt.z - stoolAt.z);
    // 찻상 방석에 앉으면 찻상을 바라본다
    const cushion = placeOf('tea-cushion');
    const table = placeOf('tea-table');
    teaSeat.approach = { x: cushion.x - 0.2, z: cushion.z + 0.65 };
    teaSeat.seat.set(cushion.x, 0.11, cushion.z);
    teaSeat.heading = Math.atan2(table.x - cushion.x, table.z - cushion.z);
    // 노란 방석을 돌리면 앉아서 바라보는 쪽도 같이 돈다
    const pouf = placeOf('pouf');
    readSeat.approach = { x: pouf.x - 0.75, z: pouf.z + 0.4 };
    readSeat.seat.set(pouf.x, 0.29, pouf.z);
    readSeat.heading = -Math.PI / 2 - 0.35 + pouf.r;
    // 책을 고르러 서는 책장 앞
    const shelfFront = roomPoint('bookshelf', -1.03, 0.4);
    bookshelfFront.x = shelfFront.x;
    bookshelfFront.z = shelfFront.z;
  };
  placeTied();

  let time = 0;
  return {
    group,
    propObjects,
    moveProp(id: string, x: number, z: number, turn?: number) {
      const g = propGroups.get(id);
      if (!g) return { x, z };
      if (turn !== undefined) g.rotation.y = turn;
      const p = clampProp(propKind(id)!, x, z, g.rotation.y);
      g.position.x = p.x;
      g.position.z = p.z;
      placeTied();
      return p;
    },
    setPropGone(id: string, gone: boolean) {
      const g = propGroups.get(id);
      if (!g) return;
      g.visible = !gone;
      placeTied();
    },
    addPropCopy(key: string) {
      const g = buildCopy(key);
      if (!g) return false;
      propObjects.push(g);
      propObstacles.push(...circlesOf(key));
      placeTied();
      return true;
    },
    setPropLight(key: string, on: boolean) {
      const g = propGroups.get(key);
      if (typeof g?.userData.setLight === 'function') g.userData.setLight(on);
    },
    isPropLightOn(key: string) {
      return propGroups.get(key)?.userData.lightOn === true;
    },
    removePropCopy(key: string) {
      const g = propGroups.get(key);
      if (!g || !isPropCopy(key)) return;
      if (liftedProp === key) liftedProp = null;
      g.removeFromParent();
      propGroups.delete(key);
      propObjects.splice(propObjects.indexOf(g), 1);
      for (let i = propObstacles.length - 1; i >= 0; i--) if (propObstacles[i].propId === key) propObstacles.splice(i, 1);
    },
    setPropElevation(key: string, y: number) {
      const g = propGroups.get(key);
      if (!g) return;
      g.userData.baseY = y;
      g.position.y = y + (liftedProp === key ? 0.06 : 0);
      placeTied();
    },
    propElevation(key: string) {
      return propGroups.get(key)?.userData.baseY ?? 0;
    },
    propKeys() {
      return [...propGroups.keys()];
    },
    makePropModel(kind: PropKind) {
      const make = PROP_MAKERS[kind];
      if (!make) return null;
      const g = new THREE.Group();
      make(g);
      // 바닥 음영은 빼고 모형만 (그림의 크기를 맞출 때 음영이 끼지 않게)
      for (const child of [...g.children]) if (child instanceof THREE.Mesh && child.material === shadeMat) child.removeFromParent();
      return g;
    },
    propPosition(id: string) {
      const g = propGroups.get(id);
      if (g) return { x: g.position.x, z: g.position.z, r: g.rotation.y };
      const at = propPlace(decor, id);
      return { x: at.x, z: at.z, r: at.r ?? 0 };
    },
    highlightProp(id: string | null) {
      if (liftedProp) {
        const g = propGroups.get(liftedProp);
        if (g) g.position.y = g.userData.baseY ?? 0;
      }
      liftedProp = id;
      selectRing.removeFromParent();
      selectRing.visible = false;
      if (id) {
        const g = propGroups.get(id);
        if (g) {
          g.position.y = (g.userData.baseY ?? 0) + 0.06;
          // 들어 올린 만큼 내려서 바닥에 붙인다
          selectRing.position.set(0, 0.03 - 0.06, 0);
          ringSize = Math.max(...PROP_INFO[propKind(id)!].half) * 1.25 + 0.2;
          selectRing.scale.setScalar(ringSize);
          selectRing.visible = true;
          g.add(selectRing);
        }
      }
    },
    bounds: { minX: -3.55, maxX: 3.55, minZ: -2.35, maxZ: front - 0.45 },
    obstacles: propObstacles,
    cameraBox: {
      minX: -halfW + 0.3,
      maxX: halfW - 0.3,
      minY: 0.35,
      maxY: height - 0.3,
      minZ: back + 0.3,
      maxZ: front - 0.3,
    },
    // 문 앞에서 출발해 방 가운데로 걸어 들어온다.
    entry: { x: DOOR_X, z: front - 0.55 },
    spawn: { x: 1.3, z: 1.25 },
    seats: {
      // 가구 추가로 놓은 의자·소파·빈백 (앉을 때 정한다)
      rest: restSeat,
      // 이젤 앞 의자: 캔버스를 바라본다
      paint: paintSeat,
      // 창가 방석: 찻상 너머 창밖을 바라본다
      tea: teaSeat,
      // 책장 옆 노란 방석: 방 안쪽을 바라본다
      read: readSeat,
    },
    bookshelfFront,
    board,
    setBoardAspect,
    setBoardPicture,
    hotspots: [
      { id: 'easel', label: '이젤', icon: '🎨', position: spotOf('easel'), available: true },
      { id: 'stool', label: '의자', icon: '🪑', position: spotOf('stool'), available: true },
      { id: 'window', label: '창가에서 차 마시기', icon: '☕', position: spotOf('tea-table'), available: true },
      { id: 'plant', label: '화분 바꾸기', icon: '🌱', position: spotOf('plant-stand'), available: true },
      { id: 'bookshelf', label: '책 읽기', icon: '📖', position: spotOf('bookshelf'), available: true },
      // 서랍장 위의 스피커: 배경 음악 켜고 끄기 (아이콘과 이름은 지금 상태에 맞춰 바뀐다)
      { id: 'speaker', label: '배경 음악 끄기', icon: '🎵', position: spotOf('speaker'), available: true },
      // 책상 위의 팔레트: 나만의 물감 만들기
      { id: 'palette', label: '나만의 물감 만들기', icon: '🖌️', position: spotOf('desk'), available: true },
      { id: 'camera', label: '사진으로 색칠 그림 만들기', icon: '📷', position: new THREE.Vector3(DOOR_X + 1.25 + 0.24, 2.08, front - 0.14), available: true },
      { id: 'exhibit-door', label: '전시관', icon: '🏛️', position: new THREE.Vector3(EXHIBIT_DOOR.x, EXHIBIT_DOOR.height + 0.4, front - 0.15), available: true },
    ],
    exhibitDoor,
    exhibitPropGroup,
    setWallpaper,
    setFloor,
    exhibitDoorFront: { x: EXHIBIT_DOOR.x + 0.6, z: front - 2.4 },
    setExhibitOpen,
    setPlant(slot: PlantSlot, kind: PlantKind) {
      if (slot === 'window-stand') growPlant(kind);
    },
    galleryWallX: -halfW,
    setWallPictures(items: WallPictureView[]) {
      clearWall();
      items.forEach(buildWallPicture);
      if (highlighted && !wallItems.has(highlighted)) highlighted = null;
      if (highlighted) wallItems.get(highlighted)!.group.position.x = -halfW + 0.04;
    },
    moveWallPicture(id: string, z: number, y: number) {
      const item = wallItems.get(id);
      if (!item) return null;
      const p = clampOnWall(z, y, item.w, item.h);
      item.group.position.z = p.z;
      item.group.position.y = p.y;
      return p;
    },
    wallPictureRect(id: string) {
      const item = wallItems.get(id);
      return item ? { z: item.group.position.z, y: item.group.position.y, w: item.w, h: item.h } : null;
    },
    wallPictureAt(raycaster: THREE.Raycaster) {
      const hit = raycaster.intersectObject(wallGroup, true)[0];
      let object: THREE.Object3D | null = hit?.object ?? null;
      while (object && object.userData.wallId === undefined) object = object.parent;
      return object ? (object.userData.wallId as string) : null;
    },
    previewWallPictureScale(id: string, ratio: number) {
      wallItems.get(id)?.group.scale.set(ratio, ratio, 1);
    },
    wallPictureCorners(id: string) {
      const item = wallItems.get(id);
      return item ? pictureCorners(item) : null;
    },
    wallPictureResizeRange(id: string) {
      const item = wallItems.get(id);
      if (!item) return null;
      return resizeRange({ z: item.group.position.z, y: item.group.position.y }, item.w, item.h, item.border, GALLERY_WALL);
    },
    highlightWallPicture(id: string | null) {
      if (id !== null && !wallItems.has(id)) return;
      for (const [key, item] of wallItems) item.group.position.x = key === id ? -halfW + 0.04 : -halfW;
      highlighted = id;
    },
    update(dt: number) {
      time += dt;
      if (selectRing.visible) {
        selectRing.scale.setScalar(ringSize * (1 + Math.sin(time * 5) * 0.05));
        ringMat.opacity = 0.65 + Math.sin(time * 5) * 0.2;
      }
      // 꽃잎이 흔들리며 떨어지고, 땅에 닿으면 위에서 다시 내려온다
      for (let k = 0; k < PETALS; k++) {
        const phase = petalSeed[k * 2];
        petalPos[k * 3] += Math.sin(time * 0.9 + phase) * 0.35 * dt + 0.12 * dt;
        petalPos[k * 3 + 1] -= petalSeed[k * 2 + 1] * dt;
        petalPos[k * 3 + 2] += Math.cos(time * 0.7 + phase) * 0.15 * dt;
        if (petalPos[k * 3 + 1] < 0) petalPos[k * 3 + 1] = 6;
        if (petalPos[k * 3] > winX + 4.5) petalPos[k * 3] -= 9;
      }
      petalGeometry.attributes.position.needsUpdate = true;
      // 등불이 조금씩 일렁인다
      const flicker = 1 + Math.sin(time * 7.3) * 0.04 + Math.sin(time * 12.1) * 0.03;
      glow.intensity = 2.4 * flicker;
      glowSprite.material.opacity = 0.85 * flicker;
    },
    dispose() {
      clearWall();
      disposables.forEach((d) => d.dispose());
    },
  };
}
