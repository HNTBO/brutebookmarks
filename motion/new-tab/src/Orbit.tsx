import { sticker } from './Stickers';
import { useLayoutEffect, useRef } from 'react';
import { cancelRender, continueRender, delayRender, random, staticFile } from 'remotion';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Box, cyan, heroY, ink, mix, progress as p, swift, useTime } from './motion';

const tau = 2 * Math.PI;
const color = (value: string) => new T.MeshBasicMaterial({ color: value });
function surface(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return new T.MeshBasicMaterial({ map: texture });
}

// Physical keys have a skirt, a bevel, a printed face, and independent travel.
function key(label: string, w: number) {
  const g = new T.Group();
  function layer(width: number, h: number, d: number, z: number, shade: string) {
    const piece = new T.Mesh(
      new RoundedBoxGeometry(width, h, d, 3, 14),
      new T.MeshStandardMaterial({ color: shade, metalness: 0.18, roughness: 0.36 }),
    );
    piece.position.z = z;
    g.add(piece);
  }
  layer(w + 24, 320, 40, -79, '#093749');
  layer(w + 12, 308, 90, -32, '#05768a');
  layer(w, 296, 46, 16, cyan);
  const top = new T.Mesh(
    new T.PlaneGeometry(w - 30, 266),
    surface((w - 30) * 2, 532, (c) => {
      c.fillStyle = cyan;
      c.fillRect(0, 0, c.canvas.width, 532);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '800 ' + (label === 'T' ? 372 : 288) + 'px "Outfit Variable"';
      c.fillStyle = ink;
      c.fillText(label, c.canvas.width / 2, 280);
    }),
  );
  top.position.z = 39.5;
  g.add(top);
  return g;
}

