import { useCallback, useEffect, useId, useRef } from 'react';
import { isCustomTool, type PaletteEntry, type Tool } from './painting';
import type { ColoringView } from './view/ColoringView';
import type { BrushId } from './brushes';

/** 붓이 기울어진 각도. 붓끝이 왼쪽 아래, 손잡이가 오른쪽 위를 향한다. */
const ANGLE = -35;
const PAINTING_ANGLE = -29;
const CLEAN_BRISTLE = '#ecd9b6';
const EDGE = 8;
/** 붓의 기준점에서 손잡이 끝까지의 거리 (오른쪽, 위쪽). 처음 놓을 때 손잡이가 화면 밖으로 나가지 않게 한다. */
const HANDLE_REACH = { x: 256, y: 178 };
/** 위쪽 버튼 줄의 아래 끝 (처음 놓을 때 손잡이 끝이 버튼을 가리지 않게). 세로 휴대폰은 두 줄이다. */
const topBarBottom = () => (window.innerWidth <= 600 && window.innerHeight > window.innerWidth ? 122 : 72);

type Mode = 'idle' | 'move' | 'paint';

/** 붓을 반대로 기울였는지 (왼손잡이 등). 이 기기에 기억한다. */
const FLIP_KEY = 'metelier.brushFlip';
function loadFlip(): boolean {
  try {
    return localStorage.getItem(FLIP_KEY) === '1';
  } catch {
    return false;
  }
}
function saveFlip(flip: boolean): void {
  try {
    localStorage.setItem(FLIP_KEY, flip ? '1' : '0');
  } catch {
    // 저장이 안 되는 브라우저면 이번에만
  }
}
/** 붓의 모양 변환: 기울기, 반대로 기울였으면 좌우를 뒤집는다 (붓 끝을 기준으로) */
const bodyTransform = (angle: number, flip: boolean) => (flip ? `scale(-1 1) rotate(${angle})` : `rotate(${angle})`);
/** 손잡이 글씨의 가운데 (붓털 쪽 원점에서) */
const LABEL_X = 158;
const labelTransform = (flip: boolean) => (flip ? `translate(${LABEL_X * 2} 0) scale(-1 1)` : '');

/** 붓털 모양: 평소, 그리고 종이에 대고 칠할 때 (붓 끝이 아래로 꺾여 눌린다) */
// 붓 끝은 (-14, 0) 이다. 붓 전체를 오른쪽으로 TIP 만큼 옮겨 그려, 붓 끝이 칠하는 점(원점)에 딱 오게 한다.
// 눌린 모양도 붓 끝은 그대로 두고, 몸통이 위로 휘어 끝이 종이 쪽으로 꺾여 보이게 한다.
const TIP = 14;
const TUFT = {
  rest: 'M -14 0 C -6 -9, 14 -13, 42 -12 L 42 12 C 14 13, -6 9, -14 0 Z',
  pressed: 'M -14 0 C -14 -11, 0 -21, 42 -12 L 42 12 C 20 9, -2 9, -14 0 Z',
};
const TUFT_SHINE = {
  rest: 'M 2 -3 C 14 -6, 26 -7, 38 -7',
  pressed: 'M -6 -9 C 6 -16, 26 -15, 38 -8',
};

interface Pot {
  tool: Tool;
  x: number;
  y: number;
  r: number;
}

/** 붓 종류마다의 모양: 손잡이 색, 쇠테(페룰) 색, 손잡이에 쓴 글씨 */
const LOOKS: Record<BrushId, { handle: string; handleEdge: string; shine: string; ferrule: string; ferruleEdge: string; ferruleLine: string; label?: string }> = {
  basic: { handle: '#b5713c', handleEdge: '#7a4a25', shine: '#d99a63', ferrule: '#cfd4dc', ferruleEdge: '#7d8590', ferruleLine: '#9aa2ad' },
  // 고급 붓: 짙은 손잡이에 흰 필기체 'good', 금빛 쇠테
  good: { handle: '#4a2616', handleEdge: '#24120a', shine: '#6e3d25', ferrule: '#e0b44c', ferruleEdge: '#9c7420', ferruleLine: '#b8862b', label: 'good' },
  // 고흐의 붓: 검은 손잡이에 필기체 'Van Gogh', 무늬가 새겨진 금빛 쇠테, 반짝이는 붓털
  gogh: { handle: '#151517', handleEdge: '#000000', shine: '#3a3a40', ferrule: '#e3b649', ferruleEdge: '#94691b', ferruleLine: '#b8862b', label: 'Van Gogh' },
  // 숨결의 붓: 밤하늘 같은 남보라 손잡이(별이 반짝인다)에 진주빛 쇠테와 초승달, 무지갯빛으로 일렁이는 붓털
  breath: { handle: '#2a1a63', handleEdge: '#120a33', shine: '#9d86e8', ferrule: '#e6e0fb', ferruleEdge: '#7566b0', ferruleLine: '#b0a3e3', label: 'Breath' },
};

