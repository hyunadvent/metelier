import * as THREE from 'three';
import type { PaintingMeta } from '../coloring/painting';

/**
 * 생명이 깃든 그림: 전시관에 걸면 그림 속이 움직인다.
 *
 * 그림 전체를 흔들지 않고, 그림 패키지의 칸 지도(regions.png)로 "움직이는 칸" 만 골라 움직인다.
 * 아이가 어떤 색으로 칠했든 칸은 같으므로 움직임도 같다.
 * 움직이는 칸의 테두리 가까이는 움직임이 0 으로 잦아들어, 이웃한 산이나 하늘이 끌려 오지 않는다.
 *
 * 머티리얼은 MeshStandardMaterial 그대로 두고 텍스처를 읽는 자리만 바꾼다 (onBeforeCompile).
 * 그래서 전시관 조명과 외곽선 효과가 그대로 먹는다.
 */
export interface AliveRecipe {
  /** 구름처럼 일렁이는 칸의 물감 번호 (그림 패키지 meta.json 의 번호) */
  billow: number[];
  /**
   * 그림 위로 흐르는 안개. 그림의 위에서부터 이 높이(0~1)보다 아래쪽에 낀다.
   * 없으면 안개가 없다.
   */
  mistFrom?: number;
}

/** 지금은 시험으로 "구름 위의 산" 만 살아 있다. 퀘스트를 붙이면 계정에 적힌 그림만 살아난다. */
export const ALIVE_RECIPES: Readonly<Record<string, AliveRecipe>> = {
  // 2·3·4·7: 산 아래 구름 바다의 크림색·회색 구름. 1 은 하늘, 5·6·8·9 는 산
  'cloud-mountain': { billow: [2, 3, 4, 7], mistFrom: 0.42 },
};

export function aliveRecipe(paintingId: string): AliveRecipe | null {
  return ALIVE_RECIPES[paintingId] ?? null;
}

/** 움직임 지도의 긴 변. 움직임은 부드럽게 퍼지므로 그림보다 훨씬 작아도 된다. */
const MASK_SIZE = 512;
/** 움직이는 칸의 테두리에서 움직임이 잦아드는 폭 (움직임 지도 픽셀) */
const MASK_SOFTEN = 6;

/**
 * 움직임 지도: R = 일렁이는 세기 (0~1, 테두리로 갈수록 0), G = 안개가 끼는 세기.
 * 그림과 같은 비율, 같은 방향이라 그림 텍스처와 같은 uv 로 읽는다.
 */
export async function buildAliveMask(paintingId: string, recipe: AliveRecipe): Promise<THREE.Texture> {
  const base = `${import.meta.env.BASE_URL}paintings/${paintingId}/`;
  const [meta, regions] = await Promise.all([
    fetch(`${base}meta.json`).then((r) => r.json() as Promise<PaintingMeta>),
    fetch(`${base}regions.png`)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b)),
  ]);
  const billow = new Set(recipe.billow);
  const moving = new Uint8Array(meta.regions.length + 1);
  for (const r of meta.regions) if (billow.has(r.number)) moving[r.id] = 1;

  // 칸 지도는 칸 ID 를 색으로 적어 두었으므로 섞지 않고 그대로 읽는다
  const src = document.createElement('canvas');
  src.width = regions.width;
  src.height = regions.height;
  const sctx = src.getContext('2d', { willReadFrequently: true })!;
  sctx.drawImage(regions, 0, 0);
  regions.close();
  const ids = sctx.getImageData(0, 0, src.width, src.height).data;

  const scale = MASK_SIZE / Math.max(src.width, src.height);
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const raw = document.createElement('canvas');
  raw.width = w;
  raw.height = h;
  const rctx = raw.getContext('2d')!;
  const img = rctx.createImageData(w, h);
  const mistFrom = recipe.mistFrom ?? 2;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y + 0.5) / scale));
    // 안개: 정한 높이부터 조금씩 짙어진다
    const mist = Math.max(0, Math.min(1, (y / h - mistFrom) / 0.18));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x + 0.5) / scale));
      const o = (sy * src.width + sx) * 4;
      const id = ids[o] | (ids[o + 1] << 8);
      const k = (y * w + x) * 4;
      img.data[k] = moving[id] ? 255 : 0;
      img.data[k + 1] = Math.round(mist * 255);
      img.data[k + 3] = 255;
    }
  }
  rctx.putImageData(img, 0, 0);

  // 테두리 가까이는 움직임이 잦아들게 흐리게 편다.
  // 바깥(움직이지 않는 칸)으로 번지지 않게, 흐린 값을 움직이는 칸 안쪽 값과 곱한다 (가장자리만 줄어든다).
  const soft = document.createElement('canvas');
  soft.width = w;
  soft.height = h;
  const softCtx = soft.getContext('2d', { willReadFrequently: true })!;
  softCtx.filter = `blur(${MASK_SOFTEN}px)`;
  softCtx.drawImage(raw, 0, 0);
  const blurred = softCtx.getImageData(0, 0, w, h).data;
  const out = img.data;
  for (let k = 0; k < out.length; k += 4) {
    // 안쪽은 1 에 가깝고 테두리는 0.5 쯤: 0.5 아래를 잘라 테두리에서 0 이 되게 한다
    const inner = Math.max(0, (blurred[k] / 255 - 0.5) * 2);
    out[k] = out[k] ? Math.round(inner * 255) : 0;
  }
  rctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(raw);
  // 세기만 담은 값이므로 색 공간을 바꾸지 않는다
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

