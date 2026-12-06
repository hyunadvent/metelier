import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Dialog } from '../coloring/dialogs';
import { Character3D } from './Character3D';
import { configureRenderer, createOutline } from './room';
import { DEFAULT_BODY, OUTFIT_COST, OUTFIT_ITEMS, OUTFIT_SLOT_INFO, OUTFIT_SLOTS, ownsOutfit, wornItem, type Outfit, type OutfitItem, type OutfitSlot } from './outfits';

interface OutfitDialogProps {
  outfit: Outfit;
  /** 의상을 바꿀 때마다 (화실의 캐릭터에도 바로 입히고 저장한다) */
  onChange(outfit: Outfit): void;
  /** 산 것 (화실 꾸밈의 unlocks) */
  unlocks: readonly string[];
  /** 지금 쓸 수 있는 색칠 포인트 */
  points: number;
  /** 사려 할 때: 받는 쪽이 로그인과 포인트를 확인하고 산다. 샀으면 true */
  onBuy(item: OutfitItem): boolean;
  onClose(): void;
}

/** 의상 교체 창: 왼쪽은 의상을 입은 캐릭터(천천히 돈다), 오른쪽은 다섯 칸과 그 칸에서 고를 수 있는 의상 */
export function OutfitDialog({ outfit, onChange, unlocks, points, onBuy, onClose }: OutfitDialogProps) {
  const host = useRef<HTMLDivElement>(null);
  const preview = useRef<Character3D | null>(null);
  /** 고른 칸 (그 칸의 의상 목록을 오른쪽에 보여 준다). 처음에는 머리 */
  const [slot, setSlot] = useState<OutfitSlot>('head');
  /** 사지 않은 의상을 눌러 입어 본 것 (칸마다 하나). 미리 보기에만 입히고, 구매 버튼으로 산다 */
  const [tried, setTried] = useState<Outfit>({});
  /** 구매 창이 열려 있다 */
  const [buying, setBuying] = useState(false);
  /** 미리 보기 캐릭터가 저절로 도는가 (멈추면 끌어서만 돌린다) */
  const [spinning, setSpinning] = useState(true);
  const spinRef = useRef(true);
  spinRef.current = spinning;

  // 미리 보기: 작은 화면에 캐릭터 하나만 그린다
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }
    configureRenderer(renderer);
    renderer.shadowMap.enabled = false;
    const outline = createOutline(renderer);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff6e8, 0xe9c9a4, 1.4), new THREE.AmbientLight(0xfff3e4, 0.6));
    const sun = new THREE.DirectionalLight(0xffe2b0, 2.2);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    const character = new Character3D();
    character.setOutfit(outfit);
    preview.current = character;
    scene.add(character.group);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    camera.position.set(0, 0.85, 3.4);
    camera.lookAt(0, 0.68, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    const resize = () => {
      const w = el.clientWidth || 200;
      const h = el.clientHeight || 260;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    // 끌면 손가락(마우스)을 따라 돌리고, 놓으면 다시 천천히 저절로 돈다
    let drag: { pointer: number; x: number } | null = null;
    const canvas = renderer.domElement;
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    const onDown = (e: PointerEvent) => {
      drag = { pointer: e.pointerId, x: e.clientX };
      canvas.style.cursor = 'grabbing';
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // 캡처가 안 되는 포인터여도 계속한다.
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      character.group.rotation.y += (e.clientX - drag.x) * 0.012;
      drag.x = e.clientX;
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      drag = null;
      canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!drag && spinRef.current) character.group.rotation.y += dt * 0.6;
      character.update(dt);
      outline.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      character.dispose();
      preview.current = null;
      renderer.dispose();
      renderer.domElement.remove();
    };
    // 미리 보기는 창을 열 때 한 번 만든다 (의상은 아래에서 바꾼다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dressed = (base: Outfit, s: OutfitSlot, id: string | null): Outfit => {
    const next: Outfit = { ...base };
    if (id === null || (s === 'body' && id === DEFAULT_BODY)) delete next[s];
    else next[s] = id;
    return next;
  };
  /** 미리 보기에 입힌 모습: 입은 옷 위에 입어 보는 옷 */
  const shown: Outfit = { ...outfit, ...tried };

  // 미리 보기: 입어 보는 의상까지 입힌다 (화실의 캐릭터는 산 것만 입는다)
  useEffect(() => {
    preview.current?.setOutfit({ ...outfit, ...tried });
  }, [outfit, tried]);

  const untry = (s: OutfitSlot) =>
    setTried((t) => {
      const next = { ...t };
      delete next[s];
      return next;
    });

  /** 가진 의상(또는 없음)을 고르면 바로 입는다 */
  const choose = (s: OutfitSlot, id: string | null) => {
    untry(s);
    onChange(dressed(outfit, s, id));
  };

  /** 사지 않은 의상은 미리 보기에서 입어 보기만 한다 (다시 누르면 벗는다) */
  const press = (s: OutfitSlot, item: OutfitItem) => {
    if (ownsOutfit(item.id, unlocks)) {
      choose(s, item.id);
      return;
    }
    if (tried[s] === item.id) untry(s);
    else setTried((t) => ({ ...t, [s]: item.id }));
  };

  /** 입어 보는 의상 (살 것) */
  const toBuy = OUTFIT_SLOTS.flatMap((s) => {
    const item = OUTFIT_ITEMS[s].find((it) => it.id === tried[s]);
    return item ? [{ slot: s, item }] : [];
  });
  const total = toBuy.length * OUTFIT_COST;

  /** 입어 보는 의상을 모두 사서 입는다 */
  const buyAll = () => {
    setBuying(false);
    let next = outfit;
    let bought = false;
    for (const { slot: s, item } of toBuy) {
      if (!onBuy(item)) break;
      next = dressed(next, s, item.id);
      untry(s);
      bought = true;
    }
    if (bought) onChange(next);
  };

  return (
    <Dialog title="👗 의상 교체" onClose={onClose}>
      <div className="outfit" data-testid="outfit-dialog">
        <div className="outfit__stage">
          <div className="outfit__preview" ref={host} aria-label="의상을 입은 캐릭터" />
          <button
            type="button"
            className="outfit__spin"
            data-testid="outfit-spin"
            aria-pressed={!spinning}
            onClick={() => setSpinning((v) => !v)}
          >
            <span aria-hidden="true">{spinning ? '⏸️' : '▶️'}</span> {spinning ? '회전 멈춤' : '회전 재생'}
          </button>
        </div>
        <div className="outfit__side">
          <ul className="outfit__slots">
            {OUTFIT_SLOTS.map((s) => {
              const worn = wornItem(shown, s);
              return (
                <li key={s}>
                  <button
                    type="button"
                    className="outfit__slot"
                    aria-pressed={slot === s}
                    data-slot={s}
                    onClick={() => setSlot(s)}
                  >
                    <span className="outfit__slot-icon" aria-hidden="true">
                      {worn?.icon ?? OUTFIT_SLOT_INFO[s].icon}
                    </span>
                    <span className="outfit__slot-text">
                      <strong>{OUTFIT_SLOT_INFO[s].label}</strong>
                      <span>{worn?.label ?? '없음'}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="outfit__points">
            의상은 하나에 🎨 {OUTFIT_COST}포인트 (지금 {points}포인트)
          </p>
        </div>
        {/* 고른 칸의 의상: 오른쪽 열, 많아지면 스크롤 */}
        <div className="outfit__list">
          {slot && (
            <ul className="outfit__items" aria-label={`${OUTFIT_SLOT_INFO[slot].label} 고르기`}>
              {slot !== 'body' && (
                <li>
                  <button type="button" className="outfit__item" aria-pressed={!shown[slot]} onClick={() => choose(slot, null)}>
                    <span aria-hidden="true">🚫</span>
                    <span>없음</span>
                  </button>
                </li>
              )}
              {OUTFIT_ITEMS[slot].map((item) => {
                const has = ownsOutfit(item.id, unlocks);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`outfit__item${has ? '' : ' outfit__item--locked'}${tried[slot] === item.id ? ' outfit__item--trying' : ''}`}
                      aria-pressed={wornItem(shown, slot)?.id === item.id}
                      data-item={item.id}
                      onClick={() => press(slot, item)}
                    >
                      <span aria-hidden="true">{item.icon}</span>
                      <span>{item.label}</span>
                      {!has && <span className="outfit__price">{tried[slot] === item.id ? '입어 보는 중' : `🎨 ${OUTFIT_COST}`}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="dialog__actions">
        <button className="button button--primary" onClick={onClose}>
          다 했어요
        </button>
        <button className="button" data-testid="outfit-buy" disabled={toBuy.length === 0} onClick={() => setBuying(true)}>
          {/* 입어 보는 의상이 있으면 몇 개를 몇 포인트에 사는지 버튼에 바로 보인다 */}
          🛒 구매{toBuy.length ? ` (${toBuy.length}개 · 🎨 ${total}포인트)` : ''}
        </button>
      </div>
      {buying && (
        <Dialog title="🛒 의상 구매" onClose={() => setBuying(false)}>
          <ul className="outfit-buy__list" data-testid="outfit-buy-dialog">
            {toBuy.map(({ item }) => (
              <li key={item.id}>
                <span aria-hidden="true">{item.icon}</span> {item.label}
                <span className="outfit-buy__price">🎨 {OUTFIT_COST}포인트</span>
              </li>
            ))}
          </ul>
          <p className="dialog__text">
            모두 <strong>{total}포인트</strong>예요. (지금 {points}포인트)
            {points < total && <><br />포인트가 {total - points}점 모자라요.</>}
          </p>
          <div className="dialog__actions">
            <button className="button" onClick={() => setBuying(false)}>
              취소
            </button>
            <button className="button button--primary" disabled={points < total} onClick={buyAll}>
              확인
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