/** 숨결의 붓 손잡이에서 반짝이는 별 (손잡이 좌표, 크기, 깜빡이는 때). 가운데의 글씨는 비켜 둔다 */
const BREATH_STARS: [number, number, number, number][] = [
  [88, -3, 2.2, 0],
  [104, 4, 1.6, 0.9],
  [118, -2, 1.3, 1.6],
  [198, 3, 1.5, 0.5],
  [214, -2, 2, 1.25],
  [232, 1.5, 1.4, 2],
];

/** 숨결의 붓털 둘레에서 피어올라 흩어지는 빛 알갱이 (붓털 안쪽 좌표, 크기, 색, 피어오르는 때) */
const BREATH_MOTES: [number, number, number, string, number][] = [
  [-8, -4, 2.2, '#ffd6f4', 0],
  [6, -9, 1.8, '#c9f6ff', 0.45],
  [18, 7, 2, '#e3d4ff', 0.9],
  [28, -9, 1.6, '#fff1b8', 1.35],
  [-2, 6, 1.7, '#c9f6ff', 1.8],
  [36, 5, 1.9, '#ffd6f4', 2.25],
  [12, -2, 1.4, '#ffffff', 2.7],
];

/** 숨결의 붓에 쓰는 그라디언트의 이름 (한 화면에 여러 붓이 있어도 겹치지 않게 붓마다 다르다) */
function useBreathIds() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return { handle: `breath-handle-${id}`, iris: `breath-iris-${id}`, sheen: `breath-sheen-${id}`, aura: `breath-aura-${id}` };
}
type BreathIds = ReturnType<typeof useBreathIds>;

/**
 * 숨결의 붓 그라디언트: 손잡이의 밤하늘, 붓털 테두리의 무지갯빛(천천히 흘러간다),
 * 붓털 위를 쓸고 지나가는 빛줄기, 붓털 뒤의 은은한 빛무리
 */
