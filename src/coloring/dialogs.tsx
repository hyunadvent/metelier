import { useEffect, useState, type ReactNode } from 'react';
import { listGallery } from '../storage/db';
import type { PainterResult } from './habits';
import { PAINTER_AXES, PAINTER_TYPES } from './painterTypes';
import { builtinThumbnail, BUILTIN_PAINTINGS } from './builtinPaintings';
import { ShareButtons } from '../share/ShareButtons';
import { renderPainterCard } from '../share/cardImage';
import { buildShareUrl, shareText, siteBase, type SharedCard } from '../share/shareLink';
import { isTouchDevice } from '../app/device';
import { downloadAsPng } from '../share/shareActions';
import { usePopupClose } from '../app/popups';

export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  // 뒤로 가기로도 닫는다
  usePopupClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="dialog" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog__card" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="dialog__title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

const CONFETTI = ['#F48FB1', '#F9D65C', '#7CB86A', '#6FB7E9', '#B388EB', '#F4A24C', '#5CC8B8'];

/**
 * 숨결의 붓으로 완성했을 때 일어난 일: breathed 숨결이 깃들었다 (붓을 썼다), already 이미 깃든 그림,
 * cannot 숨결을 받을 수 없는 그림 (뒤의 둘은 붓을 쓰지 않았다). ready 는 아직 칠하는 중.
 */
export type BreathOutcome = 'breathed' | 'already' | 'cannot' | 'ready';

export function CompleteDialog(props: {
  artworkUrl: string | null;
  /** 이번에 얻은 색칠 포인트 (0 이면 보이지 않는다) */
  points?: number;
  /** 숨결의 붓으로 완성했으면 그 결과 */
  breath?: BreathOutcome | null;
  onClose(): void;
  onGallery(): void;
  /** 주면 "나는 어떤 화가?" 버튼이 생긴다 */
  onPainter?(): void;
}) {
  return (
    <Dialog title="완성했어요!" onClose={props.onClose}>
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 21 }, (_, k) => (
          <span
            key={k}
            style={{
              left: `${(k * 37) % 100}%`,
              background: CONFETTI[k % CONFETTI.length],
              animationDelay: `${(k % 7) * 0.12}s`,
              animationDuration: `${1.6 + (k % 5) * 0.25}s`,
            }}
          />
        ))}
      </div>
      {props.artworkUrl ? (
        <img className="dialog__artwork" src={props.artworkUrl} alt="완성한 그림" />
      ) : (
        <div className="dialog__artwork dialog__artwork--loading" />
      )}
      <p className="dialog__text">작품이 갤러리에 저장되었어요.</p>
      {(props.points ?? 0) > 0 && (
        <p className="dialog__points" data-testid="earned-points">
          🎨 색칠 포인트 +{props.points}
        </p>
      )}
      {props.breath === 'breathed' && (
        <p className="dialog__breath" data-testid="breath-result">
          ✨ 그림에 숨결이 깃들었어요! 전시관에 걸면 그림이 움직여요. 숨결의 붓은 사라지고 쓰던 붓으로 돌아왔어요.
        </p>
      )}
      {(props.breath === 'already' || props.breath === 'cannot') && (
        <p className="dialog__breath dialog__breath--kept" data-testid="breath-result">
          🌙 {props.breath === 'already' ? '이미 숨결이 깃든 그림이에요.' : '이 그림은 아직 숨결을 받을 수 없어요.'} 숨결의 붓은 그대로 남아 있어요.
        </p>
      )}
      {props.onPainter && (
        <button className="button button--painter" data-testid="painter-button" onClick={props.onPainter}>
          🎨 나는 어떤 화가?
        </button>
      )}
      <div className="dialog__actions">
        <button className="button" onClick={props.onClose}>
          계속 칠하기
        </button>
        <button className="button button--primary" onClick={props.onGallery}>
          갤러리 보기
        </button>
      </div>
    </Dialog>
  );
}

/**
 * "나는 어떤 화가?" 결과: 완성한 그림 카드 아래에 화가 유형과 설명, 그리고 네 축이 어느 쪽으로 기울었는지.
 */
export function PainterDialog(props: {
  artworkUrl: string | null;
  title: string;
  /** 공유 링크에 담을 그림 이름 (사진으로 만든 그림이면 담지 않는다) */
  paintingId: string;
  result: PainterResult;
  onClose(): void;
  onGallery(): void;
}) {
  const { type, axes } = props.result;
  const url = buildShareUrl(siteBase(), type.code, props.paintingId);
  const makeCard = async () => {
    const artwork = props.artworkUrl ? await (await fetch(props.artworkUrl)).blob() : null;
    return renderPainterCard({ artwork, title: props.title, type, site: siteBase() });
  };
  return (
    <Dialog title="나는 어떤 화가?" onClose={props.onClose}>
      <div className="painter-card" data-testid="painter-card" data-type={type.code}>
        {props.artworkUrl ? (
          <img className="painter-card__art" src={props.artworkUrl} alt={`${props.title} 완성 그림`} />
        ) : (
          <div className="painter-card__art dialog__artwork--loading" />
        )}
        <p className="painter-card__title">「{props.title}」</p>
        <p className="painter-card__name">
          {type.name}
        </p>
        <p className="painter-card__text">{type.description}</p>
        <p className="painter-card__who">누가 있나? : {type.who}</p>
      </div>
      <ul className="painter-axes" aria-label="성격">
        {PAINTER_AXES.map((axis) => {
          const v = axes[axis.key];
          return (
            <li key={axis.key} className="painter-axes__row">
              <span className={`painter-axes__side${v > 0 ? ' painter-axes__side--on' : ''}`}>{axis.plusLabel}</span>
              <span className="painter-axes__bar">
                <span className="painter-axes__fill" style={{ left: `${50 - Math.max(0, v) * 50}%`, right: `${50 + Math.min(0, v) * 50}%` }} />
              </span>
              <span className={`painter-axes__side${v <= 0 ? ' painter-axes__side--on' : ''}`}>{axis.minusLabel}</span>
            </li>
          );
        })}
      </ul>
      <ShareButtons makeCard={makeCard} text={shareText(type.code)} url={url} touch={isTouchDevice()} />
      <div className="dialog__actions">
        <button className="button" onClick={props.onClose}>
          닫기
        </button>
        <button className="button button--primary" onClick={props.onGallery}>
          갤러리 보기
        </button>
      </div>
    </Dialog>
  );
}

