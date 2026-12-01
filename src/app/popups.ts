import { useEffect, useRef } from 'react';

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