function BreathDefs({ ids }: { ids: BreathIds }) {
  return (
    <defs>
      <linearGradient id={ids.handle} x1="0" y1="0" x2="1" y2="0.3">
        <stop offset="0" stopColor="#1a1042" />
        <stop offset="0.3" stopColor="#3a2283" />
        <stop offset="0.58" stopColor="#6b3fb8" />
        <stop offset="0.82" stopColor="#2c3592" />
        <stop offset="1" stopColor="#120c35" />
      </linearGradient>
      <linearGradient id={ids.iris} gradientUnits="userSpaceOnUse" x1="-14" y1="-12" x2="42" y2="12" spreadMethod="repeat">
        <stop offset="0" stopColor="#ff9ad5" />
        <stop offset="0.2" stopColor="#b59cff" />
        <stop offset="0.4" stopColor="#7ee8ff" />
        <stop offset="0.6" stopColor="#b4ffd6" />
        <stop offset="0.8" stopColor="#ffe08f" />
        <stop offset="1" stopColor="#ff9ad5" />
        <animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="56 24" dur="3.2s" repeatCount="indefinite" />
      </linearGradient>
      <linearGradient id={ids.sheen} gradientUnits="userSpaceOnUse" x1="-40" y1="-14" x2="-16" y2="14">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
        <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.85" />
        <stop offset="0.6" stopColor="#d9c9ff" stopOpacity="0.55" />
        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        <animateTransform attributeName="gradientTransform" type="translate" values="0 0; 96 0; 96 0" keyTimes="0; 0.6; 1" dur="2.6s" repeatCount="indefinite" />
      </linearGradient>
      <radialGradient id={ids.aura} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#f3e9ff" stopOpacity="0.9" />
        <stop offset="0.45" stopColor="#b9a2ff" stopOpacity="0.45" />
        <stop offset="1" stopColor="#8f7dff" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** 4갈래로 빛나는 작은 별 모양 */
const starPath = (x: number, y: number, r: number) =>
  `M ${x} ${y - r * 2} Q ${x} ${y} ${x + r * 2} ${y} Q ${x} ${y} ${x} ${y + r * 2} Q ${x} ${y} ${x - r * 2} ${y} Q ${x} ${y} ${x} ${y - r * 2} Z`;

/** 숨결의 붓 손잡이의 별과, 쇠테에 새긴 초승달 */
function BreathHandleFx() {
  return (
    <>
      {BREATH_STARS.map(([x, y, r, delay], k) => (
        <path key={k} className="brush__breath-star" style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y}px` }} d={starPath(x, y, r)} />
      ))}
      <path className="brush__breath-moon" d="M 58.5 -7 A 7 7 0 1 0 58.5 7 A 5.4 5.4 0 1 1 58.5 -7 Z" />
    </>
  );
}

/** 숨결의 붓털 둘레: 피어오르는 빛 알갱이와 반짝임 */
function BreathTuftFx() {
  return (
    <>
      {BREATH_MOTES.map(([x, y, r, color, delay], k) => (
        <circle key={`m${k}`} className="brush__breath-mote" cx={x} cy={y} r={r} fill={color} style={{ animationDelay: `${delay}s` }} />
      ))}
      {SPARKLES.map(([x, y, r, delay], k) => (
        <path
          key={`s${k}`}
          className="brush__sparkle brush__sparkle--breath"
          style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y}px` }}
          d={starPath(x, y, r)}
        />
      ))}
    </>
  );
}

/** 고흐의 붓털 둘레에서 반짝이는 작은 빛들 (붓털 안쪽 좌표, 크기, 깜빡이는 때) */
const SPARKLES: [number, number, number, number][] = [
  [-6, -6, 3.2, 0],
  [8, 5, 2.6, 0.35],
  [20, -7, 3, 0.7],
  [30, 6, 2.4, 1.05],
  [14, -1, 2, 1.4],
  [36, -4, 2.2, 1.75],
];

interface BrushProps {
  view: ColoringView;
  /** 붓 종류 (기본 붓, 고급 붓, 고흐의 붓): 모양이 다르다 */
  kind?: BrushId;
  palette: PaletteEntry[];
  /** 붓에 묻은 물감. null 이면 깨끗한 붓. */
  tool: Tool | null;
  /** 손잡이를 잡고 붓끝을 물감(또는 지우개)에 가져갔을 때. */
  onDip(tool: Tool): void;
  /** 물감이 묻지 않은 붓으로 칠하려 했을 때. */
  onEmptyStroke(): void;
  /** 붓 끝으로 칸을 칠하기 시작했을 때 */
  onPaint?(): void;
  /** 붓끝으로 칠하기를 누르기 시작했을 때(true)와 뗐을 때(false). 다 칠한 그림은 뗄 때 완성한다 */
  onPress?(pressing: boolean): void;
  /**
   * 어디를 잡아야 하는지 깜빡여 알려 준다. handle: 손잡이(잡고 옮겨 물감에 담근다), tip: 붓 끝(대고 끌어 칠한다).
   * 붓을 잡고 있는 동안에는 깜빡이지 않는다.
   */
  cue?: 'handle' | 'tip' | null;
  /** 캔버스(붓이 아닌 곳)를 눌렀을 때 붓이 받을 수 있게, 붓이 여기에 손잡이를 걸어 둔다 */
  handleRef?: { current: BrushHandle | null };
}

