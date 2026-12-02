export interface Settings {
  /** 효과음 */
  sound: boolean;
  /** 칸 번호 표시 */
  numbers: boolean;
}

const KEY = 'metelier.settings';
const DEFAULTS: Settings = { sound: true, numbers: true };

export function loadSettings(): Settings {
  try {
    // 예전에 저장한 값(물감 눌러 고르기 설정 등)은 읽지 않는다: 물감은 이제 늘 눌러서 고를 수 있다
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return { sound: saved.sound ?? DEFAULTS.sound, numbers: saved.numbers ?? DEFAULTS.numbers };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // 저장할 수 없는 환경이면 이번 접속 동안만 유지된다.
  }
}

/** 마지막으로 고른 그림 (이젤에 올려 둔다). 이 기기에만 저장한다. */
const PICKED_KEY = 'metelier.picked';

export function loadPickedPainting(): string | null {
  try {
    return localStorage.getItem(PICKED_KEY);
  } catch {
    return null;
  }
}

export function savePickedPainting(paintingId: string): void {
  try {
    localStorage.setItem(PICKED_KEY, paintingId);
  } catch {
    // 저장할 수 없는 환경이면 이번 접속 동안만 유지된다.
  }
}

/** 올려 둔 그림을 내린다 (그림 파일이 없어졌을 때). */
export function clearPickedPainting(): void {
  try {
    localStorage.removeItem(PICKED_KEY);
  } catch {
    // 지울 수 없는 환경이면 그냥 둔다.
  }
}
