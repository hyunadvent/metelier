import { useEffect, useRef, type RefObject } from 'react';

/**
 * 지금 떠 있는 팝업들. 뒤로 가기(휴대폰의 뒤로 가기 제스처 포함)를 누르면
 * 화실을 나가는 대신 맨 위의 팝업부터 닫는다.
 * 팝업마다 usePopupClose 로 등록해 둔다.
 */
const stack: { close(): void }[] = [];

/** 팝업 하나를 등록한다. 돌려주는 함수를 부르면 등록을 뺀다. */
export function registerPopup(close: () => void): () => void {
  const entry = { close };
  stack.push(entry);
  return () => {
    const i = stack.indexOf(entry);
    if (i >= 0) stack.splice(i, 1);
  };
}

/**
 * 맨 위(가장 나중에 연) 팝업을 닫는다.
 * @returns 닫을 팝업이 있었으면 true
 */
export function closeTopPopup(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

/** 지금 떠 있는 팝업 수 */
export function openPopupCount(): number {
  return stack.length;
}

/**
 * 팝업이 떠 있는 동안 등록해 둔다 (뒤로 가기로 닫히게).
 * @param onClose 이 팝업을 닫는 함수
 * @param open 팝업이 떠 있는가 (조건부로 그리는 패널에 쓴다)
 */
export function usePopupClose(onClose: () => void, open = true): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    return registerPopup(() => onCloseRef.current());
  }, [open]);
}

/**
 * 떠 있는 동안 팝업 밖을 누르면(터치·마우스) 닫는다.
 * 누른 것은 그대로 전해진다: 팝업을 닫으면서 누른 버튼도 눌린다.
 * @param insides 팝업으로 치는 곳들 (팝업 자체와 그 팝업을 여닫는 버튼). 여기를 누르면 닫지 않는다
 */
export function useOutsideClose(open: boolean, onClose: () => void, ...insides: RefObject<Element | null>[]): void {
  const onCloseRef = useRef(onClose);
  const insidesRef = useRef(insides);
  useEffect(() => {
    onCloseRef.current = onClose;
    insidesRef.current = insides;
  });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target;
      if (target instanceof Node && insidesRef.current.some((ref) => ref.current?.contains(target))) return;
      onCloseRef.current();
    };
    // 붓이나 그림이 누른 것을 먼저 받아 멈춰도 닫히게, 내려가는 길에서 듣는다
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);
}