/** 캔버스를 누르고 끌 때 붓에게 넘기는 것 */
export interface BrushHandle {
  /**
   * 캔버스를 눌렀다(down), 끌었다(move), 뗐다(up/cancel).
   * 지금은 늘 false: 캔버스를 누르고 끄는 손가락은 그림을 옮기는 데 쓴다 (칠하기는 붓을 끌어서 한다).
   * @returns 붓이 칠하기로 받았으면 true (캔버스는 그 손가락으로 화면을 옮기지 않는다)
   */
  canvasPointer(phase: 'down' | 'move' | 'up' | 'cancel', clientX: number, clientY: number): boolean;
  /**
   * 캔버스를 끌지 않고 톡 눌렀다. 아직 칠하지 않은 칸이면 붓끝을 그 자리로 옮기기만 한다 (칠하지 않는다).
   * @returns 붓을 옮겼으면 true
   */
  canvasTap(clientX: number, clientY: number): boolean;
}


/**
 * 화면 위에 놓인 붓.
 * - 손잡이를 누르고 끌면 붓이 움직인다. 붓끝이 물감에 닿으면 그 색이 묻는다.
 * - 붓털을 누르고 끌면 붓끝이 지나가는 자리가 칠해진다.
 * 붓의 위치는 붓털이 종이에 닿는 점(붓끝에서 조금 안쪽)을 기준으로 한다.
 */
