import * as THREE from 'three';
import type { PaintingMeta } from '../coloring/painting';

/**
 * 생명이 깃든 그림: 전시관에 걸면 그림 속이 움직인다.
 *
 * 그림 전체를 흔들지 않고, 그림 패키지의 칸 지도(regions.png)로 "움직이는 칸" 만 골라 움직인다.
 * 아이가 어떤 색으로 칠했든 칸은 같으므로 움직임도 같다. 움직이는 방법은 두 가지다.
 *
 * - 일렁이기(billow·mist): 구름 바다처럼 넓게 이어진 칸의 결이 제자리에서 일렁이고, 그 위로 안개가 흐른다.
 *   움직이는 칸의 테두리 가까이는 움직임이 0 으로 잦아들어 이웃 칸이 끌려 오지 않는다.
 * - 층(layers): 구름·해·꽃·고양이처럼 따로 노는 것을 칸 묶음째 떠다니게, 흔들리게, 숨 쉬게 한다.
 *   층이 비켜난 자리에는 그 둘레의 색으로 메운 "뒤 배경" 이 드러난다.
 *
 * 머티리얼은 MeshStandardMaterial 그대로 두고 텍스처를 읽는 자리만 바꾼다 (onBeforeCompile).
 * 그래서 전시관 조명과 외곽선 효과가 그대로 먹는다.
 */
export interface AliveRecipe {
  /** 구름처럼 일렁이는 칸의 물감 번호 (그림 패키지 meta.json 의 번호) */
  billow?: number[];
  /** 주면 이 네모들(그림 좌표 0~1: 왼쪽, 위, 오른쪽, 아래) 안에서만 일렁인다. 다리나 꽃에 가린 강처럼, 같은 칸의 한쪽만 일렁이게 할 때 쓴다 */
  billowIn?: [number, number, number, number][];
  /** 일렁이는 크기의 배수 (기본 1, 가장 크게 3). 큰 파도처럼 크게 출렁이게 할 때 준다 */
  billowBy?: number;
  /** 그림 위로 흐르는 안개. 그림의 위에서부터 이 높이(0~1)보다 아래쪽에 낀다. 없으면 안개가 없다. */
  mistFrom?: number;
  /** 칸 묶음째 움직이는 것들. 앞의 층이 칸을 먼저 가져가고, 뒤의 층이 위에 그려진다. */
  layers?: AliveLayer[];
  /** 그림 위로 함박눈이 내린다 (짙기 0~1). 없으면 내리지 않는다 */
  snow?: number;
  /** 그림 위로 비스듬한 빗줄기가 내린다 (짙기 0~1). 없으면 내리지 않는다 */
  rain?: number;
  /** 가끔 번개가 번쩍여 그림이 잠깐 환해진다 (밝기 0~1). 없으면 치지 않는다 */
  lightning?: number;
  /** 뜨거운 볕의 아지랑이처럼 그림 전체가 잘게 이글거린다 (세기 0~1). 없으면 이글거리지 않는다 */
  shimmer?: number;
  /**
   * 그림 위로 꽃잎이 바람에 흩날린다. from 은 꽃잎 색을 가져올 자리(그림 좌표, 꽃잎 칸 안)로,
   * 아이가 칠한 꽃잎 색 그대로 날린다. amount 는 짙기 (0~1),
   * many 는 꽃잎의 수 (1 이 보통, 2 면 두 배쯤. 없으면 1).
   * within 을 주면 이 네모들(그림 좌표) 안에서만 날린다 (꽃이 핀 자리에서만 날릴 때)
   */
  petals?: {
    from: [number, number][];
    amount: number;
    many?: number;
    within?: [number, number, number, number][];
    /** 날리는 것의 모양: 없으면 둥근 꽃잎, 'maple' 이면 다섯 갈래 단풍잎 */
    shape?: 'maple';
  };
}

/** 움직이는 모양 */
export type AliveMotion =
  /** 옆으로 둥실둥실 떠다닌다 (amount: 오가는 폭, 그림 너비 비율) */
  | 'float'
  /** 뿌리(pivot)를 축으로 좌우로 흔들린다 (amount: 기우는 각, 도) */
  | 'sway'
  /** 발밑(pivot)을 딛고 숨 쉬듯 부풀었다 돌아온다 (amount: 부푸는 비율) */
  | 'breathe'
  /** 가운데(pivot)를 축으로 갸웃거리며 살짝 커졌다 작아진다 (amount: 기우는 각, 도) */
  | 'wiggle'
  /** 물 위로 뛰어오른 물고기처럼 위아래로 오르내리며 살짝 기운다 (amount: 오르내리는 폭, 그림 높이 비율) */
  | 'leap'
  /**
   * 물방울처럼 위로 떠오르며 사라지고, 제자리에서 다시 피어난다 (amount: 떠오르는 높이, 그림 높이 비율).
   * 떠난 자리에는 둘레의 색으로 메운 뒤 배경이 보인다.
   */
  | 'rise'
  /**
   * 눈송이처럼 아래로 내려앉으며 사라지고, 제자리에서 다시 나타난다 (amount: 내려가는 높이, 그림 높이 비율).
   * 내려가는 동안 좌우로 살랑이며 살짝 돈다
   */
  | 'fall'
  /**
   * 나비 날개처럼 몸통(pivot)을 가운데 두고 날개를 접었다 폈다 하며 팔랑이고, 살짝 떠다닌다
   * (amount: 날개를 접는 비율, 0~1)
   */
  | 'flutter'
  /**
   * 해초나 꼬리처럼 밑동(pivot)에서 위로 갈수록 크게, 물결이 타고 올라가듯 좌우로 살랑인다.
   * 밑동보다 아래는 움직이지 않는다 (amount: 밑동에서 그림 높이만큼 위의 자리가 오가는 폭, 그림 너비 비율)
   */
  | 'wave'
  /**
   * 헤엄치는 물고기처럼 머리(pivot)에서 꼬리로 물결이 지나가며 몸이 위아래로 굽이치고, 몸 전체가 살짝 오르내린다
   * (amount: 머리에서 그림 너비만큼 떨어진 자리가 오르내리는 폭, 그림 높이 비율)
   */
  | 'swim'
  /** 별이나 바람개비처럼 가운데(pivot)를 축으로 한 방향으로 천천히 돈다 (amount: 1초에 도는 각, 도. 음수면 반대로) */
  | 'spin';

export interface AliveLayer {
  /** 이 네모 안에 통째로 들어가는 칸들이 한 층이다 (그림 좌표 0~1: 왼쪽, 위, 오른쪽, 아래) */
  box: [number, number, number, number];
  /** 주면 네모 안의 칸 가운데 이 물감 번호의 칸만 가져간다 (금붕어 둘레의 물방울처럼, 네모 안에 다른 것이 섞일 때) */
  numbers?: number[];
  motion: AliveMotion;
  amount: number;
  /** 움직임의 축 (그림 좌표). 없으면 네모의 가운데 */
  pivot?: [number, number];
  /** 빠르기 (1 이 보통) */
  speed?: number;
  /** 박자를 어긋나게 (0~1) */
  phase?: number;
  /** 칸 둘레로 더 가져갈 배경의 폭 (그림 너비 비율). 해의 햇살처럼 칸 밖에 그린 선을 함께 움직인다 */
  halo?: number;
  /**
   * 다른 층과 맞닿은 곳은 붙어 있고, 거기서 이만큼(그림 너비 비율) 멀어질수록 크게 움직인다.
   * 고양이 몸에 붙은 꼬리처럼, 통째로 돌리면 맞닿은 선이 두 겹으로 벌어지는 것에 쓴다 (꼬리가 휘어진다).
   */
  stick?: number;
  /**
   * stick 으로 붙는 곳을 다른 층 대신 이 물감 번호의 칸으로 한다 (box 를 주면 그 네모 안의 것만).
   * 물보라에 꼬리 끝을 담근 금붕어처럼, 움직이지 않는 칸에 붙어 있어야 할 때 쓴다.
   */
  stickTo?: { numbers: number[]; box?: [number, number, number, number] };
  /**
   * 도는 층(spin)의 테두리 모양: 축(pivot)을 가운데 둔 타원의 반지름 (그림 너비 비율, 그림 높이 비율).
   * 주면 이 타원의 테두리를 따라 돈다. 살짝 찌그러진 별처럼 온전한 원이 아닌 것을 그대로 돌리면
   * 찌그러진 테두리가 돌면서 비켜난 자리가 번져 보이므로, 테두리는 제자리에 두고 속만 돌게 한다
   */
  oval?: [number, number];
}

/**
 * 그림마다 어떻게 움직이는가. 움직이는 것은 숨결을 불어넣은 그림(화실 꾸밈의 alive)이고,
 * 여기에 적어 두지 않은 그림은 숨결을 불어넣어도 움직이지 않는다.
 */
