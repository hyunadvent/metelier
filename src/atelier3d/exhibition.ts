import * as THREE from 'three';
import type { WallPictureView } from './room';
import { noOutline, pictureCorners } from './room';
import { resizeRange } from './decor';
import { animatePicture, type AliveClock } from './alivePicture';
import { roundedBox } from './shapes';
import { radialTexture, woodFloorTexture } from './textures';
import type { Box3D, Ground, WalkArea } from './movement';
import {
  clampOnExhibitWall,
  EXHIBIT,
  EXHIBIT_BORDER,
  EXHIBIT_WALL_LENGTH,
  EXHIBIT_FRAME,
  EXHIBIT_MAT,
  exhibitPictureSize,
  exhibitWallPoint,
  exhibitWallPointOfRay,
  exhibitWallRange,
} from './exhibitWall';

/**
 * 전시관: 화실과 같은 너비의 정사각형 방. 짙은 나무 바닥, 하얀 벽, 어두운 천장에 레일 조명.
 * 문 벽 가운데에 화실로 돌아가는 투명 문이 있다. 벽마다 위에서 그림을 비추는 조명이 있다.
 * 화실과 같은 장면에 두고, 화실과 전시관 가운데 한 방만 보이게 한다 (빛도 그 방의 것만 켜진다).
 */
export interface ExhibitionRoom extends WalkArea {
  group: THREE.Group;
  cameraBox: Box3D;
  /** 문으로 들어와 서는 자리 */
  entry: Ground;
  /** 화실로 돌아가는 문 표시를 띄울 자리 */
  doorSpot: THREE.Vector3;
  /** 투명 문 (누르면 화실로 돌아간다) */
  door: THREE.Object3D;
  setWallPictures(items: WallPictureView[]): void;
  moveWallPicture(id: string, z: number, y: number): { z: number; y: number } | null;
  wallPictureRect(id: string): { z: number; y: number; w: number; h: number } | null;
  wallPictureAt(raycaster: THREE.Raycaster): string | null;
  highlightWallPicture(id: string | null): void;
  previewWallPictureScale(id: string, ratio: number): void;
  wallPictureCorners(id: string): THREE.Vector3[] | null;
  wallPictureResizeRange(id: string): { min: number; max: number } | null;
  /** 광선이 닿는 벽 위의 자리 */
  wallPointOf(ray: THREE.Ray): { z: number; y: number } | null;
  /** 그림 위쪽 가운데의 조금 앞 (지우기 표시를 띄울 자리) */
  wallPictureAnchor(id: string): THREE.Vector3 | null;
  /** 살아 있는 그림을 움직인다 (전시관이 보일 때 프레임마다) */
  update(dt: number): void;
  dispose(): void;
}

const WALL = 0xffffff;
const CEILING = 0x2b2927;
const TRACK = 0x1b1a19;
const BLACK_FRAME = 0x1d1d1f;
const WHITE_FRAME = 0xfbfaf7;
const MAT = 0xfdfcf8;

