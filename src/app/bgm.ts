import { useEffect, useState } from "react";

/**
 * 화실 배경 음악 (public/audio/atelier-bgm.mp3, "Salt Marsh Birds").
 * 화실에 있을 때만 반복해서 틀고, 색칠하러 가면 멈춘다.
 * 브라우저는 사람이 화면을 누르기 전에는 소리를 내지 못하게 하므로, 처음 누를(또는 키를 누를) 때 시작한다.
 * 끄고 켠 것은 이 기기에 기억한다.
 *
 * 한 번에 하나만 들리게 한다:
 * - 소리 내는 것은 페이지에 하나뿐 (개발 중에 코드를 다시 불러와도 앞의 것을 그대로 쓴다)
 * - 같은 주소의 다른 탭에서 음악이 시작되면 이 탭은 멈춘다
 * - 창이 다른 창 뒤로 가면(다른 창을 누르면) 멈추고, 다시 돌아오면 이어서 튼다
 *   (로컬 서버와 GitHub Pages 처럼 주소가 다른 두 창도 함께 들리지 않는다)
 */
const SRC = `${import.meta.env.BASE_URL}audio/atelier-bgm.mp3`;
const KEY = "metelier.bgm";
const VOLUME = 0.35;

const holder = globalThis as typeof globalThis & {
  __metelierBgm?: HTMLAudioElement;
};
let audio: HTMLAudioElement | null = holder.__metelierBgm ?? null;
/** 같은 주소의 다른 탭에 "내가 튼다" 를 알린다 */
const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("metelier-bgm")
    : null;
const tabId = Math.random().toString(36).slice(2);
/** 화실 화면이 떠 있는 동안 */
let active = 0;
let fadeTimer = 0;

function player(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio(SRC);
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    holder.__metelierBgm = audio;
  }
  return audio;
}

export function bgmEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

function saveEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // 저장할 수 없으면 이번 접속 동안만
  }
}

/** 소리를 천천히 키우거나 줄인다 */
function fadeTo(target: number, then?: () => void): void {
  const a = player();
  window.clearInterval(fadeTimer);
  fadeTimer = window.setInterval(() => {
    const next = a.volume + (target > a.volume ? 0.03 : -0.05);
    if (
      (target > a.volume && next >= target) ||
      (target <= a.volume && next <= target)
    ) {
      a.volume = Math.max(0, Math.min(1, target));
      window.clearInterval(fadeTimer);
      then?.();
      return;
    }
    a.volume = Math.max(0, Math.min(1, next));
  }, 60);
}

/** 지금 이 창이 음악을 내도 되는가: 화실이 떠 있고, 켜 두었고, 이 창을 보고 있을 때만 */
function allowed(): boolean {
  return active > 0 && bgmEnabled() && !document.hidden && document.hasFocus();
}

function play(): void {
  if (!allowed()) return;
  const a = player();
  const wasPaused = a.paused;
  void a
    .play()
    .then(() => {
      if (wasPaused) channel?.postMessage(tabId);
      fadeTo(VOLUME);
    })
    .catch(() => {
      // 아직 화면을 누르지 않았다: 처음 누를 때 다시 시작한다 (아래 unlock)
    });
}

function stop(): void {
  if (!audio || audio.paused) return;
  fadeTo(0, () => audio?.pause());
}

/**
 * 창이 뒤로 간 것을 놓치지 않게 짧게 되짚어 본다.
 * blur 나 visibilitychange 가 오지 않는 창(앱 안에 끼워 넣은 미리보기 창, 일부 휴대폰 브라우저)에서는
 * 다른 창을 보고 있어도 음악이 혼자 계속 났다. 그런 창이 둘이면 같은 곡이 두 겹으로 들리고,
 * 브라우저를 닫아도 소리가 남는다. 그래서 이벤트만 믿지 않고 스스로 확인해 멈춘다.
 */
const WATCH_MS = 1000;
/** 한 번 어긋난 것으로는 멈추지 않는다 (창을 누르는 찰나에 잠깐 초점을 잃기도 한다) */
const WATCH_MISSES = 2;
let watchTimer = 0;
let misses = 0;

function watch(): void {
  window.clearInterval(watchTimer);
  misses = 0;
  watchTimer = window.setInterval(() => {
    // 멈춰 있는데 틀어도 될 때라면 다시 튼다 (focus 가 오지 않는 창에서도 되살아나게)
    if (!audio || audio.paused) {
      misses = 0;
      if (allowed()) play();
      return;
    }
    misses = allowed() ? 0 : misses + 1;
    if (misses >= WATCH_MISSES) stop();
  }, WATCH_MS);
}

function unwatch(): void {
  window.clearInterval(watchTimer);
  watchTimer = 0;
  misses = 0;
}

/** 처음 누를 때 소리를 연다 */
const unlock = () => play();
const onVisibility = () => (document.hidden ? stop() : play());
const onBlur = () => stop();
const onFocus = () => play();
// 다른 탭이 음악을 틀기 시작했다: 이 탭은 멈춘다
if (channel)
  channel.onmessage = (e: MessageEvent) => {
    if (e.data !== tabId) stop();
  };

/**
 * 화실 화면에서 부른다: 떠 있는 동안 배경 음악을 튼다.
 * @returns 지금 켜져 있는지와 끄고 켜는 함수
 */
export function useAtelierBgm(): { on: boolean; toggle(): void } {
  const [on, setOn] = useState(bgmEnabled);
  useEffect(() => {
    active++;
    play();
    watch();
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      active = Math.max(0, active - 1);
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      if (!active) {
        unwatch();
        stop();
      }
    };
  }, []);
  const toggle = () => {
    const next = !on;
    saveEnabled(next);
    setOn(next);
    if (next) play();
    else stop();
  };
  return { on, toggle };
}