export const ALIVE_RECIPES: Readonly<Record<string, AliveRecipe>> = {
  // 2·3: 산 아래 구름 바다의 크림색·회색 구름. 1 은 하늘, 4~9 는 산
  'cloud-mountain': { billow: [2, 3], mistFrom: 0.42 },
  // 구름 둘이 떠다니고, 해가 갸웃거리고, 튤립이 흔들리고, 고양이가 숨 쉬며 꼬리를 살랑인다
  'sunny-kitten': {
    layers: [
      // 꼬리는 고양이 몸보다 먼저 가져가고, 몸 뒤로 그린다
      { box: [0.225, 0.745, 0.41, 0.905], motion: 'sway', amount: 9, pivot: [0.3, 0.765], speed: 1.5, stick: 0.06 },
      { box: [0.02, 0.02, 0.345, 0.25], motion: 'float', amount: 0.022 },
      { box: [0.665, 0.02, 0.975, 0.24], motion: 'float', amount: 0.02, phase: 0.45, speed: 0.85 },
      { box: [0.39, 0.04, 0.6, 0.245], motion: 'wiggle', amount: 6, pivot: [0.492, 0.141], halo: 0.06 },
      { box: [0.02, 0.37, 0.215, 0.655], motion: 'sway', amount: 5, pivot: [0.152, 0.648], phase: 0.2 },
      { box: [0.78, 0.345, 0.975, 0.63], motion: 'sway', amount: 5, pivot: [0.868, 0.62], phase: 0.7, speed: 0.9 },
      { box: [0.22, 0.2, 0.79, 0.93], motion: 'breathe', amount: 0.012, pivot: [0.5, 0.9] },
    ],
  },
  // 물방울(5)이 무리마다 박자를 달리해 떠오르고, 금붕어(4·6·7·8·9)가 어항 위로 뛰어오르며,
  // 어항 물(2)에 빛이 일렁인다. 물방울을 먼저 가져가야 금붕어 네모 안의 물방울이 금붕어에 딸려 가지 않는다
  'goldfish-bowl': {
    billow: [2],
    layers: [
      { box: [0.2, 0.08, 0.35, 0.22], numbers: [5], motion: 'rise', amount: 0.07, speed: 0.9 },
      { box: [0.69, 0.02, 0.87, 0.23], numbers: [5], motion: 'rise', amount: 0.06, phase: 0.55, speed: 0.8 },
      { box: [0.12, 0.38, 0.275, 0.545], numbers: [5], motion: 'rise', amount: 0.09, phase: 0.3, speed: 0.75 },
      { box: [0.76, 0.33, 0.88, 0.53], numbers: [5], motion: 'rise', amount: 0.09, phase: 0.8, speed: 0.7 },
      { box: [0.24, 0.72, 0.5, 0.92], numbers: [5], motion: 'rise', amount: 0.022, phase: 0.15, speed: 0.6 },
      { box: [0.5, 0.72, 0.76, 0.92], numbers: [5], motion: 'rise', amount: 0.022, phase: 0.65, speed: 0.55 },
      { box: [0.52, 0.48, 0.58, 0.53], numbers: [5], motion: 'rise', amount: 0.05, phase: 0.4, speed: 0.85 },
      // 꼬리 끝은 물보라(3)에 담근 채로 두고, 몸이 솟았다 내려앉는다 (꼬리가 휘어진다)
      {
        box: [0.15, 0.11, 0.8, 0.57],
        numbers: [4, 6, 7, 8, 9],
        motion: 'leap',
        amount: 0.024,
        pivot: [0.55, 0.32],
        speed: 0.9,
        stick: 0.14,
        stickTo: { numbers: [3], box: [0.2, 0.505, 0.8, 0.6] },
      },
    ],
  },
  // 가운데 아이가 고개를 살짝살짝 갸웃하고(목은 목도리 5 에 붙어 있다), 눈송이와 그려 둔 눈(1)이 내려앉으며,
  // 그림 위로 함박눈이 내린다. 고개를 먼저 가져가야 모자·털모자에 그린 눈이 고개와 함께 움직인다
  'snow-cutie': {
    snow: 0.85,
    layers: [
      // 모자, 방울, 털모자, 얼굴, 머리카락, 귀마개 방울 (목도리 위)
      { box: [0.15, 0, 0.83, 0.625], motion: 'sway', amount: 3, pivot: [0.5, 0.6], speed: 0.7, stick: 0.12, stickTo: { numbers: [5], box: [0.25, 0.55, 0.75, 0.7] } },
      // 왼쪽 위 눈송이
      { box: [0.1, 0.06, 0.24, 0.17], motion: 'fall', amount: 0.06, speed: 0.6 },
      // 오른쪽 위 눈송이와 그 옆의 눈
      { box: [0.75, 0.05, 0.96, 0.15], numbers: [1], motion: 'fall', amount: 0.06, phase: 0.5, speed: 0.55 },
      // 왼쪽, 오른쪽 언덕에 그린 눈 (나무는 빼고 흰 눈만)
      { box: [0.13, 0.55, 0.19, 0.89], numbers: [1], motion: 'fall', amount: 0.04, phase: 0.25, speed: 0.7 },
      { box: [0.78, 0.42, 0.96, 0.87], numbers: [1], motion: 'fall', amount: 0.04, phase: 0.75, speed: 0.65 },
      // 발치에 그린 눈
      { box: [0.475, 0.895, 0.72, 0.93], numbers: [1], motion: 'fall', amount: 0.03, phase: 0.4, speed: 0.6 },
    ],
  },
  // 꽃 다섯 송이가 꽃대(꽃 아래)를 축으로 하늘하늘 흔들리고, 칠한 꽃잎 색의 꽃잎이 바람에 조금씩 흩날린다.
  // 꽃잎과 꽃술의 물감 번호만 가져가서 맞닿은 잎사귀는 그대로 둔다
  'flower-teapot': {
    petals: {
      from: [
        [0.184, 0.07],
        [0.815, 0.07],
        [0.155, 0.72],
        [0.79, 0.735],
        [0.49, 0.8],
      ],
      amount: 1,
    },
    layers: [
      // 왼쪽 위 분홍 꽃 (꽃잎 4, 꽃술 13)
      { box: [0.03, 0.02, 0.34, 0.235], numbers: [4, 13], motion: 'sway', amount: 4, pivot: [0.172, 0.222], speed: 0.65 },
      // 오른쪽 위 보라 꽃 (꽃잎 3, 꽃술 19)
      { box: [0.66, 0.02, 0.97, 0.235], numbers: [3, 19], motion: 'sway', amount: 4, pivot: [0.826, 0.222], speed: 0.7, phase: 0.35 },
      // 왼쪽 아래 보라 꽃 (꽃잎 3, 꽃술 13)
      { box: [0.03, 0.68, 0.29, 0.87], numbers: [3, 13], motion: 'sway', amount: 5, pivot: [0.25, 0.83], speed: 0.6, phase: 0.6 },
      // 가운데 아래 노랑 꽃 (꽃잎 9, 꽃술 15)
      { box: [0.37, 0.77, 0.61, 0.935], numbers: [9, 15], motion: 'sway', amount: 4, pivot: [0.49, 0.93], speed: 0.75, phase: 0.15 },
      // 오른쪽 아래 주황 꽃 (꽃잎 8, 꽃술 13)
      { box: [0.68, 0.695, 0.92, 0.87], numbers: [8, 13], motion: 'sway', amount: 5, pivot: [0.73, 0.855], speed: 0.68, phase: 0.8 },
    ],
  },
  // 구름 셋이 둥실둥실 일렁이고, 사자가 발밑을 딛고 천천히 숨 쉬며, 꼬리를 살랑인다.
  // 사자에 맞닿은 물총·호스·물줄기는 사자와 똑같이 움직여야 맞닿은 선이 어긋나지 않는다 (같은 축, 같은 박자의 숨쉬기)
  'water-lion': {
    layers: [
      // 사자 (갈기·꼬리털 3, 몸·얼굴·귀·팔 2, 귓속 16, 눈 17, 코 21, 입가 5, 입 23, 혀 24, 가슴·배 10, 뒷다리 14, 손에 쥔 물총 13·18·25)
      { box: [0.18, 0.24, 0.8, 0.96], numbers: [2, 3, 5, 10, 13, 14, 16, 17, 18, 21, 23, 24, 25], motion: 'breathe', amount: 0.012, pivot: [0.62, 0.95], speed: 0.6, halo: 0.006 },
      // 귀에 닿은 호스와 물총, 뿜는 물
      { box: [0.07, 0.2, 0.3, 0.45], motion: 'breathe', amount: 0.012, pivot: [0.62, 0.95], speed: 0.6 },
      // 손에 쥔 물총이 뿜는 물
      { box: [0.04, 0.54, 0.225, 0.69], motion: 'breathe', amount: 0.012, pivot: [0.62, 0.95], speed: 0.6 },
      // 구름 셋
      { box: [0.03, 0.04, 0.43, 0.21], numbers: [5], motion: 'float', amount: 0.02, speed: 0.8 },
      { box: [0.46, 0.025, 0.69, 0.12], numbers: [5], motion: 'float', amount: 0.016, phase: 0.4, speed: 0.7 },
      { box: [0.8, 0.26, 1, 0.39], numbers: [5], motion: 'float', amount: 0.014, phase: 0.75, speed: 0.75 },
      // 꼬리 (털 3, 꼬리 2). 몸(2)과 맞닿은 곳은 붙어 있다
      { box: [0.75, 0.48, 0.97, 0.74], numbers: [2, 3], motion: 'sway', amount: 5, pivot: [0.79, 0.72], speed: 0.9, halo: 0.01, stick: 0.06, stickTo: { numbers: [2], box: [0.48, 0.66, 0.8, 0.96] } },
    ],
  },
  // 꽃 다섯 송이가 꽃대 쪽을 축으로 천천히 흔들리고, 칠한 꽃잎 색의 꽃잎이 바람에 흩날린다 (새는 움직이지 않는다).
  // 꽃잎과 꽃술의 물감 번호만 가져가서 맞닿은 잎사귀와 지붕은 그대로 둔다
  'flower-birdhouse': {
    petals: {
      from: [
        [0.13, 0.17],
        [0.13, 0.77],
        [0.53, 0.72],
        [0.76, 0.735],
        [0.88, 0.775],
      ],
      amount: 1,
    },
    layers: [
      // 왼쪽 위 큰 분홍 꽃 (꽃잎 2·3·31, 꽃술 33)
      { box: [0.02, 0.08, 0.37, 0.34], numbers: [2, 3, 31, 33], motion: 'sway', amount: 1.5, pivot: [0.16, 0.32], speed: 0.5 },
      // 왼쪽 아래 큰 빨강 꽃 (꽃잎 2·3, 꽃술 25·32·33)
      { box: [0.04, 0.6, 0.47, 0.925], numbers: [2, 3, 25, 32, 33], motion: 'sway', amount: 2, pivot: [0.25, 0.91], speed: 0.45, phase: 0.55 },
      // 가운데 노랑 꽃 (꽃잎 7, 꽃술 21)
      { box: [0.475, 0.64, 0.705, 0.815], numbers: [7, 21], motion: 'sway', amount: 3.5, pivot: [0.545, 0.805], speed: 0.6, phase: 0.2 },
      // 오른쪽 보라·주황 꽃 (꽃잎 11·13, 꽃술 21)
      { box: [0.69, 0.67, 0.945, 0.86], numbers: [11, 13, 21], motion: 'sway', amount: 3.5, pivot: [0.76, 0.85], speed: 0.55, phase: 0.8 },
      // 위쪽 꽃봉오리 (2·3)
      { box: [0.29, 0.02, 0.42, 0.12], numbers: [2, 3], motion: 'sway', amount: 4, pivot: [0.31, 0.11], speed: 0.65, phase: 0.35 },
    ],
  },
  // 나비 둘이 팔랑이고, 고양이가 고개를 살짝살짝 움직이며(목은 리본과 몸에 붙어 있다), 꼬리를 살랑인다.
  // 나비를 먼저 가져가야 고양이 머리 네모 안에 든 나비 더듬이 끝이 머리에 딸려 가지 않는다
  'garden-kitten': {
    layers: [
      // 왼쪽 위 주황 나비 (날개 11, 무늬·몸통·더듬이 끝 13). 더듬이 선까지 함께 팔랑인다
      { box: [0.08, 0.095, 0.24, 0.285], numbers: [11, 13], motion: 'flutter', amount: 0.42, pivot: [0.162, 0.22], speed: 1.1, halo: 0.025 },
      // 오른쪽 분홍 나비 (날개 12, 무늬·몸통·더듬이 끝 14)
      { box: [0.825, 0.18, 0.965, 0.36], numbers: [12, 14], motion: 'flutter', amount: 0.42, pivot: [0.89, 0.288], speed: 1.25, phase: 0.4, halo: 0.025 },
      // 머리 (귀, 눈, 볼, 코, 입). 수염 선까지 함께 움직인다
      {
        box: [0.2, 0, 0.8, 0.535],
        motion: 'sway',
        amount: 2,
        pivot: [0.5, 0.52],
        speed: 0.6,
        halo: 0.04,
        stick: 0.12,
        stickTo: { numbers: [2, 5, 7], box: [0.25, 0.44, 0.78, 0.7] },
      },
      // 꼬리 (엉덩이와 한 칸이라 밑동 아래는 그대로 두고 위만 살랑인다. 몸과 맞닿은 곳은 붙어 있다)
      {
        box: [0.62, 0.525, 0.77, 0.87],
        numbers: [2],
        motion: 'wave',
        amount: 0.16,
        pivot: [0.7, 0.7],
        speed: 1.2,
        stick: 0.04,
        stickTo: { numbers: [2], box: [0.4, 0.5, 0.7, 0.9] },
      },
    ],
  },
  // 물방울(2)이 무리마다 박자를 달리해 떠오르고, 어룡이 머리에서 꼬리로 굽이치며 헤엄치고, 해초 넷이 살랑인다.
  // 물방울을 먼저 가져가야 어룡 네모 안의 물방울(어룡 배와 같은 물감)이 어룡에 딸려 가지 않는다
  'ocean-ichthyosaur': {
    layers: [
      { box: [0.8, 0.12, 0.94, 0.3], numbers: [2, 15], motion: 'rise', amount: 0.06, speed: 0.8 },
      // 올리브색 해초에 맞닿은 물방울은 테두리가 해초와 나뉘어 있어 떠오르면 테두리가 끊기므로 그대로 둔다
      { box: [0.84, 0.43, 0.93, 0.56], numbers: [2, 15], motion: 'rise', amount: 0.07, phase: 0.45, speed: 0.75 },
      { box: [0.78, 0.65, 0.94, 0.91], numbers: [2, 15], motion: 'rise', amount: 0.08, phase: 0.8, speed: 0.7 },
      // 어룡: 몸, 등지느러미, 꼬리, 지느러미, 눈 (머리 쪽 주둥이 끝을 축으로). 해초 끝(9·13)과 물보라(1)는 빼고
      {
        box: [0.06, 0.06, 0.94, 0.5],
        numbers: [2, 3, 5, 8, 10, 12, 19, 21, 23, 25, 27, 28],
        motion: 'swim',
        amount: 0.024,
        pivot: [0.9, 0.32],
        speed: 0.8,
      },
      // 왼쪽 연두 해초, 가운데 짙은 초록 해초 둘, 오른쪽 올리브색 해초 (밑동은 산호 뒤). 줄기 선까지 함께 살랑인다.
      // 잎 사이에 갇힌 물(1)도 함께 가져가야 그 물과 바다를 가르는 줄기가 찢어지지 않는다
      { box: [0.03, 0.32, 0.24, 0.66], numbers: [9, 26, 1], motion: 'wave', amount: 0.06, pivot: [0.15, 0.65], speed: 0.7, halo: 0.012 },
      { box: [0.22, 0.38, 0.4, 0.76], numbers: [13], motion: 'wave', amount: 0.06, pivot: [0.3, 0.76], speed: 0.65, phase: 0.3, halo: 0.012 },
      { box: [0.32, 0.48, 0.6, 0.81], numbers: [7, 1], motion: 'wave', amount: 0.06, pivot: [0.38, 0.8], speed: 0.6, phase: 0.6, halo: 0.012 },
      { box: [0.59, 0.54, 0.87, 0.88], numbers: [6, 26], motion: 'wave', amount: 0.055, pivot: [0.75, 0.88], speed: 0.68, phase: 0.15, halo: 0.012 },
    ],
  },
  // 함박눈이 내리고, 하늘에 그려 둔 눈송이(14)가 무리마다 박자를 달리해 내려앉으며, 강물(3)과 얼음 연못(13)에 빛이 일렁인다
  'winter-cabin': {
    snow: 0.8,
    billow: [3, 13],
    layers: [
      { box: [0, 0, 0.26, 0.21], numbers: [14], motion: 'fall', amount: 0.05, speed: 0.55 },
      { box: [0.26, 0, 0.52, 0.21], numbers: [14], motion: 'fall', amount: 0.05, phase: 0.5, speed: 0.6 },
      { box: [0.52, 0, 0.76, 0.21], numbers: [14], motion: 'fall', amount: 0.05, phase: 0.25, speed: 0.5 },
      { box: [0.76, 0, 1, 0.21], numbers: [14], motion: 'fall', amount: 0.05, phase: 0.75, speed: 0.58 },
    ],
  },
  // 칠한 꽃잎 색의 꽃잎이 여느 그림의 두 배쯤 바람에 흩날리고, 둘레의 작은 별(25·27) 여덟이 박자를 달리해 반짝반짝 갸웃거린다.
  // 모란은 잎사귀와 빈틈없이 맞닿아 있어 송이째 움직이지 않는다 (움직이면 맞닿은 선이 벌어진다)
  'rose-peony': {
    petals: {
      from: [
        [0.4663, 0.2612],
        [0.445, 0.38],
        [0.63, 0.56],
        [0.5068, 0.6782],
        [0.2676, 0.8726],
      ],
      amount: 1,
      many: 2,
    },
    layers: [
      { box: [0.17, 0.01, 0.235, 0.07], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 1.1, halo: 0.004 },
      { box: [0.955, 0.245, 1, 0.3], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 0.9, phase: 0.3, halo: 0.004 },
      { box: [0.095, 0.365, 0.14, 0.415], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 1.2, phase: 0.6, halo: 0.004 },
      { box: [0.955, 0.4, 0.995, 0.445], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 1, phase: 0.85, halo: 0.004 },
      { box: [0.02, 0.55, 0.06, 0.6], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 0.95, phase: 0.15, halo: 0.004 },
      { box: [0.955, 0.775, 1, 0.82], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 1.15, phase: 0.45, halo: 0.004 },
      { box: [0.015, 0.89, 0.06, 0.94], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 1.05, phase: 0.7, halo: 0.004 },
      { box: [0.315, 0.945, 0.36, 0.99], numbers: [25, 27], motion: 'wiggle', amount: 14, speed: 0.85, phase: 0.95, halo: 0.004 },
    ],
  },
  // 소용돌이치는 하늘(1·2·4·5·6·8·22·28)과 밀밭(3·7·17)이 바람에 일렁이고,
  // 사이프러스(짙은 초록·남색)가 밑동을 딛고 불꽃처럼 살랑인다
  'cypress-wheat': {
    billow: [1, 2, 4, 5, 6, 8, 22, 28, 3, 7, 17],
    layers: [
      {
        box: [0.69, 0, 0.99, 0.62],
        numbers: [10, 12, 13, 15, 16, 19, 21, 25, 27, 31],
        motion: 'wave',
        amount: 0.012,
        pivot: [0.84, 0.6],
        speed: 0.6,
        halo: 0.004,
      },
    ],
  },
  // 음표 둘이 박자를 달리해 까딱까딱 오르내리고, 하마가 발밑을 딛고 숨을 크게 쉬며 노래한다.
  // 음표를 먼저 가져가야 하마 네모 안에 걸친 오른쪽 음표가 하마에 딸려 가지 않는다
  'singing-hippo': {
    layers: [
      { box: [0.03, 0.2, 0.155, 0.345], numbers: [11], motion: 'leap', amount: 0.014, speed: 1.3, halo: 0.012 },
      { box: [0.8, 0.185, 0.955, 0.345], numbers: [10, 13], motion: 'leap', amount: 0.014, speed: 1.2, phase: 0.5, halo: 0.012 },
      // 하마 (몸, 귀, 입속, 혀, 이, 팔다리, 발톱, 꼬리)
      { box: [0.16, 0.04, 0.9, 0.99], motion: 'breathe', amount: 0.014, pivot: [0.45, 0.97], speed: 0.8, halo: 0.006 },
    ],
  },
  // 범고래가 물 위로 솟았다 내려앉고(눈의 반짝임까지 함께), 물방울이 무리마다 박자를 달리해 떠오르며,
  // 하트가 갸웃거리고, 눈꽃 셋이 천천히 돈다. 바닷물(2·7)에는 빛이 일렁인다.
  // 범고래를 먼저 가져가야 몸의 무늬(10)가 물방울에 딸려 가지 않는다
  'baby-orca': {
    billow: [2, 7],
    layers: [
      { box: [0.23, 0.255, 0.9, 0.68], numbers: [3, 4, 10], motion: 'leap', amount: 0.014, pivot: [0.56, 0.47], speed: 0.8, halo: 0.006 },
      { box: [0.26, 0.41, 0.45, 0.48], numbers: [1], motion: 'leap', amount: 0.014, pivot: [0.56, 0.47], speed: 0.8 },
      { box: [0.1, 0.15, 0.5, 0.52], numbers: [2, 3, 5, 10, 11, 12], motion: 'rise', amount: 0.05, speed: 0.75 },
      { box: [0.5, 0.15, 0.95, 0.52], numbers: [2, 3, 5, 10, 11, 12], motion: 'rise', amount: 0.05, phase: 0.5, speed: 0.7 },
      { box: [0.49, 0.145, 0.58, 0.235], numbers: [9], motion: 'wiggle', amount: 7, speed: 1.1 },
      { box: [0.31, 0.15, 0.42, 0.265], numbers: [1], motion: 'wiggle', amount: 10, speed: 0.5 },
      { box: [0.755, 0.2, 0.87, 0.315], numbers: [1], motion: 'wiggle', amount: 10, speed: 0.45, phase: 0.4 },
      { box: [0.17, 0.245, 0.265, 0.35], numbers: [1], motion: 'wiggle', amount: 10, speed: 0.55, phase: 0.7 },
    ],
  },
  // 칠한 꽃잎 색의 꽃잎이 여느 그림의 두 배쯤 흩날리고, 바구니 속 꽃 넷과 땅에 놓인 꽃 둘이 가운데를 축으로 살짝살짝 갸웃거리며,
  // 오른쪽 튤립이 꽃대를 축으로 흔들린다. 꽃잎의 물감 번호만 가져가서 맞닿은 잎사귀와 과일은 그대로 둔다
  'fruit-flower-basket': {
    petals: {
      from: [
        [0.3231, 0.2808],
        [0.4879, 0.4585],
        [0.19, 0.47],
        [0.14, 0.86],
        [0.715, 0.885],
      ],
      amount: 1,
      many: 2,
    },
    layers: [
      // 분홍 꽃 (꽃잎 14)
      { box: [0.26, 0.22, 0.5, 0.4], numbers: [14], motion: 'wiggle', amount: 1.5, pivot: [0.375, 0.31], speed: 0.6 },
      // 보라 꽃 (꽃잎 13)
      { box: [0.12, 0.42, 0.34, 0.6], numbers: [13], motion: 'wiggle', amount: 1.5, pivot: [0.235, 0.515], speed: 0.55, phase: 0.3 },
      // 가운데 노랑 꽃 (꽃잎 4, 꽃술 12)
      { box: [0.27, 0.37, 0.57, 0.595], numbers: [4, 12], motion: 'wiggle', amount: 1.5, pivot: [0.42, 0.48], speed: 0.5, phase: 0.65 },
      // 주황 꽃 (꽃잎 17)
      { box: [0.6, 0.3, 0.82, 0.48], numbers: [17], motion: 'wiggle', amount: 1.5, pivot: [0.71, 0.385], speed: 0.6, phase: 0.85 },
      // 왼쪽 아래 노랑·주황 꽃 (꽃잎 4·15, 꽃술 32)
      { box: [0.07, 0.72, 0.35, 0.94], numbers: [4, 15, 32], motion: 'wiggle', amount: 3, pivot: [0.21, 0.84], speed: 0.7, phase: 0.2 },
      // 오른쪽 아래 주황·분홍 꽃 (꽃잎 16·21)
      { box: [0.65, 0.75, 0.9, 0.95], numbers: [16, 21], motion: 'wiggle', amount: 3, pivot: [0.765, 0.855], speed: 0.65, phase: 0.55 },
      // 오른쪽 튤립 (4·15·16)
      { box: [0.85, 0.62, 0.96, 0.73], numbers: [4, 15, 16, 27], motion: 'sway', amount: 4, pivot: [0.9, 0.725], speed: 0.8, phase: 0.4 },
    ],
  },
  // 꽃과 잎이 모두 바람에 일렁이고(바탕 1 과 꽃술 13 은 그대로), 칠한 꽃잎 색의 꽃잎이 여느 그림의 두 배쯤 흩날린다
  'pastel-flowers': {
    billow: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14],
    petals: {
      from: [
        [0.6644, 0.1943],
        [0.2645, 0.1328],
        [0.6775, 0.3291],
        [0.5097, 0.6216],
        [0.456, 0.75],
      ],
      amount: 1,
      many: 2,
    },
  },
  // 냇물(2)이 다리와 꽃에 가리지 않은 곳에서만 일렁이고, 들꽃이 핀 자리(앞쪽 양 끝과 왼쪽 가장자리)에서만
  // 칠한 꽃잎 색의 꽃잎이 조금 흩날린다. 구름·산·마을은 움직이지 않는다
  'mountain-village': {
    billow: [2],
    billowIn: [
      // 멀리 굽이도는 물, 다리 왼쪽의 물
      [0.06, 0.5, 0.47, 0.57],
      [0.06, 0.57, 0.2, 0.68],
      // 다리 오른쪽의 물, 다리 아래쪽의 물
      [0.6, 0.72, 0.9, 0.83],
      [0.47, 0.8, 0.74, 1],
    ],
    petals: {
      from: [
        [0.9478, 0.8364],
        [0.9038, 0.874],
        [0.9292, 0.916],
        [0.2183, 0.916],
        [0.3516, 0.8723],
      ],
      amount: 1,
      many: 1.5,
      within: [
        [0.72, 0.72, 1, 1],
        [0.12, 0.8, 0.45, 1],
        [0, 0.58, 0.1, 0.78],
      ],
    },
  },
  // 밤하늘의 소용돌이(파랑·청록)가 일렁이고, 온전한 동그라미로 그려진 별 일곱이 저마다 다른 빠르기로 천천히 돌며,
  // 달은 숨 쉬듯 커졌다 작아진다. 별은 별빛 물감 번호만 가져가서 둘레의 하늘 붓자국은 그대로 둔다.
  // 별은 저마다 옆으로 살짝 긴 타원이라, 별의 테두리 타원(oval)을 따라 돌려 테두리는 제자리에 있고 속만 돌게 한다.
  // 그림 위쪽 끝에 걸려 잘린 별은 돌리면 잘린 자리가 함께 돌아 보이므로 그대로 두고,
  // 사이프러스는 별과 맞닿아 있어 흔들면 별빛이 번지므로 그대로 둔다
  'starry-night': {
    billow: [1, 2, 3, 4, 5, 8, 9, 10, 15, 19],
    layers: [
      { box: [0.38, 0.01, 0.435, 0.085], numbers: [23, 24], motion: 'spin', amount: 22, pivot: [0.407, 0.047], oval: [0.019, 0.031], phase: 0.9 },
      { box: [0.19, 0.1, 0.265, 0.215], numbers: [25, 34], motion: 'spin', amount: -18, pivot: [0.227, 0.158], oval: [0.032, 0.049], phase: 0.2 },
      { box: [0.665, 0.145, 0.76, 0.285], numbers: [23, 24, 26], motion: 'spin', amount: 16, pivot: [0.712, 0.215], oval: [0.04, 0.064], phase: 0.15 },
      { box: [0.285, 0.275, 0.345, 0.36], numbers: [12, 34], motion: 'spin', amount: -22, pivot: [0.316, 0.317], oval: [0.024, 0.036], phase: 0.8 },
      { box: [0.275, 0.44, 0.405, 0.62], numbers: [11, 39], motion: 'spin', amount: 12, pivot: [0.3395, 0.531], oval: [0.0555, 0.081], phase: 0.45 },
      { box: [0.09, 0.425, 0.16, 0.53], numbers: [23, 24], motion: 'spin', amount: 20, pivot: [0.126, 0.4765], oval: [0.028, 0.0435], phase: 0.6 },
      { box: [0.012, 0.408, 0.064, 0.487], numbers: [23, 48], motion: 'spin', amount: -20, pivot: [0.038, 0.4475], oval: [0.019, 0.0315], phase: 0.3 },
      // 달무리(12), 달빛(11), 초승달(31)
      { box: [0.795, 0, 1, 0.335], numbers: [11, 12, 31], motion: 'breathe', amount: 0.025, pivot: [0.905, 0.165], speed: 0.6, phase: 0.2 },
    ],
  },
  // 연못의 물(파랑·청록)이 일렁이고, 다리 근처(그림 위쪽 절반)에서만 버드나무와 수풀 색의 작은 나뭇잎이 흩날린다.
  // 수련과 수련 잎은 그대로 떠 있다
  'water-lily-bridge': {
    billow: [1, 2, 9, 15, 22, 28, 33, 37],
    petals: {
      from: [
        [0.3018, 0.1531],
        [0.1064, 0.1356],
        [0.0874, 0.5424],
        [0.6069, 0.1321],
        [0.9097, 0.4794],
      ],
      amount: 1,
      many: 1.5,
      within: [[0.08, 0.06, 1, 0.54]],
    },
  },
  // 하늘(1·2·4·7·11)과 안개 바다의 파도(1·3·5·10·17·25)만 일렁인다. 방랑자와 바위, 먼 산은 움직이지 않는다.
  // 하늘과 같은 물감(2)을 쓴 먼 산이 함께 일렁이지 않게, 하늘과 안개 바다의 자리를 네모로 정한다
  'wanderer-fog-sea': {
    billow: [1, 2, 3, 4, 5, 7, 10, 11, 17, 25],
    billowIn: [
      [0, 0, 1, 0.29],
      [0.55, 0.29, 1, 0.335],
      [0, 0.44, 1, 0.92],
    ],
  },
  // 불타는 하늘(4·6·9·10·13·19·20)이 일렁이고, 절규하는 사람(옷 7·12, 얼굴과 손 21·23·39)도 함께 일렁인다
  'the-scream': {
    billow: [4, 6, 9, 10, 13, 19, 20, 7, 12, 21, 23, 39],
  },
  // 거북이가 살짝씩 위아래로 오르내리고(눈의 반짝임까지 통째로), 해(3)가 일렁인다
  // 큰 파도가 크게 출렁인다 (물과 물거품만: 배, 후지산, 구름은 그대로)
  // 물거품 그늘이 하늘과 같은 물감이라, 파도가 있는 자리 안에서만 일렁이게 한다
  'great-wave': {
    billow: [1, 2, 3, 4, 8, 12, 13, 18, 19, 25, 27],
    billowBy: 2.2,
    billowIn: [
      [0, 0.06, 0.42, 1],
      [0.42, 0.14, 0.73, 0.47],
      [0.42, 0.57, 1, 1],
    ],
  },
  // 호수의 물결이 일렁인다 (마을, 배, 나무, 하늘은 그대로)
  'lakeside-village': {
    billow: [2, 3, 4, 5, 8, 15, 18, 37, 38, 43, 47],
  },
  // 하늘과 양옆의 나무가 함께 일렁이고, 단풍잎이 많이 흩날린다 (담, 돌길, 석관, 사람은 그대로)
  // 나무와 하늘이 물감을 거의 다 쓰므로 물감을 모두 넣고, 담 위쪽까지만 일렁이게 한다
  'autumn-alyscamps': {
    billow: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50],
    billowIn: [[0, 0, 1, 0.6]],
    // 나무가 크게 출렁이면 어지러워서, 살랑이는 정도로 줄인다
    billowBy: 0.45,
    petals: {
      from: [
        [0.2551, 0.1348],
        [0.2799, 0.2158],
        [0.5049, 0.4199],
        [0.554, 0.8662],
        [0.4957, 0.5498],
      ],
      amount: 1,
      many: 3,
      shape: 'maple',
    },
  },
  // 함박눈이 내리고 하늘만 일렁인다 (건물, 나무, 마차, 사람은 그대로)
  // 하늘의 물감이 건물 벽에도 쓰여서, 지붕 위쪽 하늘 자리 안에서만 일렁이게 한다
  'winter-boulevard': {
    snow: 0.8,
    billow: [2, 3, 5, 8, 9, 16, 22, 23],
    billowIn: [
      [0, 0, 1, 0.1],
      [0.08, 0.1, 1, 0.19],
      [0.22, 0.19, 1, 0.26],
      [0.45, 0.26, 1, 0.33],
      [0.6, 0.33, 1, 0.4],
      [0.66, 0.4, 1, 0.5],
    ],
  },
  // 밀밭이 바람에 일렁이고, 오른쪽 나무 둘레로 나뭇잎이 흩날린다 (하늘, 집, 길, 사람은 그대로)
  'wheat-field-road': {
    billow: [2, 8, 20],
    petals: {
      from: [
        [0.724, 0.0972],
        [0.6115, 0.1807],
        [0.5775, 0.332],
        [0.8051, 0.2959],
        [0.8437, 0.8179],
      ],
      amount: 1,
      many: 1.5,
      within: [[0.45, 0.02, 1, 0.95]],
    },
  },
  // 정글에 비가 쏟아지고, 가끔 번개가 번쩍인다 (일렁이는 것은 없다)
  'tiger-storm': {
    rain: 1,
    lightning: 1,
  },
  // 웅크린 산토끼가 위아래로 숨을 쉰다. 수염이 흰 바탕 칸 위의 선이라, 바탕까지 그림 전체를 함께 움직인다 (수염이 잘리지 않게)
  'young-hare': {
    layers: [{ box: [0, 0, 1, 1], motion: 'breathe', amount: 0.03, pivot: [0.5, 0.92], speed: 0.8 }],
  },
  // 뜨거운 볕 아래의 해바라기: 그림 전체가 아지랑이처럼 이글거린다
  sunflowers: { shimmer: 0.7 },
  'sunny-turtle': {
    billow: [3],
    layers: [{ box: [0.03, 0.32, 1, 0.99], motion: 'leap', amount: 0.012, pivot: [0.5, 0.66], speed: 0.9, halo: 0.008 }],
  },
};