export function buildExhibition(): ExhibitionRoom {
  const group = new THREE.Group();
  group.name = 'exhibition';
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const materials = new Map<string, THREE.Material>();
  const mat = (color: number, options: THREE.MeshStandardMaterialParameters = {}): THREE.Material => {
    const { map, ...rest } = options;
    const key = `${color}:${map?.uuid ?? ''}:${JSON.stringify(rest)}`;
    let m = materials.get(key);
    if (!m) {
      m = keep(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...options }));
      materials.set(key, m);
    }
    return m;
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const { halfW, z0, z1, height, doorHalfW, doorHeight } = EXHIBIT;
  /** 벽마다 시작하는 자리와, 벽 위 조명의 자리 (넓힌 전시관은 조명이 4개) */
  const L = EXHIBIT_WALL_LENGTH;
  const wallStarts = [0, L, L * 2, L * 3];
  // 처음 크기는 벽마다 셋, 넓히면 벽마다 다섯 (고르게)
  const spotOffsets = halfW > 4 ? [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => L * t) : [1.45, 4, 6.55];
  const depth = z1 - z0;
  const midZ = (z0 + z1) / 2;

  // ── 바닥, 벽, 천장 ─────────────────────────────
  // 고동색 나무 바닥: 화실 바닥 무늬를 짙은 적갈색으로 물들이고, 니스 칠한 듯한 윤기층(클리어코트)을 입혀
  // 조명이 바닥에 반짝 비친다
  const floorTex = keep(woodFloorTexture(halfW, depth / 4.5));
  const floorMat = keep(
    new THREE.MeshPhysicalMaterial({ color: 0x4e2e22, map: floorTex, roughness: 0.42, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12, reflectivity: 0.6 }),
  );
  box(halfW * 2, 0.2, depth, floorMat, 0, -0.1, midZ);
  // 하얀 벽: 어둑한 방에서도 희게 보이도록 스스로 조금 밝힌다
  const wallMat = mat(WALL, { roughness: 0.95, emissive: 0x383836 });
  box(halfW * 2 + 0.4, height, 0.2, wallMat, 0, height / 2, z1 + 0.1);
  box(0.2, height, depth + 0.4, wallMat, -halfW - 0.1, height / 2, midZ);
  box(0.2, height, depth + 0.4, wallMat, halfW + 0.1, height / 2, midZ);
  // 문 벽: 가운데 문 자리를 비우고 세 조각으로 막는다
  const sideW = halfW - doorHalfW;
  box(sideW, height, 0.2, wallMat, -(doorHalfW + sideW / 2), height / 2, z0 - 0.1);
  box(sideW, height, 0.2, wallMat, doorHalfW + sideW / 2, height / 2, z0 - 0.1);
  box(doorHalfW * 2, height - doorHeight, 0.2, wallMat, 0, (height + doorHeight) / 2, z0 - 0.1);
  // 천장: 어둡게, 네모난 판 사이에 가는 홈
  box(halfW * 2 + 0.4, 0.2, depth + 0.4, mat(CEILING, { roughness: 1 }), 0, height + 0.1, midZ);
  const grooveMat = mat(0x1f1e1d, { roughness: 1 });
  for (let k = 1; k < 4; k++) {
    box(halfW * 2, 0.012, 0.05, grooveMat, 0, height - 0.006, z0 + (depth * k) / 4);
    box(0.05, 0.012, depth, grooveMat, -halfW + (halfW * 2 * k) / 4, height - 0.006, midZ);
  }
  // 걸레받이: 짙은 회색
  const skirt = mat(0x3a3836, { roughness: 0.7 });
  box(halfW * 2, 0.1, 0.03, skirt, 0, 0.05, z1 - 0.015);
  box(0.03, 0.1, depth, skirt, -halfW + 0.015, 0.05, midZ);
  box(0.03, 0.1, depth, skirt, halfW - 0.015, 0.05, midZ);
  box(sideW, 0.1, 0.03, skirt, -(doorHalfW + sideW / 2), 0.05, z0 + 0.015);
  box(sideW, 0.1, 0.03, skirt, doorHalfW + sideW / 2, 0.05, z0 + 0.015);

  // ── 투명 문: 화실 쪽과 같은 한쪽 문 (검은 금속 틀에 유리 한 장) ──
  const door = new THREE.Group();
  door.position.set(0, 0, z0 - 0.1);
  group.add(door);
  const metal = mat(0x222222, { roughness: 0.4, metalness: 0.6 });
  box(0.06, doorHeight, 0.22, metal, -doorHalfW + 0.03, doorHeight / 2, 0, door);
  box(0.06, doorHeight, 0.22, metal, doorHalfW - 0.03, doorHeight / 2, 0, door);
  box(doorHalfW * 2, 0.06, 0.22, metal, 0, doorHeight - 0.03, 0, door);
  const glass = noOutline(
    keep(new THREE.MeshStandardMaterial({ color: 0xd9eef2, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false })),
  );
  const pane = box(doorHalfW * 2 - 0.1, doorHeight - 0.08, 0.02, glass, 0, (doorHeight - 0.06) / 2, 0, door);
  pane.renderOrder = 2;
  // 손잡이: 세로 막대 하나 (화실 쪽 문과 같은 쪽 끝)
  box(0.025, 0.46, 0.03, metal, -doorHalfW + 0.16, 1.02, 0.08, door);
  // 문 너머: 화실 쪽의 따뜻한 빛이 비친다
  const beyond = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(doorHalfW * 2 + 0.4, doorHeight + 0.3)),
    noOutline(keep(new THREE.MeshBasicMaterial({ color: 0xf3dcc0, toneMapped: false }))),
  );
  beyond.position.set(0, doorHeight / 2, z0 - 0.6);
  group.add(beyond);
  box(doorHalfW * 2 + 0.4, 0.02, 0.6, mat(0xd9a56c), 0, 0.001, z0 - 0.4);

  // ── 조명: 어둑한 방에, 벽마다 위에서 그림을 비추는 레일 조명 ──
  group.add(new THREE.HemisphereLight(0xfff8f0, 0x4a3a2e, 0.6));
  group.add(new THREE.AmbientLight(0xfff6ec, 0.32));
  const trackMat = mat(TRACK, { roughness: 0.5, metalness: 0.4 });
  const lampMat = mat(0x141414, { roughness: 0.4, metalness: 0.5 });
  const glowTex = keep(radialTexture('rgba(255, 246, 225, 0.95)', 'rgba(255, 246, 225, 0)'));
  const glowMat = noOutline(keep(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, toneMapped: false })));
  /** 벽 하나의 레일과 조명 세 개. s0: 그 벽이 시작하는 자리 */
  const lightWall = (s0: number) => {
    const a = exhibitWallPoint(s0 + 0.01);
    const b = exhibitWallPoint(s0 + L - 0.01);
    const inset = 0.95;
    // 레일: 벽에서 조금 떨어진 천장에
    const rx0 = a.x + a.nx * inset;
    const rz0 = a.z + a.nz * inset;
    const rx1 = b.x + b.nx * inset;
    const rz1 = b.z + b.nz * inset;
    const len = Math.hypot(rx1 - rx0, rz1 - rz0) - 1.2;
    const rail = box(a.nx !== 0 ? 0.05 : len, 0.04, a.nx !== 0 ? len : 0.05, trackMat, (rx0 + rx1) / 2, height - 0.04, (rz0 + rz1) / 2);
    rail.castShadow = false;
    // 벽마다 셋(넓히면 다섯): 양 끝 가까이와 가운데 (문 벽의 가운데 조명은 문 위를 비춘다)
    const spots = spotOffsets;
    for (const u of spots) {
      const w = exhibitWallPoint(s0 + u);
      const lx = w.x + w.nx * inset;
      const lz = w.z + w.nz * inset;
      // 조명 몸통: 레일에 매달린 짧은 원통이 벽 쪽으로 기운다
      const lamp = new THREE.Group();
      lamp.position.set(lx, height - 0.08, lz);
      lamp.lookAt(w.x, 1.5, w.z);
      group.add(lamp);
      const body = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.055, 0.07, 0.2, 16)), lampMat);
      body.rotation.x = Math.PI / 2;
      body.position.z = 0.1;
      lamp.add(body);
      const sprite = new THREE.Sprite(glowMat);
      sprite.scale.setScalar(0.22);
      sprite.position.set(0, 0, 0.21);
      lamp.add(sprite);
      const light = new THREE.SpotLight(0xfff1dc, 13, 6, 0.46, 0.65, 1.6);
      light.position.set(lx, height - 0.12, lz);
      light.target.position.set(w.x, 1.45, w.z);
      group.add(light, light.target);
    }
  };
  for (const s0 of wallStarts) lightWall(s0);
  // 윤나는 바닥에 비친 벽의 밝은 빛: 조명이 비추는 벽 밑 바닥에 흐린 빛을 깐다 (진짜 반사보다 훨씬 가볍다)
  const sheenMat = noOutline(
    keep(
      new THREE.MeshBasicMaterial({
        map: keep(radialTexture('rgba(255, 228, 190, 0.3)', 'rgba(255, 228, 190, 0)')),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    ),
  );
  const sheenGeometry = keep(new THREE.PlaneGeometry(1, 1));
  for (const s0 of wallStarts) {
    for (const u of spotOffsets) {
      const w = exhibitWallPoint(s0 + u);
      const sheen = new THREE.Mesh(sheenGeometry, sheenMat);
      sheen.rotation.set(-Math.PI / 2, 0, w.turn);
      sheen.scale.set(2.6, 1.9, 1);
      sheen.position.set(w.x + w.nx * 0.75, 0.004, w.z + w.nz * 0.75);
      sheen.renderOrder = 1;
      group.add(sheen);
    }
  }

  // ── 벽 그림 ────────────────────────────────────
  /** 아크릴 판: 살짝 푸른 기가 도는 투명하고 반들거리는 판 */
  const acrylic = noOutline(
    keep(new THREE.MeshStandardMaterial({ color: 0xe6f4f8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.3, depthWrite: false })),
  );
  const screwMat = mat(0xd8dde2, { roughness: 0.25, metalness: 0.85 });
  /** 액자 뒤 벽에 지는 흐린 그림자: 가장자리가 번진 네모 (아래로 조금 내려 그린다) */
  const dropShadowTex = keep(
    new THREE.CanvasTexture(
      (() => {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const g2 = c.getContext('2d')!;
        g2.filter = 'blur(5px)';
        g2.fillStyle = 'rgba(18, 12, 8, 0.95)';
        g2.fillRect(18, 18, 92, 92);
        return c;
      })(),
    ),
  );
  const dropShadowMat = noOutline(keep(new THREE.MeshBasicMaterial({ map: dropShadowTex, transparent: true, depthWrite: false })));
  const wallGroup = new THREE.Group();
  group.add(wallGroup);
  const items = new Map<string, { group: THREE.Group; w: number; h: number; border: number; trash: { dispose(): void }[] }>();
  let highlighted: string | null = null;
  const placeItem = (g: THREE.Group, s: number, y: number, out: number) => {
    const p = exhibitWallPoint(s);
    g.position.set(p.x + p.nx * out, y, p.z + p.nz * out);
    g.rotation.y = p.turn;
  };
  const clear = () => {
    for (const item of items.values()) {
      wallGroup.remove(item.group);
      item.trash.forEach((t) => t.dispose());
    }
    items.clear();
  };
  /** 살아 있는 그림들이 함께 쓰는 시각 */
  const aliveClock: AliveClock = { value: 0 };
  const buildPicture = ({ picture, image, alive }: WallPictureView, index: number) => {
    const { w, h } = exhibitPictureSize(image.aspect, picture.size, picture.scale);
    const g = new THREE.Group();
    g.userData.wallId = picture.id;
    g.userData.s = picture.z;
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
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: image.texture, roughness: 1 });
    trash.push(canvasMat);
    // 생명이 깃든 그림은 그림 속이 움직인다 (같은 그림을 여럿 걸어도 박자가 어긋나게)
    if (alive) trash.push(...animatePicture(canvasMat, alive, aliveClock, index, image.texture.image as CanvasImageSource));
    if (picture.frame === 'gallery-acrylic') {
      // 아크릴 액자: 흰 여백 없이 그림만, 그 앞을 덮는 투명한 판을 네 귀퉁이의 은색 나사로 벽에서 띄워 고정한다
      const sheetW = w + 0.06;
      const sheetH = h + 0.06;
      part(roundedBox(w, h, 0.012, 0.002), mat(0xf4f2ee, { roughness: 0.9 }), 0.03);
      part(new THREE.PlaneGeometry(w, h), canvasMat, 0.0365, false);
      const sheet = part(roundedBox(sheetW, sheetH, 0.016, 0.006), acrylic, 0.048, false);
      sheet.renderOrder = 2;
      const cx = sheetW / 2 - 0.022;
      const cy = sheetH / 2 - 0.022;
      for (const [sx, sy] of [[-cx, -cy], [cx, -cy], [-cx, cy], [cx, cy]]) {
        const screw = part(new THREE.CylinderGeometry(0.013, 0.013, 0.014, 16), screwMat, 0.062);
        screw.rotation.x = Math.PI / 2;
        screw.position.set(sx, sy, 0.062);
      }
    } else {
      const black = picture.frame === 'gallery-black';
      const outerW = w + (EXHIBIT_MAT + EXHIBIT_FRAME) * 2;
      const outerH = h + (EXHIBIT_MAT + EXHIBIT_FRAME) * 2;
      // 얇은 테두리, 넓은 흰 여백(매트), 그림
      part(roundedBox(outerW, outerH, 0.045, 0.003), mat(black ? BLACK_FRAME : WHITE_FRAME, { roughness: 0.5 }), 0.0225);
      part(roundedBox(w + EXHIBIT_MAT * 2, h + EXHIBIT_MAT * 2, 0.047, 0.002), mat(MAT, { roughness: 0.9 }), 0.024);
      part(new THREE.PlaneGeometry(w, h), canvasMat, 0.0485, false);
    }
    // 액자 아래쪽으로 살짝 번지는 그림자 (위에서 비추는 조명 때문에 아래로 진다)
    const bw = picture.frame === 'gallery-acrylic' ? w + 0.06 : w + (EXHIBIT_MAT + EXHIBIT_FRAME) * 2;
    const bh = picture.frame === 'gallery-acrylic' ? h + 0.06 : h + (EXHIBIT_MAT + EXHIBIT_FRAME) * 2;
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(bw * 1.22, bh * 1.22), dropShadowMat);
    trash.push(shade.geometry);
    shade.position.set(0, -0.12 - bh * 0.07, 0.004);
    shade.renderOrder = 1;
    g.add(shade);
    const p = clampOnExhibitWall(picture.z, picture.y, w, h);
    g.userData.s = p.z;
    placeItem(g, p.z, p.y, 0);
    wallGroup.add(g);
    items.set(picture.id, { group: g, w, h, border: picture.frame === 'gallery-acrylic' ? 0.06 : EXHIBIT_BORDER, trash });
  };

  const insetBox: Box3D = { minX: -halfW + 0.3, maxX: halfW - 0.3, minY: 0.35, maxY: height - 0.3, minZ: z0 + 0.3, maxZ: z1 - 0.3 };
  return {
    group,
    bounds: { minX: -halfW + 0.45, maxX: halfW - 0.45, minZ: z0 + 0.45, maxZ: z1 - 0.45 },
    obstacles: [],
    cameraBox: insetBox,
    entry: { x: 0, z: z0 + 0.65 },
    doorSpot: new THREE.Vector3(0, doorHeight + 0.35, z0 + 0.15),
    door,
    setWallPictures(views) {
      clear();
      views.forEach(buildPicture);
      if (highlighted && !items.has(highlighted)) highlighted = null;
      if (highlighted) this.highlightWallPicture(highlighted);
    },
    moveWallPicture(id, s, y) {
      const item = items.get(id);
      if (!item) return null;
      const p = clampOnExhibitWall(s, y, item.w, item.h);
      item.group.userData.s = p.z;
      placeItem(item.group, p.z, p.y, id === highlighted ? 0.04 : 0);
      return p;
    },
    wallPictureRect(id) {
      const item = items.get(id);
      return item ? { z: item.group.userData.s as number, y: item.group.position.y, w: item.w, h: item.h } : null;
    },
    wallPictureAt(raycaster) {
      const hit = raycaster.intersectObject(wallGroup, true)[0];
      let object: THREE.Object3D | null = hit?.object ?? null;
      while (object && object.userData.wallId === undefined) object = object.parent;
      return object ? (object.userData.wallId as string) : null;
    },
    previewWallPictureScale(id, ratio) {
      items.get(id)?.group.scale.set(ratio, ratio, 1);
    },
    wallPictureCorners(id) {
      const item = items.get(id);
      return item ? pictureCorners(item) : null;
    },
    wallPictureResizeRange(id) {
      const item = items.get(id);
      if (!item) return null;
      const s = item.group.userData.s as number;
      // 전시관 액자는 넉넉한 테두리(EXHIBIT_BORDER)로 자리를 맞춘다
      return resizeRange({ z: s, y: item.group.position.y }, item.w, item.h, EXHIBIT_BORDER, exhibitWallRange(s));
    },
    highlightWallPicture(id) {
      if (id !== null && !items.has(id)) return;
      for (const [key, item] of items) placeItem(item.group, item.group.userData.s as number, item.group.position.y, key === id ? 0.04 : 0);
      highlighted = id;
    },
    wallPointOf(ray) {
      return exhibitWallPointOfRay(ray.origin, ray.direction);
    },
    update(dt) {
      aliveClock.value += dt;
    },
    wallPictureAnchor(id) {
      const item = items.get(id);
      if (!item) return null;
      const s = item.group.userData.s as number;
      const p = exhibitWallPoint(s);
      return new THREE.Vector3(p.x + p.nx * 0.12, item.group.position.y + item.h / 2 + EXHIBIT_MAT + 0.25, p.z + p.nz * 0.12);
    },
    dispose() {
      clear();
      disposables.forEach((d) => d.dispose());
    },
  };
}
