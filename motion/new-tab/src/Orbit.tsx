import { handset, pose, phoneFocal, phoneIcons, slotPosition, type PhoneIcon } from './Phone';
import { sticker } from './Stickers';
import { useLayoutEffect, useRef } from 'react';
import { cancelRender, continueRender, delayRender, random, staticFile } from 'remotion';
import * as T from 'three';
import { Box, heroY, mix, progress as p, swift, useTime } from './motion';

const tau = 2 * Math.PI;
const flight = (x: number) => 1 - (1 - x) ** 2 * (1 + 1.6 * x);
// Clockwise slots around the question. Daily exits high, Play exits low.
// The add buttons have no position in the orbit.
const slots = [10, 9, 8, 7, 6, 5, 4, 3, 2, -1, 11, 12, 13, 14, 1, 0, 23, -1, 15, 16, 17, 18, 19, 20, 21, 22];
function rig(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  layout: Box[],
  finish: boolean,
  saved: boolean,
  icons: Map<string, PhoneIcon>,
) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(1920, 1080, false);
  const scene = new T.Scene();
  const focal = finish || saved ? 1450 : phoneFocal;
  const camera = new T.PerspectiveCamera((2 * Math.atan(540 / focal) * 180) / Math.PI, 16 / 9, 100, 10000);
  camera.position.z = focal;
  const cards = layout.filter((b) => b.w < 130 && b.y < 900);
  const phone = finish || saved ? null : handset();
  if (phone) scene.add(phone);
  const fleet = cards.map((box, i) => {
    const extra = box.id === 'bookmark-card';
    const icon = icons.get(box.id);
    if (!extra && !icon) throw Error('Missing artwork for ' + box.id);
    const { mesh: g, lettering } = sticker(img, box, icon);
    scene.add(g);
    // Each lane moves at a different depth around the title.
    const lane = i % 3,
      order = Math.floor(i / 3);
    const seed = random('tile' + i);
    // Lift diagonally across the grid. Freeze the take-off transform so
    // detached stickers no longer follow the rotating handset.
    const onPhone = icon !== undefined && icon.slot >= 0;
    const slot = onPhone ? icon.slot : i % 16;
    const launch = onPhone ? 1.95 + (slot % 4) * 0.085 + Math.floor(slot / 4) * 0.099 : 2.56 + seed * 0.22;
    const start = slotPosition(slot);
    const rotation = new T.Quaternion();
    if (phone) {
      pose(phone, launch);
      start.applyMatrix4(phone.matrixWorld);
      rotation.copy(phone.quaternion);
    }
    return { box, g, i, lane, seed, order, extra, onPhone, slot, launch, start, rotation, lettering };
  });
  function draw(t: number) {
    if (phone) pose(phone, t);
    for (const {
      box,
      g,
      i,
      lane,
      order,
      seed,
      extra,
      onPhone,
      slot,
      launch,
      start,
      rotation,
      lettering,
    } of fleet) {
      const arrival = saved ? 8.53 : 4.65 + box.x * 0.00036 + box.y * 0.00032;
      const settle = p(t, 3.9 + seed * 0.22, arrival);
      const flatten = p(t, arrival - 0.32, arrival);
      const uniforms = g.material.uniforms;
      // One landing cue for both the opening cascade and the Quick Save reprise.
      if (!extra) {
        uniforms.caption.value = onPhone && !finish ? 1 - p(t, launch, launch + 0.18) : 0;
        uniforms.shrink.value = finish ? 0 : p(t, arrival - 0.56, arrival);
        uniforms.white.value = finish ? 1 : 1 - p(t, arrival - 0.31, arrival - 0.035);
        const drawStart = arrival + (saved ? 0.12 : 0.045);
        const drawEnd = drawStart + (saved ? 0.49 : 0.38);
        uniforms.trace.value = finish ? 0 : p(t, drawStart, drawEnd, (x) => x);
        lettering(p(t, drawEnd - 0.035, drawEnd + (saved ? 0.33 : 0.35), (x) => x));
      }
      // Follow the saved bookmark back onto the design row, in dashboard coordinates.
      if (saved) {
        const land = p(t, 7.88, arrival);
        const lift = 1 - land;
        uniforms.phase.value = t * 5;
        uniforms.axis.value = 0.76;
        uniforms.amount.value = 1 - flatten;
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
      uniforms.amount.value = (finish ? 1 : 1 - flatten) * (0.89 + 0.11 * Math.cos(i + t * 3));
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
      } else if (phone) {
        // Translucent additions must not punch a hole through icons still on the phone.
        g.visible = onPhone || t > launch;
        g.material.depthWrite = onPhone || t >= launch + 0.32;
        g.renderOrder = g.material.depthWrite ? 0 : 1;
        if (!g.visible) continue;
        if (t < launch) {
          uniforms.amount.value = 0;
          g.position.copy(slotPosition(slot)).applyMatrix4(phone.matrixWorld);
          g.quaternion.copy(phone.quaternion);
          g.scale.setScalar(100 * phone.scale.x);
          continue;
        }
        const lift = p(t, launch, launch + 0.32);
        const travel = p(t, launch, launch + 0.84 + seed * 0.23, flight);
        const arc = Math.sin(travel * Math.PI);
        uniforms.amount.value *= lift;
        uniforms.opacityK.value = onPhone ? 1 : lift;
        const angle = ((slots[i] ?? i) * tau) / 24 - 0.29 * (t - 3.42) - 0.16 * p(t, 3.85, 4.76);
        const radius = 0.933 + lane * 0.055 + seed * 0.054;
        const depth = 535 - lane * 230 + seed * 150;
        const k = 1 - depth / focal;
        const px = radius * Math.cos(angle) * 869 * k,
          py = radius * Math.sin(angle) * 438 * k;
        const x = mix(start.x, px, travel) - arc * (115 + seed * 92);
        const y = mix(start.y, py, travel) + arc * (slot < 8 ? 1 : -1) * 103;
        const z = mix(start.z, depth, travel) + arc * 175 + Math.sin(lift * Math.PI) * 88;
        g.position.set(mix(x, endX, settle), mix(y, endY, settle), mix(z, 0, settle));
        const orientation = new T.Quaternion().setFromEuler(
          new T.Euler(
            (0.52 * Math.sin(i + t * 2) + arc * 0.58) * (1 - settle),
            (0.58 * Math.cos(i + t * 1.3) - arc * 0.85) * (1 - settle),
            (0.39 * Math.sin(seed * 9 + t) + 0.46 * arc) * (1 - settle),
          ),
        );
        g.quaternion.copy(rotation).slerp(orientation, travel);
        g.scale.setScalar(mix(mix(103, (187 + seed * 56) * k, travel), box.w, settle));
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
      for (const { texture } of icons.values()) texture.dispose();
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
      phoneIcons(saved),
      fetch(staticFile(saved ? 'orbit-card.json' : 'layout.json')).then((r) => r.json()),
    ])
      .then(([, icons, boxes]) => {
        if (!live) return;
        stage.current = rig(canvas.current!, img, boxes, finish, saved, icons);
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