/** 움직임 지도를 그림마다 한 번만 만든다. */
export class AliveMaskCache {
  private readonly cache = new Map<string, Promise<THREE.Texture | null>>();

  get(paintingId: string): Promise<THREE.Texture | null> {
    const recipe = aliveRecipe(paintingId);
    if (!recipe) return Promise.resolve(null);
    let entry = this.cache.get(paintingId);
    if (!entry) {
      entry = buildAliveMask(paintingId, recipe).catch((e: unknown) => {
        console.warn('살아 있는 그림의 움직임 지도를 만들지 못했습니다.', e);
        this.cache.delete(paintingId);
        return null;
      });
      this.cache.set(paintingId, entry);
    }
    return entry;
  }

  dispose(): void {
    for (const entry of this.cache.values()) void entry.then((t) => t?.dispose());
    this.cache.clear();
  }
}

/** 살아 있는 그림들이 함께 쓰는 시각 (초). 전시관이 보일 때만 흐른다. */
export interface AliveClock {
  value: number;
}

/**
 * 그림 머티리얼이 텍스처를 읽는 자리를 바꿔 그림 속을 움직인다.
 * - 구름 칸: 느린 물결처럼 안쪽 결이 일렁이고, 빛이 천천히 지나간다.
 * - 안개: 구름 바다 위로 옅은 안개가 옆으로 흘러간다.
 */
export function animatePicture(material: THREE.MeshStandardMaterial, mask: THREE.Texture, clock: AliveClock, seed = 0): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAliveTime = clock;
    shader.uniforms.uAliveMask = { value: mask };
    shader.uniforms.uAliveSeed = { value: seed };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ALIVE_GLSL}`)
      .replace('#include <map_fragment>', ALIVE_MAP_FRAGMENT);
  };
  // 살아 있는 그림끼리는 같은 셰이더를 쓰고, 보통 그림과는 다른 셰이더를 쓴다
  material.customProgramCacheKey = () => 'alive-picture-v1';
  material.needsUpdate = true;
}

const ALIVE_GLSL = /* glsl */ `
uniform float uAliveTime;
uniform sampler2D uAliveMask;
uniform float uAliveSeed;

float aliveHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float aliveNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aliveHash(i), aliveHash(i + vec2(1.0, 0.0)), u.x),
             mix(aliveHash(i + vec2(0.0, 1.0)), aliveHash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float aliveFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * aliveNoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

const ALIVE_MAP_FRAGMENT = /* glsl */ `
#ifdef USE_MAP
  vec2 aliveUv = vMapUv;
  float aliveT = uAliveTime + uAliveSeed * 37.0;
  float billow = texture2D(uAliveMask, aliveUv).r;

  // 구름: 서로 이어진 느린 물결로 결을 민다. 옮겨 간 자리도 구름일 때만 민다 (산이 끌려 오지 않게)
  vec2 wave = vec2(
    sin(aliveUv.y * 23.0 + aliveT * 0.9 + sin(aliveUv.x * 7.0 + aliveT * 0.35) * 1.6),
    cos(aliveUv.x * 17.0 - aliveT * 0.7 + sin(aliveUv.y * 5.0 - aliveT * 0.3) * 1.4) * 0.6
  ) * 0.0075;
  vec2 shifted = aliveUv + wave * billow;
  float landing = texture2D(uAliveMask, shifted).r;
  shifted = aliveUv + wave * billow * landing;

  vec4 sampledDiffuseColor = texture2D(map, shifted);

  // 구름 위로 빛이 천천히 지나간다 (밝아졌다 살짝 그늘졌다)
  float light = sin(aliveUv.x * 5.0 - aliveT * 0.32 + aliveUv.y * 2.5) * 0.5 + 0.5;
  sampledDiffuseColor.rgb *= 1.0 + billow * (light * 0.12 - 0.04);

  // 안개: 옆으로 흐르는 옅은 흰 안개. 구름 위에서 조금 더 짙다
  float mistBand = texture2D(uAliveMask, aliveUv).g;
  float fog = aliveFbm(vec2(aliveUv.x * 3.2 - aliveT * 0.025, aliveUv.y * 7.0 + sin(aliveT * 0.11) * 0.25));
  fog = smoothstep(0.42, 0.85, fog);
  float mist = fog * mistBand * (0.22 + 0.18 * billow);
  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(1.0), mist);

  #ifdef DECODE_VIDEO_TEXTURE
    sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
  #endif

  diffuseColor *= sampledDiffuseColor;
#endif
`;
