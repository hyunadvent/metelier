import * as THREE from 'three';
import { lathe, smoothProfile } from './shapes';
import type { Outfit } from './outfits';

/** 자세: 서 있기, 걷기, 앉기, 앉아서 차 마시기, 앉아서 책 읽기 */
/** rest: 의자·소파에 앉아 쉬기, lounge: 빈백에 살짝 누워 기대기, lie: 소파에 옆으로 눕기 */
/** 귀요미 포즈에서 고개를 기울이는 각도 (라디안, 약 8도) */
const CUTE_TILT = 0.14;
/** 엎드려 뻗쳐: 몸을 앞으로 눕히는 각도 (라디안, 직각보다 조금 덜 눕혀 머리 쪽이 높다)와 몸을 띄우는 높이 (m) */
const PLANK_TILT = 1.4;
const PLANK_LIFT = 0.3;

/** 스크린샷용 포즈: plank 엎드려 뻗쳐, crane 비둘기 쫓는 학, cute 귀요미 */
export type Pose3D = 'idle' | 'walk' | 'sit' | 'tea' | 'read' | 'rest' | 'lounge' | 'lie' | 'plank' | 'crane' | 'cute';

/** 스크린샷용 포즈 (머리 위의 포즈 아이콘에서 고른다) */
export const PHOTO_POSES: { id: 'plank' | 'crane' | 'cute'; label: string; icon: string }[] = [
  { id: 'plank', label: '엎드려 뻗쳐', icon: '💪' },
  { id: 'crane', label: '비둘기 쫓는 학', icon: '🦩' },
  { id: 'cute', label: '귀요미', icon: '🥰' },
];

/** 원피스 단면 (높이, 반지름): 몸 의상의 무늬를 몸 겉에 붙일 때 쓴다 */
const DRESS_PROFILE: [number, number][] = [[0, 0.36], [0.2, 0.37], [0.31, 0.45], [0.3, 0.62], [0.22, 0.86], [0.15, 0.98], [0, 1.0]];
/** 높이 y 에서 원피스의 반지름 */
function dressRadius(y: number): number {
  for (let k = 1; k < DRESS_PROFILE.length; k++) {
    const [r0, y0] = DRESS_PROFILE[k - 1];
    const [r1, y1] = DRESS_PROFILE[k];
    if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1);
  }
  return 0.2;
}

/** 팔을 벌린 각도 (어깨의 z 축 회전) */
const ARM_SPREAD = 0.32;
/** 빈백에 기대어 누울 때 몸을 뒤로 젖히는 각도 */
const LOUNGE_LEAN = 0.85;

/** 얼굴 공의 반지름과, 그 위에 쓰는 우비 모자의 반지름 (모델 단위) */
const HEAD_RADIUS = 0.33;
const HOOD_RADIUS = 0.375;
/** 우비 모자의 얼굴 구멍: 앞(+z)에서 이 각도(라디안)까지 열려 눈, 볼, 입이 보인다 */
const HOOD_OPENING = 0.98;

/** 엉덩이 높이 (모델 단위). 앉을 때 이 높이가 의자 위에 온다. */
const HIP = 0.4;
const SCALE = 0.72;
/**
 * 옆으로 누울 때 (m): 발에서 몸 가운데까지 (머리는 -x 쪽), 누운 면에서 몸 가운데까지의 높이.
 * 눕는 자리(seat)는 몸 가운데이고, 그 높이는 누울 면이다.
 */
const LIE_FEET = 0.56;
const LIE_LIFT = 0.2;

/**
 * 임시 3D 캐릭터 (토끼). 곡면과 도형을 조합해 코드로 만들었으며, 뼈대가 없어 팔다리를 축으로 흔드는 동작만 한다.
 * 실제 모델(GLB)이 준비되면 이 클래스만 바꾸면 된다.
 * group 의 원점은 발 가운데이고 +z 를 바라본다.
 */
export class Character3D {
  readonly group = new THREE.Group();
  /** 몸 전체 (기대어 누울 때 엉덩이를 축으로 뒤로 젖힌다) */
  private readonly model = new THREE.Group();
  private readonly upper = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private readonly ears: THREE.Group[] = [];
  private readonly lids: THREE.Mesh[] = [];
  /** 차를 마실 때 오른손에 드는 찻잔 */
  private readonly cup = new THREE.Group();
  /** 책을 읽을 때 두 손으로 드는 책 */
  private readonly book = new THREE.Group();
  private readonly disposables: { dispose(): void }[] = [];
  private pose: Pose3D = 'idle';
  /** 의상에 따라 색이 바뀌는 원피스와, 기본 원피스에만 있는 앞치마 */
  private dressMat!: THREE.MeshStandardMaterial;
  private readonly apronParts: THREE.Object3D[] = [];
  /** 목의 분홍 리본 (우비와 세일러복을 입으면 숨긴다: 우비 깃, 세일러 스카프가 대신한다) */
  private readonly neckBow: THREE.Object3D[] = [];
  /** 원피스 몸통과 치맛단 (바지 의상을 입으면 숨긴다) */
  private readonly dressParts: THREE.Object3D[] = [];
  private readonly feet: THREE.Mesh[] = [];
  /** 지금 입힌 의상 부품들 (의상을 바꾸면 떼어 낸다) */
  private outfitParts: THREE.Object3D[] = [];
  private readonly outfitTrash: { dispose(): void }[] = [];
  private wasAirborne = false;
  private time = 0;
  /**
   * 참이면 숨 쉬듯 몸을 들썩이지 않는다 (걸을 때는 빼고).
   * 1인칭은 머리 자리에서 보므로, 몸이 들썩이면 그림을 감상하는 동안 화면이 흔들린다.
   */
  private still = false;

