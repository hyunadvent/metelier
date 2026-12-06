import * as THREE from 'three';
import type { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { Character3D, PHOTO_POSES, type Pose3D } from './Character3D';
import {
  findFreeSpot,
  loadDecor,
  canStackProp,
  clampProp,
  onSurface,
  propReach,
  findPropSpot,
  propOverlaps,
  PROP_OVERLAP_SCALE,
  propLocalToRoom,
  MAX_WALL_PICTURES,
  normalizeTurn,
  isPropCopy,
  MAX_PROP_COPIES,
  newPropCopyKey,
  propCopyKeys,
  propKind,
  isExhibitProp,
  GALLERY_WALL,
  propExtent,
  PROP_INFO,
  PROP_TURN,
  propPlace,
  wallPictureSize,
  clampScale,
  exhibitExpandedOf,
  type PropId,
  type PropKind,
  type PropPlace,
  type AtelierDecor,
  type FrameKind,
  type PlantKind,
  type PlantSlot,
  type WallPicture,
  type WallPictureSizeKind,
} from './decor';
import { WallImageCache } from './wallImages';
import { AliveMaskCache } from './alivePicture';
import { buildExhibition, type ExhibitionRoom } from './exhibition';
import type { Outfit } from './outfits';
import { exhibitPictureSize, findExhibitSpot, isExhibitExpanded, setExhibitExpanded as setExhibitSize, shrinkExhibitLayout, shrinkExhibitSpot } from './exhibitWall';
import { Stardust } from './Stardust';
import { grantPaintBuff, paintBuffLeft, teaBuffReached } from '../app/paintBuff';
import { loadEaselPicture } from './easelPicture';
import {
  approachCamera,
  clampDestination,
  fovForAspect,
  stickFrom,
  startsPinch,
  type Stick,
  distanceInsideBox,
  isOnCharacter,
  JUMP_SPEED,
  stepJump,
  stepToward,
  type CameraPose,
  type Ground,
  type Jump,
} from './movement';
import {
  buildAtelierRoom,
  configureRenderer,
  createOutline,
  type Activity,
  type AtelierRoom,
  type Hotspot3D,
  type Hotspot3DId,
  type WallPictureView,
} from './room';

/** 걷는 속도 (미터 / 초) */
/**
 * 가구 추가 창에 쓰는 가구 미리보기 그림 (종류별 data URL).
 * 화실을 다시 지을 때마다 다시 그리면 가구 추가를 열 때마다 기다리므로, 이 창을 연 동안 모아 둔다.
 */
const furnitureImages = new Map<PropKind, string>();

/** 첫 프레임을 이만큼 기다려 보고, 오지 않으면(창이 뒤에 있으면) 그냥 보여 준다 */
const READY_FRAME_WAIT_MS = 2000;

const WALK_SPEED = 2.6;
/** 이만큼(픽셀) 넘게 끌면 누르기가 아니라 둘러보기로 본다. */
const DRAG_THRESHOLD = 6;
/** 전시관 벽을 눌러 그림을 걸 수 있는 높이의 끝 (천장 바로 아래) */
const EXHIBIT_WALL_TOP = 3.35;
/** 방을 오갈 때 어두워지고(그리고 다시 밝아지는) 데 걸리는 시간 */
const FADE_MS = 380;
/** 카메라가 캐릭터 머리에서 이보다 가까우면 캐릭터를 숨긴다 (미터) */
const CAMERA_HIDE_NEAR = 0.85;
/** 1인칭에서 3인칭의 내려다보는 각도보다 고개를 드는 만큼 (라디안) */
const FIRST_PERSON_LIFT = 0.38;
/** 1인칭에서 위아래로 볼 수 있는 한계 (80도) */
const FIRST_PERSON_PITCH = THREE.MathUtils.degToRad(80);
/** 이만큼 누르고 있으면 꾹 누른 것 (깔개처럼 넓은 물건은 꾹 눌러 고른다) */
const HOLD_MS = 450;
/** 터치: 이만큼(픽셀) 끌면 가상 조이스틱이 끝까지 기운다 */
const STICK_RADIUS = 56;
/** 터치로 둘러볼 때의 빠르기 (마우스보다 조금 빠르게: 손가락은 짧게 움직인다) */
// 휴대폰 둘러보기 감도 (예전보다 20% 높임)
const TOUCH_LOOK = { azimuth: 0.00624, polar: 0.00504 };
/** 책장 앞에서 책을 고르는 시간 (초) */
const BROWSE_TIME = 0.9;
/** 활동마다 앉은 자세와, 그 자리를 가리키는 표시 */
const ACTIVITY_POSE: Record<Activity, Pose3D> = { paint: 'sit', tea: 'tea', read: 'read', rest: 'rest' };
/**
 * 활동을 시작하면 카메라가 옮겨 가는 시점. 일어나면 활동 전의 시점으로 돌아간다.
 * 그림 그리기는 정해 둔 시점이 없어 보던 그대로 둔다.
 */
const ACTIVITY_CAMERA: Partial<Record<Activity, CameraPose>> = {
  // 뒤쪽 위에서 내려다본다: 찻상과 창밖이 캐릭터 너머로 보인다
  tea: { azimuth: -0.2, polar: 0.97, distance: 2.6 },
  // 창을 정면으로 두고 가까이 본다: 책 읽는 옆모습과 창, 책장이 함께 보인다
  read: { azimuth: 0.05, polar: 1.25, distance: 2.7 },
};
/** 물건 위에 뜨는 활동 표시: 그 물건을 고른 동안에는 숨겨 돌리기 버튼과 겹치지 않게 한다 */
const SPOT_PROP: Partial<Record<Hotspot3DId, PropId>> = { easel: 'easel', stool: 'stool', window: 'tea-table', plant: 'plant-stand', bookshelf: 'bookshelf', palette: 'desk', speaker: 'speaker' };
/** 치우기 버튼을 보여 줄 물건: 쓰임이 없는 물건과 가구 추가로 늘린 복사본 */
function canRemoveProp(id: string): boolean {
  return isPropCopy(id) || PROP_INFO[propKind(id)!].removable === true;
}
/** 활동하는 동안 쓰고 있어 옮기지 않는 물건 */
const IN_USE: Record<Activity, PropId[]> = { paint: ['stool', 'easel'], tea: ['tea-cushion', 'tea-table'], read: ['pouf', 'bookshelf'], rest: [] };
const ACTIVITY_SPOT: Partial<Record<Activity, Hotspot3DId>> = { paint: 'stool', tea: 'window', read: 'bookshelf' };
/** 앉을 수 있는 가구 위에 뜨는 표시 */
const SEAT_ICON: Partial<Record<PropKind, string>> = { stool: '🪑', pouf: '🪑', 'tea-cushion': '🪑', armchair: '🛋️', sofa: '🛋️', 'bean-bag': '😌' };
/** 누울 수 있는 가구(소파) 위에 앉기 표시와 나란히 뜨는 눕기 표시 */
const LIE_ICON = '😴';
/** 눕기 표시의 이름표: 앉기 표시는 가구 이름표, 눕기 표시는 이 꼬리를 붙인다 */
const LIE_SPOT = '#lie';
/** 원래 있던 의자·방석에 앉는 활동 표시: 이젤 앞 의자(그림), 찻상 방석(차), 노란 방석(책) */
const SEAT_OF_SPOT: Partial<Record<Hotspot3DId, PropId>> = { stool: 'stool', window: 'tea-cushion', bookshelf: 'pouf' };
/**
 * 액션 아이콘은 캐릭터가 그 물건 가까이(물건 가장자리에서 1.2m 안) 가야 스르륵 보인다.
 * 이젤의 그림 고르기 표시만 늘 보인다. 0.9m 에 캐릭터 몸의 반지름(0.3m)을 더한다.
 */
const SPOT_NEAR = 0.9 + 0.3;
/** 늘 보이는 표시: 이젤의 그림 고르기, 그림 벽 (처음 온 사람도 벽에 그림을 걸 수 있는 줄 알게) */
const ALWAYS_SPOTS = new Set<Hotspot3DId>(['easel', 'gallery-wall']);
/** 물건이 아닌 표시의 바닥 자리와 크기 (반 너비·반 깊이) */
const SPOT_HALF: Partial<Record<Hotspot3DId, [number, number]>> = {
  camera: [0.4, 0.15],
  'exhibit-door': [0.45, 0.15],
  'exhibit-back': [0.45, 0.15],
};
/** 켜고 끄기 표시를 보여 줄 물건: 조명 가구 */
function isLampProp(id: string): boolean {
  return PROP_INFO[propKind(id)!].light === true;
}
/** 앉기 표시를 보여 줄 물건: 가구 추가로 놓은 앉을 수 있는 가구 (원래 의자·방석은 활동 표시로 앉는다) */
function canSitOnProp(id: string): boolean {
  return isPropCopy(id) && PROP_INFO[propKind(id)!].seat !== undefined;
}
/** 3인칭 카메라가 위아래로 더 볼 수 있게 넓힌 만큼 (10도) */
const POLAR_WIDEN = (10 * Math.PI) / 180;
const CAMERA = {
  /** 가장 높이서 내려다볼 때 (세로에서 약 44도) */
  minPolar: 0.95 - POLAR_WIDEN,
  /** 가장 낮게 볼 때: 눈높이보다 살짝 아래에서 수평에 가깝게 (약 91도, 카메라는 바닥 위에 남는다) */
  maxPolar: 1.42 + POLAR_WIDEN,
  minDistance: 2.4,
  /** 가장 멀리서 본 거리. 이보다 멀어지지 않고, 벽이나 천장에 닿으면 더 가까워진다. */
  maxDistance: 6.5,
  /** 처음 접속했을 때의 거리 */
  startDistance: 5.3,
  /** 활동 시점으로 옮겨 가거나 돌아올 때의 빠르기. 클수록 빠르다. */
  glideSpeed: 3.15,
};
/** 그림 벽을 바라보는 시점: 캐릭터 뒤(방 안쪽)에서 왼쪽 벽을 정면으로 본다 */
const WALL_CAMERA: CameraPose = { azimuth: Math.PI / 2, polar: 1.42, distance: 4.4 };
/** 그림 벽을 볼 때 캐릭터가 서는 곳의 벽에서 떨어진 거리 */
const WALL_STAND = 1.7;

/** 다른 꾸밈 자리와 겹치지 않는 벽 그림 이름표 */
function newWallId(): string {
  return 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
}

/** 벽지의 색과 무늬를 한 줄로 (바뀌었을 때만 벽지를 다시 그린다) */
function wallpaperKey(decor: Pick<AtelierDecor, 'wallpaper' | 'wallPattern'>): string {
  const p = decor.wallPattern;
  return `${decor.wallpaper ?? 'plaster'}|${p ? `${p.id}${p.color}${p.layout ?? 'grid'}` : ''}`;
}

/** 지금 있는 방: 화실, 전시관 */
export type RoomArea = 'atelier' | 'exhibit';

/** 전시관에서만 보이는 표시 */
const EXHIBIT_SPOTS = new Set<Hotspot3DId>(['exhibit-back']);

export interface Atelier3DEvents {
  /** 자리를 잡고 하는 활동이 바뀌었을 때. 일어나면 null. lying 은 쉬는 동안 소파에 누워 있는가 */
  onActivityChange(activity: Activity | null, lying?: boolean): void;
  /** 의자에 앉은 채로 이젤을 눌렀을 때 */
  onEasel(): void;
  /** 이젤 캔버스에 올라 있는 그림을 눌렀을 때: 의자에 앉은 뒤 그 그림을 이어서 칠한다 */
  onContinuePainting(paintingId: string): void;
  /** 이젤 캔버스에 올라 있는 그림이 바뀌었을 때 (없으면 null) */
  onEaselPicture(paintingId: string | null): void;
  /** 걸이대의 카메라를 눌렀을 때 */
  onCamera(): void;
  /** 책상 위의 팔레트를 눌렀을 때 (나만의 물감 만들기) */
  onPaletteSpot?(): void;
  /** 서랍장 위의 스피커를 눌렀을 때 (배경 음악 켜고 끄기) */
  onSpeaker?(): void;
  /** 그림 벽의 표시를 눌렀을 때 */
  onGalleryWall(): void;
  /** 그림 벽으로 가도 되는가 (로그인해야 그림을 걸 수 있다). false 면 시점을 옮기지 않는다. */
  canUseGalleryWall?(): boolean;
  /** 물건을 옮겨도 되는가 (로그인해야 화실 배치를 저장한다). false 면 옮기지 않는다. */
  canMoveProps?(): boolean;
  /** 가구를 치워도 되는가 (로그인해야 치운다). false 면 치우지 않는다. */
  canRemoveProps?(): boolean;
  /** 물건을 옮겼을 때: 옮긴 물건들의 자리. 저장은 받는 쪽이 한다. */
  onPropsChange?(props: Partial<Record<string, PropPlace>>): void;
  /** 고른 물건을 한 번 더 톡 눌렀을 때 (고르기가 풀린다) */
  onPropTap?(id: string): void;
  /** 가구끼리 겹쳐서 하려던 것을 못 했을 때 (알릴 말) */
  onPropBlocked?(message: string): void;
  /** 물건을 치웠을 때 */
  onPropRemoved?(id: string): void;
  /** 물건을 고르거나(톡 눌렀을 때) 고른 것을 풀었을 때 */
  onPropSelect?(id: string | null): void;
  /** 벽에 건 그림을 고르거나(눌렀거나 옮겼을 때) 고른 것을 풀었을 때 */
  onWallPictureSelect(id: string | null): void;
  /** 벽 그림이 바뀌었을 때 (걸기, 옮기기, 치우기). area: 화실 그림 벽인가 전시관인가. 저장은 받는 쪽이 한다. */
  onWallChange(wall: WallPicture[], area: RoomArea): void;
  /** 화실의 전시관 문을 눌렀을 때 (열려 있으면 받는 쪽이 enterExhibit 을 부른다) */
  onExhibitDoor?(): void;
  /** 화실과 전시관 사이를 오갔을 때 */
  onAreaChange?(area: RoomArea): void;
  /** 캐릭터가 걷기 시작했을 때 (바닥을 누름, 키보드, 다른 활동으로 가기). 하던 꾸미기를 마친다. */
  onCharacterMove(): void;
  /** 둘러보기, 확대·축소, 점프를 했을 때 (안내 문구를 지우는 데 쓴다). 자주 불리므로 받는 쪽은 가볍게 처리한다. */
  onControl?(kind: 'walk' | 'look' | 'zoom' | 'jump'): void;
  /** 차를 마셔 색칠 버프가 걸렸을 때 */
  onPaintBuff?(): void;
  /** 바꿀 수 있는 화분을 눌렀을 때 */
  onPlantSpot(slot: PlantSlot): void;
  /** 아직 준비 중인 활동을 눌렀을 때 */
  onUnavailable(hotspot: Hotspot3D): void;
  /** 캐릭터 머리 위의 의상 아이콘을 눌렀을 때 (의상 교체 창을 연다) */
  onOutfit?(): void;
}

/**
 * 3D 화실 화면: 캐릭터를 뒤에서 따라가는 3인칭 시점.
 * - 바닥을 누르거나(마우스) WASD/방향키로 걷고, 스페이스나 캐릭터를 눌러 점프한다.
 *   손가락으로는 바닥을 눌러도 걷지 않는다 (왼쪽을 끌어 걷는다): 뜻하지 않게 걸어가지 않게.
 * - 화면을 끌면 360도로 둘러보고, 휠로 가까이/멀리 본다. 카메라는 방 밖으로 나가지 않는다.
 * - 의자를 누르면 앉고, 앉아서 이젤을 누르면 색칠을 시작한다.
 * - 창가를 누르면 방석에 앉아 차를 마시고, 책장을 누르면 책을 골라 방석에 앉아 읽는다.
 */
export class Atelier3DView {
  private readonly renderer: THREE.WebGLRenderer;
  /** 물체 둘레에 가는 갈색 선을 둘러 일러스트 같은 느낌을 낸다. */
  private readonly outline: OutlineEffect;
  private readonly scene = new THREE.Scene();
  /** 색칠 버프가 걸려 있는 동안 머리 위로 떨어지는 별가루 */
  private readonly stardust = new Stardust();
  private readonly headAt = new THREE.Vector3();
  /** 이번에 앉아서 차를 마신 시간 (초) */
  private teaTime = 0;
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  /** 1인칭: 카메라가 캐릭터의 머리 높이(귀 말고 머리 가운데)에서 보고, 캐릭터는 보이지 않는다 */
  private firstPerson = false;
  /** 1인칭에서 고개를 든 각도 (라디안, 위가 +) */
  private eyePitch = 0;
  private readonly eye = new THREE.Vector3();
  private readonly room: AtelierRoom;
  private readonly character = new Character3D();
  private readonly spots: { hotspot: Hotspot3D; el: HTMLButtonElement }[] = [];
  private readonly spotLayer = document.createElement('div');
  /** 고른 물건 위에 뜨는 돌리기 버튼 */
  private readonly turnButton = document.createElement('button');
  /** 고른 물건 위에 뜨는 치우기 버튼 (치울 수 있는 물건만). 한 번 누르면 빨개지고, 한 번 더 누르면 치운다. */
  private readonly removeButton = document.createElement('button');
  private removeArmed = false;
  private removeStyle = '';
  /** 가구 추가로 놓은 앉을 수 있는 가구마다 위에 늘 떠 있는 앉기 표시 (누르면 가서 앉는다) */
  /** 이름표는 가구 이름표 (눕기 표시는 LIE_SPOT 을 붙인다). prop 은 그 가구, side 는 앉기·눕기 표시를 나란히 놓을 때 왼쪽(-1)·오른쪽(1) */
  private readonly seatSpots = new Map<string, { el: HTMLButtonElement; prop: string; side: -1 | 0 | 1; top: number; style: string }>();
  /** 다른 가구 위에 올려 둔 물건 → 그 가구 */
  private readonly parentOf = new Map<string, string>();
  /** 쉬려고 앉은 가구 (앉아 있는 동안 옮기지 않는다) */
  private restProp: string | null = null;
  /** 고른 벽 그림 위에 뜨는 치우기 버튼 (물건과 같이 두 번 눌러 치운다) */
  private readonly wallRemoveButton = document.createElement('button');
  private wallRemoveArmed = false;
  private wallRemoveStyle = '';
  /** 고른 물건의 꼭대기 높이 (돌리기 버튼을 그 위에 띄운다) */
  private selectedTop = 0;
  private turnStyle = '';
  private readonly resizeObserver: ResizeObserver;
  private readonly keys = new Set<string>();
  private readonly lookAt = new THREE.Vector3();
  private position: Ground;
  private target: Ground | null = null;
  private onArrive: (() => void) | null = null;
  private activity: Activity | null = null;
  /** 잠시 멈춰 있다가 이어서 할 일 (책장 앞에서 책 고르기) */
  private wait: { left: number; then: () => void } | null = null;
  /** 카메라가 스스로 옮겨 가는 목표. 사용자가 화면을 끌거나 휠을 굴리면 그만둔다. */
  private jump: Jump = { height: 0, velocity: 0 };
  private cameraGoal: CameraPose | null = null;
  /** 활동을 시작하기 전의 카메라. 일어나면 여기로 돌아간다. */
  private cameraBefore: CameraPose | null = null;
  private heading = Math.PI;
  private stuckTime = 0;
  private azimuth = 0.22;
  private polar = 1.2;
  private distance = CAMERA.startDistance;
  private drag: { id: number; x: number; y: number; moved: boolean; at: number } | null = null;
  /**
   * 터치: 손가락마다 하는 일. 화면 왼쪽을 누르면 걷기(조이스틱), 오른쪽을 누르면 둘러보기.
   * 왼손으로 걸으면서 오른손으로 둘러볼 수 있다.
   * 두 손가락이 거의 함께 닿았을 때만 벌리고 오므려 확대·축소한다.
   * idle: 아무것도 하지 않는 손가락 (같은 쪽에 이미 다른 손가락이 있거나, 확대·축소가 끝나고 남은 손가락).
   */
  private readonly touches = new Map<
    number,
    { role: 'move' | 'look' | 'idle'; startX: number; startY: number; x: number; y: number; moved: boolean; downAt: number }
  >();
  /** 확대·축소 중인 두 손가락과 그 사이의 거리 (확대·축소 중이 아니면 null) */
  private pinch: { a: number; b: number; distance: number } | null = null;
  /** 가상 조이스틱의 기울기 (걷는 중이 아니면 null) */
  private stick: Stick | null = null;
  private readonly stickBase = document.createElement('div');
  private readonly stickKnob = document.createElement('div');
  /** 벽 그림을 끌고 있는 중. offset 은 누른 곳과 그림 가운데의 차이 */
  private pictureDrag: { pointer: number; id: string; x: number; y: number; moved: boolean; offset: { z: number; y: number } } | null = null;
  /** 고른 벽 그림의 네 모서리 손잡이: 끌면 비율을 지키며 키우거나 줄인다 */
  private readonly resizeHandles: HTMLButtonElement[] = [];
  private readonly resizeStyles: string[] = ['none', 'none', 'none', 'none'];
  /** 모서리를 끄는 중: 그림 가운데(화면), 처음 누른 곳까지의 거리, 지금 배율과 그 범위 */
  private resizeDrag: { pointer: number; id: string; cx: number; cy: number; start: number; ratio: number; min: number; max: number } | null = null;
  /** 화실 그림 벽의 그림과 전시관의 그림 */
  private atelierWall: WallPicture[] = [];
  private exhibitWall: WallPicture[] = [];
  /** 숨결을 불어넣은 그림 (전시관에 걸면 움직인다) */
  private aliveIds: ReadonlySet<string> = new Set();
  /** 지금 전시관에 있는가 */
  private inExhibit = false;
  /** 스크린샷용 포즈: 걷거나 앉기 전까지 이 자세로 있는다 */
  private photoPose: Pose3D | null = null;
  /** 캐릭터를 누르면 머리 위에 뜨는 아이콘 (포즈, 의상). 'poses' 면 포즈 셋을 펼친 것 */
  private charMenu: 'main' | 'poses' | null = null;
  private readonly charMenuEl = document.createElement('div');
  private charMenuStyle = '';
  /** 지금 화실에 입힌 벽지와 바닥 */
  private wallpaperShown: string | null = null;
  private floorShown: string | null = null;
  /** 전시관 벽을 눌러 그림을 고르는 중이면 그 벽 자리 (고른 그림을 여기에 건다) */
  private hangAt: { z: number; y: number } | null = null;
  /** 방을 오가며 화면이 어두워졌다 밝아지는 중 */
  private fading = false;
  /** 방을 오갈 때 화면을 덮는 검은 막 */
  private readonly fadeVeil = document.createElement('div');
  private exhibition: ExhibitionRoom;
  /** 지금 방의 벽 그림 (화실이면 그림 벽, 전시관이면 전시관 벽) */
  private get wall(): WallPicture[] {
    return this.inExhibit ? this.exhibitWall : this.atelierWall;
  }
  private set wall(list: WallPicture[]) {
    if (this.inExhibit) this.exhibitWall = list;
    else this.atelierWall = list;
  }
  private get area(): RoomArea {
    return this.inExhibit ? 'exhibit' : 'atelier';
  }
  /** 지금 방에서 걸을 수 있는 곳과 카메라가 머물 곳 */
  private get walkArea(): AtelierRoom | ExhibitionRoom {
    return this.inExhibit ? this.exhibition : this.room;
  }
  /** 지금 방의 그림 벽 */
  private get pictureWall(): Pick<
    AtelierRoom,
    | 'setWallPictures'
    | 'moveWallPicture'
    | 'wallPictureRect'
    | 'wallPictureAt'
    | 'highlightWallPicture'
    | 'previewWallPictureScale'
    | 'wallPictureCorners'
    | 'wallPictureResizeRange'
  > {
    return this.inExhibit ? this.exhibition : this.room;
  }
  /** 옮긴 물건들의 자리 (decor.props) */
  /** 옮긴 물건들의 자리 (열쇠는 물건 이름이나 복사본 "crate--k3f9a") */
  private props: Partial<Record<string, PropPlace>> = {};
  /** 물건을 끌고 있는 중. offset 은 누른 바닥 점과 물건 가운데의 차이 */
  /** 가구 추가 창에 보여 줄 가구 그림 (한 번 그려 두고 다시 쓴다) */
  // 가구 미리보기 그림은 모듈에 들고 있는다 (아래 furnitureImages). 화실을 다시 지어도 다시 그리지 않는다.
  /** 고른 물건: 한 번 더 누르면 돌아가고, 누른 채 끌면 옮겨진다 */
  private selectedProp: string | null = null;
  /** offset: 누른 곳에서 물건 밑동까지의 화면 위 거리 (x, z 에 화면의 가로·세로를 담는다) */
  private propDrag: { pointer: number; id: string; x: number; y: number; moved: boolean; offset: { x: number; z: number } } | null = null;
  private readonly wallImages = new WallImageCache();
  /** 생명이 깃든 그림의 움직임 지도 (전시관에 건 그림만) */
  private readonly aliveMasks = new AliveMaskCache();
  private readonly raycaster = new THREE.Raycaster();
  private destroyed = false;
  /** 이젤에 올린 그림의 텍스처 (바꿀 때 정리한다) */
  private easelTexture: THREE.Texture | null = null;
  /** 이젤 그림을 마지막으로 부탁한 차례 (늦게 끝난 옛 요청이 새 그림을 덮지 않게) */
  private easelRequest = 0;
  /** 지금 이젤 캔버스에 올라 있는 그림 */
  private easelPaintingId: string | null = null;
  /** 그림자를 다시 그려야 하는가 (캐릭터가 움직이거나 방의 물건이 바뀌었을 때만 그린다) */
  private shadowDirty = true;
  /** 그림자를 마지막으로 그린 뒤 지난 시간 (초) */
  private shadowAge = 0;
  private readonly lastCharacter = new THREE.Matrix4();
  /** 활동 표시 버튼마다 마지막으로 쓴 위치와 보임 (같으면 다시 쓰지 않는다) */
  private readonly spotStyle = new Map<HTMLElement, string>();
  /** 옮기는 중인 벽 그림. 이때는 그림 벽 표시를 숨긴다 (그림 위를 가리지 않게) */
  private wallSelection: string | null = null;
  /** 그림 벽 앞으로 갈 때 캐릭터가 서는 자리의 z. 다른 곳으로 걸어가면 잊는다. */
  private wallFocusZ: number | null = null;
  private frame = 0;
  private lastTime = performance.now();
  private time = 0;
  /** 처음 지을 때의 벽 그림·이젤 그림 (ready 가 기다린다) */
  private readonly firstBuild: Promise<void>;
  /** 첫 프레임을 그렸다고 알리는 함수 (ready 가 기다린다) */
  private firstFrameDone: (() => void) | null = null;
  private readonly firstFrame = new Promise<void>((resolve) => {
    this.firstFrameDone = resolve;
  });

  constructor(
    private readonly host: HTMLElement,
    private readonly events: Atelier3DEvents,
    options: { startSeated: boolean },
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    configureRenderer(this.renderer);
    this.outline = createOutline(this.renderer);
    this.scene.background = new THREE.Color(0xf6e7d4);

    const decor = loadDecor();
    this.room = buildAtelierRoom(decor);
    this.wallpaperShown = wallpaperKey(decor);
    this.floorShown = decor.floor ?? 'wood';
    // 전시관을 넓혔으면 넓힌 크기로 짓는다
    setExhibitSize(exhibitExpandedOf(decor));
    this.exhibition = buildExhibition();
    this.exhibition.group.visible = false;
    // 전시관 가구는 화실의 가구 꾸러미(고르기·옮기기·돌리기)를 함께 쓰되, 전시관 묶음에 붙여 전시관에서만 보인다.
    // 부딪히는 원도 함께 쓴다 (두 방은 멀리 떨어져 있어 서로 막지 않는다)
    this.exhibition.group.add(this.room.exhibitPropGroup);
    this.exhibition.obstacles = this.room.obstacles;
    // 그림자는 매 프레임이 아니라 무언가 움직였을 때만 다시 그린다 (흐린 그림자 계산이 무겁다)
    this.renderer.shadowMap.autoUpdate = false;
    this.atelierWall = decor.wall;
    this.exhibitWall = decor.exhibit ?? [];
    this.aliveIds = new Set(decor.alive ?? []);
    this.props = { ...(decor.props ?? {}) };
    this.applyStacking();
    // 벽 그림과 이젤 그림까지 올라와야 화실이 다 준비된 것이다 (로딩 화면이 이것을 기다린다)
    this.firstBuild = Promise.all([this.rebuildWall('atelier'), this.rebuildWall('exhibit'), this.refreshEasel()]).then(() => undefined);
    this.character.setOutfit(decor.outfit ?? {});
    this.scene.add(this.room.group, this.exhibition.group, this.character.group, this.stardust.points);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    host.appendChild(canvas);

    // 활동 표시: 3D 위치를 따라다니는 버튼
    this.spotLayer.className = 'atelier3d__spots';
    host.appendChild(this.spotLayer);
    this.fadeVeil.className = 'atelier3d__fade';
    host.appendChild(this.fadeVeil);
    // 터치로 걸을 때 손가락 아래에 보이는 조이스틱
    this.stickBase.className = 'atelier3d__stick';
    this.stickKnob.className = 'atelier3d__stick-knob';
    this.stickBase.appendChild(this.stickKnob);
    this.stickBase.style.display = 'none';
    host.appendChild(this.stickBase);
    const exhibitSpots: Hotspot3D[] = [
      // 화실의 그림 벽 표시: 누르면 벽 앞으로 가서 걸 그림을 고른다 (벽의 빈 곳을 눌러도 된다)
      {
        id: 'gallery-wall',
        label: '완성한 그림 걸기',
        icon: '🖼️',
        position: new THREE.Vector3(this.room.galleryWallX + 0.2, 2.55, 2.7),
        available: true,
      },
      { id: 'exhibit-back', label: '화실로 돌아가기', icon: '🚪', position: this.exhibition.doorSpot, available: true },
    ];
    for (const hotspot of [...this.room.hotspots, ...exhibitSpots]) {
      const el = document.createElement('button');
      el.className = 'atelier3d__spot';
      el.textContent = hotspot.icon;
      el.setAttribute('aria-label', hotspot.label);
      el.dataset.spot = hotspot.id;
      if (!hotspot.available) el.classList.add('atelier3d__spot--soon');
      el.addEventListener('click', () => this.onHotspot(hotspot));
      this.spotLayer.appendChild(el);
      this.spots.push({ hotspot, el });
    }
    this.turnButton.className = 'atelier3d__spot atelier3d__turn';
    this.turnButton.type = 'button';
    this.turnButton.setAttribute('aria-label', '45도 돌리기');
    this.turnButton.dataset.testid = 'prop-turn';
    this.turnButton.innerHTML =
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>';
    this.turnButton.style.display = 'none';
    this.turnButton.addEventListener('click', () => this.turnSelectedProp());
    this.spotLayer.appendChild(this.turnButton);
    this.removeButton.className = 'atelier3d__spot atelier3d__remove';
    this.removeButton.type = 'button';
    this.removeButton.dataset.testid = 'prop-remove';
    this.removeButton.innerHTML =
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/><path d="M10 11v5M14 11v5"/></svg>';
    this.removeButton.style.display = 'none';
    this.removeButton.addEventListener('click', () => this.pressRemove());
    this.spotLayer.appendChild(this.removeButton);
    this.syncSeatSpots();
    this.setRemoveArmed(false);
    // 캐릭터 머리 위 메뉴: 포즈, 의상 (포즈를 누르면 스크린샷용 포즈 셋을 펼친다)
    this.charMenuEl.className = 'atelier3d__charmenu';
    this.charMenuEl.style.display = 'none';
    this.spotLayer.appendChild(this.charMenuEl);
    this.renderCharMenu();
    this.wallRemoveButton.className = 'atelier3d__spot atelier3d__remove';
    this.wallRemoveButton.type = 'button';
    this.wallRemoveButton.dataset.testid = 'wall-remove-icon';
    this.wallRemoveButton.innerHTML = this.removeButton.innerHTML;
    this.wallRemoveButton.style.display = 'none';
    this.wallRemoveButton.addEventListener('click', () => this.pressWallRemove());
    this.spotLayer.appendChild(this.wallRemoveButton);
    this.setWallRemoveArmed(false);
    for (let k = 0; k < 4; k++) {
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'atelier3d__resize';
      handle.dataset.corner = String(k);
      handle.dataset.testid = 'wall-resize';
      handle.setAttribute('aria-label', '모서리를 끌어 크기 바꾸기');
      handle.style.display = 'none';
      handle.addEventListener('pointerdown', (e) => this.startResize(e, handle));
      handle.addEventListener('pointermove', this.moveResize);
      handle.addEventListener('pointerup', this.endResize);
      handle.addEventListener('pointercancel', this.endResize);
      this.spotLayer.appendChild(handle);
      this.resizeHandles.push(handle);
    }

    if (options.startSeated) {
      this.position = { ...this.room.seats.paint.approach };
      this.sitDown('paint');
    } else {
      // 접속하면 방 밖에서 화실로 걸어 들어온다.
      this.position = { ...this.room.entry };
      this.walkTo(this.room.spawn);
    }

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.placeCamera(1);
    this.frame = requestAnimationFrame(this.onFrame);
  }

  /**
   * 서버에서 받은 꾸밈을 화실에 다시 보여 준다 (화분과 그림 벽).
   * @returns 벽 그림과 이젤 그림까지 다 올라오면 끝나는 약속 (로그인 뒤 로딩 화면이 기다린다)
   */
  applyDecor(decor: AtelierDecor): Promise<void> {
    // 고른 물건은 그대로 둔다: 저장한 뒤 동기화가 끝나면 합친 꾸밈을 다시 받는데,
    // 그때마다 고르기가 풀리면 돌리기 버튼을 누르다가 고르기가 풀린다.
    const selected = this.selectedProp;
    // 끄는 중인 물건은 손가락을 따라가게 둔다 (아직 저장하지 않은 자리로 되돌리지 않는다)
    const dragging = this.propDrag?.moved ? this.propDrag.id : null;
    this.props = { ...(decor.props ?? {}), ...(dragging && this.props[dragging] ? { [dragging]: this.props[dragging] } : {}) };
    // 복사본: 없어진 것은 치우고 새로 생긴 것은 놓는다
    if (this.restProp && !decor.props?.[this.restProp]) this.standUp();
    for (const key of this.room.propKeys()) if (isPropCopy(key) && !decor.props?.[key]) this.room.removePropCopy(key);
    for (const key of propCopyKeys(decor)) this.room.addPropCopy(key);
    this.syncSeatSpots();
    for (const id of this.room.propKeys()) {
      const at = propPlace(decor, id);
      if (id !== dragging) this.room.moveProp(id, at.x, at.z, at.r ?? 0);
      this.room.setPropGone(id, at.gone === true);
      if (isLampProp(id)) this.room.setPropLight(id, at.off !== true);
    }
    this.applyStacking();
    // 고른 물건이 없어졌거나 치워졌으면 고르기를 풀고, 남아 있으면 들어 올린 표시를 다시 붙인다
    if (selected) {
      if (!this.room.propKeys().includes(selected) || this.props[selected]?.gone) this.selectProp(null);
      else {
        this.room.highlightProp(selected);
        this.selectedTop = this.propTop(selected);
      }
    }
    for (const [key, spot] of this.seatSpots) {
      if (!isLampProp(spot.prop)) continue;
      const on = this.room.isPropLightOn(key);
      spot.el.classList.toggle('atelier3d__spot--off', !on);
    }
    for (const slot of Object.keys(decor.plants) as PlantSlot[]) this.room.setPlant(slot, decor.plants[slot]);
    this.shadowDirty = true;
    this.atelierWall = decor.wall;
    this.setExhibitExpanded(exhibitExpandedOf(decor));
    this.exhibitWall = decor.exhibit ?? [];
    this.aliveIds = new Set(decor.alive ?? []);
    this.room.setExhibitOpen(decor.unlocks?.includes('exhibition') ?? false);
    this.setSkins(decor);
    this.character.setOutfit(decor.outfit ?? {});
    if (this.wallSelection && !this.wall.some((p) => p.id === this.wallSelection)) this.selectWallPicture(null);
    return Promise.all([this.rebuildWall('atelier'), this.rebuildWall('exhibit'), this.refreshEasel()]).then(() => undefined);
  }

  /** 꾸미기: 그 자리의 화분을 바꾼다. */
  setPlant(slot: PlantSlot, kind: PlantKind): void {
    this.room.setPlant(slot, kind);
    this.shadowDirty = true;
  }

  // ── 그림 벽 ────────────────────────────────────

  /** 벽 그림들의 그림을 불러와 다시 건다. 작품집에서 지워진 그림은 걸지 않는다. */
  private async rebuildWall(area: RoomArea = this.area): Promise<void> {
    const listOf = () => (area === 'exhibit' ? this.exhibitWall : this.atelierWall);
    const wall = listOf();
    const [images, alive] = await Promise.all([
      Promise.all(wall.map((p) => this.wallImages.get(p.paintingId))),
      // 그림 속이 움직이는 것은 숨결을 불어넣고 전시관에 건 그림뿐이다
      Promise.all(wall.map((p) => (area === 'exhibit' && this.aliveIds.has(p.paintingId) ? this.aliveMasks.get(p.paintingId) : null))),
    ]);
    if (this.destroyed || wall !== listOf()) return;
    const views: WallPictureView[] = [];
    wall.forEach((picture, i) => {
      const image = images[i];
      if (image) views.push({ picture, image, alive: alive[i] });
    });
    (area === 'exhibit' ? this.exhibition : this.room).setWallPictures(views);
    this.shadowDirty = true;
  }

  /** 마지막으로 칠한 그림을 이젤의 캔버스에 올린다. 그림 벽에 건 그림은 올리지 않는다. 없으면 빈 캔버스. */
  async refreshEasel(): Promise<void> {
    const request = ++this.easelRequest;
    const hung = new Set([...this.atelierWall, ...this.exhibitWall].map((p) => p.paintingId));
    const picture = await loadEaselPicture(hung).catch((e: unknown) => {
      console.warn('이젤 그림을 만들지 못했습니다.', e);
      return null;
    });
    if (this.destroyed || request !== this.easelRequest) {
      picture?.texture.dispose();
      return;
    }
    this.room.setBoardPicture(picture?.texture ?? null, picture?.aspect);
    this.shadowDirty = true;
    this.easelTexture?.dispose();
    this.easelTexture = picture?.texture ?? null;
    this.easelPaintingId = picture?.paintingId ?? null;
    this.events.onEaselPicture(this.easelPaintingId);
  }

  /**
   * 지금 화실 모습을 사진(JPEG)으로 찍는다. 3D 장면만 찍으므로 액션 아이콘·메뉴·프로필·안내(HTML)는 들어가지 않는다.
   * 고른 물건이나 벽 그림의 표시는 풀고 찍는다. 긴 변이 maxSide 를 넘으면 줄인다.
   */
  capture(maxSide = 1600): Promise<Blob | null> {
    this.selectProp(null);
    this.finishWallEditing();
    // 그린 직후 같은 차례에 옮겨야 한다 (WebGL 화면은 다음 그리기 전에 비워질 수 있다)
    this.outline.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(src.width * scale));
    out.height = Math.max(1, Math.round(src.height * scale));
    const ctx = out.getContext('2d');
    if (!ctx) return Promise.resolve(null);
    ctx.drawImage(src, 0, 0, out.width, out.height);
    return new Promise((resolve) => out.toBlob((b) => resolve(b), 'image/jpeg', 0.9));
  }

  /** 그림 벽 쪽으로 걸어가서 벽을 바라본다. */
  focusGalleryWall(): void {
    const spot = this.room.hotspots.find((h) => h.id === 'gallery-wall')!;
    const z = Math.min(this.room.bounds.maxZ - 0.5, Math.max(-0.6, this.activity ? spot.position.z : this.position.z));
    const stand = clampDestination({ x: this.room.galleryWallX + WALL_STAND, z }, this.room);
    this.walkTo(stand, () => {
      this.heading = -Math.PI / 2;
    });
    this.wallFocusZ = stand.z;
    this.cameraGoal = WALL_CAMERA;
  }

  /** 이 완성작이 벽에 걸려 있으면 그 이름표 */
  wallPictureOf(paintingId: string): string | null {
    return this.wall.find((p) => p.paintingId === paintingId)?.id ?? null;
  }

  /** 이 완성작이 화실 벽이나 전시관 어디엔가 걸려 있는가 */
  isHungAnywhere(paintingId: string): boolean {
    return [...this.atelierWall, ...this.exhibitWall].some((p) => p.paintingId === paintingId);
  }

  /** 화실과 전시관에 건 모든 그림 */
  get hungPaintings(): Set<string> {
    return new Set([...this.atelierWall, ...this.exhibitWall].map((p) => p.paintingId));
  }

  /** 지금 전시관에 있는가 */
  get inExhibition(): boolean {
    return this.inExhibit;
  }

  /** 꾸밈의 벽지와 바닥을 화실에 입힌다 (바뀐 것만) */
  setSkins(decor: Pick<AtelierDecor, 'wallpaper' | 'wallPattern' | 'floor'>): void {
    const wallpaper = wallpaperKey(decor);
    const floor = decor.floor ?? 'wood';
    if (wallpaper !== this.wallpaperShown) {
      this.room.setWallpaper(decor.wallpaper ?? 'plaster', decor.wallPattern);
      this.wallpaperShown = wallpaper;
    }
    if (floor !== this.floorShown) {
      this.room.setFloor(floor);
      this.floorShown = floor;
    }
    this.shadowDirty = true;
  }

  /**
   * 전시관을 넓히거나(벽마다 2배) 처음 크기로 되돌린다: 전시관을 새 크기로 다시 짓고 그림과 가구를 다시 둔다.
   * 걸린 그림의 자리는 부르는 쪽이 넓힌 자리로 옮겨 둔다 (exhibitWall.ts 의 expandExhibitSpot).
   */
  setExhibitExpanded(expanded: boolean): void {
    if (isExhibitExpanded() === expanded) return;
    setExhibitSize(expanded);
    const old = this.exhibition;
    old.group.remove(this.room.exhibitPropGroup);
    this.scene.remove(old.group);
    old.dispose();
    const next = buildExhibition();
    next.group.visible = this.inExhibit;
    next.group.add(this.room.exhibitPropGroup);
    next.obstacles = this.room.obstacles;
    this.scene.add(next.group);
    this.exhibition = next;
    this.spots.find((x) => x.hotspot.id === 'exhibit-back')?.hotspot.position.copy(next.doorSpot);
    void this.rebuildWall('exhibit');
    if (this.inExhibit) {
      this.position = clampDestination(this.position, next);
      this.placeCamera(1);
    }
    this.shadowDirty = true;
  }

  /**
   * 넓힌 전시관을 처음 크기로 줄이면 걸린 그림이 놓일 자리. 겹치지 않게 다 걸 수 없으면 null.
   * (방은 바꾸지 않는다: 부르는 쪽이 이 자리를 꾸밈에 적고 applyDecor 로 다시 짓는다)
   */
  planExhibitShrink(): WallPicture[] | null {
    const list = this.exhibitWall;
    const rects = list.map((p) => {
      const r = this.exhibition.wallPictureRect(p.id);
      // 아직 그림을 불러오지 못했으면 보통 크기의 정사각형으로 셈한다
      return r ?? { z: p.z, y: p.y, ...exhibitPictureSize(1, p.size, p.scale) };
    });
    const spots = shrinkExhibitLayout(rects);
    if (!spots) return null;
    return list.map((p, i) => ({ ...p, z: spots[i]?.z ?? shrinkExhibitSpot(p.z), y: spots[i]?.y ?? p.y }));
  }

  /** 전시관을 열었는지 화실의 문에 보여 준다 */
  setExhibitOpen(open: boolean): void {
    this.room.setExhibitOpen(open);
  }

  /**
   * 투명 문을 지나 전시관으로 간다. 화면이 어두워졌다가 밝아지는 사이에 방을 바꾼다.
   * 문 바로 앞에 서서 방 안을 바라보고, 카메라는 방 안쪽에서 캐릭터와 들어온 문을 본다
   * (문을 등지고 서면 카메라가 문 벽에 막혀 캐릭터 뒤에 붙는다).
   */
  enterExhibit(): void {
    if (this.inExhibit || this.fading) return;
    this.finishWallEditing();
    this.fadeThrough(() => {
      if (this.activity) this.standUp();
      this.inExhibit = true;
      this.switchRoom(this.exhibition.entry, 0, 0);
    });
  }

  /** 전시관에서 화실로 돌아온다. 전시관 문 앞에 서서 방 안쪽을 바라본다. */
  leaveExhibit(): void {
    if (!this.inExhibit || this.fading) return;
    this.finishWallEditing();
    this.fadeThrough(() => {
      this.inExhibit = false;
      this.switchRoom(this.room.exhibitDoorFront, Math.PI);
    });
  }

  /** 화면을 어둡게 덮었다가(FADE_MS) 그 사이에 할 일을 하고 다시 밝힌다 */
  private fadeThrough(between: () => void): void {
    this.fading = true;
    const veil = this.fadeVeil;
    veil.style.transition = `opacity ${FADE_MS}ms ease-in`;
    veil.style.opacity = '1';
    window.setTimeout(() => {
      if (this.destroyed) return;
      between();
      // 바뀐 방을 한 번 그린 뒤 밝힌다
      requestAnimationFrame(() => {
        veil.style.transition = `opacity ${FADE_MS}ms ease-out`;
        veil.style.opacity = '0';
        window.setTimeout(() => (this.fading = false), FADE_MS);
      });
    }, FADE_MS);
  }

  /** @param azimuth 카메라가 있을 쪽. 주지 않으면 캐릭터 뒤 */
  private switchRoom(stand: Ground, heading: number, azimuth = heading + Math.PI): void {
    this.room.group.visible = !this.inExhibit;
    this.exhibition.group.visible = this.inExhibit;
    this.target = null;
    this.onArrive = null;
    this.wait = null;
    this.wallFocusZ = null;
    this.hangAt = null;
    this.position = { ...stand };
    this.heading = heading;
    this.azimuth = azimuth;
    this.cameraGoal = null;
    this.cameraBefore = null;
    this.character.setPose('idle');
    this.shadowDirty = true;
    this.placeCamera(1);
    this.events.onAreaChange?.(this.area);
  }

  get wallCount(): number {
    return this.wall.length;
  }

  /**
   * 완성작을 벽에 건다. 화면 가운데가 가리키는 벽 자리 가까이의 빈자리에 건다.
   * @returns 건 그림의 이름표. 그림을 불러오지 못했거나 벽이 가득 차면 null
   */
  async addWallPicture(paintingId: string): Promise<string | null> {
    const existing = this.wallPictureOf(paintingId);
    const at = this.hangAt;
    this.hangAt = null;
    if (existing) return existing;
    if (this.wall.length >= MAX_WALL_PICTURES) return null;
    const area = this.area;
    const image = await this.wallImages.get(paintingId);
    if (!image || this.destroyed || area !== this.area) return null;
    // 같은 작품은 화실 벽과 전시관을 통틀어 한 곳에만 건다: 다른 방에 걸려 있으면 그 방에서 떼어 이쪽으로 옮겨 온다
    const otherArea: RoomArea = area === 'exhibit' ? 'atelier' : 'exhibit';
    const other = area === 'exhibit' ? this.atelierWall : this.exhibitWall;
    if (other.some((p) => p.paintingId === paintingId)) {
      const rest = other.filter((p) => p.paintingId !== paintingId);
      if (area === 'exhibit') this.atelierWall = rest;
      else this.exhibitWall = rest;
      void this.rebuildWall(otherArea);
      this.events.onWallChange(rest, otherArea);
    }
    const rects = this.wall.map((p) => this.pictureWall.wallPictureRect(p.id)).filter((r) => r !== null);
    let picture: WallPicture;
    if (area === 'exhibit') {
      // 전시관: 누른 벽 자리에 (없으면 화면 가운데가 가리키는 벽의 눈높이에), 전시 흰 액자로 건다
      const { w, h } = exhibitPictureSize(image.aspect);
      const spot = findExhibitSpot(rects, w, h, at ?? { z: this.wallPointAt(0, 0)?.z ?? 4, y: 1.6 });
      picture = { id: newWallId(), paintingId, frame: 'gallery-white', z: spot.z, y: spot.y };
    } else {
      const { w, h } = wallPictureSize(image.aspect);
      // 누른 벽 자리에 건다. 없으면 눈높이에: 벽 앞으로 가는 중이면 캐릭터가 설 자리의 앞, 아니면 화면 가운데가 가리키는 곳
      const aim = at ?? { z: this.wallFocusZ ?? this.wallPointAt(0, 0)?.z ?? this.position.z, y: 1.95 };
      const spot = findFreeSpot(rects, w, h, aim);
      picture = { id: newWallId(), paintingId, frame: 'wood', z: spot.z, y: spot.y };
    }
    this.wall = [...this.wall, picture];
    await this.rebuildWall();
    this.events.onWallChange(this.wall, this.area);
    void this.refreshEasel();
    return picture.id;
  }

  /** 벽에 건 그림의 액자를 바꾼다. 자리는 그대로 둔다. */
  async setWallPictureFrame(id: string, frame: FrameKind): Promise<void> {
    const current = this.wall.find((p) => p.id === id);
    if (!current || current.frame === frame) return;
    // 끌어서 옮긴 직후라면 방에 있는 자리가 가장 새 자리다
    const rect = this.pictureWall.wallPictureRect(id);
    this.wall = this.wall.map((p) => (p.id === id ? { ...p, frame, ...(rect ? { z: rect.z, y: rect.y } : {}) } : p));
    this.events.onWallChange(this.wall, this.area);
    await this.rebuildWall();
    if (this.wallSelection === id) this.pictureWall.highlightWallPicture(id);
  }

  /** 벽에 건 그림의 크기를 바꾼다. 가운데 자리는 그대로 두고, 벽 밖으로 나가면 안으로 들인다. 모서리로 바꾼 배율은 지운다. */
  async setWallPictureSize(id: string, size: WallPictureSizeKind): Promise<void> {
    const current = this.wall.find((p) => p.id === id);
    if (!current || ((current.size ?? 'medium') === size && current.scale === undefined)) return;
    const rect = this.pictureWall.wallPictureRect(id);
    this.wall = this.wall.map((p) => {
      if (p.id !== id) return p;
      const { size: _old, scale: _scale, ...rest } = p;
      void _old;
      void _scale;
      return { ...rest, ...(size !== 'medium' ? { size } : {}), ...(rect ? { z: rect.z, y: rect.y } : {}) };
    });
    await this.rebuildWall();
    // 벽 밖으로 나가지 않게 고친 자리를 저장한다
    const fixed = this.pictureWall.wallPictureRect(id);
    if (fixed) this.wall = this.wall.map((p) => (p.id === id ? { ...p, z: fixed.z, y: fixed.y } : p));
    this.events.onWallChange(this.wall, this.area);
    if (this.wallSelection === id) this.pictureWall.highlightWallPicture(id);
  }

  removeWallPicture(id: string): void {
    this.wall = this.wall.filter((p) => p.id !== id);
    if (this.wallSelection === id) this.selectWallPicture(null);
    void this.rebuildWall();
    this.events.onWallChange(this.wall, this.area);
    void this.refreshEasel();
  }

  /**
   * 캐릭터가 움직이면 그림 벽 꾸미기를 마친다 ("다 했어요" 와 같다).
   * 고른 그림을 풀고, 화면에도 알려 그림 고르는 창과 꾸미기 막대를 닫게 한다.
   */
  private finishWallEditing(): void {
    // 고른 물건도 푼다 (방향키·조이스틱으로 걸을 때)
    this.selectProp(null);
    if (this.wallSelection !== null) {
      this.selectWallPicture(null);
      this.events.onWallPictureSelect(null);
    }
    this.events.onCharacterMove();
  }

  /** 모서리 손잡이를 누르면: 그림 가운데를 기준으로, 누른 곳이 가운데에서 멀어지는 만큼 키운다 */
  private startResize(e: PointerEvent, handle: HTMLButtonElement): void {
    const id = this.wallSelection;
    if (!id || this.resizeDrag) return;
    e.preventDefault();
    e.stopPropagation();
    const corners = this.pictureWall.wallPictureCorners(id);
    const range = this.pictureWall.wallPictureResizeRange(id);
    if (!corners || !range) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    let cx = 0;
    let cy = 0;
    for (const c of corners) {
      const q = c.clone().project(this.camera);
      cx += ((q.x * 0.5 + 0.5) * rect.width + rect.left) / 4;
      cy += ((-q.y * 0.5 + 0.5) * rect.height + rect.top) / 4;
    }
    const start = Math.hypot(e.clientX - cx, e.clientY - cy);
    if (start < 4) return;
    this.resizeDrag = { pointer: e.pointerId, id, cx, cy, start, ratio: 1, min: range.min, max: range.max };
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // 캡처가 안 되는 포인터여도 계속한다.
    }
  }

  private moveResize = (e: PointerEvent): void => {
    const d = this.resizeDrag;
    if (!d || e.pointerId !== d.pointer) return;
    e.preventDefault();
    const ratio = Math.min(d.max, Math.max(d.min, Math.hypot(e.clientX - d.cx, e.clientY - d.cy) / d.start));
    if (Math.abs(ratio - d.ratio) < 1e-3) return;
    d.ratio = ratio;
    this.pictureWall.previewWallPictureScale(d.id, ratio);
    this.shadowDirty = true;
  };

  /** 손을 떼면 바뀐 배율로 다시 건다 (가운데 자리는 그대로) */
  private endResize = (e: PointerEvent): void => {
    const d = this.resizeDrag;
    if (!d || e.pointerId !== d.pointer) return;
    this.resizeDrag = null;
    if (Math.abs(d.ratio - 1) < 0.01) {
      this.pictureWall.previewWallPictureScale(d.id, 1);
      return;
    }
    const rect = this.pictureWall.wallPictureRect(d.id);
    this.wall = this.wall.map((p) => {
      if (p.id !== d.id) return p;
      const { scale: _old, ...rest } = p;
      void _old;
      const scale = clampScale((p.scale ?? 1) * d.ratio);
      return { ...rest, ...(Math.abs(scale - 1) > 1e-3 ? { scale } : {}), ...(rect ? { z: rect.z, y: rect.y } : {}) };
    });
    this.events.onWallChange(this.wall, this.area);
    void this.rebuildWall().then(() => {
      if (this.wallSelection === d.id) this.pictureWall.highlightWallPicture(d.id);
    });
  };

  /**
   * 고른 물건과 고른 벽 그림을 푼다 (다른 물건의 액션 아이콘을 눌렀을 때).
   * keep: 그 아이콘의 물건 (고른 물건이 바로 그것이면 그대로 둔다)
   */
  private releaseSelection(keep?: string): void {
    if (this.selectedProp !== null && this.selectedProp !== keep) this.selectProp(null);
    if (this.wallSelection !== null) {
      this.selectWallPicture(null);
      this.events.onWallPictureSelect(null);
    }
  }

  /** 고른 그림을 살짝 앞으로 내밀어 보여 준다. null 이면 풀기. */
  selectWallPicture(id: string | null): void {
    if (this.wallSelection !== id) this.setWallRemoveArmed(false);
    this.wallSelection = id;
    this.pictureWall.highlightWallPicture(id);
    this.shadowDirty = true;
  }

  /** 화면 위의 점(-1~1 정규 좌표)이 가리키는 그림 벽 위의 자리. 벽 쪽을 보고 있지 않으면 null. */
  private wallPointAt(ndcX: number, ndcY: number): { z: number; y: number } | null {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    if (this.inExhibit) return this.exhibition.wallPointOf(this.raycaster.ray);
    const { origin, direction } = this.raycaster.ray;
    if (direction.x > -1e-4) return null;
    const t = (this.room.galleryWallX + 0.03 - origin.x) / direction.x;
    if (t <= 0) return null;
    return { z: origin.z + direction.z * t, y: origin.y + direction.y * t };
  }

  private toNdc(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * 2 - 1, y: -((clientY - rect.top) / rect.height) * 2 + 1 };
  }

  /**
   * 의자에 앉아(앉아 있지 않으면 걸어가서) 색칠을 시작한다.
   * @param continueId 이어서 칠할 그림. null 이면 그림을 고른다.
   */
  private openEasel(continueId: string | null): void {
    const start = () => (continueId ? this.events.onContinuePainting(continueId) : this.events.onEasel());
    if (this.activity === 'paint') start();
    else this.goSit('paint', start);
  }

  /** 화면의 한 점이 이젤의 캔버스 위인가 (캐릭터에 가려진 곳은 빼고) */
  private isBoardAt(clientX: number, clientY: number): boolean {
    if (this.inExhibit) return false;
    const ndc = this.toNdc(clientX, clientY);
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    const board = this.raycaster.intersectObject(this.room.board, true)[0];
    if (!board) return false;
    const body = this.raycaster.intersectObject(this.character.group, true)[0];
    return !body || board.distance < body.distance;
  }

  /** 화면의 한 점 아래에 있는 벽 그림 */
  /** 화면의 한 점 아래에 있는 옮길 수 있는 물건 (캐릭터에 가려진 것은 빼고) */
  private propUnder(clientX: number, clientY: number): string | null {
    const ndc = this.toNdc(clientX, clientY);
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    // 치운 물건은 고를 수 없다. 지금 있는 방의 물건만 고른다 (숨은 방의 물건도 광선에는 맞는다)
    const hit = this.raycaster.intersectObjects(
      this.room.propObjects.filter((g) => g.visible && isExhibitProp(propKind(g.userData.propId as string)!) === this.inExhibit),
      true,
    )[0];
    if (!hit) return null;
    const body = this.firstPerson ? undefined : this.raycaster.intersectObject(this.character.group, true)[0];
    if (body && body.distance < hit.distance) return null;
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.propId) o = o.parent;
    return (o?.userData.propId as string | undefined) ?? null;
  }

  /** 끌던 물건을 놓는다: 옮겼으면 자리를 알린다 */
  private finishPropDrag(): void {
    const p = this.propDrag;
    if (!p) return;
    this.propDrag = null;
    this.shadowDirty = true;
    if (!p.moved) {
      // 고른 물건을 다시 톡 누르면 고르기를 푼다
      this.events.onPropTap?.(p.id);
      this.selectProp(null);
      return;
    }
    this.setRemoveArmed(false);
    this.selectedTop = this.propTop(p.id);
    this.saveProp(p.id);
    for (const [child, parent] of this.parentOf) if (parent === p.id) this.saveProp(child);
  }

  /**
   * 물건을 (x, z) 로 옮기려 할 때 다른 가구와 겹치지 않는 자리. 겹치면 벽을 따라 미끄러지듯
   * x 나 z 한쪽만 옮겨 보고, 그래도 겹치면 null (지금 자리에 둔다).
   * 지금 자리가 이미 겹쳐 있으면 (예전에 놓은 배치) 어디로든 옮길 수 있다.
   */
  private freePropPlace(id: string, x: number, z: number): { x: number; z: number; on: string | null } | null {
    const kind = propKind(id)!;
    const now = this.room.propPosition(id);
    // 작은 물건은 평평한 윗면 위로 끌면 그 위에 올린다 (그 위에 다른 것이 올라가 있지 않은 물건만)
    const surface = canStackProp(kind) && !this.hasChildren(id) ? this.surfaceAt(id, x, z) : null;
    if (surface) {
      const fit = { x, z };
      // 같은 윗면의 다른 물건과는 겹치지 않게
      const crowded = [...this.parentOf].some(([child, parent]) => {
        if (parent !== surface || child === id) return false;
        const at = this.room.propPosition(child);
        return Math.hypot(at.x - fit.x, at.z - fit.z) < (propReach(kind) + propReach(propKind(child)!)) * PROP_OVERLAP_SCALE;
      });
      return crowded ? null : { ...fit, on: surface };
    }
    const others = this.room.obstacles;
    const free = (px: number, pz: number) => {
      const fit = clampProp(kind, px, pz, now.r);
      return propOverlaps(kind, id, fit.x, fit.z, now.r, others) ? null : { ...fit, on: null };
    };
    // 바닥에서 이미 겹쳐 있으면 (예전에 놓은 배치) 어디로든 옮길 수 있다. 윗면에서 내려올 때는 빈 바닥에만.
    const onFloor = !this.parentOf.has(id);
    if (onFloor && propOverlaps(kind, id, now.x, now.z, now.r, others)) return { ...clampProp(kind, x, z, now.r), on: null };
    return free(x, z) ?? (onFloor ? (free(x, now.z) ?? free(now.x, z)) : null);
  }

  /** (x, z) 아래에 있는 가구의 평평한 윗면 (가장 높은 것). 바닥에 놓인, 보이는 가구만. */
  private surfaceAt(id: string, x: number, z: number): string | null {
    let best: string | null = null;
    let bestY = -1;
    for (const key of this.room.propKeys()) {
      if (key === id || this.parentOf.has(key)) continue;
      // 앉아 있는 자리 위에는 올리지 않는다
      if (key === this.restProp || (this.activity && (IN_USE[this.activity] as string[]).includes(key))) continue;
      const kind = propKind(key)!;
      const surface = PROP_INFO[kind].surface;
      if (!surface || surface.y <= bestY || this.props[key]?.gone) continue;
      const at = this.room.propPosition(key);
      if (onSurface(kind, at.x, at.z, at.r, x, z)) {
        best = key;
        bestY = surface.y;
      }
    }
    return best;
  }

  private hasChildren(id: string): boolean {
    for (const parent of this.parentOf.values()) if (parent === id) return true;
    return false;
  }

  /** 물건을 윗면에 올리거나(parent) 바닥에 내린다(null) */
  private setParent(id: string, parent: string | null): void {
    if (parent) this.parentOf.set(id, parent);
    else this.parentOf.delete(id);
    this.room.setPropElevation(id, parent ? (PROP_INFO[propKind(parent)!].surface?.y ?? 0) : 0);
  }

  /** 저장된 꾸밈대로 물건을 윗면에 올린다 (올릴 가구가 없거나 치웠으면 바닥에 둔다) */
  private applyStacking(): void {
    this.parentOf.clear();
    const keys = new Set(this.room.propKeys());
    for (const key of keys) {
      // 옮긴 적이 없으면 처음 자리대로 (스피커는 처음부터 서랍장 위에 있다)
      const on = (this.props[key] ?? PROP_INFO[propKind(key)!].home).on;
      const ok = on && keys.has(on) && !this.props[on]?.gone && !this.props[on]?.on && PROP_INFO[propKind(on)!].surface;
      this.setParent(key, ok ? on : null);
    }
    this.shadowDirty = true;
  }

  /** 윗면의 물건들을 가구가 옮긴(돌린) 만큼 함께 옮긴다 */
  private carryChildren(parent: string, before: { x: number; z: number; r: number }): string[] {
    const after = this.room.propPosition(parent);
    const dr = after.r - before.r;
    const moved: string[] = [];
    for (const [child, p] of this.parentOf) {
      if (p !== parent) continue;
      const at = this.room.propPosition(child);
      // 가구 가운데를 축으로 돌리고 옮긴다
      const c = Math.cos(dr);
      const sn = Math.sin(dr);
      const dx = at.x - before.x;
      const dz = at.z - before.z;
      const x = after.x + dx * c + dz * sn;
      const z = after.z - dx * sn + dz * c;
      this.room.moveProp(child, x, z, normalizeTurn(at.r + dr));
      moved.push(child);
    }
    return moved;
  }

  /** 고른 물건을 45도 돌린다 (돌리기 버튼) */
  private turnSelectedProp(): void {
    const id = this.selectedProp;
    if (!id) return;
    this.setRemoveArmed(false);
    const now = this.room.propPosition(id);
    const turn = normalizeTurn(now.r + PROP_TURN);
    const kind = propKind(id)!;
    // 돌리면 벽에 닿아 자리가 밀릴 수 있다: 밀린 자리에서도 다른 가구와 겹치면 돌리지 않는다
    const fit = clampProp(kind, now.x, now.z, turn);
    const floor = !this.parentOf.has(id);
    if (floor && !propOverlaps(kind, id, now.x, now.z, now.r, this.room.obstacles) && propOverlaps(kind, id, fit.x, fit.z, turn, this.room.obstacles)) {
      this.events.onPropBlocked?.('옆 가구와 겹쳐서 돌릴 수 없어요. 조금 옮긴 뒤에 돌려 보세요');
      return;
    }
    this.room.moveProp(id, now.x, now.z, turn);
    for (const child of this.carryChildren(id, now)) this.saveProp(child);
    this.shadowDirty = true;
    this.selectedTop = this.propTop(id);
    this.saveProp(id);
  }

  /** 치우기 버튼: 처음 누르면 색이 바뀌고, 한 번 더 누르면 고른 물건을 치운다 */
  private pressRemove(): void {
    const id = this.selectedProp;
    if (!id || !canRemoveProp(id)) return;
    if (!this.removeArmed) {
      if (this.events.canRemoveProps?.() === false) return;
      this.setRemoveArmed(true);
      return;
    }
    this.selectProp(null);
    // 위에 올려 둔 물건은 그 자리 바닥으로 내린다
    for (const [child, parent] of [...this.parentOf]) {
      if (parent !== id) continue;
      this.setParent(child, null);
      this.saveProp(child);
    }
    // 올려 둔 물건을 치우면 올림도 푼다
    this.parentOf.delete(id);
    if (isPropCopy(id)) {
      // 복사본은 아예 지운다
      this.room.removePropCopy(id);
      this.syncSeatSpots();
      this.shadowDirty = true;
      const rest = { ...this.props };
      delete rest[id];
      this.props = rest;
      this.events.onPropsChange?.(this.props);
      this.events.onPropRemoved?.(id);
      return;
    }
    this.room.setPropGone(id, true);
    this.shadowDirty = true;
    const at = this.room.propPosition(id);
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const turn = round(at.r);
    this.props = { ...this.props, [id]: { x: round(at.x), z: round(at.z), ...(turn ? { r: turn } : {}), gone: true } };
    this.events.onPropsChange?.(this.props);
    this.events.onPropRemoved?.(id);
  }

  /** 벽 그림 치우기 버튼: 처음 누르면 색이 바뀌고, 한 번 더 누르면 고른 그림을 벽에서 내린다 */
  private pressWallRemove(): void {
    const id = this.wallSelection;
    if (!id) return;
    if (!this.wallRemoveArmed) {
      this.setWallRemoveArmed(true);
      return;
    }
    this.removeWallPicture(id);
    this.events.onWallPictureSelect(null);
  }

  private setWallRemoveArmed(armed: boolean): void {
    this.wallRemoveArmed = armed;
    this.wallRemoveButton.classList.toggle('atelier3d__remove--armed', armed);
    this.wallRemoveButton.setAttribute('aria-label', armed ? '한 번 더 누르면 그림을 내려요' : '그림 내리기');
  }

  private setRemoveArmed(armed: boolean): void {
    this.removeArmed = armed;
    this.removeButton.classList.toggle('atelier3d__remove--armed', armed);
    this.removeButton.setAttribute('aria-label', armed ? '한 번 더 누르면 치워요' : '치우기');
  }

  /**
   * 가구를 하나 더 캐릭터 가까이의 비어 있는 가장 가까운 자리에 놓는다.
   * 처음부터 있던 것을 치워 두었으면 그것을 꺼내고, 아니면 복사본을 새로 만든다. 놓은 가구는 골라 둔다.
   * @returns 'placed' 놓았다, 'no-room' 가까이에 자리가 없다, 'full' 복사본을 더 만들 수 없다
   */
  addFurnitureNearCharacter(kind: PropKind): 'placed' | 'no-room' | 'full' {
    // 화실 가구는 화실에, 전시관 가구는 전시관에만 놓는다
    if (isExhibitProp(kind) !== this.inExhibit) return 'no-room';
    const keys = this.room.propKeys();
    const revive = keys.includes(kind) && this.props[kind]?.gone === true;
    // 의자·방석처럼 쓰임이 있는 물건도 복사본은 꾸밈으로만 놓인다
    if (!revive && keys.filter(isPropCopy).length >= MAX_PROP_COPIES) return 'full';
    const turn = revive ? this.room.propPosition(kind).r : 0;
    const spot = findPropSpot(kind, this.position, this.heading, this.room.obstacles, turn);
    if (!spot) return 'no-room';
    const id = revive ? kind : newPropCopyKey(kind, keys);
    if (revive) this.room.setPropGone(id, false);
    else this.room.addPropCopy(id);
    this.syncSeatSpots();
    this.room.moveProp(id, spot.x, spot.z, turn);
    this.shadowDirty = true;
    this.saveProp(id);
    this.selectProp(id);
    return 'placed';
  }

  /**
   * 가구 추가 창에 보여 줄 가구 그림: 실제 모형을 화실과 같은 빛과 외곽선으로 비스듬히 그린다.
   * 화면이 멈추지 않게 한 번에 몇 개씩 나눠 그리고, 하나 그릴 때마다 onImage 로 알린다.
   * 이미 그린 것은 바로 알린다. 돌려주는 함수를 부르면 그리기를 멈춘다.
   */
  drawFurnitureImages(kinds: readonly PropKind[], onImage: (kind: PropKind, url: string) => void, perFrame = 4): () => void {
    for (const kind of kinds) {
      const url = furnitureImages.get(kind);
      if (url) onImage(kind, url);
    }
    const todo = kinds.filter((kind) => !furnitureImages.has(kind));
    if (todo.length === 0) return () => {};
    let stopped = false;
    let renderer: THREE.WebGLRenderer | null = null;
    const finish = () => {
      stopped = true;
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = null;
    };
    try {
      renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: true, preserveDrawingBuffer: true });
      configureRenderer(renderer);
      renderer.shadowMap.enabled = false;
      renderer.setPixelRatio(1);
      renderer.setSize(192, 192, false);
      renderer.setClearColor(0x000000, 0);
    } catch (e) {
      console.warn('가구 그림을 그리지 못했습니다.', e);
      finish();
      return () => {};
    }
    const outline = createOutline(renderer);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 60);
    const draw = (kind: PropKind): string | null => {
      const model = this.room.makePropModel(kind);
      if (!model || !renderer) return null;
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfff6e8, 0xe9c9a4, 1.25), new THREE.AmbientLight(0xfff3e4, 0.55));
      const sun = new THREE.DirectionalLight(0xffe2b0, 2.4);
      sun.position.set(2, 4, 3);
      scene.add(sun, model);
      // 모형 전체가 들어오게 비스듬히 앞에서 본다 (감싸는 공보다 조금 당겨 칸을 채운다)
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      const radius = box.getSize(new THREE.Vector3()).length() / 2;
      const distance = (radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 0.78;
      // 납작한 깔개는 위에서, 나머지는 옆모습이 보이게 조금 낮게
      const up = PROP_INFO[kind].holdToSelect ? 0.9 : 0.5;
      camera.position.copy(center).add(new THREE.Vector3(0.75, up, 1.1).normalize().multiplyScalar(distance));
      camera.lookAt(center);
      // 외곽선 효과는 화면을 지우지 않고 겹쳐 그리므로 가구마다 먼저 지운다
      renderer.autoClear = true;
      renderer.clear();
      outline.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    };
    let next = 0;
    const step = () => {
      if (stopped || this.destroyed) return finish();
      for (let n = 0; n < perFrame && next < todo.length; n++, next++) {
        const kind = todo[next];
        try {
          const url = draw(kind);
          if (url) {
            furnitureImages.set(kind, url);
            onImage(kind, url);
          }
        } catch (e) {
          console.warn('가구 그림을 그리지 못했습니다.', kind, e);
        }
      }
      if (next < todo.length) requestAnimationFrame(step);
      else finish();
    };
    requestAnimationFrame(step);
    return () => {
      stopped = true;
    };
  }

  /** 물건의 지금 자리와 각도를 알린다 (저장은 받는 쪽이 한다) */
  private saveProp(id: string): void {
    const at = this.room.propPosition(id);
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const turn = round(at.r);
    const off = isLampProp(id) && !this.room.isPropLightOn(id);
    const on = this.parentOf.get(id);
    this.props = { ...this.props, [id]: { x: round(at.x), z: round(at.z), ...(turn ? { r: turn } : {}), ...(off ? { off: true as const } : {}), ...(on ? { on } : {}) } };
    this.events.onPropsChange?.(this.props);
  }

  /** 물건의 꼭대기 높이 */
  private propTop(id: string): number {
    const g = this.room.propObjects.find((o) => o.userData.propId === id);
    return g ? new THREE.Box3().setFromObject(g).max.y : 0;
  }

  private wallPictureUnder(clientX: number, clientY: number): string | null {
    const ndc = this.toNdc(clientX, clientY);
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    return this.pictureWall.wallPictureAt(this.raycaster);
  }

  /** 화면의 한 점이 투명 문 위인가 (화실에서는 전시관 문, 전시관에서는 화실로 가는 문) */
  private isDoorAt(clientX: number, clientY: number): boolean {
    const ndc = this.toNdc(clientX, clientY);
    this.raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.camera);
    return this.raycaster.intersectObject(this.inExhibit ? this.exhibition.door : this.room.exhibitDoor, true).length > 0;
  }

  destroy(): void {
    this.destroyed = true;
    this.wallImages.dispose();
    this.aliveMasks.dispose();
    this.easelTexture?.dispose();
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.room.dispose();
    this.stardust.dispose();
    this.character.dispose();
    this.renderer.dispose();
    // 화실과 색칠 화면을 오갈 때마다 WebGL 연결이 쌓이지 않게 바로 돌려준다
    this.renderer.forceContextLoss();
    canvas.remove();
    this.spotLayer.remove();
    this.fadeVeil.remove();
    this.stickBase.remove();
  }

  // ── 행동 ───────────────────────────────────────

  private walkTo(target: Ground, onArrive: (() => void) | null = null): void {
    this.releasePhotoPose();
    this.finishWallEditing();
    this.wallFocusZ = null;
    if (this.activity) this.standUp();
    this.wait = null;
    this.target = target;
    this.onArrive = onArrive;
    this.stuckTime = 0;
    this.character.setPose('walk');
  }

  private sitDown(activity: Activity, lying = false): void {
    this.releasePhotoPose();
    this.target = null;
    this.activity = activity;
    this.heading = this.room.seats[activity].heading;
    this.character.setPose(ACTIVITY_POSE[activity]);
    const view = ACTIVITY_CAMERA[activity];
    if (view) {
      // 돌아오는 중이었다면 그 목표가 "활동 전의 시점"이다.
      this.cameraBefore = this.cameraGoal ?? { azimuth: this.azimuth, polar: this.polar, distance: this.distance };
      this.cameraGoal = view;
    }
    this.events.onActivityChange(activity, lying);
  }

  private standUp(): void {
    if (!this.activity) return;
    this.position = { ...this.room.seats[this.activity].approach };
    this.activity = null;
    this.restProp = null;
    if (this.cameraBefore) {
      this.cameraGoal = this.cameraBefore;
      this.cameraBefore = null;
    }
    this.character.setPose('idle');
    this.events.onActivityChange(null);
  }

  /** 가구 추가로 놓은 의자·소파·빈백으로 걸어가서 앉아 쉰다 (빈백은 살짝 누워 기댄다). lie 면 소파에 옆으로 눕는다 */
  private sitOnProp(id: string, lie = false): void {
    const info = PROP_INFO[propKind(id)!];
    const seat = lie ? (info.lie ? { ...info.lie, pose: 'lie' as const } : undefined) : info.seat;
    if (!seat) return;
    const at = this.room.propPosition(id);
    const spot = propLocalToRoom(at.x, at.z, at.r, seat.x, seat.z);
    const front = propLocalToRoom(at.x, at.z, at.r, seat.x, seat.z + 0.75);
    const rest = this.room.seats.rest;
    rest.seat.set(spot.x, seat.y, spot.z);
    rest.approach = clampDestination(front, this.room);
    // 물건의 앞(+z)을 본다
    rest.heading = at.r;
    this.selectProp(null);
    this.walkTo(rest.approach, () => {
      this.restProp = id;
      this.sitDown('rest', seat.pose === 'lie');
      this.character.setPose(seat.pose);
    });
  }

  /** 활동 자리로 걸어가서 앉는다. then 은 앉은 뒤에 이어서 할 일 */
  private goSit(activity: Activity, then?: () => void): void {
    if (this.activity === activity) return;
    this.selectProp(null);
    this.walkTo(this.room.seats[activity].approach, () => {
      this.sitDown(activity);
      then?.();
    });
  }

  private onHotspot(hotspot: Hotspot3D): void {
    // 다른 물건의 액션 아이콘을 누르면 고른 물건·벽 그림을 푼다
    this.releaseSelection();
    if (!hotspot.available) {
      this.events.onUnavailable(hotspot);
      return;
    }
    switch (hotspot.id) {
      case 'easel':
        // 의자에 앉아 있으면 바로, 아니면 의자로 가서 앉은 뒤 색칠을 시작한다.
        this.openEasel(null);
        break;
      case 'stool':
        this.goSit('paint');
        break;
      case 'window':
        this.goSit('tea');
        break;
      case 'plant':
        this.events.onPlantSpot('window-stand');
        break;
      case 'camera':
        this.events.onCamera();
        break;
      case 'exhibit-door':
        this.selectProp(null);
        this.events.onExhibitDoor?.();
        break;
      case 'exhibit-back':
        this.leaveExhibit();
        break;

      case 'palette':
        this.events.onPaletteSpot?.();
        break;
      case 'speaker':
        this.events.onSpeaker?.();
        break;
      case 'gallery-wall':
        if (this.events.canUseGalleryWall?.() === false) break;
        this.focusGalleryWall();
        this.events.onGalleryWall();
        break;
      case 'bookshelf':
        if (this.activity === 'read') break;
        // 책장 앞에서 책을 고른 뒤 방석으로 가서 읽는다.
        this.walkTo(this.room.bookshelfFront, () => {
          this.heading = Math.PI / 2; // 책장(+x 쪽)을 바라본다
          this.wait = { left: BROWSE_TIME, then: () => this.goSit('read') };
        });
        break;
    }
  }

  /** 스크린샷용 포즈를 풀고 머리 위 메뉴를 닫는다 (걷거나 앉을 때) */
  private releasePhotoPose(): void {
    this.photoPose = null;
    if (this.charMenu) this.setCharMenu(null);
  }

  /** 머리 위 메뉴를 열고 닫는다 */
  private setCharMenu(menu: 'main' | 'poses' | null): void {
    this.charMenu = menu;
    this.renderCharMenu();
  }

  private renderCharMenu(): void {
    const el = this.charMenuEl;
    el.replaceChildren();
    const button = (icon: string, label: string, onClick: () => void, testid: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'atelier3d__spot atelier3d__charmenu-button';
      b.textContent = icon;
      b.setAttribute('aria-label', label);
      b.title = label;
      b.dataset.testid = testid;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
      el.appendChild(b);
    };
    if (this.charMenu === 'main') {
      button('🤸', '포즈', () => this.setCharMenu('poses'), 'char-pose');
      button('👗', '의상', () => {
        this.setCharMenu(null);
        this.events.onOutfit?.();
      }, 'char-outfit');
    } else if (this.charMenu === 'poses') {
      for (const pose of PHOTO_POSES) {
        button(pose.icon, pose.label, () => this.takePhotoPose(pose.id), `pose-${pose.id}`);
      }
    }
  }

  /** 스크린샷용 포즈를 취한다 (걷기 전까지 그대로) */
  takePhotoPose(pose: Pose3D): void {
    if (this.activity) this.standUp();
    this.target = null;
    this.onArrive = null;
    this.wait = null;
    this.photoPose = pose;
    this.character.setPose(pose);
    this.setCharMenu(null);
    this.shadowDirty = true;
  }

  /** 캐릭터에게 의상을 입힌다 */
  setOutfit(outfit: Outfit): void {
    this.character.setOutfit(outfit);
    this.shadowDirty = true;
  }

  /** 머리 위 메뉴를 캐릭터 머리 위에 놓는다 */
  private placeCharMenu(width: number, height: number): void {
    let style = 'none';
    if (this.charMenu && !this.firstPerson) {
      const head = this.character.headPosition(this.headAt.clone()).add(new THREE.Vector3(0, 0.62, 0));
      const q = head.project(this.camera);
      if (q.z <= 1) {
        const x = Math.min(width - 80, Math.max(80, (q.x * 0.5 + 0.5) * width));
        const y = Math.min(height - 40, Math.max(90, (-q.y * 0.5 + 0.5) * height));
        style = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      }
    }
    if (style === this.charMenuStyle) return;
    this.charMenuStyle = style;
    if (style === 'none') this.charMenuEl.style.display = 'none';
    else {
      this.charMenuEl.style.display = '';
      this.charMenuEl.style.transform = style;
    }
  }

  /** 점프한다 (스페이스). 앉아 있거나 책을 고르는 중이거나 이미 떠 있으면 뛰지 않는다. */
  private tryJump(): void {
    if (this.activity || this.wait || this.jump.height > 0) return;
    this.releasePhotoPose();
    this.jump = { height: 0, velocity: JUMP_SPEED };
    this.events.onControl?.('jump');
  }

  /** 화면의 한 점이 캐릭터 위인가. 1인칭에서는 캐릭터가 보이지 않으므로 늘 아니다. */
  private isCharacterAt(clientX: number, clientY: number): boolean {
    if (this.firstPerson) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const base = this.character.group.position;
    const toScreen = (height: number) => {
      const p = new THREE.Vector3(base.x, base.y + height, base.z).project(this.camera);
      return { x: (p.x * 0.5 + 0.5) * rect.width, y: (-p.y * 0.5 + 0.5) * rect.height, behind: p.z > 1 };
    };
    const feet = toScreen(0.1);
    const head = toScreen(1.15);
    if (feet.behind || head.behind) return false;
    // 몸의 반지름(약 0.3m)이 화면에서 차지하는 픽셀 수
    const distance = this.camera.position.distanceTo(base);
    const pixelsPerMeter = rect.height / 2 / (Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * Math.max(0.1, distance));
    return isOnCharacter({ x: clientX - rect.left, y: clientY - rect.top }, feet, head, 0.3 * pixelsPerMeter);
  }

  /** 물건 밑동(바닥 위 가운데)의 화면 위치. 화면 뒤에 있으면 null. */
  private propBaseOnScreen(id: string): { x: number; y: number } | null {
    const at = this.room.propPosition(id);
    const p = new THREE.Vector3(at.x, 0, at.z).project(this.camera);
    if (p.z > 1) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (p.x * 0.5 + 0.5) * rect.width, y: rect.top + (-p.y * 0.5 + 0.5) * rect.height };
  }

  /** 화면의 한 점 아래에 있는 바닥 위치. 바닥을 가리키지 않으면 null. */
  private groundAt(clientX: number, clientY: number): Ground | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector3(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
      0.5,
    ).unproject(this.camera);
    const origin = this.camera.position;
    const dir = ndc.sub(origin);
    if (dir.y >= -1e-6) return null;
    const t = -origin.y / dir.y;
    return { x: origin.x + dir.x * t, z: origin.z + dir.z * t };
  }

  // ── 입력 ───────────────────────────────────────

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && !this.pictureDrag && this.touches.size > 0) {
      this.touchDown(e);
      return;
    }
    if (this.drag || this.pictureDrag || this.propDrag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // 고른 물건을 누르면 둘러보기 대신 물건을 바닥 위로 끈다 (고르지 않은 물건은 톡 눌러 먼저 고른다)
    const prop = this.movablePropAt(e.clientX, e.clientY, true);
    // 누른 곳과 물건 밑동(바닥)의 화면 위 차이를 기억해 두고, 밑동이 손가락을 그만큼 떨어져 따라오게 한다.
    // 누른 곳을 바로 바닥에 비추면 키 큰 가구(스탠드 조명)는 높은 곳을 잡았을 때 조금만 움직여도 멀리 날아간다.
    const base = prop && prop === this.selectedProp ? this.propBaseOnScreen(prop) : null;
    if (prop && base) {
      this.propDrag = { pointer: e.pointerId, id: prop, x: e.clientX, y: e.clientY, moved: false, offset: { x: e.clientX - base.x, z: e.clientY - base.y } };
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // 캡처가 안 되는 포인터여도 계속한다.
      }
      return;
    }
    // 고른 벽 그림을 누르면 둘러보기 대신 그림을 끈다. 고르지 않은 그림 위는 여느 곳처럼 둘러보기·걷기를 하고,
    // 끌지 않고 톡 누르면 그 그림을 고른다 (tapAt)
    const under = this.wallPictureUnder(e.clientX, e.clientY);
    const picture = under !== null && under === this.wallSelection ? under : null;
    const rect = picture ? this.pictureWall.wallPictureRect(picture) : null;
    const point = rect ? this.wallPointAt(this.toNdc(e.clientX, e.clientY).x, this.toNdc(e.clientX, e.clientY).y) : null;
    if (picture && rect && point) {
      this.pictureDrag = { pointer: e.pointerId, id: picture, x: e.clientX, y: e.clientY, moved: false, offset: { z: point.z - rect.z, y: point.y - rect.y } };
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // 캡처가 안 되는 포인터여도 계속한다.
      }
      return;
    }
    if (e.pointerType === 'touch') {
      this.touchDown(e);
      return;
    }
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, at: performance.now() };
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // 캡처가 안 되는 포인터여도 계속한다.
    }
  };

  // ── 터치 ───────────────────────────────────────

  private touchDown(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const now = performance.now();
    const others = [...this.touches.entries()];
    let role: 'move' | 'look' | 'idle' = e.clientX - rect.left < rect.width / 2 ? 'move' : 'look';
    // 확대·축소 중이거나, 같은 쪽에서 이미 다른 손가락이 그 일을 하고 있으면 이 손가락은 쉰다
    if (this.pinch || others.some(([, o]) => o.role === role)) role = 'idle';
    this.touches.set(e.pointerId, { role, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false, downAt: now });
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // 캡처가 안 되는 포인터여도 계속한다.
    }
    // 두 손가락이 거의 함께 닿았다: 걷기와 둘러보기 대신 확대·축소한다
    if (!this.pinch && others.length === 1 && startsPinch(others[0][1], now)) {
      const [otherId, other] = others[0];
      this.pinch = { a: otherId, b: e.pointerId, distance: Math.hypot(other.x - e.clientX, other.y - e.clientY) };
      this.endStick();
    }
  }

  private touchMove(e: PointerEvent): boolean {
    const t = this.touches.get(e.pointerId);
    if (!t) return false;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    t.x = e.clientX;
    t.y = e.clientY;
    if (!t.moved && Math.hypot(t.x - t.startX, t.y - t.startY) < DRAG_THRESHOLD) return true;
    t.moved = true;
    const pinch = this.pinch;
    if (pinch) {
      if (e.pointerId !== pinch.a && e.pointerId !== pinch.b) return true;
      const a = this.touches.get(pinch.a);
      const b = this.touches.get(pinch.b);
      if (!a || !b) return true;
      const now = Math.hypot(a.x - b.x, a.y - b.y);
      if (now > 0 && pinch.distance > 0) {
        this.cameraGoal = null;
        this.distance = Math.min(CAMERA.maxDistance, Math.max(CAMERA.minDistance, this.distance * (pinch.distance / now)));
        this.events.onControl?.('zoom');
      }
      pinch.distance = now;
      return true;
    }
    if (t.role === 'idle') return true;
    if (t.role === 'look') {
      this.cameraGoal = null;
      this.azimuth -= dx * TOUCH_LOOK.azimuth;
      this.events.onControl?.('look');
      this.tiltBy(dy * TOUCH_LOOK.polar);
    } else {
      this.stick = stickFrom({ x: t.startX, y: t.startY }, { x: t.x, y: t.y }, STICK_RADIUS);
      this.showStick(t.startX, t.startY);
    }
    return true;
  }

  private touchUp(e: PointerEvent): boolean {
    const t = this.touches.get(e.pointerId);
    if (!t) return false;
    this.touches.delete(e.pointerId);
    const wasPinch = this.endPinchFor(e.pointerId);
    if (t.role === 'move') this.endStick();
    // 끌지 않고 톡 누른 것: 마우스로 누른 것과 같다 (캔버스, 캐릭터 점프, 물건 고르기). 바닥을 눌러 걷지는 않는다.
    if (!t.moved && !wasPinch && t.role !== 'idle' && this.touches.size === 0) this.tapAt(e.clientX, e.clientY, performance.now() - t.downAt >= HOLD_MS, true);
    return true;
  }

  /** 확대·축소하던 손가락이 떨어지면 확대·축소를 끝내고, 남은 손가락은 쉬게 한다. 그 손가락이 확대·축소 중이었는가 */
  private endPinchFor(pointerId: number): boolean {
    const pinch = this.pinch;
    if (!pinch || (pointerId !== pinch.a && pointerId !== pinch.b)) return false;
    this.pinch = null;
    const rest = this.touches.get(pointerId === pinch.a ? pinch.b : pinch.a);
    if (rest) rest.role = 'idle';
    return true;
  }

  private showStick(x: number, y: number): void {
    const rect = this.host.getBoundingClientRect();
    const s = this.stick ?? { x: 0, y: 0 };
    this.stickBase.style.display = '';
    this.stickBase.style.transform = `translate(${x - rect.left}px, ${y - rect.top}px) translate(-50%, -50%)`;
    this.stickKnob.style.transform = `translate(${s.x * STICK_RADIUS}px, ${s.y * STICK_RADIUS}px)`;
  }

  private endStick(): void {
    this.stick = null;
    this.stickBase.style.display = 'none';
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && this.touchMove(e)) return;
    const prop = this.propDrag;
    if (prop && e.pointerId === prop.pointer) {
      if (!prop.moved && Math.hypot(e.clientX - prop.x, e.clientY - prop.y) < DRAG_THRESHOLD) return;
      prop.moved = true;
      const ground = this.groundAt(e.clientX - prop.offset.x, e.clientY - prop.offset.z);
      if (ground) {
        const to = this.freePropPlace(prop.id, ground.x, ground.z);
        if (to) {
          const before = this.room.propPosition(prop.id);
          this.room.moveProp(prop.id, to.x, to.z);
          if ((this.parentOf.get(prop.id) ?? null) !== to.on) this.setParent(prop.id, to.on);
          this.carryChildren(prop.id, before);
          this.shadowDirty = true;
        }
      }
      return;
    }
    const p = this.pictureDrag;
    if (p && e.pointerId === p.pointer) {
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
      if (!p.moved) {
        p.moved = true;
        this.selectWallPicture(p.id);
        this.events.onWallPictureSelect(p.id);
      }
      const ndc = this.toNdc(e.clientX, e.clientY);
      const point = this.wallPointAt(ndc.x, ndc.y);
      if (point) {
        this.pictureWall.moveWallPicture(p.id, point.z - p.offset.z, point.y - p.offset.y);
        this.shadowDirty = true;
      }
      return;
    }
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    this.cameraGoal = null;
    // 좌우로는 제한 없이 한 바퀴 돌 수 있다.
    this.azimuth -= dx * 0.00294;
    this.events.onControl?.('look');
    this.tiltBy(dy * 0.00245);
  };

  /** 위아래로 둘러본다: 3인칭은 카메라 높이(정해 둔 범위), 1인칭은 고개를 위아래 80도까지 */
  private tiltBy(amount: number): void {
    if (this.firstPerson) this.eyePitch = Math.max(-FIRST_PERSON_PITCH, Math.min(FIRST_PERSON_PITCH, this.eyePitch - amount));
    else this.polar = Math.min(CAMERA.maxPolar, Math.max(CAMERA.minPolar, this.polar - amount));
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && this.touchUp(e)) return;
    if (this.propDrag && e.pointerId === this.propDrag.pointer) {
      this.finishPropDrag();
      return;
    }
    const p = this.pictureDrag;
    if (p && e.pointerId === p.pointer) {
      this.pictureDrag = null;
      if (p.moved) {
        this.setWallRemoveArmed(false);
        const rect = this.pictureWall.wallPictureRect(p.id);
        if (rect) {
          this.wall = this.wall.map((w) => (w.id === p.id ? { ...w, z: rect.z, y: rect.y } : w));
          this.events.onWallChange(this.wall, this.area);
        }
      } else {
        // 고른 그림을 다시 톡 누르면 고르기를 푼다
        const next = this.wallSelection === p.id ? null : p.id;
        this.selectWallPicture(next);
        this.events.onWallPictureSelect(next);
      }
      return;
    }
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (d.moved) return;
    this.tapAt(e.clientX, e.clientY, performance.now() - d.at >= HOLD_MS);
  };

  /** 옮길 수 있는 물건 (앉아 있는 의자·방석은 빼고) */
  private movablePropAt(clientX: number, clientY: number, held = false): string | null {
    const prop = this.propUnder(clientX, clientY);
    if (!prop) return null;
    // 깔개처럼 넓은 물건은 꾹 눌러야 고른다 (톡 누르면 그 위로 걷는다). 이미 고른 것은 바로 끈다.
    if (PROP_INFO[propKind(prop)!].holdToSelect && !held && prop !== this.selectedProp) return null;
    // 앉아서 쓰고 있는 물건은 옮기지 않는다
    if (this.activity && (IN_USE[this.activity] as string[]).includes(prop)) return null;
    if (prop === this.restProp) return null;
    return prop;
  }

  /** 물건을 고른다 (null 이면 푼다) */
  private selectProp(id: string | null): void {
    if (this.selectedProp === id) return;
    this.selectedProp = id;
    this.setRemoveArmed(false);
    this.room.highlightProp(id);
    if (id) this.selectedTop = this.propTop(id);
    this.shadowDirty = true;
    this.events.onPropSelect?.(id);
  }

  /**
   * 끌지 않고 누른 곳: 이젤 캔버스, 캐릭터(점프), 물건(고르기), 바닥(걷기). held: 꾹 눌렀다.
   * touch: 손가락으로 눌렀다. 손가락으로는 바닥을 눌러도 걷지 않는다 (왼쪽을 끌어 걷는다).
   */
  private tapAt(clientX: number, clientY: number, held = false, touch = false): void {
    const e = { clientX, clientY };
    // 벽에 건 그림을 고른 채로 다른 곳(벽이든 어디든)을 누르면: 고르기만 풀고 아무것도 하지 않는다
    // (그 자리에 그림 걸기 창이 뜨거나 걷지 않는다)
    if (this.wallSelection !== null) {
      this.selectWallPicture(null);
      this.events.onWallPictureSelect(null);
      return;
    }
    // 고르지 않은 벽 그림을 톡 누르면 그 그림을 고른다 (그 다음부터 끌어 옮길 수 있다)
    const tappedPicture = this.wallPictureUnder(clientX, clientY);
    if (tappedPicture !== null) {
      this.selectProp(null);
      if (this.charMenu) this.setCharMenu(null);
      this.selectWallPicture(tappedPicture);
      this.events.onWallPictureSelect(tappedPicture);
      return;
    }
    // 이젤 캔버스를 누르면: 올라 있는 그림을 이어서 칠하고, 비어 있으면 그림을 고른다 (이젤을 고르려면 다리를 누른다)
    if (this.isBoardAt(e.clientX, e.clientY)) {
      this.selectProp(null);
      this.openEasel(this.easelPaintingId);
      return;
    }
    if (this.isCharacterAt(e.clientX, e.clientY)) {
      // 캐릭터를 누르면 머리 위에 포즈·의상 아이콘 (다시 누르면 닫는다)
      this.selectProp(null);
      this.setCharMenu(this.charMenu ? null : 'main');
      return;
    }
    // 다른 곳을 누르면 캐릭터 메뉴를 닫는다
    if (this.charMenu) this.setCharMenu(null);
    // 투명 문을 누르면: 화실에서는 전시관으로(열려 있으면), 전시관에서는 화실로
    if (this.isDoorAt(e.clientX, e.clientY)) {
      this.selectProp(null);
      if (this.inExhibit) this.leaveExhibit();
      else this.events.onExhibitDoor?.();
      return;
    }
    // 물건을 톡 누르면 고른다 (고른 물건을 누르면 끌기 쪽에서 돌린다). 로그인해야 고를 수 있다.
    const prop = this.movablePropAt(clientX, clientY, held);
    if (prop) {
      if (this.events.canMoveProps?.() !== false) this.selectProp(prop);
      return;
    }
    // 다른 곳을 누르면 고른 물건을 푼다
    this.selectProp(null);
    // 그림 벽(화실의 왼쪽 벽, 전시관의 네 벽)을 누르면: 그 자리에 걸 완성작을 고른다 (로그인해야 건다)
    {
      const ndc = this.toNdc(clientX, clientY);
      const point = this.wallPointAt(ndc.x, ndc.y);
      const onWall = point
        ? this.inExhibit
          ? point.y > 0.2 && point.y < EXHIBIT_WALL_TOP
          : point.y > GALLERY_WALL.minY && point.y < GALLERY_WALL.maxY && point.z > GALLERY_WALL.minZ && point.z < GALLERY_WALL.maxZ
        : false;
      if (point && onWall) {
        if (this.events.canUseGalleryWall?.() === false) return;
        this.hangAt = point;
        this.events.onGalleryWall();
        return;
      }
    }
    if (touch) return;
    const ground = this.groundAt(e.clientX, e.clientY);
    if (ground) {
      this.walkTo(clampDestination(ground, this.walkArea));
      this.events.onControl?.('walk');
    }
  }

  private onPointerCancel = (e?: PointerEvent): void => {
    if (e?.pointerType === 'touch') {
      const t = this.touches.get(e.pointerId);
      this.touches.delete(e.pointerId);
      this.endPinchFor(e.pointerId);
      if (t?.role === 'move') this.endStick();
    }
    this.drag = null;
    this.finishPropDrag();
    if (this.pictureDrag?.moved) {
      // 끌던 그림은 마지막 자리에 둔다
      const id = this.pictureDrag.id;
      const rect = this.pictureWall.wallPictureRect(id);
      if (rect) {
        this.wall = this.wall.map((w) => (w.id === id ? { ...w, z: rect.z, y: rect.y } : w));
        this.events.onWallChange(this.wall, this.area);
      }
    }
    this.pictureDrag = null;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (this.firstPerson) return;
    this.cameraGoal = null;
    this.distance = Math.min(CAMERA.maxDistance, Math.max(CAMERA.minDistance, this.distance * Math.exp(e.deltaY * 0.001)));
    this.events.onControl?.('zoom');
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') {
      // 스페이스: 점프. 앉아 있거나 책을 고르는 중이거나 이미 떠 있으면 뛰지 않는다.
      e.preventDefault();
      if (!e.repeat) this.tryJump();
      return;
    }
    this.keys.add(e.key.toLowerCase());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.touches.clear();
    this.pinch = null;
    this.endStick();
  };

  /** 누르고 있는 이동 키의 방향 (카메라 기준). 없으면 null. */
  /** 누르고 있는 이동 키나 기울인 조이스틱의 방향 (카메라 기준). speed 는 0~1. 없으면 null. */
  private keyDirection(): (Ground & { speed: number }) | null {
    const has = (...names: string[]) => names.some((n) => this.keys.has(n));
    let forward = (has('w', 'arrowup', 'ㅈ') ? 1 : 0) - (has('s', 'arrowdown', 'ㄴ') ? 1 : 0);
    let right = (has('d', 'arrowright', 'ㅇ') ? 1 : 0) - (has('a', 'arrowleft', 'ㅁ') ? 1 : 0);
    let speed = 1;
    if (!forward && !right && this.stick && (this.stick.x || this.stick.y)) {
      // 조이스틱: 위로 밀면 앞으로. 조금 기울이면 천천히 걷는다
      forward = -this.stick.y;
      right = this.stick.x;
      speed = Math.max(0.35, Math.hypot(forward, right));
    }
    if (!forward && !right) return null;
    // 카메라는 캐릭터의 (sin az, cos az) 쪽에 있으므로 앞은 그 반대 방향이다.
    const sin = Math.sin(this.azimuth);
    const cos = Math.cos(this.azimuth);
    const x = -sin * forward + cos * right;
    const z = -cos * forward - sin * right;
    const len = Math.hypot(x, z);
    return { x: x / len, z: z / len, speed };
  }

  // ── 매 프레임 ──────────────────────────────────

  private resize(): void {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    // 휴대폰처럼 세로로 긴 화면에서는 가로 시야가 좁아지지 않도록 시야각을 넓힌다
    this.camera.fov = fovForAspect(this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  /** 1인칭과 3인칭을 바꾼다. 1인칭이면 캐릭터를 숨기고 머리 높이에서 본다. */
  setFirstPerson(on: boolean): void {
    // 1인칭으로 바꾸면 3인칭에서 내려다보던 각도에서 조금 든, 거의 눈높이 앞을 본다
    if (on && !this.firstPerson) this.eyePitch = Math.max(-FIRST_PERSON_PITCH, Math.min(FIRST_PERSON_PITCH, this.polar - Math.PI / 2 + FIRST_PERSON_LIFT));
    this.firstPerson = on;
    this.character.group.visible = !on;
    // 1인칭은 머리 자리에서 보므로, 가만히 있을 때 숨 쉬듯 들썩이면 화면이 흔들린다
    this.character.setStill(on);
    this.shadowDirty = true;
    this.placeCamera(1);
  }

  private placeCamera(blend: number): void {
    if (this.firstPerson) {
      this.placeEyeCamera();
      return;
    }
    const seat = this.activity ? this.room.seats[this.activity].seat : null;
    const feetY = seat ? seat.y : 0;
    const focusX = seat ? seat.x : this.position.x;
    const focusZ = seat ? seat.z : this.position.z;
    this.lookAt.lerp(new THREE.Vector3(focusX, feetY + 0.9, focusZ), blend);
    // 카메라는 항상 방 안에 둔다: 벽이나 천장에 닿으면 그만큼 캐릭터 쪽으로 당긴다.
    const box = this.walkArea.cameraBox;
    this.lookAt.x = Math.min(box.maxX, Math.max(box.minX, this.lookAt.x));
    this.lookAt.z = Math.min(box.maxZ, Math.max(box.minZ, this.lookAt.z));
    const sinPolar = Math.sin(this.polar);
    const direction = {
      x: sinPolar * Math.sin(this.azimuth),
      y: Math.cos(this.polar),
      z: sinPolar * Math.cos(this.azimuth),
    };
    const distance = distanceInsideBox(this.lookAt, direction, box, this.distance);
    // 벽에 막혀 카메라가 캐릭터에 바짝 붙으면 캐릭터를 잠시 숨긴다 (머리 속이 보이지 않게)
    const near = distance < CAMERA_HIDE_NEAR;
    if (this.character.group.visible === near) {
      this.character.group.visible = !near;
      this.shadowDirty = true;
    }
    this.camera.position.set(
      this.lookAt.x + direction.x * distance,
      this.lookAt.y + direction.y * distance,
      this.lookAt.z + direction.z * distance,
    );
    this.camera.lookAt(this.lookAt);
  }

  /**
   * 1인칭 카메라: 캐릭터 머리 가운데에서 3인칭 카메라가 바라보던 쪽을 본다.
   * 3인칭은 위에서 내려다보므로, 1인칭은 그보다 조금 들어 눈높이 앞을 보게 한다.
   */
  private placeEyeCamera(): void {
    const g = this.character.group;
    g.updateMatrixWorld(true);
    this.character.headPosition(this.eye);
    const box = this.walkArea.cameraBox;
    this.eye.x = Math.min(box.maxX, Math.max(box.minX, this.eye.x));
    this.eye.z = Math.min(box.maxZ, Math.max(box.minZ, this.eye.z));
    this.camera.position.copy(this.eye);
    // 고개 각도 (위아래 80도까지, 처음은 거의 수평)
    const pitch = this.eyePitch;
    const look = new THREE.Vector3(-Math.sin(this.azimuth) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.azimuth) * Math.cos(pitch));
    this.camera.lookAt(this.eye.clone().add(look));
  }

  private onFrame = (now: number): void => {
    this.frame = requestAnimationFrame(this.onFrame);
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.time += dt;

    const keyDir = this.keyDirection();
    if (keyDir) {
      // 키보드로 걷는 동안에는 눌러서 정한 목적지를 잊는다.
      this.finishWallEditing();
      this.events.onControl?.('walk');
      if (this.activity) this.standUp();
      this.target = null;
      this.onArrive = null;
      this.wait = null;
      this.wallFocusZ = null;
      const step = WALK_SPEED * keyDir.speed * dt;
      const wanted = { x: this.position.x + keyDir.x * step, z: this.position.z + keyDir.z * step };
      this.position = clampDestination(wanted, this.walkArea);
      this.heading = Math.atan2(keyDir.x, keyDir.z);
      this.releasePhotoPose();
      this.character.setPoseIfChanged('walk');
    } else if (this.target) {
      const before = this.position;
      const { position, arrived } = stepToward(before, this.target, WALK_SPEED * dt, this.walkArea);
      const progress = Math.hypot(position.x - before.x, position.z - before.z);
      if (progress > 1e-4) this.heading = Math.atan2(position.x - before.x, position.z - before.z);
      // 가구에 막혀 거의 나아가지 못하면 그만 걷는다.
      this.stuckTime = progress < WALK_SPEED * dt * 0.2 ? this.stuckTime + dt : 0;
      this.position = position;
      if (arrived || this.stuckTime > 0.6) {
        this.target = null;
        this.character.setPose('idle');
        const done = arrived ? this.onArrive : null;
        this.onArrive = null;
        done?.();
      }
    } else if (this.wait) {
      this.wait.left -= dt;
      if (this.wait.left <= 0) {
        const { then } = this.wait;
        this.wait = null;
        then();
      }
    } else if (!this.activity) {
      this.character.setPoseIfChanged(this.photoPose ?? 'idle');
    }

    if (this.jump.velocity !== 0 || this.jump.height > 0) this.jump = stepJump(this.jump, dt);
    if (this.activity) this.jump = { height: 0, velocity: 0 };
    this.character.update(dt, this.jump.height > 0);
    this.room.update(dt);
    if (this.inExhibit) this.exhibition.update(dt);
    const g = this.character.group;
    if (this.activity) {
      const seat = this.room.seats[this.activity].seat;
      g.position.set(seat.x, seat.y - Character3D.hipHeight, seat.z);
    } else {
      g.position.set(this.position.x, this.jump.height, this.position.z);
    }
    // 차를 잠시 마시면 색칠 버프가 걸린다
    if (this.activity === 'tea') {
      const before = this.teaTime;
      this.teaTime += dt;
      if (teaBuffReached(before, this.teaTime)) {
        grantPaintBuff();
        this.events.onPaintBuff?.();
      }
    } else {
      this.teaTime = 0;
    }
    // 가까운 쪽으로 부드럽게 돌아선다.
    const turn = Math.atan2(Math.sin(this.heading - g.rotation.y), Math.cos(this.heading - g.rotation.y));
    g.rotation.y += turn * Math.min(1, dt * 12);

    if (this.cameraGoal) {
      const { pose, arrived } = approachCamera(
        { azimuth: this.azimuth, polar: this.polar, distance: this.distance },
        this.cameraGoal,
        1 - Math.exp(-dt * CAMERA.glideSpeed),
      );
      this.azimuth = pose.azimuth;
      this.polar = pose.polar;
      this.distance = pose.distance;
      if (arrived) this.cameraGoal = null;
    }
    this.placeCamera(Math.min(1, dt * 6));
    g.updateMatrixWorld();
    this.stardust.update(dt, paintBuffLeft() > 0, this.character.headPosition(this.headAt));
    // 캐릭터가 움직였거나 방이 바뀌었으면 그림자를 다시 그린다
    g.updateMatrixWorld();
    // 숨 쉬기처럼 작은 움직임은 0.5초마다만 그림자에 반영한다
    this.shadowAge += dt;
    if (this.shadowAge > 0.5) this.shadowDirty = true;
    if (!g.matrixWorld.equals(this.lastCharacter) || this.character.animating) {
      this.lastCharacter.copy(g.matrixWorld);
      this.shadowDirty = true;
    }
    if (this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
      this.shadowAge = 0;
    }
    this.outline.render(this.scene, this.camera);
    this.placeSpots();
    // 첫 프레임을 그렸다: 이제 화실을 보여 줘도 된다
    if (this.firstFrameDone) {
      this.firstFrameDone();
      this.firstFrameDone = null;
    }
  };

  /**
   * 화실이 다 준비됐을 때 (첫 프레임을 그렸고, 벽 그림과 이젤 그림까지 올라왔을 때).
   * 색칠하기에서 돌아올 때마다 화실을 다시 짓기 때문에, 로딩 화면이 이것을 기다렸다가 보여 준다.
   */
  get ready(): Promise<void> {
    // 창이 뒤에 있으면 브라우저가 그리기를 멈춰 첫 프레임이 오지 않는다: 그때는 기다리지 않는다
    const frame = Promise.race([this.firstFrame, new Promise<void>((resolve) => window.setTimeout(resolve, READY_FRAME_WAIT_MS))]);
    return Promise.all([this.firstBuild, frame]).then(() => undefined);
  }

  /** 고른 물건 위에 돌리기 버튼을 띄운다 (화면 밖으로 나가지 않게) */
  private placeTurnButton(width: number, height: number): void {
    let turn = 'none';
    let remove = 'none';
    const id = this.selectedProp;
    const g = id ? this.room.propObjects.find((o) => o.userData.propId === id) : undefined;
    if (id && g && !this.propDrag?.moved) {
      const p = new THREE.Vector3(g.position.x, this.selectedTop + 0.3, g.position.z).project(this.camera);
      if (p.z <= 1) {
        const removable = canRemoveProp(id);
        // 버튼마다 60px 씩: [돌리기] [치우기]
        const half = removable ? 30 : 0;
        const x = Math.min(width - 32 - half, Math.max(32 + half, (p.x * 0.5 + 0.5) * width));
        const y = Math.min(height - 32, Math.max(72, (-p.y * 0.5 + 0.5) * height));
        const at = (dx: number) => `translate(${Math.round(x + dx)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
        turn = at(-half);
        if (removable) remove = at(half);
      }
    }
    const place = (el: HTMLButtonElement, transform: string) => {
      if (transform === 'none') el.style.display = 'none';
      else {
        el.style.display = '';
        el.style.transform = transform;
      }
    };
    if (turn !== this.turnStyle) {
      this.turnStyle = turn;
      place(this.turnButton, turn);
    }
    if (remove !== this.removeStyle) {
      this.removeStyle = remove;
      place(this.removeButton, remove);
    }
    let wallRemove = 'none';
    const wallId = this.wallSelection;
    const rect = wallId && !this.pictureDrag?.moved ? this.pictureWall.wallPictureRect(wallId) : null;
    if (rect) {
      const anchor = this.inExhibit ? this.exhibition.wallPictureAnchor(wallId!) : new THREE.Vector3(this.room.galleryWallX + 0.1, rect.y + rect.h / 2 + 0.2, rect.z);
      const q = (anchor ?? new THREE.Vector3(0, -100, 0)).project(this.camera);
      if (q.z <= 1) {
        const x = Math.min(width - 32, Math.max(32, (q.x * 0.5 + 0.5) * width));
        const y = Math.min(height - 32, Math.max(72, (-q.y * 0.5 + 0.5) * height));
        wallRemove = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      }
    }
    if (wallRemove !== this.wallRemoveStyle) {
      this.wallRemoveStyle = wallRemove;
      place(this.wallRemoveButton, wallRemove);
    }
    // 고른 벽 그림의 네 모서리 손잡이 (그림을 끌어 옮기는 동안은 숨긴다)
    const corners = wallId && !this.pictureDrag?.moved ? this.pictureWall.wallPictureCorners(wallId) : null;
    this.resizeHandles.forEach((handle, k) => {
      let style = 'none';
      const c = corners?.[k];
      if (c) {
        const q = c.clone().project(this.camera);
        if (q.z <= 1) style = `translate(${Math.round((q.x * 0.5 + 0.5) * width)}px, ${Math.round((-q.y * 0.5 + 0.5) * height)}px) translate(-50%, -50%)`;
      }
      if (style !== this.resizeStyles[k]) {
        this.resizeStyles[k] = style;
        place(handle, style);
      }
    });
  }

  /** 앉을 수 있는 가구의 앉기 표시를 지금 화실의 가구에 맞춘다 (늘거나 줄었을 때 부른다) */
  private syncSeatSpots(): void {
    const props = this.room.propKeys().filter((key) => canSitOnProp(key) || isLampProp(key));
    const keys = new Set(props);
    // 누울 수 있는 가구는 눕기 표시가 하나 더 있다
    for (const key of props) if (canSitOnProp(key) && PROP_INFO[propKind(key)!].lie) keys.add(key + LIE_SPOT);
    for (const [key, spot] of this.seatSpots) {
      if (keys.has(key)) continue;
      spot.el.remove();
      this.seatSpots.delete(key);
    }
    for (const key of keys) {
      if (this.seatSpots.has(key)) continue;
      if (key.endsWith(LIE_SPOT)) {
        const prop = key.slice(0, -LIE_SPOT.length);
        const el = document.createElement('button');
        el.className = 'atelier3d__spot';
        el.type = 'button';
        el.style.display = 'none';
        el.textContent = LIE_ICON;
        el.setAttribute('aria-label', `${PROP_INFO[propKind(prop)!].label}에 눕기`);
        el.dataset.lieSpot = prop;
        el.addEventListener('click', () => {
          this.releaseSelection(prop);
          this.sitOnProp(prop, true);
        });
        this.spotLayer.appendChild(el);
        this.seatSpots.set(key, { el, prop, side: 1, top: this.propTop(prop), style: 'none' });
        continue;
      }
      const kind = propKind(key)!;
      const el = document.createElement('button');
      el.className = 'atelier3d__spot';
      el.type = 'button';
      el.style.display = 'none';
      if (isLampProp(key)) {
        // 조명: 누를 때마다 켜고 끈다. 꺼져 있으면 표시도 흐리게
        el.textContent = '💡';
        el.dataset.lampSpot = key;
        const show = () => {
          const on = this.room.isPropLightOn(key);
          el.classList.toggle('atelier3d__spot--off', !on);
          el.setAttribute('aria-label', on ? `${PROP_INFO[kind].label} 끄기` : `${PROP_INFO[kind].label} 켜기`);
        };
        show();
        el.addEventListener('click', () => {
          if (this.events.canMoveProps?.() === false) return;
          this.releaseSelection(key);
          this.room.setPropLight(key, !this.room.isPropLightOn(key));
          show();
          this.saveProp(key);
        });
      } else {
        el.textContent = SEAT_ICON[kind] ?? '🪑';
        el.setAttribute('aria-label', `${PROP_INFO[kind].label}에 앉기`);
        el.dataset.seatSpot = key;
        el.addEventListener('click', () => {
          this.releaseSelection(key);
          this.sitOnProp(key);
        });
      }
      this.spotLayer.appendChild(el);
      // 눕기 표시가 함께 뜨면 앉기 표시는 왼쪽에 둔다
      const side = canSitOnProp(key) && PROP_INFO[kind].lie ? -1 : 0;
      this.seatSpots.set(key, { el, prop: key, side, top: this.propTop(key), style: 'none' });
    }
  }

  /**
   * 화면에 뜨는 액션 아이콘(활동 표시, 앉기 표시, 돌리기·치우기 버튼)을 모두 숨기거나 다시 보인다.
   * 스크린샷을 찍을 때 쓴다. 숨겨도 캔버스를 누르면 색칠하기를 할 수 있다.
   */
  setActionIconsHidden(hidden: boolean): void {
    this.spotLayer.classList.toggle('atelier3d__spots--hidden', hidden);
  }

  /** 스피커 표시를 지금 배경 음악 상태에 맞춘다 (켜져 있으면 끄기, 꺼져 있으면 켜기) */
  setBgmOn(on: boolean): void {
    const spot = this.spots.find((s) => s.hotspot.id === 'speaker');
    if (!spot) return;
    spot.hotspot.icon = on ? '🎵' : '🔇';
    spot.hotspot.label = on ? '배경 음악 끄기' : '배경 음악 켜기';
    spot.el.textContent = spot.hotspot.icon;
    spot.el.setAttribute('aria-label', spot.hotspot.label);
  }

  /** 앉기 표시를 가구 위에 놓는다. 앉아 있는 가구나 고른 가구(돌리기·치우기 버튼이 뜬다)는 숨긴다. */
  private placeSeatSpots(width: number, height: number): void {
    for (const spot of this.seatSpots.values()) {
      const key = spot.prop;
      const g = this.room.propObjects.find((o) => o.userData.propId === key);
      let transform = 'none';
      // 위에 물건을 올려 둔 의자·방석에는 앉지 않는다
      const busy = this.inExhibit || key === this.restProp || key === this.selectedProp || !g?.visible || (canSitOnProp(key) && this.hasChildren(key));
      if (g && !busy) {
        const p = new THREE.Vector3(g.position.x, spot.top + 0.28, g.position.z).project(this.camera);
        // 앉기·눕기 표시를 나란히 놓을 때는 틈을 조금 두고 왼쪽·오른쪽으로 비켜 놓는다
        const shiftX = spot.side < 0 ? '-108%' : spot.side > 0 ? '8%' : '-50%';
        if (p.z <= 1) transform = `translate(${Math.round((p.x * 0.5 + 0.5) * width)}px, ${Math.round((-p.y * 0.5 + 0.5) * height)}px) translate(${shiftX}, -50%)`;
      }
      if (g && !busy) this.setSpotNear(spot.el, this.isNearProp(key));
      if (transform === spot.style) continue;
      spot.style = transform;
      if (transform === 'none') spot.el.style.display = 'none';
      else {
        spot.el.style.display = '';
        spot.el.style.transform = transform;
      }
    }
  }

  /** 캐릭터가 바닥의 직사각형(가운데 x, z, 반 너비·반 깊이)에서 SPOT_NEAR 안에 있는가 */
  private isNearRect(x: number, z: number, hx: number, hz: number): boolean {
    const dx = Math.max(0, Math.abs(this.position.x - x) - hx);
    const dz = Math.max(0, Math.abs(this.position.z - z) - hz);
    return Math.hypot(dx, dz) <= SPOT_NEAR;
  }

  /** 캐릭터가 그 물건 가까이에 있는가 (돌린 물건은 돌린 만큼의 바닥으로 본다) */
  private isNearProp(key: string): boolean {
    const kind = propKind(key);
    if (!kind) return false;
    const at = this.room.propPosition(key);
    const { hx, hz } = propExtent(kind, at.r);
    return this.isNearRect(at.x, at.z, hx, hz);
  }

  /** 활동 표시가 지금 보일 만큼 캐릭터가 가까운가 */
  private isNearSpot(hotspot: Hotspot3D): boolean {
    if (ALWAYS_SPOTS.has(hotspot.id)) return true;
    const prop = SPOT_PROP[hotspot.id];
    if (prop) return this.isNearProp(prop);
    // 그림 벽: 벽(왼쪽 벽 전체)에서 가까우면
    if (hotspot.id === 'gallery-wall') return this.position.x - this.room.galleryWallX <= SPOT_NEAR + 0.4;
    const [hx, hz] = SPOT_HALF[hotspot.id] ?? [0.3, 0.3];
    return this.isNearRect(hotspot.position.x, hotspot.position.z, hx, hz);
  }

  /** 가까이 갔을 때만 스르륵 보이게 한다 (멀어지면 스르륵 사라지고 누를 수 없다) */
  private setSpotNear(el: HTMLElement, near: boolean): void {
    if (el.classList.contains('atelier3d__spot--far') === !near) return;
    el.classList.toggle('atelier3d__spot--far', !near);
  }

  /** 활동 표시 버튼을 3D 위치에 맞춰 화면에 놓는다. */
  private placeSpots(): void {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    this.placeTurnButton(width, height);
    this.placeSeatSpots(width, height);
    this.placeCharMenu(width, height);
    const pulse = 1 + 0.1 * Math.sin(this.time * 4);
    for (const { hotspot, el } of this.spots) {
      const p = hotspot.position.clone().project(this.camera);
      // 지금 앉아 있는 자리의 표시는 숨긴다.
      const hidden =
        p.z > 1 ||
        // 지금 있는 방의 표시만 보인다
        EXHIBIT_SPOTS.has(hotspot.id) !== this.inExhibit ||
        (this.activity !== null && hotspot.id === ACTIVITY_SPOT[this.activity]) ||
        (hotspot.id === 'gallery-wall' && this.wallSelection !== null) ||
        (this.selectedProp !== null && SPOT_PROP[hotspot.id] === this.selectedProp) ||
        // 앉을 자리(의자·방석)에 물건을 올려 두었으면 그 자리에 앉는 표시를 숨긴다
        (SEAT_OF_SPOT[hotspot.id] !== undefined && this.hasChildren(SEAT_OF_SPOT[hotspot.id]!));
      if (hidden) {
        if (this.spotStyle.get(el) !== 'none') {
          el.style.display = 'none';
          this.spotStyle.set(el, 'none');
        }
        continue;
      }
      this.setSpotNear(el, this.isNearSpot(hotspot));
      // 앉아 있으면 이젤이, 서 있으면 의자가 눈에 띄게 움직인다.
      const emphasized = this.activity === 'paint' ? hotspot.id === 'easel' : this.activity === null && hotspot.id === 'stool';
      const x = (p.x * 0.5 + 0.5) * width;
      const y = (-p.y * 0.5 + 0.5) * height;
      const transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%) scale(${emphasized ? pulse.toFixed(3) : 1})`;
      if (this.spotStyle.get(el) !== transform) {
        if (this.spotStyle.get(el) === 'none' || !this.spotStyle.has(el)) el.style.display = '';
        el.style.transform = transform;
        this.spotStyle.set(el, transform);
      }
    }
  }
}