export function aliveRecipe(paintingId: string): AliveRecipe | null {
  return ALIVE_RECIPES[paintingId] ?? null;
}

/** 일렁임 지도의 긴 변. 움직임은 부드럽게 퍼지므로 그림보다 훨씬 작아도 된다. */
const MASK_SIZE = 512;
/**
 * 층 지도의 긴 변. 층의 가장자리가 그대로 보이는 경계가 되므로 일렁임 지도보다 촘촘해야 한다
 * (512 면 꼬리와 몸이 맞닿은 선이 계단처럼 깨진다).
 */
const LAYER_SIZE = 1024;
/** 뒤 배경의 긴 변 (층이 비켜난 좁은 자리에만 보이므로 거칠어도 된다) */
const BACK_SIZE = 512;
/** 일렁이는 칸의 테두리에서 움직임이 잦아드는 폭 (움직임 지도 픽셀) */
const MASK_SOFTEN = 6;
/** 그림 가장자리에서 이만큼(그림 너비 비율)은 일렁이지 않고, 그 안쪽으로 EDGE_SOFTEN 만큼에 걸쳐 움직임이 살아난다 */
const EDGE_STILL = 0.01;
const EDGE_SOFTEN = 0.03;
/**
 * 층을 칸 둘레로 넓히는 폭 (움직임 지도 픽셀).
 * 칸 지도는 테두리 선을 이웃한 두 칸이 반씩 나눠 가지므로, 선 전체가 층과 함께 움직이게 바깥 반쪽까지 가져간다.
 */
