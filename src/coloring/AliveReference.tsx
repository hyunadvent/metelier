import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { aliveRecipe, animatePicture, buildAliveMaps, type AliveClock } from '../atelier3d/alivePicture';

interface AliveReferenceProps {
  paintingId: string;
  /** 완성 예시 그림 */
  src: string;
  alt: string;
}

/**
 * 크게 본 완성 예시. 움직임을 정해 둔 그림(atelier3d/alivePicture.ts 의 ALIVE_RECIPES)이면
 * 숨결이 깃들었을 때처럼 그림 속이 움직인다: 완성 예시 위에 같은 크기의 캔버스를 얹어 전시관과 같은 셰이더로 그린다.
 * 움직임을 준비하는 동안이나 준비하지 못하면 움직이지 않는 완성 예시가 그대로 보인다.
 */
export function AliveReference({ paintingId, src, alt }: AliveReferenceProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [moving, setMoving] = useState(false);
  const alive = aliveRecipe(paintingId) !== null;

  useEffect(() => {
    const recipe = aliveRecipe(paintingId);
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!recipe || !canvas || !img) return;
    let stopped = false;
    let frame = 0;
    let observer: ResizeObserver | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    const trash: { dispose(): void }[] = [];

    const start = async () => {
      const [maps, image] = await Promise.all([buildAliveMaps(paintingId, recipe), loadImage(src)]);
      if (stopped) {
        // 준비하는 동안 닫았다
        maps.flow?.dispose();
        maps.layers?.texture.dispose();
        return;
      }
      if (maps.flow) trash.push(maps.flow);
      if (maps.layers) trash.push(maps.layers.texture);
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texture.needsUpdate = true;
      const material = new THREE.MeshBasicMaterial({ map: texture });
      const clock: AliveClock = { value: 0 };
      trash.push(texture, material, ...animatePicture(material, maps, clock, 0, image));
      const geometry = new THREE.PlaneGeometry(1, 1);
      trash.push(geometry);
      const scene = new THREE.Scene();
      scene.add(new THREE.Mesh(geometry, material));
      // 그림이 화면 가득 차게 -0.5~0.5 를 그대로 비춘다
      const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10);
      camera.position.z = 1;

      // 완성 예시 그림이 보이는 크기에 맞춘다
      const fit = () => {
        const { width, height } = img.getBoundingClientRect();
        if (width > 0 && height > 0) renderer?.setSize(width, height, false);
      };
      fit();
      observer = new ResizeObserver(fit);
      observer.observe(img);

      const begin = performance.now();
      const tick = (now: number) => {
        if (stopped || !renderer) return;
        clock.value = (now - begin) / 1000;
        renderer.render(scene, camera);
        frame = requestAnimationFrame(tick);
      };
      renderer.render(scene, camera);
      setMoving(true);
      frame = requestAnimationFrame(tick);
    };
    start().catch((e: unknown) => console.warn('완성 예시를 움직이지 못했습니다.', e));

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      for (const t of trash) t.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
      setMoving(false);
    };
  }, [paintingId, src]);

  return (
    <span className="reference-big__frame">
      <img ref={imgRef} src={src} alt={alt} />
      {alive && <canvas ref={canvasRef} className="reference-big__alive" data-moving={moving || undefined} data-testid="reference-alive" aria-hidden="true" />}
    </span>
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`그림을 불러오지 못했습니다: ${src}`));
    image.src = src;
  });
}
