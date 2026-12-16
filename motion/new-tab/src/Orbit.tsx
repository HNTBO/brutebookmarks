import { sticker } from './Stickers';
import { useLayoutEffect, useRef } from 'react';
import { cancelRender, continueRender, delayRender, random, staticFile } from 'remotion';
import * as T from 'three';
import { Box, heroY, mix, progress as p, swift, useTime } from './motion';

const tau = 2 * Math.PI;
function rig(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  layout: Box[],
  finish: boolean,
  saved: boolean,
) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(1920, 1080, false);
  const scene = new T.Scene();
  const focal = 1450;
  const camera = new T.PerspectiveCamera((2 * Math.atan(540 / focal) * 180) / Math.PI, 16 / 9, 1, 7000);
  camera.position.z = focal;
  const cards = layout.filter((b) => b.w < 130 && b.y < 900);
  const fleet = cards.map((box, i) => {
    const extra = box.id === 'bookmark-card';
    const g = sticker(img, box);
    scene.add(g);
    // Each lane moves at a different depth around the title.
    const lane = i % 3,
      order = Math.floor(i / 3);
    const seed = random('tile' + i);
    return { box, g, i, lane, seed, order, extra };
  });
  function draw(t: number) {
    const pull = p(t, 2.1, 2.97);
    const dive = p(t, 3.33, 4.2);
    for (const { box, g, i, lane, order, seed, extra } of fleet) {
      const arrival = 4.19 + box.x * 0.00035 + box.y * 0.00025;
      const settle = finish ? 0 : p(t, 3.39 + seed * 0.2, arrival);
      const flatten = finish ? 0 : p(t, arrival - 0.23, arrival);
      const uniforms = g.material.uniforms;
      // Follow the saved bookmark back onto the design row, in dashboard coordinates.
      if (saved) {
        const land = p(t, 7.88, 8.64);
        const lift = 1 - land;
        uniforms.phase.value = t * 5;
        uniforms.axis.value = 0.76;
        uniforms.amount.value = 1 - p(t, 8.28, 8.66);
        uniforms.opacityK.value = p(t, 7.85, 8.04, swift);
        g.position.set(-236 * lift, 195 * lift, 415 * lift);
        g.rotation.set(-0.37 * lift, 0.43 * lift, -0.21 * lift);
        g.scale.setScalar(box.w + 181 * lift);
        continue;
      }
      if (extra) {
        g.visible = !finish && flatten > 0;
        uniforms.amount.value = 0;
        uniforms.opacityK.value = flatten;
        g.position.set(box.x + box.w / 2 - 720, 540 - heroY - box.y - box.h / 2, 0);
        g.scale.set(box.w, box.h, 1);
        continue;
      }
      uniforms.phase.value = seed * 6 + t * 3.1;
      uniforms.axis.value = seed * 6.28 + 0.32 * Math.sin(i + t * 2);
      uniforms.amount.value = (1 - flatten) * (0.89 + 0.11 * Math.cos(i + t * 3));
      uniforms.opacityK.value = 1;
      const theta = (order * tau) / 9 + lane * 0.25 + seed * 0.18;
      const endX = box.x + box.w / 2 - 720,
        endY = 540 - heroY - box.y - box.h / 2;
      if (finish) {
        const burst = p(t, 0.21 + seed * 0.15, 1.24 + seed * 0.34, swift);
        const angle = theta + burst * 0.75 + t * 0.08;
        const radius = (1.03 + lane * 0.21 + seed * 0.2) * burst + 0.54 * p(t, 1.08, 1.91);
        const depth = 130 + seed * 560;
        const size = 1 - depth / focal;
        g.position.set(
          Math.cos(angle) * 1110 * radius * size,
          Math.sin(angle) * 670 * radius * size,
          depth - 1600 * (1 - burst),
        );
        g.rotation.set(Math.sin(i + t * 2) * 0.85, Math.cos(angle + t) * 0.94, 0.37 * Math.sin(i) + t * 0.5);
        g.scale.setScalar((89 + seed * 122) * burst);
        g.visible = t < 2.1;
      } else {
        const angle = theta + 0.24 * t + pull * 0.94 + dive * 1.26;
        const radius =
          (0.8 + lane * 0.18 + seed * 0.18 + 0.1 * Math.sin(t * 1.65 + i)) * (1 + 0.38 * pull - 0.43 * dive);
        const z = 751 - lane * 475 + seed * 180 - 480 * pull + 150 * dive;
        const k = 1 - z / focal;
        const x = radius * Math.cos(angle) * 940 * k;
        const y = radius * Math.sin(angle) * 530 * k;
        g.position.set(mix(x, endX, settle), mix(y, endY, settle), mix(z, 0, settle));
        g.rotation.set(
          (Math.sin(t * 1.55 + i) * 0.67 + pull * tau) * (1 - settle),
          (Math.cos(t * 1.36 + i) * 0.71 + dive * 1.7) * (1 - settle),
          (Math.sin(t + seed * 9) * 0.54 + pull * 1.2) * (1 - settle),
        );
        g.scale.setScalar(mix(130 + seed * 28, box.w, settle));
        g.visible = true;
      }
    }
    renderer.render(scene, camera);
  }
  return {
    draw,
    dispose() {
      scene.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return;
        obj.geometry.dispose();
        for (const m of [obj.material].flat()) {
          m.map?.dispose();
          m.uniforms?.printMap?.value.dispose();
          m.dispose();
        }
      });
      renderer.dispose();
    },
  };
}

// Render a deterministic frame on every Remotion seek, including nonsequential renders.
export function Orbit({ finish = false, saved = false }: { finish?: boolean; saved?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof rig> | null>(null);
  const time = useTime();
  const latest = useRef(time);
  useLayoutEffect(() => {
    const wait = delayRender('Building the 3D bookmark scene');
    const img = new Image();
    img.src = staticFile(saved ? 'with-orbit.png' : 'base.png');
    let live = true;
    Promise.all([
      img.decode(),
      fetch(staticFile(saved ? 'orbit-card.json' : 'layout.json')).then((r) => r.json()),
    ])
      .then(([, boxes]) => {
        if (!live) return;
        stage.current = rig(canvas.current!, img, boxes, finish, saved);
        stage.current.draw(latest.current);
        continueRender(wait);
      })
      .catch(cancelRender);
    return () => {
      live = false;
      continueRender(wait);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [finish, saved]);
  useLayoutEffect(() => {
    latest.current = time;
    stage.current?.draw(time);
  }, [time]);
  return <canvas ref={canvas} width={1920} height={1080} style={{ position: 'absolute', inset: 0 }} />;
}