const LAYER_GROW = 3;
/** 층은 이만큼까지 (셰이더의 배열 크기) */
const MAX_LAYERS = 8;
/** 층 지도의 값: 층 번호 × 이 값 (가까운 값으로 읽는다) */
const LAYER_STEP = 16;

const MOTION_KIND: Record<AliveMotion, number> = { float: 0, sway: 1, breathe: 2, wiggle: 3, leap: 4, rise: 5, fall: 6, flutter: 7, wave: 8, swim: 9, spin: 10 };
/** 붙어 있는 층(stick)은 움직임 종류에 이 값을 더해 셰이더에 알린다 (움직임 종류보다 커야 한다) */
const STICK_FLAG = 16;

/** 층 지도와 층마다의 움직임 */
export interface AliveLayers {
  /** 층 번호 (0 = 층 없음). 그림과 같은 방향, MASK_SIZE 크기 */
  ids: Uint8Array;
  width: number;
  height: number;
  texture: THREE.Texture;
  /** 층마다 (종류, 세기, 빠르기, 박자) */
  move: THREE.Vector4[];
  /** 층마다 축 (텍스처 uv: 아래가 0) */
  pivot: THREE.Vector2[];
  /** 층마다 도는 테두리 타원의 반지름 (텍스처 uv). 없으면 0 */
  oval: THREE.Vector2[];
}