  constructor() {
    const mat = (color: number, roughness = 0.8) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness });
      this.disposables.push(m);
      return m;
    };
    const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D) => {
      this.disposables.push(geometry);
      const m = new THREE.Mesh(geometry, material);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const fur = mat(0xfff6ea);
    const dress = mat(0xf7b6c8);
    this.dressMat = dress;
    const apron = mat(0xfffaf2);
    const dark = mat(0x5b4636, 0.4);
    const pink = mat(0xf48fb1);
    const white = mat(0xffffff, 0.3);

    const model = this.model;
    model.scale.setScalar(SCALE);
    this.group.add(model);

    // 다리와 발: 엉덩이를 축으로 앞뒤로 흔든다
    for (const x of [-0.12, 0.12]) {
      const hip = new THREE.Group();
      hip.position.set(x, HIP, 0);
      mesh(new THREE.CapsuleGeometry(0.085, 0.18, 6, 12), fur, hip).position.y = -0.19;
      const foot = mesh(new THREE.SphereGeometry(0.1, 14, 10), fur, hip);
      foot.position.set(0, -0.35, 0.045);
      foot.scale.set(1, 0.6, 1.35);
      this.feet.push(foot);
      model.add(hip);
      this.legs.push(hip);
    }

    model.add(this.upper);
    // 몸통: 아래가 넓은 원피스
    const body = mesh(lathe(smoothProfile(DRESS_PROFILE)), dress, this.upper);
    this.dressParts.push(body);
    body.receiveShadow = true;
    // 치맛단과 앞치마, 주머니
    const hem = mesh(new THREE.TorusGeometry(0.295, 0.028, 8, 28), apron, this.upper);
    this.dressParts.push(hem);
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.44;
    const bib = mesh(new THREE.SphereGeometry(0.2, 18, 12), apron, this.upper);
    bib.position.set(0, 0.66, 0.13);
    bib.scale.set(0.95, 1.05, 0.62);
    const pocket = mesh(new THREE.SphereGeometry(0.07, 12, 8), pink, this.upper);
    pocket.position.set(0, 0.6, 0.255);
    pocket.scale.set(1.2, 0.85, 0.3);
    this.apronParts.push(bib, pocket);
    mesh(new THREE.SphereGeometry(0.11, 14, 10), fur, this.upper).position.set(0, 0.52, -0.29); // 꼬리
    // 목의 리본
    for (const side of [-1, 1]) {
      const bow = mesh(new THREE.SphereGeometry(0.07, 12, 8), pink, this.upper);
      bow.position.set(side * 0.075, 0.97, 0.19);
      bow.scale.set(1.15, 0.8, 0.45);
      this.neckBow.push(bow);
    }
    const knot = mesh(new THREE.SphereGeometry(0.035, 10, 8), mat(0xe5709a), this.upper);
    knot.position.set(0, 0.97, 0.21);
    this.neckBow.push(knot);

    // 팔과 손: 어깨를 축으로 흔든다
    for (const x of [-0.27, 0.27]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(x, 0.88, 0);
      mesh(new THREE.CapsuleGeometry(0.062, 0.2, 6, 12), fur, shoulder).position.y = -0.15;
      mesh(new THREE.SphereGeometry(0.075, 12, 10), fur, shoulder).position.y = -0.31;
      mesh(new THREE.SphereGeometry(0.085, 12, 8), dress, shoulder).scale.set(1, 0.8, 1); // 소매
      shoulder.rotation.z = x > 0 ? ARM_SPREAD : -ARM_SPREAD;
      this.upper.add(shoulder);
      this.arms.push(shoulder);
    }

    // 찻잔: 오른손 끝에 달려 팔과 함께 움직인다. 팔을 앞으로 들었을 때 바로 서도록 미리 기울여 둔다.
    this.cup.position.set(0, -0.37, 0.05);
    this.cup.rotation.x = 1.1;
    mesh(lathe([[0, 0], [0.045, 0], [0.066, 0.05], [0.072, 0.1], [0.064, 0.1], [0.058, 0.05], [0, 0.025]]), white, this.cup);
    const teaSurface = mesh(new THREE.CircleGeometry(0.06, 16), mat(0xc98f5a, 0.3), this.cup);
    teaSurface.rotation.x = -Math.PI / 2;
    teaSurface.position.y = 0.085;
    teaSurface.castShadow = false;
    const cupHandle = mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12, Math.PI), white, this.cup);
    cupHandle.position.set(0.068, 0.055, 0);
    cupHandle.rotation.z = -Math.PI / 2;
    this.cup.visible = false;
    this.arms[1].add(this.cup);

    // 책: 펼친 채 가슴 앞에 든다
    this.book.position.set(0, 0.66, 0.36);
    this.book.rotation.x = -0.95;
    for (const side of [-1, 1]) {
      const cover = mesh(new THREE.BoxGeometry(0.19, 0.012, 0.27), mat(0x6fb7e9), this.book);
      cover.position.set(side * 0.092, 0, 0);
      cover.rotation.z = side * 0.22;
      const page = mesh(new THREE.BoxGeometry(0.175, 0.014, 0.25), white, this.book);
      page.position.set(side * 0.09, 0.012, 0);
      page.rotation.z = side * 0.22;
      // 글줄
      for (let k = 0; k < 5; k++) {
        const line = mesh(new THREE.BoxGeometry(0.12, 0.002, 0.008), dark, this.book);
        line.position.set(side * 0.09, 0.021, -0.08 + k * 0.04);
        line.rotation.z = side * 0.22;
        line.castShadow = false;
      }
    }
    this.book.visible = false;
    this.upper.add(this.book);

    // 머리
    this.head.position.y = 1.24;
    this.upper.add(this.head);
    // 얼굴은 동그란 공 하나로 단순하게 둔다.
    mesh(new THREE.SphereGeometry(HEAD_RADIUS, 32, 24), fur, this.head);
    const nose = mesh(new THREE.SphereGeometry(0.03, 10, 8), pink, this.head);
    nose.position.set(0, -0.045, 0.325);
    nose.scale.set(1.2, 0.8, 0.6);
    // 웃는 입
    for (const side of [-1, 1]) {
      const smile = mesh(new THREE.TorusGeometry(0.028, 0.005, 6, 12, Math.PI), dark, this.head);
      smile.position.set(side * 0.028, -0.085, 0.317);
      smile.rotation.z = Math.PI;
    }
    for (const x of [-0.125, 0.125]) {
      // 눈과 눈 속의 반짝임, 깜빡일 때 덮는 눈꺼풀
      const eye = mesh(new THREE.SphereGeometry(0.043, 14, 12), dark, this.head);
      eye.position.set(x, 0.035, 0.298);
      eye.scale.set(0.9, 1.15, 0.5);
      mesh(new THREE.SphereGeometry(0.014, 8, 6), white, this.head).position.set(x + 0.014, 0.055, 0.32);
      const lid = mesh(new THREE.SphereGeometry(0.05, 12, 10), fur, this.head);
      lid.position.set(x, 0.04, 0.299);
      lid.scale.set(1.0, 1.2, 0.66);
      lid.visible = false;
      lid.castShadow = false;
      this.lids.push(lid);
      const blush = mesh(new THREE.SphereGeometry(0.06, 12, 10), pink, this.head);
      blush.position.set(x * 1.75, -0.07, 0.232);
      blush.scale.set(1, 0.6, 0.3);
      // 귀: 뿌리를 축으로 살짝 흔들린다
      const ear = new THREE.Group();
      ear.position.set(x * 1.05, 0.27, -0.02);
      ear.rotation.z = x > 0 ? -0.14 : 0.14;
      mesh(new THREE.CapsuleGeometry(0.075, 0.34, 8, 14), fur, ear).position.y = 0.24;
      const inner = mesh(new THREE.CapsuleGeometry(0.038, 0.26, 6, 10), pink, ear);
      inner.position.set(0, 0.24, 0.05);
      this.head.add(ear);
      this.ears.push(ear);
    }
  }

  setPose(pose: Pose3D): void {
    this.pose = pose;
    const sitting = pose === 'sit' || pose === 'tea' || pose === 'read' || pose === 'rest' || pose === 'lounge' || pose === 'lie';
    // 앉으면 다리를 앞으로 뻗고 손을 무릎 쪽에 둔다.
    this.legs.forEach((leg) => (leg.rotation.x = sitting ? -Math.PI / 2 : 0));
    this.arms.forEach((arm, k) => {
      arm.rotation.x = sitting ? -0.5 : 0;
      // 책을 읽을 때는 두 팔을 몸 앞으로 모은다
      arm.rotation.z = (k === 1 ? 1 : -1) * (pose === 'read' ? -0.12 : ARM_SPREAD);
    });
    // 빈백에 기댈 때: 엉덩이를 축으로 몸을 뒤로 젖히고, 다리는 조금 들고, 두 손은 머리 뒤로
    const lean = pose === 'lounge' ? LOUNGE_LEAN : 0;
    const hip = HIP * SCALE;
    this.model.rotation.set(-lean, 0, 0);
    this.model.position.set(0, hip - hip * Math.cos(lean), hip * Math.sin(lean));
    if (pose === 'lounge') {
      this.legs.forEach((leg) => (leg.rotation.x = -Math.PI / 2 + lean * 0.55));
      this.arms.forEach((arm, k) => {
        arm.rotation.x = -2.75;
        arm.rotation.z = (k === 1 ? 1 : -1) * 0.55;
      });
    }
    this.cup.visible = pose === 'tea';
    this.book.visible = pose === 'read';
    this.upper.position.set(0, 0, 0);
    this.upper.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.legs.forEach((leg) => (leg.rotation.z = 0));
    [...this.legs, ...this.arms].forEach((limb) => limb.scale.set(1, 1, 1));
    if (pose === 'plank') {
      // 엎드려 뻗쳐: 몸을 앞으로 눕혀 배가 바닥을 보게 띄우고, 두 팔을 쭉 뻗어 바닥을 짚고, 다리는 뒤로 뻗어 발끝으로 버틴다.
      // 고개는 들어 앞을 본다 (팔다리가 짧아 조금 늘인다)
      this.model.rotation.set(PLANK_TILT, 0, 0);
      this.model.position.set(0, PLANK_LIFT, 0);
      this.arms.forEach((arm, k) => {
        arm.rotation.x = -PLANK_TILT;
        arm.rotation.z = (k === 1 ? 1 : -1) * 0.12;
        arm.scale.set(1, 1.35, 1);
      });
      this.legs.forEach((leg) => {
        leg.rotation.x = 0.55 - PLANK_TILT;
        leg.scale.set(1, 1.15, 1);
      });
      this.head.rotation.x = -0.85;
    } else if (pose === 'crane') {
      // 비둘기 쫓는 학: 한 발로 서서 다른 무릎을 들고, 두 팔을 날개처럼 펼친 채 앞으로 살짝 숙인다
      this.legs[0].rotation.x = 0;
      this.legs[1].rotation.x = -1.15;
      this.bendAtHip(0.18);
      this.arms.forEach((arm, k) => {
        arm.rotation.x = 0;
        arm.rotation.z = (k === 1 ? 1 : -1) * 1.9;
      });
      this.head.rotation.x = 0.12;
    } else if (pose === 'lie') {
      // 소파에 옆으로 눕기: 몸 전체를 옆으로 눕혀 머리를 -x 쪽에 두고, 앞(+z)을 보며 오른쪽 옆구리를 바닥에 댄다.
      // 무릎을 살짝 구부리고, 아래 팔은 얼굴 앞에, 위 팔은 몸 위에 얹는다
      this.model.rotation.set(0, 0, Math.PI / 2);
      this.model.position.set(LIE_FEET, hip + LIE_LIFT, 0);
      this.legs.forEach((leg, k) => (leg.rotation.x = k === 0 ? -0.55 : -0.4));
      this.arms[0].rotation.x = -1.35;
      this.arms[0].rotation.z = -0.15;
      this.arms[1].rotation.x = -0.55;
      this.arms[1].rotation.z = 0.05;
      // 고개를 아래(쿠션) 쪽으로 살짝 기울인다
      this.head.rotation.z = -0.12;
    } else if (pose === 'cute') {
      // 귀요미: 두 손을 볼에 대고 고개를 갸웃한다
      this.arms.forEach((arm, k) => {
        arm.rotation.x = -2.35;
        arm.rotation.z = (k === 1 ? -1 : 1) * 0.42;
      });
      this.head.rotation.z = CUTE_TILT;
    }
  }

  /** 지금 자세 */
  get currentPose(): Pose3D {
    return this.pose;
  }

  /** 엉덩이 높이를 축으로 윗몸을 앞으로 숙인다 (윗몸 묶음은 발 높이가 원점이라 자리를 함께 옮긴다) */
  private bendAtHip(angle: number): void {
    this.upper.rotation.x = angle;
    this.upper.position.set(0, HIP - HIP * Math.cos(angle), -HIP * Math.sin(angle));
  }

  /**
   * 의상을 입힌다: 머리(리본·화관·베레모), 안경, 몸(원피스 색과 무늬), 팔찌(오른손), 신발.
   * 칸이 비어 있으면 그 칸은 아무것도 입지 않는다 (몸은 기본 원피스).
   */
  setOutfit(outfit: Outfit): void {
    for (const part of this.outfitParts) part.removeFromParent();
    this.outfitParts = [];
    this.outfitTrash.splice(0).forEach((d) => d.dispose());
    const mat = (color: number, options: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...options });
      this.outfitTrash.push(m);
      return m;
    };
    const part = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) => {
      this.outfitTrash.push(geometry);
      const m = new THREE.Mesh(geometry, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      this.outfitParts.push(m);
      return m;
    };
    const ball = (r: number, material: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) =>
      part(new THREE.SphereGeometry(r, 14, 10), material, parent, x, y, z);

    // ── 머리 ──
    // 우비 모자를 쓰면 머리 의상은 모자 겉에 얹는다 (머리보다 조금 크게 단다)
    const body = outfit.body ?? 'apron';
    const hooded = body === 'raincoat';
    let crown: THREE.Object3D = this.head;
    if (hooded) {
      crown = new THREE.Group();
      crown.scale.setScalar(HOOD_RADIUS / HEAD_RADIUS);
      this.head.add(crown);
      this.outfitParts.push(crown);
    }
    // 우비 모자를 쓰면 귀는 모자 속에 들어가 보이지 않는다
    this.ears.forEach((ear) => (ear.visible = !hooded));
    if (outfit.head === 'ribbon') {
      const red = mat(0xff6f91, { roughness: 0.45 });
      for (const side of [-1, 1]) {
        const loop = ball(0.085, red, crown, side * 0.1, 0.31, 0.12);
        loop.scale.set(1.25, 0.8, 0.5);
        loop.rotation.z = side * 0.35;
      }
      ball(0.04, mat(0xe24d73), crown, 0, 0.31, 0.15);
    } else if (outfit.head === 'flower-crown') {
      const leaf = mat(0x7cb86a);
      const petals = [0xffffff, 0xf9c5d8, 0xfff3a0, 0xc9b6f5];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const x = Math.sin(a) * 0.29;
        const z = Math.cos(a) * 0.29;
        ball(0.048, mat(petals[k % petals.length]), crown, x, 0.2, z);
        ball(0.02, mat(0xf6c445), crown, x * 1.07, 0.21, z * 1.07);
        if (k % 2 === 0) ball(0.03, leaf, crown, Math.sin(a + 0.3) * 0.3, 0.19, Math.cos(a + 0.3) * 0.3).scale.set(1.4, 0.5, 0.8);
      }
    } else if (outfit.head === 'beret') {
      const red = mat(0xd2453c, { roughness: 0.8 });
      const cap = ball(0.3, red, crown, 0.06, 0.25, -0.02);
      cap.scale.set(1.05, 0.32, 1.05);
      cap.rotation.z = -0.32;
      part(new THREE.CylinderGeometry(0.012, 0.018, 0.05, 8), red, crown, 0.0, 0.36, -0.02).rotation.z = -0.32;
    } else if (outfit.head === 'santa-hat') {
      // 산타 모자: 흰 털 테두리, 끝이 한쪽으로 늘어진 빨간 고깔, 끝의 흰 방울
      const red = mat(0xd8282f, { roughness: 0.75 });
      const fur = mat(0xffffff, { roughness: 1 });
      const hat = new THREE.Group();
      hat.position.set(0, 0.24, -0.02);
      hat.rotation.z = -0.15;
      crown.add(hat);
      this.outfitParts.push(hat);
      const band = part(new THREE.TorusGeometry(0.27, 0.06, 12, 32), fur, hat, 0, 0, 0);
      band.rotation.x = Math.PI / 2;
      const cone = part(new THREE.ConeGeometry(0.26, 0.34, 28), red, hat, 0, 0.17, 0);
      cone.rotation.z = 0;
      // 끝이 옆으로 접힌다
      const tip = part(new THREE.ConeGeometry(0.11, 0.22, 20), red, hat, 0.11, 0.36, 0);
      tip.rotation.z = -1.0;
      ball(0.065, fur, hat, 0.22, 0.4, 0);
    } else if (outfit.head === 'black-fedora') {
      // 블랙 중절모: 넓은 챙과 윗면이 살짝 들어간 높은 모자, 회색 띠
      const black = mat(0x1e1d21, { roughness: 0.55 });
      const hat = new THREE.Group();
      hat.position.set(0, 0.27, -0.02);
      hat.rotation.z = -0.12;
      crown.add(hat);
      this.outfitParts.push(hat);
      const brim = part(new THREE.CylinderGeometry(0.36, 0.36, 0.022, 32), black, hat, 0, 0, 0);
      brim.scale.set(1, 1, 0.92);
      part(new THREE.CylinderGeometry(0.19, 0.22, 0.2, 28), black, hat, 0, 0.11, 0);
      const dent = part(new THREE.SphereGeometry(0.19, 20, 10), black, hat, 0, 0.2, 0);
      dent.scale.set(1, 0.28, 1);
      part(new THREE.CylinderGeometry(0.222, 0.222, 0.04, 28), mat(0x8d8a93, { roughness: 0.4 }), hat, 0, 0.035, 0);
    }

    // ── 안경 ──
    if (outfit.glasses === 'round') {
      const frame = mat(0x5b4636, { roughness: 0.4 });
      for (const x of [-0.125, 0.125]) {
        const rim = part(new THREE.TorusGeometry(0.068, 0.011, 8, 24), frame, this.head, x, 0.035, 0.34);
        rim.castShadow = false;
      }
      part(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), frame, this.head, 0, 0.05, 0.345).rotation.z = Math.PI / 2;
    } else if (outfit.glasses === 'santa-glasses') {
      // 산타 돋보기 안경: 코끝에 걸친 작은 반달 금테
      const gold = mat(0xe3b649, { roughness: 0.25, metalness: 0.85 });
      for (const x of [-0.105, 0.105]) {
        const rim = part(new THREE.TorusGeometry(0.052, 0.009, 8, 20, Math.PI), gold, this.head, x, -0.005, 0.335);
        rim.rotation.z = Math.PI;
        rim.castShadow = false;
        part(new THREE.BoxGeometry(0.104, 0.009, 0.006), gold, this.head, x, -0.005, 0.335).castShadow = false;
        const glass = part(new THREE.CircleGeometry(0.052, 20, Math.PI, Math.PI), mat(0xe8f4fb, { roughness: 0.05, transparent: true, opacity: 0.45 }), this.head, x, -0.005, 0.333);
        glass.castShadow = false;
      }
      part(new THREE.CylinderGeometry(0.007, 0.007, 0.1, 6), gold, this.head, 0, 0.005, 0.338).rotation.z = Math.PI / 2;
    } else if (outfit.glasses === 'black-shades') {
      // 블랙 선글라스: 둥근 네모 검은 알과 굵은 테
      const lensMat = mat(0x111114, { roughness: 0.15, metalness: 0.5 });
      const frameMat = mat(0x000000, { roughness: 0.4 });
      for (const x of [-0.125, 0.125]) {
        const shape = new THREE.Shape();
        const w = 0.075;
        const h = 0.055;
        const r = 0.02;
        shape.moveTo(-w + r, -h);
        shape.lineTo(w - r, -h);
        shape.quadraticCurveTo(w, -h, w, -h + r);
        shape.lineTo(w, h - r);
        shape.quadraticCurveTo(w, h, w - r, h);
        shape.lineTo(-w + r, h);
        shape.quadraticCurveTo(-w, h, -w, h - r);
        shape.lineTo(-w, -h + r);
        shape.quadraticCurveTo(-w, -h, -w + r, -h);
        const lens = part(new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false }), lensMat, this.head, x, 0.035, 0.33);
        lens.castShadow = false;
      }
      part(new THREE.BoxGeometry(0.42, 0.018, 0.02), frameMat, this.head, 0, 0.088, 0.34);
      part(new THREE.CylinderGeometry(0.009, 0.009, 0.08, 6), frameMat, this.head, 0, 0.05, 0.342).rotation.z = Math.PI / 2;
    } else if (outfit.glasses === 'star' || outfit.glasses === 'heart') {
      const star = outfit.glasses === 'star';
      const shape = new THREE.Shape();
      if (star) {
        for (let k = 0; k < 10; k++) {
          const r = k % 2 === 0 ? 0.085 : 0.04;
          const a = (k / 10) * Math.PI * 2 + Math.PI / 2;
          if (k === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        shape.closePath();
      } else {
        shape.moveTo(0, -0.06);
        shape.bezierCurveTo(-0.11, 0.0, -0.06, 0.09, 0, 0.035);
        shape.bezierCurveTo(0.06, 0.09, 0.11, 0.0, 0, -0.06);
      }
      const lens = mat(star ? 0xffcf3f : 0xff6f9c, { roughness: 0.25, metalness: 0.2 });
      for (const x of [-0.125, 0.125]) {
        const g = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
        const m = part(g, lens, this.head, x, 0.035, 0.33);
        m.castShadow = false;
      }
      part(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), lens, this.head, 0, 0.05, 0.338).rotation.z = Math.PI / 2;
    }

    // ── 몸 ──
    this.apronParts.forEach((p) => (p.visible = body === 'apron'));
    this.neckBow.forEach((p) => (p.visible = body !== 'raincoat' && body !== 'sailor'));
    // 바지 의상은 원피스 몸통을 숨기고 바지·윗옷을 따로 입힌다
    this.dressParts.forEach((p) => (p.visible = body !== 'overalls'));
    const dressColor: Record<string, number> = {
      apron: 0xf7b6c8,
      raincoat: 0xffd54f,
      // 세일러복: 흰 윗옷 (치마와 깃은 남색으로 따로 입힌다)
      sailor: 0xfbfaf5,
      strawberry: 0xe8505b,
      'black-tuxedo': 0x1e1d21,
      // 멜빵 청바지: 소매는 노란 줄무늬 티셔츠 색
      overalls: 0xffe082,
      'santa-suit': 0xd8282f,
    };
    this.dressMat.color.setHex(dressColor[body] ?? 0xf7b6c8);
    // 우비는 비에 젖은 듯 반들반들하게
    this.dressMat.roughness = body === 'raincoat' ? 0.22 : 0.8;
    const onDress = (y: number, a: number, r: number, material: THREE.Material) => {
      const R = dressRadius(y) + r * 0.25;
      return ball(r, material, this.upper, Math.sin(a) * R, y, Math.cos(a) * R);
    };
    if (body === 'raincoat') {
      // 노란 우비: 반들반들한 노란 비옷에 머리에 쓴 둥근 모자(얼굴 둘레로 안감이 보인다), 뾰족한 깃, 앞섶을 여미는 띠와 남색 떡볶이 단추,
      // 덮개 달린 주머니 둘, 소맷부리와 밑단의 진한 노란 띠, 깃 아래로 늘어진 흰 모자 끈
      const coat = mat(0xffd54f, { roughness: 0.22 });
      const trim = mat(0xf2b51f, { roughness: 0.3 });
      const lining = mat(0xfff3c4, { roughness: 0.6 });
      const toggle = mat(0x2b3a5c, { roughness: 0.35 });
      const cord = mat(0xffffff, { roughness: 0.5 });
      // 앞섶: 목에서 밑단까지 원피스 겉을 따라 내려오는 진한 띠
      for (let y = 0.47; y <= 0.93; y += 0.04) {
        const strip = part(new THREE.BoxGeometry(0.05, 0.05, 0.016), trim, this.upper, 0.02, y, dressRadius(y) + 0.004);
        // 위로 갈수록 몸이 좁아지며 앞으로 기운다
        strip.rotation.x = -Math.atan2(dressRadius(y + 0.02) - dressRadius(y - 0.02), 0.04);
      }
      // 떡볶이 단추: 가로로 누운 남색 막대와 그것을 거는 고리
      for (const y of [0.56, 0.69, 0.82]) {
        const R = dressRadius(y) + 0.02;
        const peg = part(new THREE.CapsuleGeometry(0.014, 0.05, 4, 8), toggle, this.upper, 0.02, y, R);
        peg.rotation.z = Math.PI / 2;
        const loop = part(new THREE.TorusGeometry(0.018, 0.005, 6, 12), toggle, this.upper, -0.035, y, R - 0.004);
        loop.scale.set(1.6, 0.8, 1);
      }
      // 덮개 달린 주머니 둘
      for (const side of [-1, 1]) {
        const a = side * 0.75;
        const y = 0.54;
        const R = dressRadius(y) + 0.006;
        const pocket = part(new THREE.BoxGeometry(0.12, 0.1, 0.014), coat, this.upper, Math.sin(a) * R, y, Math.cos(a) * R);
        pocket.rotation.set(-0.12, a, 0);
        const flap = part(new THREE.BoxGeometry(0.13, 0.035, 0.02), trim, this.upper, Math.sin(a) * (R + 0.008), y + 0.055, Math.cos(a) * (R + 0.008));
        flap.rotation.set(-0.12, a, 0);
      }
      // 밑단의 진한 띠 (원피스의 흰 단을 덮는다)
      const hemBand = part(new THREE.TorusGeometry(0.3, 0.036, 10, 32), trim, this.upper, 0, 0.44, 0);
      hemBand.rotation.x = Math.PI / 2;
      // 뾰족한 깃 둘
      for (const side of [-1, 1]) {
        const lapel = ball(0.075, coat, this.upper, side * 0.085, 0.93, 0.16);
        lapel.scale.set(1.1, 0.5, 0.35);
        lapel.rotation.set(-0.5, 0, side * -0.55);
      }
      // 머리에 쓴 둥근 모자: 머리를 감싸고 얼굴 쪽만 동그랗게 열린다. 안쪽은 연한 안감, 얼굴 둘레는 진한 테두리.
      // 머리 묶음에 달아 고개를 기울이면 함께 움직인다
      const open = HOOD_OPENING;
      const shell = () => {
        const g = new THREE.SphereGeometry(HOOD_RADIUS, 36, 24, 0, Math.PI * 2, open, Math.PI - open);
        // 구의 꼭대기(+y)가 얼굴 쪽(+z)을 보게 눕힌다: 꼭대기 둘레가 얼굴 구멍이 된다
        g.rotateX(Math.PI / 2);
        return g;
      };
      part(shell(), coat, this.head, 0, 0, 0);
      lining.side = THREE.BackSide;
      part(shell(), lining, this.head, 0, 0, 0).castShadow = false;
      const faceRim = part(new THREE.TorusGeometry(HOOD_RADIUS * Math.sin(open), 0.03, 10, 36), trim, this.head, 0, 0, HOOD_RADIUS * Math.cos(open));
      faceRim.castShadow = false;
      // 정수리의 작은 꼭지
      ball(0.035, trim, this.head, 0, HOOD_RADIUS - 0.005, -0.02).scale.set(1, 0.6, 1);
      // 모자 끈: 깃 아래로 늘어진 흰 끈과 끝의 작은 매듭
      for (const side of [-1, 1]) {
        const x = side * 0.05;
        const string = part(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), cord, this.upper, x, 0.86, dressRadius(0.86) + 0.03);
        string.rotation.x = -0.2;
        ball(0.013, cord, this.upper, x, 0.8, dressRadius(0.8) + 0.035);
      }
      // 긴소매와 소맷부리의 진한 띠 (팔과 함께 움직인다)
      for (const arm of this.arms) {
        part(new THREE.CylinderGeometry(0.078, 0.07, 0.22, 16), coat, arm, 0, -0.12, 0);
        const cuff = part(new THREE.TorusGeometry(0.074, 0.017, 8, 20), trim, arm, 0, -0.235, 0);
        cuff.rotation.x = Math.PI / 2;
      }
    } else if (body === 'sailor') {
      // 세일러복: 흰 윗옷에 남색 주름치마(흰 줄 하나), 등을 덮는 네모난 남색 깃과 앞으로 내려와 V 를 이루는 깃(흰 줄 둘),
      // V 끝에 묶은 빨간 스카프와 늘어진 두 자락, 소매 끝의 남색 띠
      const navy = mat(0x22355f, { roughness: 0.6, side: THREE.DoubleSide });
      const white = mat(0xffffff, { roughness: 0.5 });
      const red = mat(0xe0393e, { roughness: 0.5 });
      // 주름치마: 원뿔꼴 통의 둘레를 물결치게 접는다
      const skirtGeo = new THREE.CylinderGeometry(0.325, 0.36, 0.22, 96, 1, true);
      const pos = skirtGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const a = Math.atan2(z, x);
        const k = 1 + 0.035 * Math.abs(Math.sin(a * 8));
        pos.setXYZ(i, x * k, pos.getY(i), z * k);
      }
      skirtGeo.computeVertexNormals();
      part(skirtGeo, navy, this.upper, 0, 0.45, 0);
      const skirtLine = part(new THREE.TorusGeometry(0.365, 0.009, 6, 48), white, this.upper, 0, 0.375, 0);
      skirtLine.rotation.x = Math.PI / 2;
      // 깃과 줄을 몸 겉에 붙이는 판 하나: a 에서 b 까지, 몸 바깥을 향한 면으로
      const Y = new THREE.Vector3(0, 1, 0);
      const plate = (a: THREE.Vector3, b: THREE.Vector3, width: number, material: THREE.Material, thick = 0.016) => {
        const d = b.clone().sub(a);
        const piece = part(new THREE.BoxGeometry(width, d.length() + 0.01, thick), material, this.upper, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        piece.quaternion.setFromUnitVectors(Y, d.normalize());
        return piece;
      };
      // 등을 덮는 네모난 깃: 어깨 뒤에서 등 가운데까지, 아래 가장자리에 흰 줄 둘
      const backTop = new THREE.Vector3(0, 0.97, -0.13);
      const backLow = new THREE.Vector3(0, 0.74, -dressRadius(0.74) - 0.012);
      plate(backTop, backLow, 0.42, navy, 0.02);
      for (const [k, y] of [0.765, 0.79].entries()) {
        const z = -dressRadius(y) - 0.024 - k * 0.002;
        plate(new THREE.Vector3(-0.2, y, z), new THREE.Vector3(0.2, y, z), 0.012, white, 0.006).rotation.z = Math.PI / 2;
      }
      // 앞깃: 어깨에서 가슴 가운데로 내려와 V 를 이룬다 (흰 줄 둘을 얹는다)
      const tip = new THREE.Vector3(0, 0.75, dressRadius(0.75) + 0.012);
      for (const side of [-1, 1]) {
        const shoulder = new THREE.Vector3(side * 0.15, 0.97, 0.1);
        plate(shoulder, tip, 0.085, navy, 0.018);
        for (const off of [0.022, 0.04]) {
          const s2 = shoulder.clone().add(new THREE.Vector3(side * off, 0, 0.006));
          const t2 = tip.clone().add(new THREE.Vector3(side * off * 0.9, 0.012, 0.01));
          plate(s2, t2, 0.008, white, 0.005);
        }
      }
      // 빨간 스카프: V 끝의 매듭과 아래로 늘어진 두 자락
      const knot = ball(0.042, red, this.upper, 0, 0.755, tip.z + 0.02);
      knot.scale.set(1.25, 0.9, 0.6);
      for (const side of [-1, 1]) {
        const tail = part(new THREE.ConeGeometry(0.036, 0.13, 3), red, this.upper, side * 0.03, 0.68, dressRadius(0.68) + 0.03);
        tail.rotation.set(-0.15, 0, Math.PI + side * 0.2);
        tail.scale.set(1, 1, 0.35);
      }
      // 소매 끝의 남색 띠
      for (const arm of this.arms) {
        const cuff = part(new THREE.TorusGeometry(0.068, 0.016, 8, 20), navy, arm, 0, -0.055, 0);
        cuff.rotation.x = Math.PI / 2;
      }
    } else if (body === 'overalls') {
      // 멜빵 청바지: 노란 티셔츠 위에 청바지 바지통 둘과 가슴받이, 어깨끈, 금단추
      const tee = mat(0xffe082, { roughness: 0.8 });
      const denim = mat(0x4f74b8, { roughness: 0.85 });
      const stitch = mat(0xf1c26a, { roughness: 0.5 });
      // 윗옷: 어깨에서 허리까지 좁은 몸통
      part(lathe(smoothProfile([[0, 0.6], [0.23, 0.6], [0.24, 0.72], [0.21, 0.86], [0.15, 0.98], [0, 1.0]])), tee, this.upper, 0, 0, 0);
      // 바지 윗부분: 엉덩이를 감싸는 짧은 청바지
      part(lathe(smoothProfile([[0, 0.34], [0.22, 0.34], [0.27, 0.42], [0.255, 0.56], [0.24, 0.64], [0, 0.65]])), denim, this.upper, 0, 0, 0);
      // 바지통: 다리마다 무릎 아래까지, 끝단은 한 번 접는다
      for (const leg of this.legs) {
        part(new THREE.CylinderGeometry(0.105, 0.11, 0.24, 18), denim, leg, 0, -0.12, 0);
        const cuff = part(new THREE.TorusGeometry(0.108, 0.02, 8, 20), mat(0x6f92cf, { roughness: 0.85 }), leg, 0, -0.24, 0);
        cuff.rotation.x = Math.PI / 2;
      }
      // 가슴받이와 주머니, 어깨끈과 금단추
      const bib = part(new THREE.BoxGeometry(0.28, 0.2, 0.04), denim, this.upper, 0, 0.74, 0.2);
      bib.rotation.x = -0.18;
      part(new THREE.BoxGeometry(0.12, 0.07, 0.012), mat(0x6f92cf, { roughness: 0.85 }), this.upper, 0, 0.73, 0.225).rotation.x = -0.18;
      for (const side of [-1, 1]) {
        const strap = part(new THREE.BoxGeometry(0.045, 0.34, 0.03), denim, this.upper, side * 0.11, 0.86, 0.06);
        strap.rotation.x = 0.65;
        part(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14), stitch, this.upper, side * 0.11, 0.83, 0.228).rotation.x = Math.PI / 2 - 0.18;
      }
      // 등 쪽 어깨끈: 어깨를 넘어 등을 따라 바지 허리까지 (두 마디로 등의 둥근 면을 따른다), 끝에 금단추
      const Y = new THREE.Vector3(0, 1, 0);
      const strapPiece = (a: THREE.Vector3, b: THREE.Vector3) => {
        const d = b.clone().sub(a);
        const piece = part(new THREE.BoxGeometry(0.045, d.length() + 0.02, 0.03), denim, this.upper, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        piece.quaternion.setFromUnitVectors(Y, d.normalize());
      };
      for (const side of [-1, 1]) {
        const top = new THREE.Vector3(side * 0.11, 0.99, 0.02);
        const shoulder = new THREE.Vector3(side * 0.105, 0.9, -0.19);
        const waist = new THREE.Vector3(side * 0.085, 0.63, -0.25);
        strapPiece(top, shoulder);
        strapPiece(shoulder, waist);
        part(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 14), stitch, this.upper, side * 0.085, 0.64, -0.262).rotation.x = Math.PI / 2;
      }
    } else if (body === 'santa-suit') {
      // 산타 옷: 빨간 옷에 흰 털 치맛단·목둘레, 검은 허리띠와 금 버클, 흰 털 단추
      const fur = mat(0xffffff, { roughness: 1 });
      const hemFur = part(new THREE.TorusGeometry(0.3, 0.05, 10, 32), fur, this.upper, 0, 0.44, 0);
      hemFur.rotation.x = Math.PI / 2;
      const neck = part(new THREE.TorusGeometry(0.15, 0.045, 10, 28), fur, this.upper, 0, 0.97, 0);
      neck.rotation.x = Math.PI / 2;
      const belt = part(new THREE.CylinderGeometry(dressRadius(0.6) + 0.012, dressRadius(0.6) + 0.012, 0.06, 32, 1, true), mat(0x1b1a1e, { roughness: 0.4, side: THREE.DoubleSide }), this.upper, 0, 0.6, 0);
      belt.castShadow = true;
      part(new THREE.BoxGeometry(0.09, 0.07, 0.02), mat(0xe3b649, { roughness: 0.25, metalness: 0.85 }), this.upper, 0, 0.6, dressRadius(0.6) + 0.02);
      for (const y of [0.7, 0.8]) onDress(y, 0, 0.032, fur);
    } else if (body === 'black-tuxedo') {
      // 블랙 턱시도: 검은 옷에 흰 셔츠 앞판과 검은 나비넥타이, 셔츠 단추, 가슴의 흰 행커치프
      const white = mat(0xfdfcf8, { roughness: 0.5 });
      const shirt = ball(0.13, white, this.upper, 0, 0.76, 0.2);
      shirt.scale.set(0.75, 1.35, 0.55);
      const black = mat(0x111113, { roughness: 0.4 });
      for (const side of [-1, 1]) {
        const wing = ball(0.075, black, this.upper, side * 0.075, 0.97, 0.205);
        wing.scale.set(1.25, 0.82, 0.48);
      }
      ball(0.036, black, this.upper, 0, 0.97, 0.225);
      for (const y of [0.84, 0.75, 0.66]) ball(0.016, black, this.upper, 0, y, 0.272);
      const hanky = ball(0.03, white, this.upper, -0.15, 0.82, 0.2);
      hanky.scale.set(1.2, 0.8, 0.5);
    } else if (body === 'strawberry') {
      // 딸기 씨 같은 흰 점과, 목둘레의 초록 꼭지 잎
      const seed = mat(0xfff2c8, { roughness: 0.5 });
      for (let k = 0; k < 14; k++) {
        const y = 0.5 + (k % 4) * 0.09 + (k % 2) * 0.03;
        const a = (k / 14) * Math.PI * 2 + (k % 3) * 0.3;
        onDress(y, a, 0.02, seed).scale.set(0.7, 1.1, 0.5);
      }
      const green = mat(0x6fb35b, { roughness: 0.7 });
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const leaf = ball(0.07, green, this.upper, Math.sin(a) * 0.14, 0.95, Math.cos(a) * 0.14);
        leaf.scale.set(1, 0.35, 0.6);
        leaf.rotation.y = a;
      }
    }

    // ── 팔찌: 오른손 손목 ──
    if (outfit.bracelet) {
      const wrist = this.arms[1];
      const y = -0.25;
      if (outfit.bracelet === 'jingle-bells') {
        // 방울 팔찌: 빨간 끈에 금방울 셋
        const ring = part(new THREE.TorusGeometry(0.07, 0.012, 8, 24), mat(0xd8282f, { roughness: 0.6 }), wrist, 0, y, 0);
        ring.rotation.x = Math.PI / 2;
        const bell = mat(0xe8b84a, { roughness: 0.2, metalness: 0.9 });
        for (const a of [-0.9, 0, 0.9]) ball(0.024, bell, wrist, Math.sin(a) * 0.085, y - 0.02, Math.cos(a) * 0.085);
      } else if (outfit.bracelet === 'black-leather') {
        // 블랙 가죽 팔찌: 넓은 검은 띠에 은빛 징 셋
        const band = part(new THREE.CylinderGeometry(0.074, 0.074, 0.05, 20, 1, true), mat(0x18171a, { roughness: 0.7, side: THREE.DoubleSide }), wrist, 0, y, 0);
        band.castShadow = true;
        const stud = mat(0xd8dde2, { roughness: 0.25, metalness: 0.85 });
        for (const a of [-0.5, 0, 0.5]) ball(0.012, stud, wrist, Math.sin(a) * 0.076, y, Math.cos(a) * 0.076);
      } else if (outfit.bracelet === 'gold') {
        const ring = part(new THREE.TorusGeometry(0.07, 0.016, 8, 24), mat(0xe8b84a, { roughness: 0.25, metalness: 0.8 }), wrist, 0, y, 0);
        ring.rotation.x = Math.PI / 2;
      } else {
        const colors = outfit.bracelet === 'pearl' ? [0xfdfbf6] : [0xff6f6f, 0xffb14d, 0xffe35c, 0x7ccf6a, 0x5fb3f0, 0xb38bf0];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          ball(0.022, mat(colors[k % colors.length], { roughness: 0.25, metalness: outfit.bracelet === 'pearl' ? 0.15 : 0 }), wrist, Math.sin(a) * 0.072, y, Math.cos(a) * 0.072);
        }
      }
    }

    // ── 신발 ──
    if (outfit.shoes) {
      const color =
        outfit.shoes === 'mary-jane'
          ? 0xd93a4a
          : outfit.shoes === 'sneakers'
            ? 0xffffff
            : outfit.shoes === 'black-boots' || outfit.shoes === 'santa-boots'
              ? 0x1b1a1e
              : 0xffcf3f;
      const shoe = mat(color, { roughness: outfit.shoes === 'mary-jane' || outfit.shoes === 'black-boots' ? 0.3 : 0.6 });
      for (const [k, foot] of this.feet.entries()) {
        const leg = this.legs[k];
        const s1 = part(new THREE.SphereGeometry(0.108, 16, 12), shoe, leg, foot.position.x, foot.position.y - 0.005, foot.position.z + 0.005);
        s1.scale.set(1, 0.62, 1.32);
        if (outfit.shoes === 'mary-jane') {
          const strap = part(new THREE.TorusGeometry(0.09, 0.012, 6, 16, Math.PI), mat(0x8e1f2c), leg, 0, -0.33, 0.06);
          strap.rotation.y = Math.PI / 2;
        } else if (outfit.shoes === 'sneakers') {
          const sole = part(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 16), mat(0xf48fb1), leg, 0, -0.395, 0.05);
          sole.scale.set(1, 1, 1.35);
        } else if (outfit.shoes === 'santa-boots') {
          // 산타 부츠: 검은 부츠 위에 흰 털 테두리
          part(new THREE.CylinderGeometry(0.096, 0.1, 0.16, 16), shoe, leg, 0, -0.28, 0.01);
          const cuff = part(new THREE.TorusGeometry(0.1, 0.035, 10, 20), mat(0xffffff, { roughness: 1 }), leg, 0, -0.19, 0.01);
          cuff.rotation.x = Math.PI / 2;
        } else if (outfit.shoes === 'black-boots') {
          // 블랙 부츠: 발목 위까지 올라오는 목에 은빛 버클, 굽
          part(new THREE.CylinderGeometry(0.096, 0.1, 0.18, 16), shoe, leg, 0, -0.27, 0.01);
          part(new THREE.BoxGeometry(0.05, 0.035, 0.02), mat(0xd8dde2, { roughness: 0.25, metalness: 0.85 }), leg, 0.06, -0.24, 0.085).rotation.y = 0.6;
          part(new THREE.BoxGeometry(0.11, 0.04, 0.07), shoe, leg, 0, -0.4, -0.06);
        } else {
          // 장화: 발목 위까지 올라오는 목
          part(new THREE.CylinderGeometry(0.098, 0.1, 0.2, 16), shoe, leg, 0, -0.26, 0.01);
        }
      }
    }
  }

  /** 숨 쉬듯 들썩이는 움직임을 멈추거나 되살린다 (1인칭에서 멈춘다) */
  setStill(on: boolean): void {
    this.still = on;
    // 바로 제자리로 둔다: 다음 프레임에 몸통이 내려앉으면 1인칭으로 바꾸는 순간 화면이 한 번 툭 내려간다
    if (on && this.pose !== 'walk') this.upper.position.y = 0;
  }

  /** 머리 가운데의 월드 좌표 */
  headPosition(target: THREE.Vector3): THREE.Vector3 {
    return this.head.getWorldPosition(target);
  }

  /** 팔다리를 크게 움직이는 중인가 (걷기, 점프). 그림자를 매 프레임 다시 그려야 한다. */
  get animating(): boolean {
    return this.pose === 'walk' || this.wasAirborne;
  }

  /** 자세가 달라졌을 때만 바꾼다 (매 프레임 불러도 된다). */
  setPoseIfChanged(pose: Pose3D): void {
    if (this.pose !== pose) this.setPose(pose);
  }

  /** 앉았을 때 엉덩이가 놓이는 높이만큼 group 을 내려야 하는 값 */
  static readonly hipHeight = HIP * SCALE;

  /**
   * @param airborne 점프해서 공중에 떠 있는가
   */
  update(dt: number, airborne = false): void {
    this.time += dt;
    // 땅에 내려서면 공중에서 벌렸던 팔다리를 원래 자세로 되돌린다.
    if (this.wasAirborne && !airborne) this.setPose(this.pose);
    this.wasAirborne = airborne;
    const t = this.time;
    if (this.pose === 'walk') {
      const swing = Math.sin(t * 10);
      this.legs[0].rotation.x = swing * 0.7;
      this.legs[1].rotation.x = -swing * 0.7;
      this.arms[0].rotation.x = -swing * 0.55;
      this.arms[1].rotation.x = swing * 0.55;
      this.upper.position.y = Math.abs(swing) * 0.035;
      this.upper.rotation.z = swing * 0.035;
      this.head.rotation.z = -swing * 0.03;
      // 걸을 때 귀가 한 박자 늦게 따라온다
      this.ears.forEach((ear) => (ear.rotation.x = -0.12 + Math.sin(t * 10 - 0.9) * 0.14));
    } else if (this.pose === 'tea') {
      // 5초마다 한 번 찻잔을 입으로 가져가 한 모금 마신다
      const cycle = t % 5;
      const sip = cycle < 1.8 ? Math.sin((cycle / 1.8) * Math.PI) ** 2 : 0;
      this.arms[1].rotation.x = -1.1 - sip * 0.85;
      this.arms[1].rotation.z = ARM_SPREAD - sip * 0.3;
      this.head.rotation.x = -sip * 0.16;
      this.head.rotation.z = (1 - sip) * Math.sin(t * 0.5) * 0.04;
      this.upper.position.y = Math.sin(t * 2.2) * 0.006;
      this.ears.forEach((ear, k) => (ear.rotation.x = Math.sin(t * 1.1 + k) * 0.05));
    } else if (this.pose === 'lounge') {
      // 기대어 쉬며 천천히 숨 쉬고, 가끔 발끝을 까딱인다
      this.upper.position.y = Math.sin(t * 1.6) * 0.01;
      this.head.rotation.x = 0.35 + Math.sin(t * 0.4) * 0.04;
      this.head.rotation.z = Math.sin(t * 0.5) * 0.06;
      const tap = Math.max(0, Math.sin(t * 1.4)) ** 3 * 0.12;
      this.legs[0].rotation.x = -Math.PI / 2 + LOUNGE_LEAN * 0.55 - tap;
      this.ears.forEach((ear, k) => (ear.rotation.x = 0.2 + Math.sin(t * 0.9 + k) * 0.05));
    } else if (this.pose === 'lie') {
      // 누워서 천천히 숨 쉬고 (옆구리가 오르내린다), 가끔 위쪽 발을 까딱이며, 귀가 팔걸이에 늘어져 살랑인다
      this.upper.position.x = Math.sin(t * 1.3) * 0.012;
      this.head.rotation.z = -0.12 + Math.sin(t * 0.45) * 0.03;
      const tap = Math.max(0, Math.sin(t * 1.1)) ** 4 * 0.18;
      this.legs[1].rotation.x = -0.4 - tap;
      this.ears.forEach((ear, k) => (ear.rotation.x = -0.25 + Math.sin(t * 0.8 + k) * 0.06));
    } else if (this.pose === 'rest') {
      // 손을 무릎에 얹고 쉬며, 다리를 번갈아 살랑살랑 흔든다
      this.upper.position.y = Math.sin(t * 2.2) * 0.006;
      this.head.rotation.z = Math.sin(t * 0.7) * 0.05;
      this.legs[0].rotation.x = -Math.PI / 2 + Math.sin(t * 2.4) * 0.08;
      this.legs[1].rotation.x = -Math.PI / 2 - Math.sin(t * 2.4) * 0.08;
      this.ears.forEach((ear, k) => (ear.rotation.x = Math.sin(t * 1.3 + k) * 0.05));
    } else if (this.pose === 'read') {
      // 고개를 숙여 책을 보고, 6초마다 책장을 넘긴다
      const cycle = t % 6;
      const turn = cycle < 0.9 ? Math.sin((cycle / 0.9) * Math.PI) : 0;
      this.arms[0].rotation.x = -1.05;
      this.arms[1].rotation.x = -1.05 - turn * 0.3;
      this.arms[1].rotation.z = -0.12 - turn * 0.25;
      this.head.rotation.x = 0.3 + Math.sin(t * 0.6) * 0.03;
      this.head.rotation.y = Math.sin(t * 0.35) * 0.12;
      this.upper.position.y = Math.sin(t * 2.2) * 0.006;
      this.ears.forEach((ear, k) => (ear.rotation.x = Math.sin(t * 0.9 + k) * 0.04));
    } else if (this.pose === 'plank') {
      // 엎드려 뻗쳐: 버티느라 팔이 바들바들 떨리고, 몸이 가끔 살짝 처졌다가 다시 올라온다. 귀는 앞으로 늘어진다
      const sag = this.still ? 0 : Math.max(0, Math.sin(t * 0.8)) ** 6 * 0.025;
      const shake = this.still ? 0 : Math.sin(t * 31) * 0.004;
      this.model.position.y = PLANK_LIFT - sag + shake;
      this.ears.forEach((ear, k) => (ear.rotation.x = 0.45 + Math.sin(t * 1.4 + k) * 0.04));
    } else if (this.pose === 'crane') {
      // 비둘기 쫓는 학: 날개(팔)를 퍼덕이며 들린 발을 까딱이고 고개를 앞으로 내민다
      const flap = Math.sin(t * 7);
      this.arms.forEach((arm, k) => (arm.rotation.z = (k === 1 ? 1 : -1) * (1.75 + flap * 0.3)));
      this.legs[1].rotation.x = -1.15 + Math.sin(t * 3.5) * 0.12;
      this.head.rotation.x = 0.12 + Math.sin(t * 3.5) * 0.06;
      this.ears.forEach((ear, k) => (ear.rotation.x = -0.15 + Math.sin(t * 7 + k) * 0.1));
    } else if (this.pose === 'cute') {
      // 귀요미: 볼에 손을 댄 채 고개를 한쪽으로 살짝 기울이고 그대로 있는다 (귀만 아주 조금 살랑인다)
      this.head.rotation.z = CUTE_TILT;
      this.upper.position.y = 0;
      this.ears.forEach((ear, k) => (ear.rotation.x = Math.sin(t * 1.3 + k) * 0.03));
    } else {
      // 가만히 있을 때는 숨 쉬듯 움직이고, 가끔 고개를 갸웃한다.
      this.upper.position.y = Math.sin(t * 2.2) * 0.008;
      this.head.rotation.z = Math.sin(t * 0.7) * 0.05;
      this.ears.forEach((ear, k) => (ear.rotation.x = Math.sin(t * 1.3 + k) * 0.05));
    }
    // 숨을 멈춘 동안에는 몸통이 제자리에 있다 (머리가 오르내리지 않는다)
    if (this.still && this.pose !== 'walk') this.upper.position.y = 0;
    if (airborne) {
      // 공중에서는 두 팔을 번쩍 들고 다리를 벌리며, 귀가 뒤로 젖혀진다
      this.legs[0].rotation.x = 0.55;
      this.legs[1].rotation.x = -0.4;
      this.arms.forEach((arm) => (arm.rotation.x = -2.5));
      this.ears.forEach((ear) => (ear.rotation.x = -0.4));
      this.upper.position.y = 0;
      this.upper.rotation.z = 0;
    }
    // 몇 초마다 눈을 깜빡인다
    const blinking = t % 3.6 < 0.13;
    this.lids.forEach((lid) => {
      lid.visible = blinking;
      lid.scale.y = 1.2;
    });
  }

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
    this.outfitTrash.forEach((d) => d.dispose());
  }
}