export function Brush({ view, kind = 'basic', palette, tool, onDip, onEmptyStroke, onPaint, onPress, cue = null, handleRef }: BrushProps) {
  const look = LOOKS[kind];
  /** 손잡이 글씨: 붓을 뒤집어도 거꾸로 읽히지 않게 글씨만 다시 뒤집는다 */
  const labelRef = useRef<SVGGElement>(null);
  const rootRef = useRef<SVGSVGElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const flipRef = useRef(loadFlip());
  const angleRef = useRef(ANGLE);
  const pos = useRef({ x: 0, y: 0 });
  const drag = useRef({ mode: 'idle' as Mode, pointerId: -1, dx: 0, dy: 0, stroking: false });
  const pots = useRef<Pot[]>([]);
  const insidePot = useRef<Tool | null>(null);
  const tuftRef = useRef<SVGPathElement>(null);
  const shineRef = useRef<SVGPathElement>(null);
  /** 숨결의 붓: 붓털 위를 쓸고 지나가는 빛줄기 (붓털과 같은 모양) */
  const sheenRef = useRef<SVGPathElement>(null);
  const breathIds = useBreathIds();
  const breath = kind === 'breath';
  /** 붓 끝을 꺾는다(칠하는 중) / 편다 */
  const pressTuft = (pressed: boolean) => {
    tuftRef.current?.setAttribute('d', pressed ? TUFT.pressed : TUFT.rest);
    sheenRef.current?.setAttribute('d', pressed ? TUFT.pressed : TUFT.rest);
    shineRef.current?.setAttribute('d', pressed ? TUFT_SHINE.pressed : TUFT_SHINE.rest);
  };

  const moveTo = useCallback((x: number, y: number) => {
    const nx = Math.min(window.innerWidth - EDGE, Math.max(EDGE, x));
    const ny = Math.min(window.innerHeight - EDGE, Math.max(EDGE, y));
    pos.current = { x: nx, y: ny };
    if (rootRef.current) rootRef.current.style.transform = `translate(${nx}px, ${ny}px)`;
  }, []);

  // 휴대폰: 붓을 누른 손가락으로 브라우저가 화면을 밀거나 확대하면 포인터가 취소되어 붓이 따라오지 않는다.
  // touch-action 만으로는 막히지 않는 브라우저(iOS Safari 등)가 있어 터치를 직접 막는다.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const block = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    root.addEventListener('touchstart', block, { passive: false });
    root.addEventListener('touchmove', block, { passive: false });
    return () => {
      root.removeEventListener('touchstart', block);
      root.removeEventListener('touchmove', block);
    };
  }, []);

  useEffect(() => {
    // 처음에는 그림 오른쪽 위에 놓아 둔다. 좁은 화면에서도 손잡이가 화면 안에 들어오게 한다.
    const place = () =>
      moveTo(
        flipRef.current
          ? Math.max(window.innerWidth * 0.26, HANDLE_REACH.x)
          : Math.min(window.innerWidth * 0.74, window.innerWidth - HANDLE_REACH.x),
        Math.max(window.innerHeight * 0.3, HANDLE_REACH.y + topBarBottom()),
      );
    let size = { w: window.innerWidth, h: window.innerHeight };
    place();
    // 창 크기가 바뀌면 화면에서의 상대 위치를 유지한다.
    const onResize = () => {
      const next = { w: window.innerWidth, h: window.innerHeight };
      if (size.w < 50 || size.h < 50) place();
      else moveTo((pos.current.x / size.w) * next.w, (pos.current.y / size.h) * next.h);
      size = next;
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [moveTo]);

  const setAngle = (angle: number) => {
    angleRef.current = angle;
    bodyRef.current?.setAttribute('transform', bodyTransform(angle, flipRef.current));
    labelRef.current?.setAttribute('transform', labelTransform(flipRef.current));
  };

  /** 손잡이 끝의 화살표: 붓을 반대 방향으로 기울인다 */
  const onFlip = (e: React.PointerEvent<SVGElement>) => {
    if (drag.current.mode !== 'idle' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    flipRef.current = !flipRef.current;
    saveFlip(flipRef.current);
    setAngle(angleRef.current);
    // 뒤집은 손잡이가 화면 밖으로 나가면 붓을 안으로 들인다
    const { x, y } = pos.current;
    moveTo(flipRef.current ? Math.max(x, HANDLE_REACH.x) : Math.min(x, window.innerWidth - HANDLE_REACH.x), Math.max(y, HANDLE_REACH.y));
  };

  const readPots = () => {
    pots.current = [...document.querySelectorAll<HTMLElement>('[data-pot]')].map((el) => {
      const r = el.getBoundingClientRect();
      const id = el.dataset.pot!;
      return {
        tool: (id === 'eraser' ? 'eraser' : id.startsWith('#') ? id : Number(id)) as Tool,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        r: r.width / 2,
      };
    });
  };

  const checkDip = () => {
    const { x, y } = pos.current;
    const hit = pots.current.find((p) => Math.hypot(p.x - x, p.y - y) <= p.r);
    const hitTool = hit ? hit.tool : null;
    if (hitTool === insidePot.current) return;
    insidePot.current = hitTool;
    if (hitTool === null) return;
    onDip(hitTool);
    rootRef.current?.animate(
      [{ translate: '0 0' }, { translate: '0 7px' }, { translate: '0 -3px' }, { translate: '0 0' }],
      { duration: 320, easing: 'ease-out' },
    );
  };

  /** 붓끝 아래에 물감이 있는가 */
  const potUnderTip = () => {
    const { x, y } = pos.current;
    return pots.current.some((p) => Math.hypot(p.x - x, p.y - y) <= p.r);
  };

  /**
   * 칠하던 붓끝이 물감 위로 왔다: 칠하기를 마치고, 붓을 옮기는 것으로 바꿔 그 물감을 묻힌다.
   * (손잡이로 옮기든 붓끝으로 칠하다 오든 물감 위에서는 색이 바뀐다)
   */
  const finishPaintingIntoPot = () => {
    const d = drag.current;
    if (d.stroking) view.endStroke();
    d.stroking = false;
    d.mode = 'move';
    onPress?.(false);
    setAngle(ANGLE);
    rootRef.current?.removeAttribute('data-painting');
    pressTuft(false);
    insidePot.current = null;
    checkDip();
  };

  const onPointerDown = (mode: 'move' | 'paint') => (e: React.PointerEvent<SVGElement>) => {
    if (drag.current.mode !== 'idle' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 캡처가 안 되는 포인터여도 계속한다.
    }
    rootRef.current?.setAttribute('data-dragging', 'true');
    drag.current = {
      mode,
      pointerId: e.pointerId,
      dx: pos.current.x - e.clientX,
      dy: pos.current.y - e.clientY,
      stroking: false,
    };
    if (mode === 'move') {
      readPots();
      insidePot.current = null;
      return;
    }
    readPots();
    if (potUnderTip()) {
      // 물감 위에 놓인 붓끝을 잡았다: 칠하지 않고 물감을 묻힌 채 옮긴다
      drag.current.mode = 'move';
      insidePot.current = null;
      checkDip();
      return;
    }
    setAngle(PAINTING_ANGLE);
    onPress?.(true);
    // 칠하는 동안 붓털이 종이에 눌린 모양이 된다
    rootRef.current?.setAttribute('data-painting', 'true');
    pressTuft(true);
    if (tool === null) {
      onEmptyStroke();
      return;
    }
    drag.current.stroking = view.beginStrokeAt(pos.current.x, pos.current.y);
    if (drag.current.stroking) onPaint?.();
  };

  const onPointerMove = (e: React.PointerEvent<SVGElement>) => {
    const d = drag.current;
    if (d.mode === 'idle' || e.pointerId !== d.pointerId) return;

    if (d.mode === 'move') {
      moveTo(e.clientX + d.dx, e.clientY + d.dy);
      checkDip();
      return;
    }

    // 빠르게 움직여도 끊기지 않도록 프레임 사이의 중간 좌표까지 모두 쓴다.
    const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const samples = coalesced.length ? coalesced : [e.nativeEvent];
    for (const s of samples) {
      moveTo(s.clientX + d.dx, s.clientY + d.dy);
      if (potUnderTip()) {
        if (d.stroking) view.commitStroke();
        finishPaintingIntoPot();
        return;
      }
      if (tool === null) continue;
      const { x, y } = pos.current;
      // 칸 밖에서 누르기 시작했다면, 처음 들어간 칸에 고정된다.
      if (d.stroking) view.strokeToClient(x, y);
      else if ((d.stroking = view.beginStrokeAt(x, y))) onPaint?.();
    }
    view.commitStroke();
  };

  const onPointerUp = (e: React.PointerEvent<SVGElement>) => {
    const d = drag.current;
    if (d.mode === 'idle' || e.pointerId !== d.pointerId) return;
    if (d.mode === 'paint') {
      view.endStroke();
      setAngle(ANGLE);
      onPress?.(false);
    }
    drag.current = { mode: 'idle', pointerId: -1, dx: 0, dy: 0, stroking: false };
    rootRef.current?.removeAttribute('data-dragging');
    rootRef.current?.removeAttribute('data-painting');
    pressTuft(false);
  };

  // 캔버스를 누르고 끄는 것은 그림 옮기기다 (붓은 받지 않는다). 칠하기는 붓을 끌어서 한다.
  const canvasPointer: BrushHandle['canvasPointer'] = () => false;
  // 캔버스를 톡 누르면: 그림 안이면 그 자리로 붓끝만 옮긴다 (칠하지 않는다). 칠한 칸이든 아니든, 물감이 없는 붓도.
  const canvasTap: BrushHandle['canvasTap'] = (clientX, clientY) => {
    if (drag.current.mode !== 'idle') return false;
    if (!view.isOnPicture(clientX, clientY)) return false;
    moveTo(clientX, clientY);
    return true;
  };
  if (handleRef) handleRef.current = { canvasPointer, canvasTap };

  const bristle =
    tool === null || tool === 'eraser'
      ? CLEAN_BRISTLE
      : isCustomTool(tool)
        ? tool
        : (palette.find((p) => p.number === tool)?.color ?? CLEAN_BRISTLE);

  const handlers = (mode: 'move' | 'paint') => ({
    onPointerDown: onPointerDown(mode),
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
  });

  return (
    <svg ref={rootRef} className="brush" width="1" height="1" aria-hidden="true" data-cue={cue ?? undefined} data-kind={kind}>
      {breath && <BreathDefs ids={breathIds} />}
      <g ref={bodyRef} transform={bodyTransform(ANGLE, flipRef.current)}>
        <g transform={`translate(${TIP} 0)`}>
        {/* 손잡이 */}
        <path d="M 70 -11 L 250 -5 Q 259 0 250 5 L 70 11 Z" fill={breath ? `url(#${breathIds.handle})` : look.handle} stroke={look.handleEdge} strokeWidth="2" />
        <path d="M 78 -6 L 240 -2" stroke={look.shine} strokeWidth={breath ? 1.6 : 3} strokeLinecap="round" opacity={breath ? 0.7 : 1} />
        {/* 손잡이에 쓴 상표 (필기체) */}
        {look.label && (
          <g ref={labelRef} transform={labelTransform(flipRef.current)}>
            <text
              className="brush__label"
              x={LABEL_X}
              y="5"
              textAnchor="middle"
              fontSize={kind === 'gogh' ? 13 : 15}
              fill={breath ? '#f1e6ff' : '#fffaf2'}
            >
              {look.label}
            </text>
          </g>
        )}
        {/* 쇠테 (페룰) */}
        <rect x="40" y="-13" width="32" height="26" rx="4" fill={look.ferrule} stroke={look.ferruleEdge} strokeWidth="2" />
        <path d="M 50 -12 V 12 M 62 -12 V 12" stroke={look.ferruleLine} strokeWidth="1.5" />
        {kind === 'gogh' && (
          // 고흐의 붓: 쇠테에 새긴 물결과 점 무늬
          <path d="M 42 -5 Q 46 -9 50 -5 T 58 -5 T 66 -5 T 72 -5 M 42 5 Q 46 9 50 5 T 58 5 T 66 5 T 72 5" fill="none" stroke="#8a5f17" strokeWidth="1.2" />
        )}
        {breath && <BreathHandleFx />}
        {/* 붓털: 칠하는 동안 쇠테 쪽으로 살짝 눌린다 */}
        <g className="brush__tuft">
        {/* 숨결의 붓: 붓털 뒤에서 숨 쉬듯 일렁이는 빛무리 */}
        {breath && <ellipse className="brush__breath-aura" cx="14" cy="0" rx="46" ry="26" fill={`url(#${breathIds.aura})`} />}
        <path
          ref={tuftRef}
          d={TUFT.rest}
          fill={bristle}
          stroke={breath ? `url(#${breathIds.iris})` : '#5b4636'}
          strokeWidth={breath ? 2.6 : 2}
          strokeLinejoin="round"
          strokeDasharray={tool === 'eraser' ? '5 4' : undefined}
        />
        {/* 숨결의 붓: 붓털 위를 쓸고 지나가는 빛줄기 (묻은 물감 색은 그대로 보인다) */}
        {breath && <path ref={sheenRef} className="brush__breath-sheen" d={TUFT.rest} fill={`url(#${breathIds.sheen})`} />}
        <path ref={shineRef} d={TUFT_SHINE.rest} stroke="rgb(255 255 255 / 45%)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        {breath && <BreathTuftFx />}
        {kind === 'gogh' &&
          SPARKLES.map(([x, y, r, delay], k) => (
            <path
              key={k}
              className="brush__sparkle"
              style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y}px` }}
              d={`M ${x} ${y - r * 2} Q ${x} ${y} ${x + r * 2} ${y} Q ${x} ${y} ${x} ${y + r * 2} Q ${x} ${y} ${x - r * 2} ${y} Q ${x} ${y} ${x} ${y - r * 2} Z`}
            />
          ))}
        </g>

        {/* 어디를 잡을지 알려 주는 깜빡임: 손잡이 테두리 */}
        <rect className="brush__cue brush__cue--handle" x="66" y="-17" width="196" height="34" rx="17" />

        {/* 잡는 영역: 손잡이(이동) 위에 붓털(칠하기)을 겹쳐 둔다 */}
        {/* 나무 손잡이만 이동, 붓털과 쇠테까지는 칠하기. 그림보다 조금만(8~13px) 넓게 잡는다:
            너무 넓으면 휴대폰에서 붓 바로 옆을 눌러 붓을 옮기려 해도 붓을 잡은 것이 되고,
            너무 좁으면 붓끝을 눌러도 안 잡힌다 (붓털 영역은 한 번 줄인 뒤 10% 되돌렸다) */}
        <rect className="brush__handle" x="76" y="-17" width="182" height="34" rx="17" {...handlers('move')} />
        <rect className="brush__bristle" x="-27" y="-22" width="108" height="44" rx="22" {...handlers('paint')} />

        {/* 손잡이 끝의 뒤집기 표시 (좌우 대칭 아이콘): 누르면 붓이 반대 방향으로 기울어진다.
            붓의 기울기만큼 되돌려 화면에서 똑바로 서 보이게 한다 */}
        <g className="brush__flip" transform={`translate(280 0) rotate(${-ANGLE})`} onPointerDown={onFlip} aria-label="붓 방향 뒤집기">
          <circle className="brush__flip-hit" r="22" />
          <circle className="brush__flip-face" r="14" />
          {/* 가운데 거울선, 왼쪽은 채운 삼각형, 오른쪽은 비춰진 빈 삼각형 */}
          <path className="brush__flip-mirror" d="M 0 -9 V 9" />
          <path className="brush__flip-solid" d="M -2.5 -6 L -9 6 L -2.5 6 Z" />
          <path className="brush__flip-outline" d="M 2.5 -6 L 9 6 L 2.5 6 Z" />
        </g>
        </g>
        {/* 붓 끝(칠하는 점) 깜빡임: 칠해지는 자리와 같은 원점 */}
        <circle className="brush__cue brush__cue--tip" cx="0" cy="0" r="15" />
        <circle className="brush__cue brush__cue--tip brush__cue--tip-dot" cx="0" cy="0" r="4" />
      </g>
    </svg>
  );
}

/** 붓 가게에 보여 줄 작은 붓 그림 (누르거나 끌 수 없다) */
export function BrushPreview({ kind }: { kind: BrushId }) {
  const look = LOOKS[kind];
  const breathIds = useBreathIds();
  const breath = kind === 'breath';
  return (
    <svg className="brush-preview" viewBox="-20 -24 300 48" aria-hidden="true" data-kind={kind}>
      {breath && <BreathDefs ids={breathIds} />}
      <path d="M 70 -11 L 250 -5 Q 259 0 250 5 L 70 11 Z" fill={breath ? `url(#${breathIds.handle})` : look.handle} stroke={look.handleEdge} strokeWidth="2" />
      <path d="M 78 -6 L 240 -2" stroke={look.shine} strokeWidth={breath ? 1.6 : 3} strokeLinecap="round" opacity={breath ? 0.7 : 1} />
      {look.label && (
        <text className="brush__label" x={LABEL_X} y="5" textAnchor="middle" fontSize={kind === 'gogh' ? 13 : 15} fill={breath ? '#f1e6ff' : '#fffaf2'}>
          {look.label}
        </text>
      )}
      <rect x="40" y="-13" width="32" height="26" rx="4" fill={look.ferrule} stroke={look.ferruleEdge} strokeWidth="2" />
      <path d="M 50 -12 V 12 M 62 -12 V 12" stroke={look.ferruleLine} strokeWidth="1.5" />
      {kind === 'gogh' && (
        <path d="M 42 -5 Q 46 -9 50 -5 T 58 -5 T 66 -5 T 72 -5 M 42 5 Q 46 9 50 5 T 58 5 T 66 5 T 72 5" fill="none" stroke="#8a5f17" strokeWidth="1.2" />
      )}
      {breath && <BreathHandleFx />}
      {breath && <ellipse className="brush__breath-aura" cx="14" cy="0" rx="32" ry="20" fill={`url(#${breathIds.aura})`} />}
      <path
        d={TUFT.rest}
        transform="translate(-2 0)"
        fill={breath ? '#f4ecff' : '#f6ead8'}
        stroke={breath ? `url(#${breathIds.iris})` : '#5b4636'}
        strokeWidth={breath ? 2.6 : 2}
        strokeLinejoin="round"
      />
      {breath && (
        <g transform="translate(-2 0)">
          <path className="brush__breath-sheen" d={TUFT.rest} fill={`url(#${breathIds.sheen})`} />
          <BreathTuftFx />
        </g>
      )}
      {kind === 'gogh' &&
        SPARKLES.map(([x, y, r, delay], k) => (
          <path
            key={k}
            className="brush__sparkle"
            style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y}px` }}
            d={`M ${x} ${y - r * 2} Q ${x} ${y} ${x + r * 2} ${y} Q ${x} ${y} ${x} ${y + r * 2} Q ${x} ${y} ${x - r * 2} ${y} Q ${x} ${y} ${x} ${y - r * 2} Z`}
          />
        ))}
    </svg>
  );
}