/** 살아 있는 그림에 쓰는 지도들 */
export interface AliveMaps {
  /** R = 일렁이는 세기 (0~1, 테두리로 갈수록 0), G = 안개가 끼는 세기. 없으면 일렁이지 않는다 */
  flow: THREE.Texture | null;
  /** 일렁이는 크기의 배수 */
  billowBy: number;
  layers: AliveLayers | null;
  /** 그림의 가로 / 세로 */
  aspect: number;
  /** 그림 위로 내리는 함박눈의 짙기 (0 이면 내리지 않는다) */
  snow: number;
  /** 빗줄기의 짙기 (0 이면 내리지 않는다) */
  rain: number;
  /** 번개가 번쩍일 때의 밝기 (0 이면 치지 않는다) */
  lightning: number;
  /** 아지랑이처럼 이글거리는 세기 (0 이면 이글거리지 않는다) */
  shimmer: number;
  /** 흩날리는 꽃잎: 색을 가져올 자리 (텍스처 uv: 아래가 0) 와 짙기. 없으면 날리지 않는다 */
  petals: { from: THREE.Vector2[]; amount: number; many: number; maple: boolean; within: THREE.Vector4[] } | null;
}

interface RegionMap {
  ids: Uint8ClampedArray;
  width: number;
  height: number;
}

async function loadRegions(base: string): Promise<RegionMap> {
  const bitmap = await fetch(`${base}regions.png`)
    .then((r) => r.blob())
    .then((b) => createImageBitmap(b));
  // 칸 지도는 칸 ID 를 색으로 적어 두었으므로 섞지 않고 그대로 읽는다
  const src = document.createElement('canvas');
  src.width = bitmap.width;
  src.height = bitmap.height;
  const ctx = src.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { ids: ctx.getImageData(0, 0, src.width, src.height).data, width: src.width, height: src.height };
}

const cellAt = (map: RegionMap, i: number) => map.ids[i * 4] | (map.ids[i * 4 + 1] << 8);

/** 지도 크기 (그림 비율 그대로, 긴 변이 size) */
function maskSize(map: RegionMap, size = MASK_SIZE): { w: number; h: number; scale: number } {
  const scale = size / Math.max(map.width, map.height);
  return { w: Math.max(1, Math.round(map.width * scale)), h: Math.max(1, Math.round(map.height * scale)), scale };
}

/** 움직임 지도의 한 칸이 가리키는 그림의 칸 */
function sampleCell(map: RegionMap, x: number, y: number, scale: number): number {
  const sx = Math.min(map.width - 1, Math.floor((x + 0.5) / scale));
  const sy = Math.min(map.height - 1, Math.floor((y + 0.5) / scale));
  return cellAt(map, sy * map.width + sx);
}

export async function buildAliveMaps(paintingId: string, recipe: AliveRecipe): Promise<AliveMaps> {
  const base = `${import.meta.env.BASE_URL}paintings/${paintingId}/`;
  const needsMeta = (recipe.billow?.length ?? 0) > 0 || (recipe.layers ?? []).some((l) => l.numbers?.length);
  const [map, meta] = await Promise.all([loadRegions(base), needsMeta ? (fetch(`${base}meta.json`).then((r) => r.json()) as Promise<PaintingMeta>) : null]);
  const flow = recipe.billow?.length || recipe.mistFrom !== undefined ? buildFlow(map, recipe, meta) : null;
  const layers = recipe.layers?.length ? buildLayers(map, recipe.layers, meta) : null;
  return {
    flow,
    billowBy: Math.max(0, Math.min(BILLOW_BY_MAX, recipe.billowBy ?? 1)),
    layers,
    aspect: map.width / map.height,
    snow: Math.max(0, Math.min(1, recipe.snow ?? 0)),
    rain: Math.max(0, Math.min(1, recipe.rain ?? 0)),
    lightning: Math.max(0, Math.min(1, recipe.lightning ?? 0)),
    shimmer: Math.max(0, Math.min(1, recipe.shimmer ?? 0)),
    petals: alivePetals(recipe),
  };
}

/** 일렁임을 가장 크게 키울 수 있는 배수 (더 키우면 칸의 결이 찢어져 보인다) */
const BILLOW_BY_MAX = 3;

/** 꽃잎의 수를 가장 많이 늘릴 수 있는 배수 (더 늘리면 그림이 꽃잎에 가려진다) */
const PETALS_MANY_MAX = 3;

/** 흩날릴 꽃잎 (색을 가져올 자리를 텍스처 uv 로 바꾼다) */
export function alivePetals(recipe: AliveRecipe): AliveMaps['petals'] {
  const p = recipe.petals;
  if (!p?.from.length || p.amount <= 0) return null;
  return {
    from: p.from.map(([x, y]) => new THREE.Vector2(x, 1 - y)),
    amount: Math.min(1, p.amount),
    many: Math.max(0, Math.min(PETALS_MANY_MAX, p.many ?? 1)),
    maple: p.shape === 'maple',
    // 네모도 텍스처 uv 로: (왼쪽, 아래, 오른쪽, 위)
    within: (p.within ?? []).map(([l, t, r, b]) => new THREE.Vector4(l, 1 - b, r, 1 - t)),
  };
}

function buildFlow(map: RegionMap, recipe: AliveRecipe, meta: PaintingMeta | null): THREE.Texture {
  const billow = new Set(recipe.billow ?? []);
  const moving = new Set<number>();
  for (const r of meta?.regions ?? []) if (billow.has(r.number)) moving.add(r.id);

  const { w, h, scale } = maskSize(map);
  const raw = document.createElement('canvas');
  raw.width = w;
  raw.height = h;
  const rctx = raw.getContext('2d')!;
  const img = rctx.createImageData(w, h);
  const mistFrom = recipe.mistFrom ?? 2;
  const within = recipe.billowIn?.length ? recipe.billowIn : null;
  for (let y = 0; y < h; y++) {
    // 안개: 정한 높이부터 조금씩 짙어진다
    const mist = Math.max(0, Math.min(1, (y / h - mistFrom) / 0.18));
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const here = !within || within.some(([l, t, r, b]) => x / w >= l && x / w <= r && y / h >= t && y / h <= b);
      img.data[k] = here && moving.has(sampleCell(map, x, y, scale)) ? 255 : 0;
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
    // 그림 가장자리는 움직이지 않는다: 그림을 두른 테두리 선이 휘거나, 그림 밖을 읽어 가장자리가 번지지 않게
    const p = k >> 2;
    const toEdge = Math.min(p % w, w - 1 - (p % w), Math.floor(p / w), h - 1 - Math.floor(p / w)) / w;
    const away = Math.max(0, Math.min(1, (toEdge - EDGE_STILL) / EDGE_SOFTEN));
    out[k] = out[k] ? Math.round(inner * away * 255) : 0;
  }
  rctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(raw);
  // 세기만 담은 값이므로 색 공간을 바꾸지 않는다
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

/** 칸마다 차지한 네모 (그림 픽셀) */
function cellBoxes(map: RegionMap): { minX: Int32Array; minY: Int32Array; maxX: Int32Array; maxY: Int32Array } {
  let top = 0;
  for (let i = 0; i < map.width * map.height; i++) top = Math.max(top, cellAt(map, i));
  const minX = new Int32Array(top + 1).fill(map.width);
  const minY = new Int32Array(top + 1).fill(map.height);
  const maxX = new Int32Array(top + 1).fill(-1);
  const maxY = new Int32Array(top + 1).fill(-1);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const id = cellAt(map, y * map.width + x);
      if (x < minX[id]) minX[id] = x;
      if (x > maxX[id]) maxX[id] = x;
      if (y < minY[id]) minY[id] = y;
      if (y > maxY[id]) maxY[id] = y;
    }
  }
  return { minX, minY, maxX, maxY };
}

/** 층 지도를 만든다: 네모 안에 통째로 들어가는 칸을 층마다 가져가고, 둘레로 조금 넓힌다 */
export function layerIdsFor(
  map: RegionMap,
  layers: AliveLayer[],
  /** 칸마다의 물감 번호 (numbers 로 고르는 층이 있을 때) */
  numberOf: ReadonlyMap<number, number> = new Map(),
): { ids: Uint8Array; weight: Uint8Array; width: number; height: number } {
  const boxes = cellBoxes(map);
  const owner = new Uint8Array(boxes.minX.length);
  layers.slice(0, MAX_LAYERS).forEach((layer, k) => {
    const [l, t, r, b] = layer.box;
    const numbers = layer.numbers?.length ? new Set(layer.numbers) : null;
    for (let id = 1; id < owner.length; id++) {
      if (owner[id] || boxes.maxX[id] < 0) continue;
      if (numbers && !numbers.has(numberOf.get(id) ?? -1)) continue;
      const inside =
        boxes.minX[id] >= l * map.width && boxes.maxX[id] <= r * map.width && boxes.minY[id] >= t * map.height && boxes.maxY[id] <= b * map.height;
      if (inside) owner[id] = k + 1;
    }
  });

  const { w, h, scale } = maskSize(map, LAYER_SIZE);
  const ids = new Uint8Array(w * h);
  /** 층 지도 한 칸마다 그림의 칸 (stickTo 로 붙을 칸을 찾는다) */
  const cells = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cell = sampleCell(map, x, y, scale);
      cells[y * w + x] = cell;
      ids[y * w + x] = owner[cell];
    }
  }

  // 둘레로 넓힌다: 층이 없는 자리로만, 가장 가까운 층이 가져간다 (선의 바깥 반쪽과 햇살 같은 둘레의 선)
  const grow = Math.round((LAYER_GROW * w) / MASK_SIZE);
  const reach = layers.slice(0, MAX_LAYERS).map((layer) => grow + Math.round((layer.halo ?? 0) * w));
  // halo 는 수염·더듬이처럼 바탕에 그린 선을 가져가려는 것이다. 움직이지 않는 다른 칸(꽃, 잎)의 테두리 선까지
  // 가져가면 그 선만 움직여 찢어지므로, halo 로 넓힐 때는 그런 테두리 가까이에서 멈춘다
  const blocked = reach.some((r) => r > grow) ? nearStillEdges(cells, owner, w, h, grow) : null;
  const dist = new Int32Array(w * h).fill(-1);
  let queue: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (ids[i]) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  for (let step = 1; queue.length; step++) {
    const next: number[] = [];
    for (const i of queue) {
      const layer = ids[i];
      if (step > reach[layer - 1]) continue;
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (dist[j] >= 0) continue;
          if (step > grow && blocked?.[j]) continue;
          dist[j] = step;
          ids[j] = layer;
          next.push(j);
        }
      }
    }
    queue = next;
  }
  const numberAt = (i: number) => numberOf.get(cells[i]) ?? -1;
  return { ids, weight: stickWeights(ids, w, h, layers, numberAt), width: w, height: h };
}

/**
 * 움직이지 않는 칸끼리 맞닿은 테두리에서 within 안쪽인 자리 (그 테두리 선이 그려진 자리).
 * 층의 칸과 맞닿은 테두리는 치지 않는다 (그 선은 층과 함께 움직여야 한다)
 */
