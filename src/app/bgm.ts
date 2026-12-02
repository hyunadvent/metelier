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

function play(): void {
  if (!active || !bgmEnabled() || document.hidden || !document.hasFocus())
    return;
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
      if (!active) stop();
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