function rig(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  art: HTMLImageElement,
  layout: Box[],
  finish: boolean,
) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(1920, 1080, false);
  const scene = new T.Scene();
  const focal = 1450;
  const camera = new T.PerspectiveCamera((2 * Math.atan(540 / focal) * 180) / Math.PI, 16 / 9, 1, 7000);
  camera.position.z = focal;
  scene.add(new T.HemisphereLight('#edffff', '#155570', 1.8));
  const light = new T.DirectionalLight('#ffffff', 2.3);
  light.position.set(-4, 7, 5);
  scene.add(light);
  const rim = new T.DirectionalLight('#40faff', 2.7);
  rim.position.set(6, 1, -2);
  scene.add(rim);

  const edge = new T.MeshStandardMaterial({ color: '#167489', metalness: 0.45, roughness: 0.3 });

  const cover = color(cyan);
  const bodies = new T.BoxGeometry(1, 1, 1);

  const cards = layout.filter((b) => b.w < 130 && b.y < 900);
  let iconIndex = 0;
  const fleet = cards.map((box, i) => {
    const g = new T.Group();
    const id = box.id;
    const extra = id === 'bookmark-card';
    const decal = extra ? null : sticker(art, iconIndex++);
    if (decal) g.add(decal);
    scene.add(g);
    const print = surface(240, 240, (c) =>
      c.drawImage(img, box.x * 2, box.y * 2, box.w * 2, box.h * 2, 0, 0, 240, 240),
    );
    print.transparent = true;
    const card = new T.Mesh(new T.PlaneGeometry(box.w, box.h), print);
    card.position.set(box.x + box.w / 2 - 720, 540 - heroY - box.y - box.h / 2, 0);
    card.renderOrder = -2;
    scene.add(card);
    // Each lane moves at a different depth around the title.
    const lane = i % 3,
      order = Math.floor(i / 3);
    const seed = random('tile' + i);
    return { box, g, i, lane, seed, order, extra, card, decal };
  });
  const keyboard = new T.Group();
  const ctrl = key('Ctrl', 478),
    letter = key('T', 296);
  ctrl.position.x = -240;
  letter.position.x = 330;
  const cross = new T.Group();
  for (const angle of [0, Math.PI / 2]) {
    const bar = new T.Mesh(bodies, color('#ffffff'));
    bar.scale.set(116, 22, 18);
    bar.rotation.z = angle;
    cross.add(bar);
  }
  cross.position.x = 90;
  keyboard.add(ctrl, letter, cross);
  scene.add(keyboard);

  // The store icon's cross, extruded so the front becomes the flat logo at rest.
  const path = new T.Shape();
  const points = [
    [-18, 106],
    [18, 106],
    [18, 18],
    [106, 18],
    [106, -18],
    [18, -18],
    [18, -106],
    [-18, -106],
    [-18, -18],
    [-106, -18],
    [-106, 18],
    [-18, 18],
  ];
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  const logo = new T.Mesh(
    new T.ExtrudeGeometry(path, {
      depth: 52,
      bevelEnabled: true,
      bevelThickness: 2,
      bevelSize: 1.6,
      bevelSegments: 2,
    }),
    [cover, edge],
  );
  logo.geometry.translate(0, 0, -54);
  scene.add(logo);

  function draw(t: number) {
    const pull = p(t, 2.1, 2.97);
    const dive = p(t, 3.33, 4.2);
    for (const { box, g, i, lane, order, seed, extra, card, decal } of fleet) {
      const arrival = 4.19 + box.x * 0.00035 + box.y * 0.00025;
      const settle = finish ? 0 : p(t, 3.39 + seed * 0.2, arrival);
      const flatten = finish ? 0 : p(t, arrival - 0.23, arrival);
      card.material.opacity = flatten;
      card.visible = flatten > 0;
      if (!decal) continue;
      const uniforms = decal.material.uniforms;
      uniforms.phase.value = seed * 6 + t * 3.1;
      uniforms.axis.value = seed * 6.28 + 0.32 * Math.sin(i + t * 2);
      uniforms.amount.value = (1 - flatten) * (0.89 + 0.11 * Math.cos(i + t * 3));
      uniforms.opacityK.value = 1 - flatten;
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
        g.visible = !extra && t < 2.1;
      } else {
        const angle = theta + 0.24 * t + pull * 0.94 + dive * 1.26;
        const radius =
          (0.8 + lane * 0.18 + seed * 0.18 + 0.1 * Math.sin(t * 1.65 + i)) * (1 + 0.38 * pull - 0.43 * dive);
        const z = 751 - lane * 475 + seed * 180 - 480 * pull + 150 * dive;
        const k = 1 - z / focal;
        const x = radius * Math.cos(angle) * 940 * k;
        const y = radius * Math.sin(angle) * 530 * k;
        g.position.set(mix(x, endX, settle), mix(y, endY + 5.8, settle), mix(z, 3, settle));
        g.rotation.set(
          (Math.sin(t * 1.55 + i) * 0.67 + pull * tau) * (1 - settle),
          (Math.cos(t * 1.36 + i) * 0.71 + dive * 1.7) * (1 - settle),
          (Math.sin(t + seed * 9) * 0.54 + pull * 1.2) * (1 - settle),
        );
        g.scale.setScalar(mix(126 + seed * 31, 35, settle * settle));
        g.visible = flatten < 1;
      }
    }
    const show = p(t, 2.38, 2.93, swift),
      hit = p(t, 2.9, 3.015) - p(t, 3.04, 3.27);
    keyboard.visible = !finish && t >= 2.38 && t < 3.86;
    keyboard.scale.setScalar(show * (1 - 0.058 * hit) * (1 - p(t, 3.36, 3.86)));
    keyboard.rotation.set(
      mix(-1.3, 0.3, show) + hit * 0.12,
      mix(-0.83, 0.21, show) - 0.3 * p(t, 2.8, 3.6),
      -0.14 + 0.08 * p(t, 2.7, 3.5),
    );
    keyboard.position.set(0, -130 * (1 - show) - hit * 28, 120 + 125 * p(t, 2.7, 3.42) - 1800 * dive);
    ctrl.position.z = -58 * hit;
    letter.position.z = -66 * hit;
    logo.visible = finish && t < 1.6;
    if (finish) {
      const spin = p(t, 0, 0.98, swift),
        park = p(t, 0.54, 1.31);
      logo.rotation.set(1.43 * (1 - spin), Math.PI * 2 * (1 - spin), -0.36 * (1 - spin));
      logo.position.set(0, 254 * park, -900 * (1 - spin));
      logo.scale.setScalar((0.8 + 1.6 * spin) * (1 - 0.69 * park));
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
export function Orbit({ finish = false }: { finish?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof rig> | null>(null);
  const time = useTime();
  const latest = useRef(time);
  useLayoutEffect(() => {
    const wait = delayRender('Building the 3D bookmark scene');
    const img = new Image();
    const art = new Image();
    art.src = staticFile('art.png');
    img.src = staticFile('base.png');
    let live = true;
    Promise.all([
      img.decode(),
      art.decode(),
      fetch(staticFile('layout.json')).then((r) => r.json()),
      document.fonts.load('800 160px "Outfit Variable"'),
    ])
      .then(([, , boxes]) => {
        if (!live) return;
        stage.current = rig(canvas.current!, img, art, boxes, finish);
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
  }, [finish]);
  useLayoutEffect(() => {
    latest.current = time;
    stage.current?.draw(time);
  }, [time]);
  return <canvas ref={canvas} width={1920} height={1080} style={{ position: 'absolute', inset: 0 }} />;
}