function nearStillEdges(cells: Uint16Array, owner: Uint8Array, w: number, h: number, within: number): Uint8Array {
  const still = (i: number) => !owner[cells[i]];
  const edge = (i: number) => {
    const x = i % w;
    const c = cells[i];
    if (!still(i)) return false;
    return (
      (x > 0 && cells[i - 1] !== c && still(i - 1)) ||
      (x < w - 1 && cells[i + 1] !== c && still(i + 1)) ||
      (i >= w && cells[i - w] !== c && still(i - w)) ||
      (i < w * (h - 1) && cells[i + w] !== c && still(i + w))
    );
  };
  const dist = distanceFrom(edge, w, h, within + 1);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = dist[i] <= within ? 1 : 0;
  return out;
}

/** 거리 지도: from 인 자리에서 몇 칸 떨어졌는가 (limit 까지만 잰다. 그보다 멀면 limit) */
function distanceFrom(from: (i: number) => boolean, w: number, h: number, limit: number): Int32Array {
  const dist = new Int32Array(w * h).fill(limit);
  let queue: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (from(i)) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  for (let step = 1; queue.length && step < limit; step++) {
    const next: number[] = [];
    for (const i of queue) {
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (dist[j] <= step) continue;
          dist[j] = step;
          next.push(j);
        }
      }
    }
    queue = next;
  }
  return dist;
}

/**
 * 움직임의 무게 (0~255): 붙어 있는 층(stick)은 다른 층(stickTo 가 있으면 그 번호의 칸)과 맞닿은 곳에서 0,
 * 멀어질수록 255. 층이 옮겨 갈 수 있는 둘레까지 적는다 (셰이더는 지금 그리는 자리의 무게를 읽는다). 나머지는 255.
 */
function stickWeights(ids: Uint8Array, w: number, h: number, layers: AliveLayer[], numberAt: (i: number) => number): Uint8Array {
  const weight = new Uint8Array(w * h).fill(255);
  layers.slice(0, MAX_LAYERS).forEach((layer, k) => {
    if (!layer.stick) return;
    const id = k + 1;
    const falloff = Math.max(1, Math.round(layer.stick * w));
    const to = layer.stickTo;
    const toNumbers = new Set(to?.numbers ?? []);
    const [l, t, r, b] = to?.box ?? [0, 0, 1, 1];
    const inBox = (i: number) => {
      const x = (i % w) / w;
      const y = Math.floor(i / w) / h;
      return x >= l && x <= r && y >= t && y <= b;
    };
    const anchor = to ? (i: number) => ids[i] !== id && toNumbers.has(numberAt(i)) && inBox(i) : (i: number) => ids[i] !== 0 && ids[i] !== id;
    const fromOthers = distanceFrom(anchor, w, h, falloff);
    const nearMe = distanceFrom((i) => ids[i] === id, w, h, falloff);
    for (let i = 0; i < weight.length; i++) {
      if (nearMe[i] < falloff) weight[i] = Math.round((255 * fromOthers[i]) / falloff);
    }
  });
  return weight;
}

function buildLayers(map: RegionMap, layers: AliveLayer[], meta: PaintingMeta | null): AliveLayers {
  const numberOf = new Map((meta?.regions ?? []).map((r) => [r.id, r.number]));
  const { ids, weight, width, height } = layerIdsFor(map, layers, numberOf);
  const data = new Uint8Array(width * height * 4);
  // 텍스처는 아래 줄부터 올라가므로 위아래를 뒤집어 담는다 (그림 텍스처와 같은 uv 로 읽게)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = ((height - 1 - y) * width + x) * 4;
      data[k] = ids[y * width + x] * LAYER_STEP;
      data[k + 1] = weight[y * width + x];
      data[k + 3] = 255;
    }
  }
  // 층 번호는 섞이면 안 되므로 가까운 값으로 읽는다
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  const used = layers.slice(0, MAX_LAYERS);
  return {
    ids,
    width,
    height,
    texture,
    // 붙어 있는 층은 종류에 STICK_FLAG 를 더해 알린다
    move: used.map((l) => new THREE.Vector4(MOTION_KIND[l.motion] + (l.stick ? STICK_FLAG : 0), l.motion === 'sway' || l.motion === 'wiggle' || l.motion === 'spin' ? THREE.MathUtils.degToRad(l.amount) : l.amount, l.speed ?? 1, (l.phase ?? 0) * Math.PI * 2)),
    pivot: used.map((l) => {
      const [x, y] = l.pivot ?? [(l.box[0] + l.box[2]) / 2, (l.box[1] + l.box[3]) / 2];
      return new THREE.Vector2(x, 1 - y);
    }),
    oval: used.map((l) => new THREE.Vector2(l.oval?.[0] ?? 0, l.oval?.[1] ?? 0)),
  };
}

/**
 * 층을 걷어 낸 "뒤 배경": 층이 있던 자리를 그 층 밖의 가장 가까운 색으로 메운다.
 * - 층마다 따로 메운다. 꼬리 뒤는 풀이 아니라 맞닿은 고양이 몸의 털 색으로 메워져야 하기 때문이다.
 * - 선(어두운 색)은 옮기지 않는다. 선 색이 번지면 비켜난 자리에 검은 얼룩이 남는다.
 * 아이가 칠한 색으로 만들어야 하므로 그림마다(걸 때마다) 만든다.
 */
export function backgroundBehind(image: CanvasImageSource, layers: AliveLayers): THREE.Texture {
  // 층 지도를 뒤 배경 크기로 줄여 읽는다
  const shrink = Math.max(1, Math.round(Math.max(layers.width, layers.height) / BACK_SIZE));
  const w = Math.max(1, Math.floor(layers.width / shrink));
  const h = Math.max(1, Math.floor(layers.height / shrink));
  const ids = new Uint8Array(w * h);
  // 줄인 한 칸에 층이 조금이라도 걸치면 층으로 본다 (층 가장자리에 원래 그림이 비쳐 남지 않게)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let id = 0;
      for (let dy = 0; dy < shrink && !id; dy++) for (let dx = 0; dx < shrink && !id; dx++) id = layers.ids[(y * shrink + dy) * layers.width + x * shrink + dx];
      ids[y * w + x] = id;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;
  const original = px.slice();
  const dark = new Uint8Array(w * h);
  for (let i = 0; i < dark.length; i++) {
    const o = i * 4;
    dark[i] = 0.299 * original[o] + 0.587 * original[o + 1] + 0.114 * original[o + 2] < LINE_LUMA ? 1 : 0;
  }
  // 선 바로 옆도 색의 출처로 쓰지 않는다: 선 가장자리의 흐린 회색이 옮겨 가면 비켜난 자리에 회색 줄무늬가 진다
  const nearDark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let near = 0;
      for (let dy = -1; dy <= 1 && !near; dy++) {
        for (let dx = -1; dx <= 1 && !near; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && dark[ny * w + nx]) near = 1;
        }
      }
      nearDark[y * w + x] = near;
    }
  }
  const from = new Int32Array(w * h);
  for (let layer = 1; layer <= layers.move.length; layer++) {
    // 이 층 밖의 밝은 자리가 색의 출처다. 거기서부터 한 겹씩 층 안으로 (선 자리는 지나가기만 한다)
    from.fill(-1);
    let queue: number[] = [];
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== layer && !nearDark[i]) {
        from[i] = i;
        queue.push(i);
      }
    }
    while (queue.length) {
      const next: number[] = [];
      for (const i of queue) {
        const x = i % w;
        const y = (i - x) / w;
        for (const [dx, dy] of NEIGHBORS) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (from[j] >= 0) continue;
          from[j] = from[i];
          next.push(j);
        }
      }
      queue = next;
    }
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== layer || from[i] < 0) continue;
      const o = from[i] * 4;
      px[i * 4] = original[o];
      px[i * 4 + 1] = original[o + 1];
      px[i * 4 + 2] = original[o + 2];
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 이보다 어두우면 선으로 본다 (뒤 배경에 옮기지 않는다) */
const LINE_LUMA = 90;

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** 움직임 지도를 그림마다 한 번만 만든다. */
export class AliveMaskCache {
  private readonly cache = new Map<string, Promise<AliveMaps | null>>();

  get(paintingId: string): Promise<AliveMaps | null> {
    const recipe = aliveRecipe(paintingId);
    if (!recipe) return Promise.resolve(null);
    let entry = this.cache.get(paintingId);
    if (!entry) {
      entry = buildAliveMaps(paintingId, recipe).catch((e: unknown) => {
        console.warn('살아 있는 그림의 움직임 지도를 만들지 못했습니다.', e);
        this.cache.delete(paintingId);
        return null;
      });
      this.cache.set(paintingId, entry);
    }
    return entry;
  }

  dispose(): void {
    for (const entry of this.cache.values())
      void entry.then((maps) => {
        maps?.flow?.dispose();
        maps?.layers?.texture.dispose();
      });
    this.cache.clear();
  }
}

/** 살아 있는 그림들이 함께 쓰는 시각 (초). 전시관이 보일 때만 흐른다. */
export interface AliveClock {
  value: number;
}

/**
 * 그림 머티리얼이 텍스처를 읽는 자리를 바꿔 그림 속을 움직인다.
 * @param image 그림 텍스처의 원본 (층이 비켜난 자리를 메울 뒤 배경을 여기서 만든다)
 * @returns 그림을 내릴 때 함께 치울 것들
 */