/**
 * 공유 링크를 열었을 때: 친구의 화가 유형을 보여 주고 "나도 색칠" 로 이끈다.
 */
export function SharedCardDialog(props: { shared: SharedCard; onPlay(paintingId: string | null): void; onClose(): void }) {
  const type = PAINTER_TYPES[props.shared.code];
  const painting = BUILTIN_PAINTINGS.find((p) => p.id === props.shared.painting) ?? null;
  return (
    <Dialog title="친구는 어떤 화가일까요?" onClose={props.onClose}>
      <div className="painter-card" data-testid="shared-card" data-type={type.code}>
        {painting && <img className="painter-card__art" src={builtinThumbnail(painting.id)} alt={`${painting.title} 완성 예시`} />}
        {painting && <p className="painter-card__title">친구가 칠한 그림 「{painting.title}」</p>}
        <p className="painter-card__name">
          {type.name}
        </p>
        <p className="painter-card__text">{type.description}</p>
        <p className="painter-card__who">누가 있나? : {type.who}</p>
      </div>
      <div className="dialog__actions">
        <button className="button" onClick={props.onClose}>
          화실 이동
        </button>
        <button className="button button--primary" data-testid="shared-play" onClick={() => props.onPlay(painting?.id ?? null)}>
          나도 색칠
        </button>
      </div>
    </Dialog>
  );
}

interface GalleryEntry {
  paintingId: string;
  title: string;
  url: string;
  /** 내려받을 때 PNG 로 다시 그릴 원본 */
  image: Blob;
  updatedAt: number;
}

export function GalleryDialog({ onClose }: { onClose(): void }) {
  const [items, setItems] = useState<GalleryEntry[] | null>(null);
  /** 내려받기에 실패했을 때 알릴 말 */
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const download = async (item: GalleryEntry) => {
    setDownloadError(null);
    if (!(await downloadAsPng(item.image, item.title))) setDownloadError('그림을 내려받지 못했어요. 잠시 뒤에 다시 해 보세요.');
  };

  useEffect(() => {
    let cancelled = false;
    let urls: string[] = [];
    listGallery()
      .then((list) => {
        if (cancelled) return;
        const entries = list.map((item) => ({
          paintingId: item.paintingId,
          title: item.title,
          url: URL.createObjectURL(item.image),
          image: item.image,
          updatedAt: item.updatedAt,
        }));
        urls = entries.map((e) => e.url);
        setItems(entries);
      })
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  return (
    <Dialog title="내 갤러리" onClose={onClose}>
      {items === null && <p className="dialog__text">불러오는 중…</p>}
      {items?.length === 0 && <p className="dialog__text">아직 완성한 그림이 없어요. 모든 칸을 칠하면 여기에 걸려요.</p>}
      {items && items.length > 0 && (
        <ul className="gallery">
          {items.map((item) => (
            <li key={item.paintingId} className="gallery__item">
              <img src={item.url} alt={item.title} />
              <div className="gallery__caption">
                <strong>{item.title}</strong>
                <span>{new Date(item.updatedAt).toLocaleDateString('ko-KR')}</span>
                <button type="button" className="gallery__download" onClick={() => void download(item)}>
                  내려받기
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {downloadError && <p className="dialog__text dialog__text--error">{downloadError}</p>}
      <div className="dialog__actions">
        <button className="button button--primary" onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}

/** 알려 주기만 하는 창 (고를 것이 없을 때) */
export function NoticeDialog(props: { title: string; text: string; closeLabel?: string; onClose(): void }) {
  return (
    <Dialog title={props.title} onClose={props.onClose}>
      <p className="dialog__text">{props.text}</p>
      <div className="dialog__actions">
        <button className="button button--primary" onClick={props.onClose}>
          {props.closeLabel ?? '알겠어요'}
        </button>
      </div>
    </Dialog>
  );
}

export function ConfirmDialog(props: { title: string; text: string; confirmLabel: string; onConfirm(): void; onClose(): void }) {
  return (
    <Dialog title={props.title} onClose={props.onClose}>
      <p className="dialog__text">{props.text}</p>
      <div className="dialog__actions">
        <button className="button" onClick={props.onClose}>
          취소
        </button>
        <button className="button button--danger" onClick={props.onConfirm}>
          {props.confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