export function animatePicture(
  material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial,
  maps: AliveMaps,
  clock: AliveClock,
  seed: number,
  image: CanvasImageSource,
): { dispose(): void }[] {
  const trash: { dispose(): void }[] = [];
  const back = maps.layers ? backgroundBehind(image, maps.layers) : null;
  if (back) trash.push(back);
  const defines: Record<string, string> = {};
  if (maps.flow) defines.ALIVE_FLOW = '';
  if (maps.layers) defines.ALIVE_LAYERS = String(maps.layers.move.length);
  if (maps.snow > 0) defines.ALIVE_SNOW = '';
  if (maps.rain > 0) defines.ALIVE_RAIN = '';
  if (maps.lightning > 0) defines.ALIVE_LIGHTNING = '';
  if (maps.shimmer > 0) defines.ALIVE_SHIMMER = '';
  if (maps.petals) defines.ALIVE_PETALS = String(maps.petals.from.length);
  if (maps.petals?.maple) defines.ALIVE_PETAL_MAPLE = '';
  if (maps.petals?.within.length) defines.ALIVE_PETAL_IN = String(maps.petals.within.length);
  material.defines = { ...material.defines, ...defines };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAliveTime = clock;
    shader.uniforms.uAliveSeed = { value: seed };
    shader.uniforms.uAliveAspect = { value: maps.aspect };
    if (maps.snow > 0) shader.uniforms.uAliveSnow = { value: maps.snow };
    if (maps.rain > 0) shader.uniforms.uAliveRain = { value: maps.rain };
    if (maps.lightning > 0) shader.uniforms.uAliveLightning = { value: maps.lightning };
    if (maps.shimmer > 0) shader.uniforms.uAliveShimmer = { value: maps.shimmer };
    if (maps.petals) {
      shader.uniforms.uAlivePetals = { value: maps.petals.amount };
      shader.uniforms.uAlivePetalMany = { value: maps.petals.many };
      if (maps.petals.within.length) shader.uniforms.uAlivePetalIn = { value: maps.petals.within };
      shader.uniforms.uAlivePetalFrom = { value: maps.petals.from };
    }
    if (maps.flow) {
      shader.uniforms.uAliveMask = { value: maps.flow };
      shader.uniforms.uAliveBillowBy = { value: maps.billowBy };
    }
    if (maps.layers && back) {
      shader.uniforms.uAliveLayers = { value: maps.layers.texture };
      shader.uniforms.uAliveBack = { value: back };
      shader.uniforms.uLayerMove = { value: maps.layers.move };
      shader.uniforms.uLayerPivot = { value: maps.layers.pivot };
      shader.uniforms.uLayerOval = { value: maps.layers.oval };
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ALIVE_GLSL}`)
      .replace('#include <map_fragment>', ALIVE_MAP_FRAGMENT);
  };
  // 살아 있는 그림끼리는 같은 셰이더를 쓰고 (층 수 같은 차이는 defines 가 가른다), 보통 그림과는 다른 셰이더를 쓴다
  material.customProgramCacheKey = () => 'alive-picture-v4';
  material.needsUpdate = true;
  return trash;
}

const ALIVE_GLSL = /* glsl */ `
uniform float uAliveTime;
uniform float uAliveSeed;
uniform float uAliveAspect;

#ifdef ALIVE_FLOW
uniform sampler2D uAliveMask;
uniform float uAliveBillowBy;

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
#endif

#ifdef ALIVE_SNOW
uniform float uAliveSnow;

float aliveSnowHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

/**
 * 함박눈 한 겹: 그림을 정사각 칸으로 나눠 칸마다 눈송이 하나를 둘지 정하고, 세로줄마다 빠르기를 달리해 내린다.
 * x = 눈송이 속 (흰색), y = 눈송이 둘레 (흰 바탕에서도 보이게 옅은 하늘색 테)
 */
vec2 aliveSnowLayer(vec2 uv, float scale, float speed, float t, float size, float density) {
  vec2 p = vec2(uv.x * uAliveAspect, uv.y) * scale;
  float col = floor(p.x);
  p.y += t * speed * (0.75 + 0.5 * aliveSnowHash(vec2(col, scale))) + aliveSnowHash(vec2(col, 1.7)) * 13.0;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float h = aliveSnowHash(cell + scale);
  if (h > density) return vec2(0.0);
  vec2 c = vec2(0.3 + 0.4 * aliveSnowHash(cell + 3.1), 0.3 + 0.4 * aliveSnowHash(cell + 7.7));
  c.x += sin(t * 1.1 + h * 40.0) * 0.12;
  float d = length(f - c);
  float r = size * (0.7 + 0.6 * aliveSnowHash(cell + 5.3));
  float core = 1.0 - smoothstep(r * 0.6, r, d);
  float ring = smoothstep(r * 0.6, r, d) * (1.0 - smoothstep(r, r * 1.45, d));
  return vec2(core, ring);
}
#endif

#ifdef ALIVE_RAIN
uniform float uAliveRain;

float aliveRainHash(vec2 p) {
  return fract(sin(dot(p, vec2(91.7, 247.3))) * 43758.5453);
}

/**
 * 빗줄기 한 겹: 그림을 비스듬히 기울인 가는 세로줄로 나눠, 줄마다 빠르기를 달리해 짧은 빗금을 내려보낸다.
 * 바람에 왼쪽 아래로 기울어 내린다. 돌려주는 값은 빗줄기의 짙기 (0~1)
 */
float aliveRainLayer(vec2 uv, float columns, float rows, float speed, float t, float density) {
  vec2 p = vec2((uv.x * uAliveAspect - uv.y * 0.22) * columns, uv.y * rows);
  float col = floor(p.x);
  p.y += t * speed * (0.8 + 0.4 * aliveRainHash(vec2(col, columns))) + aliveRainHash(vec2(col, 3.3)) * 17.0;
  vec2 cell = vec2(col, floor(p.y));
  vec2 f = fract(p);
  float h = aliveRainHash(cell + columns);
  if (h > density) return 0.0;
  float across = 1.0 - smoothstep(0.025, 0.075, abs(f.x - 0.5));
  // 빗금: 아래쪽(앞머리)이 진하고 위로 갈수록 옅어진다
  float len = 0.45 + 0.4 * aliveRainHash(cell + 5.1);
  float along = smoothstep(0.0, 0.08, f.y) * (1.0 - smoothstep(len * 0.3, len, f.y));
  return across * along;
}
#endif

#ifdef ALIVE_LIGHTNING
uniform float uAliveLightning;

/** 번개: 몇 초에 한 번, 번쩍 하고 곧 한 번 더 약하게 번쩍인 뒤 사그라든다 (0~1) */
float aliveLightning(float t) {
  float period = 5.3;
  float n = floor(t / period);
  float wait = fract(sin(n * 78.233) * 43758.5453);
  float at = t - n * period - wait * 2.4;
  if (at < 0.0) return 0.0;
  float first = exp(-at * 11.0);
  float second = at > 0.24 ? 0.65 * exp(-(at - 0.24) * 8.0) : 0.0;
  return min(1.0, first + second);
}
#endif

#ifdef ALIVE_SHIMMER
uniform float uAliveShimmer;
#endif

#ifdef ALIVE_PETALS
uniform float uAlivePetals;
uniform float uAlivePetalMany;
#ifdef ALIVE_PETAL_IN
uniform vec4 uAlivePetalIn[ALIVE_PETAL_IN];
#endif
uniform vec2 uAlivePetalFrom[ALIVE_PETALS];

float alivePetalHash(vec2 p) {
  return fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453);
}

/**
 * 흩날리는 꽃잎 한 겹: 그림을 정사각 칸으로 나눠 칸마다 꽃잎 하나를 둘지 정하고, 칸째로 바람에 실어 오른쪽 아래로 흘린다.
 * 꽃잎은 빙글 돌고, 뒤집히듯 가늘어졌다 넓어지며, 하나씩 천천히 나타났다 사라진다.
 * x = 꽃잎 속, y = 꽃잎 테두리 (그림의 선처럼 진한 색), z = 어느 꽃의 꽃잎인가 (0~1)
 */
vec3 alivePetalLayer(vec2 uv, float scale, float speed, float t, float size, float density) {
  vec2 p = vec2(uv.x * uAliveAspect, uv.y) * scale + vec2(-0.55, 1.0) * t * speed;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float h = alivePetalHash(cell + scale);
  if (h > density) return vec3(0.0);
  float show = smoothstep(-0.1, 0.6, sin(t * 0.32 + h * 61.0));
  if (show <= 0.0) return vec3(0.0);
  vec2 c = vec2(0.32 + 0.36 * alivePetalHash(cell + 3.1), 0.32 + 0.36 * alivePetalHash(cell + 7.7));
  c += vec2(sin(t * 0.8 + h * 40.0), 0.5 * cos(t * 0.6 + h * 23.0)) * 0.1;
  float turn = (alivePetalHash(cell + 2.9) > 0.5 ? 1.0 : -1.0) * (0.5 + 0.7 * alivePetalHash(cell + 1.3));
  float a = t * turn + h * 6.283;
  vec2 d = f - c;
  vec2 q = vec2(cos(a) * d.x + sin(a) * d.y, -sin(a) * d.x + cos(a) * d.y);
  float flip = 0.55 + 0.45 * abs(cos(t * (0.9 + h) + h * 17.0));
  float r = size * (0.8 + 0.4 * alivePetalHash(cell + 5.3)) * (0.75 + 0.25 * show);
  #ifdef ALIVE_PETAL_MAPLE
    // 단풍잎: 가운데 갈래가 가장 길고 양옆으로 두 쌍의 갈래가 뾰족하게 뻗는다. 뒤쪽에는 잎자루가 붙는다
    vec2 e = q / vec2(r * 1.35, r * 1.35 * (0.55 + 0.45 * flip));
    float th = abs(atan(e.y, e.x));
    float reach = 0.46;
    reach = max(reach, pow(max(0.0, 1.0 - th / 0.62), 0.55));
    reach = max(reach, 0.9 * pow(max(0.0, 1.0 - abs(th - 1.05) / 0.58), 0.55));
    reach = max(reach, 0.66 * pow(max(0.0, 1.0 - abs(th - 2.0) / 0.5), 0.55));
    float dist = length(e) / reach;
    if (e.x < 0.0 && e.x > -0.95) dist = min(dist, abs(e.y) / 0.075);
  #else
    // 둥근 꽃잎의 한쪽 끝(꽃에 붙어 있던 쪽)을 좁힌다
    vec2 e = q / vec2(r, r * 0.6 * flip);
    e.y *= 1.0 + 0.6 * max(e.x, 0.0);
    float dist = length(e);
  #endif
  float body = 1.0 - smoothstep(0.74, 0.84, dist);
  float edge = (1.0 - smoothstep(0.92, 1.02, dist)) - body;
  return vec3(body, max(edge, 0.0), fract(h * 13.7)) * vec3(show, show, 1.0);
}
#endif

#ifdef ALIVE_LAYERS
uniform sampler2D uAliveLayers;
uniform sampler2D uAliveBack;
uniform vec4 uLayerMove[ALIVE_LAYERS];
uniform vec2 uLayerPivot[ALIVE_LAYERS];
uniform vec2 uLayerOval[ALIVE_LAYERS];

float aliveLayerAt(vec2 uv) {
  return floor(texture2D(uAliveLayers, uv).r * 255.0 / ${LAYER_STEP.toFixed(1)} + 0.5);
}

vec2 aliveRotate(vec2 d, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * d.x - s * d.y, s * d.x + c * d.y);
}

/**
 * 층이 지금 이 자리에 그리는 것은 원래 어디에 있던 것인가 (움직임을 거꾸로 되짚는다).
 * alpha: 층이 얼마나 보이는가 (떠오르는 물방울은 떠나며 사라지고 제자리에서 피어난다)
 */
vec2 aliveSource(vec2 uv, vec4 move, vec2 pivot, vec2 oval, float t, float weight, out float alpha) {
  alpha = 1.0;
  // 붙어 있는 층은 맞닿은 곳에서 움직임이 0 이 되도록 무게를 곱한다
  float stuck = step(${(STICK_FLAG - 0.5).toFixed(1)}, move.x);
  float kind = move.x - ${STICK_FLAG.toFixed(1)} * stuck;
  float amount = move.y * mix(1.0, weight, stuck);
  float w = t * move.z + move.w + uAliveSeed * 1.7;
  // 가로세로 비율을 맞춰 돌린다
  vec2 d = (uv - pivot) * vec2(uAliveAspect, 1.0);
  if (kind > 9.5) {
    // 돌기: 가운데를 축으로 한 방향으로 돈다. 타원을 주면 그 타원을 원으로 편 자리에서 돌려, 테두리가 제자리에서 돈다
    if (oval.x > 0.0) return pivot + aliveRotate((uv - pivot) / oval, -move.y * w) * oval;
    return pivot + aliveRotate(d, -move.y * w) / vec2(uAliveAspect, 1.0);
  } else if (kind > 8.5) {
    // 헤엄치기: 머리에서 멀어질수록 크게, 머리에서 꼬리로 물결이 지나가며 위아래로 굽이친다. 몸 전체도 살짝 오르내린다
    float far = abs(uv.x - pivot.x);
    float wag = amount * pow(far, 1.3) * sin(w * 1.3 - far * 6.0);
    float bob = amount * 0.25 * sin(w * 0.55 + 0.8);
    return uv - vec2(0.0, wag + bob);
  } else if (kind > 7.5) {
    // 살랑이기: 밑동에서 위로 갈수록 크게, 물결이 위로 타고 올라가며 좌우로 오간다 (밑동 아래는 그대로)
    float up = max(0.0, uv.y - pivot.y);
    float bend = amount * pow(up, 1.3) * (sin(w * 0.9 - up * 9.0) + 0.3 * sin(w * 1.7 - up * 17.0 + 1.1));
    return uv - vec2(bend, 0.0);
  } else if (kind > 6.5) {
    // 팔랑이기: 몸통을 가운데 두고 날개를 접었다 편다 (빨리 접고 천천히 편다). 날갯짓에 맞춰 살짝 오르내리고 천천히 떠다닌다
    float beat = 0.5 + 0.5 * sin(w * 4.2);
    beat = beat * beat;
    float fold = 1.0 - amount * beat;
    vec2 drift = vec2(0.008 * sin(w * 0.37), 0.006 * sin(w * 0.61 + 0.7) + 0.004 * beat);
    vec2 q = (uv - drift - pivot) * vec2(uAliveAspect, 1.0);
    return pivot + vec2(q.x / fold, q.y) / vec2(uAliveAspect, 1.0);
  } else if (kind > 5.5) {
    // 내려앉기: 한 번 내려가는 동안 p 가 0 에서 1 로. 좌우로 살랑이며 살짝 돌고, 처음엔 나타나고 끝엔 녹듯이 사라진다
    float p = fract(w * 0.14);
    alpha = smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.6, 1.0, p));
    vec2 off = vec2(sin(w * 1.4) * 0.008, -amount * p);
    vec2 q = (uv - off - pivot) * vec2(uAliveAspect, 1.0);
    return pivot + aliveRotate(q, -0.35 * sin(w * 0.9)) / vec2(uAliveAspect, 1.0);
  } else if (kind > 4.5) {
    // 떠오르기: 한 번 떠오르는 동안 p 가 0 에서 1 로. 좌우로 살짝 흔들리며 오르고, 처음엔 피어나고 끝엔 사라진다
    float p = fract(w * 0.16);
    alpha = smoothstep(0.0, 0.18, p) * (1.0 - smoothstep(0.55, 1.0, p));
    vec2 off = vec2(sin(w * 1.9) * 0.004 * p, amount * p);
    return uv - off;
  } else if (kind > 3.5) {
    // 뛰어오르기: 위아래로 오르내리고, 오를 때 머리를 들었다가 내려올 때 숙인다
    float lift = amount * sin(w * 1.2);
    float tilt = amount * 2.6 * cos(w * 1.2);
    return pivot + aliveRotate(d - vec2(0.0, lift), -tilt) / vec2(uAliveAspect, 1.0);
  } else if (kind < 0.5) {
    // 떠다니기: 옆으로 오가며 살짝 오르내린다
    vec2 off = vec2(amount * sin(w * 0.45), amount * 0.35 * sin(w * 0.8 + 1.3));
    return uv - off;
  } else if (kind < 1.5) {
    // 흔들리기: 뿌리를 축으로 기운다
    return pivot + aliveRotate(d, -amount * sin(w * 1.1)) / vec2(uAliveAspect, 1.0);
  } else if (kind < 2.5) {
    // 숨쉬기: 발밑을 딛고 위로 부풀었다 돌아온다 (옆으로는 그 절반)
    float s = amount * (0.5 + 0.5 * sin(w * 1.7));
    return pivot + d / vec2(1.0 + s * 0.5, 1.0 + s) / vec2(uAliveAspect, 1.0);
  }
  // 갸웃거리기: 가운데를 축으로 기울고, 살짝 커졌다 작아진다
  float grow = 1.0 + 0.035 * mix(1.0, weight, stuck) * (0.5 + 0.5 * sin(w * 2.1));
  return pivot + aliveRotate(d, -amount * sin(w * 1.3)) / grow / vec2(uAliveAspect, 1.0);
}
#endif
`;

const ALIVE_MAP_FRAGMENT = /* glsl */ `
#ifdef USE_MAP
  vec2 aliveUv = vMapUv;
  float aliveT = uAliveTime + uAliveSeed * 37.0;
  #ifdef ALIVE_SHIMMER
    // 아지랑이: 잘고 빠른 물결이 아래에서 위로 피어올라 그림 전체가 이글거린다. 그림 가장자리에서는 잦아들어 그림이 잘리지 않는다
    float shimmerEdge = smoothstep(0.0, 0.05, aliveUv.x) * smoothstep(0.0, 0.05, 1.0 - aliveUv.x)
      * smoothstep(0.0, 0.05, aliveUv.y) * smoothstep(0.0, 0.05, 1.0 - aliveUv.y);
    float shimmerGust = 0.65 + 0.35 * sin(aliveUv.x * 4.0 + aliveT * 0.6 + aliveUv.y * 2.0);
    aliveUv += vec2(
      sin(aliveUv.y * 46.0 - aliveT * 3.2 + sin(aliveUv.x * 9.0 + aliveT * 0.8) * 1.8)
        + 0.5 * sin(aliveUv.y * 83.0 - aliveT * 5.1 + aliveUv.x * 13.0),
      0.4 * sin(aliveUv.x * 31.0 + aliveT * 2.3 + aliveUv.y * 11.0)
    ) * 0.004 * uAliveShimmer * shimmerEdge * shimmerGust;
  #endif
  vec2 aliveRead = aliveUv;

  #ifdef ALIVE_FLOW
    float billow = texture2D(uAliveMask, aliveUv).r;
    // 구름: 서로 이어진 느린 물결로 결을 민다. 옮겨 간 자리도 구름일 때만 민다 (산이 끌려 오지 않게)
    vec2 wave = vec2(
      sin(aliveUv.y * 23.0 + aliveT * 0.9 + sin(aliveUv.x * 7.0 + aliveT * 0.35) * 1.6),
      cos(aliveUv.x * 17.0 - aliveT * 0.7 + sin(aliveUv.y * 5.0 - aliveT * 0.3) * 1.4) * 0.6
    ) * 0.0075 * uAliveBillowBy;
    vec2 shifted = aliveUv + wave * billow;
    float landing = texture2D(uAliveMask, shifted).r;
    aliveRead = aliveUv + wave * billow * landing;
  #endif

  vec4 sampledDiffuseColor = texture2D(map, aliveRead);

  #ifdef ALIVE_LAYERS
    // 층이 있던 자리는 우선 뒤 배경으로 두고, 층마다 지금 이 자리를 덮는지 본다 (뒤의 층이 위에 그려진다)
    float aliveHere = step(0.5, aliveLayerAt(aliveUv));
    float aliveWeight = texture2D(uAliveLayers, aliveUv).g;
    sampledDiffuseColor = mix(sampledDiffuseColor, texture2D(uAliveBack, aliveUv), aliveHere);
    for (int i = 0; i < ALIVE_LAYERS; i++) {
      float aliveAlpha;
      vec2 src = aliveSource(aliveUv, uLayerMove[i], uLayerPivot[i], uLayerOval[i], aliveT, aliveWeight, aliveAlpha);
      float inside = step(0.0, src.x) * step(src.x, 1.0) * step(0.0, src.y) * step(src.y, 1.0);
      float mine = inside * aliveAlpha * (1.0 - step(0.5, abs(aliveLayerAt(src) - float(i + 1))));
      sampledDiffuseColor = mix(sampledDiffuseColor, texture2D(map, src), mine);
    }
  #endif

  #ifdef ALIVE_FLOW
    // 구름 위로 빛이 천천히 지나간다 (밝아졌다 살짝 그늘졌다)
    float light = sin(aliveUv.x * 5.0 - aliveT * 0.32 + aliveUv.y * 2.5) * 0.5 + 0.5;
    sampledDiffuseColor.rgb *= 1.0 + billow * (light * 0.12 - 0.04);
    // 안개: 옆으로 흐르는 옅은 흰 안개. 구름 위에서 조금 더 짙다
    float mistBand = texture2D(uAliveMask, aliveUv).g;
    float fog = aliveFbm(vec2(aliveUv.x * 3.2 - aliveT * 0.025, aliveUv.y * 7.0 + sin(aliveT * 0.11) * 0.25));
    fog = smoothstep(0.42, 0.85, fog);
    float mist = fog * mistBand * (0.22 + 0.18 * billow);
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(1.0), mist);
  #endif

  #ifdef ALIVE_SHIMMER
    // 볕이 일렁이며 살짝 밝아졌다 돌아온다
    sampledDiffuseColor.rgb *= 1.0 + uAliveShimmer * 0.05 * sin(aliveUv.y * 9.0 - aliveT * 1.7 + aliveUv.x * 3.0);
  #endif

  #ifdef ALIVE_SNOW
    // 큰 눈송이는 천천히, 작은 눈송이는 조금 빨리 (멀리서 내리는 눈)
    vec2 snowNear = aliveSnowLayer(aliveUv, 7.0, 0.45, aliveT, 0.085, 0.42);
    vec2 snowFar = aliveSnowLayer(aliveUv, 13.0, 0.8, aliveT + 17.0, 0.07, 0.5) * 0.75;
    vec2 snowAll = max(snowNear, snowFar) * uAliveSnow;
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(0.62, 0.74, 0.88), snowAll.y * 0.45);
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(1.0), snowAll.x);
  #endif

  #ifdef ALIVE_RAIN
    // 굵은 빗줄기는 가까이서 빠르게, 가는 빗줄기는 멀리서 촘촘하게
    float rainNear = aliveRainLayer(aliveUv, 34.0, 3.2, 3.4, aliveT, 0.5);
    float rainFar = aliveRainLayer(aliveUv, 62.0, 5.5, 4.6, aliveT + 9.0, 0.55) * 0.6;
    float rainAll = max(rainNear, rainFar) * uAliveRain;
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(0.86, 0.93, 0.98), rainAll * 0.6);
  #endif

  #ifdef ALIVE_LIGHTNING
    // 번개가 치면 그림이 위쪽부터 잠깐 환해진다
    float flash = aliveLightning(aliveT) * uAliveLightning;
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(1.0, 1.0, 0.9), flash * (0.5 + 0.4 * aliveUv.y));
  #endif

  #ifdef ALIVE_PETALS
    // 큰 꽃잎은 천천히, 작은 꽃잎은 조금 빨리. 겹치면 더 진한 쪽을 그린다
    vec3 petalNear = alivePetalLayer(aliveUv, 4.0, 0.14, aliveT, 0.16, 0.22 * uAlivePetalMany);
    vec3 petalFar = alivePetalLayer(aliveUv, 6.5, 0.2, aliveT + 31.0, 0.14, 0.16 * uAlivePetalMany);
    vec3 petal = petalNear.x + petalNear.y >= petalFar.x + petalFar.y ? petalNear : petalFar;
    float petalCover = min(1.0, petal.x + petal.y) * uAlivePetals;
    #ifdef ALIVE_PETAL_IN
      // 정한 네모 안에서만 날린다 (네모 가장자리에서는 옅어지며 사라진다)
      float petalIn = 0.0;
      for (int i = 0; i < ALIVE_PETAL_IN; i++) {
        vec4 b = uAlivePetalIn[i];
        vec2 nearEdge = min(aliveUv - b.xy, b.zw - aliveUv);
        petalIn = max(petalIn, smoothstep(0.0, 0.04, min(nearEdge.x, nearEdge.y)));
      }
      petalCover *= petalIn;
    #endif
    if (petalCover > 0.0) {
      int petalFrom = int(min(floor(petal.z * float(ALIVE_PETALS)), float(ALIVE_PETALS - 1)));
      vec2 petalAt = uAlivePetalFrom[0];
      for (int i = 0; i < ALIVE_PETALS; i++) {
        if (i == petalFrom) petalAt = uAlivePetalFrom[i];
      }
      // 아이가 칠한 꽃잎 색으로 칠하고, 테두리는 그림의 선처럼 진하게
      vec3 petalColor = texture2D(map, petalAt).rgb;
      vec3 petalInk = mix(vec3(0.13, 0.11, 0.1), petalColor, 0.15);
      vec3 petalRgb = mix(petalInk, petalColor, petal.x / max(petal.x + petal.y, 0.0001));
      sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, petalRgb, petalCover);
    }
  #endif

  #ifdef DECODE_VIDEO_TEXTURE
    sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
  #endif

  diffuseColor *= sampledDiffuseColor;
#endif
`;
