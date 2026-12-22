import { handset, pose, phoneFocal, phoneIcons, slotPosition, type PhoneIcon } from './Phone';
import { flight, orbitAngle } from './flight';
import { cardView, pickup, viewport } from './OrbitType';
import { sticker } from './Stickers';
import { useLayoutEffect, useRef } from 'react';
import { cancelRender, continueRender, delayRender, random, staticFile } from 'remotion';
import * as T from 'three';
import { Box, heroY, mix, progress as p, swift, useTime } from './motion';

// Static positions use the same curled stock, artwork and lighting as the film.
export type Cover = Record<
  string,
  [x: number, y: number, size: number, roll: number, axis: number, yaw: number]
>;

function rig(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  layout: Box[],
  finish: boolean,
  saved: boolean,
  icons: Map<string, PhoneIcon>,
  cover?: Cover,
) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  // Remotion sets the browser pixel ratio to the requested export scale.
  // Keep the framing in CSS pixels and rasterize the meshes at delivery size.
  renderer.setPixelRatio(Math.min(2, Math.max(1, window.devicePixelRatio)));
  renderer.setSize(saved ? viewport.width : 1920, saved ? viewport.height : 1080, false);
  const scene = new T.Scene();
  const focal = finish || saved ? 1450 : phoneFocal;
  const camera = new T.PerspectiveCamera((2 * Math.atan(540 / focal) * 180) / Math.PI, 16 / 9, 100, 10000);
  camera.position.z = focal;
  const cards = layout.filter((b) => b.w < 130 && b.y < 900 && (!cover || b.id in cover));
  const phone = finish || saved || cover ? null : handset();
  if (phone) scene.add(phone);
  const fleet = cards.map((box, i) => {
    const extra = box.id === 'bookmark-card';
    const icon = icons.get(box.id);
    if (!extra && !icon) throw Error('Missing artwork for ' + box.id);
    const { mesh: g, lettering } = sticker(img, box, icon);
    scene.add(g);
    // Each lane moves at a different depth around the title.
    const lane = i % 3;
    const seed = random('tile' + i);
    // Lift diagonally across the grid. Freeze the take-off transform so
    // detached stickers no longer follow the rotating handset.
    const onPhone = icon !== undefined && icon.slot >= 0;
    const slot = onPhone ? icon.slot : i % 16;
    const launch = onPhone ? 1.95 + (slot % 4) * 0.076 + Math.floor(slot / 4) * 0.083 : 2.46 + seed * 0.16;
    const start = slotPosition(slot);
    const rotation = new T.Quaternion();
    let startSize = 100;
    const target = { x: box.x + box.w / 2 - 720, y: 540 - heroY - box.y - box.h / 2 };
    if (phone) {
      pose(phone, launch);
      start.applyMatrix4(phone.matrixWorld);
      const screenScale = 1 / (1 - start.z / focal);
      start.x *= screenScale;
      start.y *= screenScale;
      startSize = 100 * phone.scale.x * screenScale;
      rotation.copy(phone.quaternion);
    }
    return {
      box,
      g,
      i,
      lane,
      seed,
      extra,
      onPhone,
      slot,
      launch,
      start,
      startSize,
      target,
      rotation,
      lettering,
    };
  });
  function draw(t: number) {
    if (phone) pose(phone, t);
    if (saved) {
      // Render only the part seen through the browser window at output
      // resolution. Scaling up a canvas would magnify pixels on the label.
      const { zoom, cardX, cardY } = cardView(t);
      camera.setViewOffset(
        1920,
        1080,
        960 - cardX / zoom,
        540 - cardY / zoom,
        viewport.width / zoom,
        viewport.height / zoom,
      );
    }
    for (const {
      box,
      g,
      i,
      lane,
      seed,
      extra,
      onPhone,
      slot,
      launch,
      start,
      startSize,
      target,
      rotation,
      lettering,
    } of fleet) {
      const arrival = saved ? 8.53 : 4.65 + box.x * 0.00036 + box.y * 0.00032;
      const flatten = p(t, arrival - 0.32, arrival);
      const uniforms = g.material.uniforms;
      if (cover) {
        const [x, y, size, roll, axis, yaw] = cover[box.id];
        uniforms.caption.value = 0;
        uniforms.phase.value = seed * 6;
        uniforms.axis.value = axis;
        g.rotation.set(-0.15, yaw, roll);
        g.position.set(x - 960, 540 - y - (uniforms.iconY.value - 0.5) * size, 0);
        g.scale.setScalar(size);
        continue;
      }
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
        // Peel the foundry print off the cornflower page as the new tab
        // arrives behind it. The finite arc clears the toolbar and cursor.
        const land = p(t, 7.5, arrival, (u) => u * u * (3 - 2 * u));
        const arc = Math.sin(Math.PI * land);
        const size =
          mix(
            pickup.width,
            box.w,
            p(t, 7.88, arrival, (u) => u * u * (3 - 2 * u)),
          ) +
          arc * 56;
        const z = 410 * arc;
        const k = 1 - z / focal;
        const x = pickup.x * (1 - land) - 418 * arc;
        const y = pickup.y * (1 - land) + arc * (198 + 145 * Math.cos(Math.PI * land));
        uniforms.phase.value = t * 5;
        uniforms.axis.value = 0.76 + 0.55 * arc;
        uniforms.white.value *= p(t, 7.5, 7.65, swift);
        uniforms.amount.value = p(t, 7.5, 7.81, swift) * (1 - flatten);
        g.position.set(x * k, y * k, z);
        g.rotation.set(-0.49 * arc, 0.64 * arc, 0.45 * arc - 0.18 * Math.sin(2 * Math.PI * land));
        g.scale.setScalar(size * k);
        continue;
      }
      if (extra) {
        g.visible = !finish && flatten > 0;
        uniforms.amount.value = 0;
        uniforms.opacityK.value = flatten;
        g.position.set(target.x, target.y, 0);
        g.scale.set(box.w, box.h, 1);
        continue;
      }
      uniforms.phase.value = seed * 6 + t * 3.1;
      uniforms.axis.value = seed * 6.28 + 0.32 * Math.sin(i + t * 2);
      uniforms.amount.value = (finish ? 1 : 1 - flatten) * (0.89 + 0.11 * Math.cos(i + t * 3));
      uniforms.opacityK.value = 1;
      if (finish) {
        const burst = p(t, 0.14 + seed * 0.12, 1 + seed * 0.08, (u) => 1 - (1 - u) ** 3);
        const sweep = p(t, 0.586, 1.35, (u) => u * u);
        const angle = orbitAngle(box.id, -1.23 + 0.46 * burst + 0.42 * t);
        const rim = i % 2 === 0 ? -1 : 1;
        const radius = (1.03 + 0.111 * rim + (seed - 0.5) * 0.11) * burst + (1.13 + 0.14 * lane) * sweep;
        const x = 838 * Math.cos(angle) * radius,
          y = 442 * Math.sin(angle) * radius;
        const depth = mix(-790, 170 + seed * 550, burst);
        const k = 1 - depth / focal;
        g.position.set(x * k, y * k, depth);
        // Aim each sheet partway back at the camera at the perimeter so
        // the viewer can still recognize the artwork on the way out.
        g.rotation.set(
          0.74 * Math.atan2(y, focal) + 0.53 * Math.sin(i + 3.1 * t),
          -0.74 * Math.atan2(x, focal) + 0.62 * Math.cos(2.4 * t + i * 0.53),
          0.43 * Math.sin(i) + 0.51 * (t - 0.46),
          'YXZ',
        );
        uniforms.amount.value *= 0.97;
        g.scale.setScalar((145 + seed * 63 + rim * 14) * burst * k * (1 + 0.68 * sweep));
        g.visible = burst > 0 && t < 1.38;
      } else if (phone) {
        // Translucent additions must not punch a hole through icons still on the phone.
        g.visible = onPhone || t > launch;
        g.material.depthWrite = onPhone || t >= launch + 0.255;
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
        const { x, y, travel, settle, bow } = flight(t, box.id, i, seed, launch, start, arrival, target);
        uniforms.amount.value *= lift;
        uniforms.opacityK.value = onPhone ? 1 : p(t, launch + 0.075, launch + 0.255);
        const depth = 535 - lane * 230 + seed * 150;
        const z = (mix(start.z, depth, travel) + bow * 210 + Math.sin(lift * Math.PI) * 88) * (1 - settle);
        // Keep the routes in screen coordinates. Z controls the perspective
        // of a curled sticker without steering its printed icon off-course.
        const k = 1 - z / focal;
        g.position.set(x * k, y * k, z);
        const orientation = new T.Quaternion().setFromEuler(
          new T.Euler(
            (0.52 * Math.sin(i + t * 2) + bow * 0.53) * (1 - settle),
            (0.58 * Math.cos(i + t * 1.3) - bow * 0.68) * (1 - settle),
            (0.39 * Math.sin(seed * 9 + t) + 0.38 * bow) * (1 - settle),
          ),
        );
        g.quaternion.copy(rotation).slerp(
          orientation,
          p(t, launch, launch + 0.62, (u) => u * u * (3 - 2 * u)),
        );
        g.scale.setScalar(mix(mix(startSize, 172 + seed * 38, travel), box.w, settle) * k);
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
export function Orbit({
  finish = false,
  saved = false,
  cover,
}: {
  finish?: boolean;
  saved?: boolean;
  cover?: Cover;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof rig> | null>(null);
  const time = useTime();
  const latest = useRef(time);
  useLayoutEffect(() => {
    const wait = delayRender('Building the 3D bookmark scene');
    const img = new Image();
    img.src = staticFile(saved ? 'orbit-print.png' : 'base.png');
    let live = true;
    Promise.all([
      img.decode(),
      phoneIcons(saved),
      fetch(staticFile(saved ? 'orbit-card.json' : 'layout.json')).then((r) => r.json()),
    ])
      .then(([, icons, boxes]) => {
        if (!live) return;
        stage.current = rig(canvas.current!, img, boxes, finish, saved, icons, cover);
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
  }, [finish, saved, cover]);
  useLayoutEffect(() => {
    latest.current = time;
    stage.current?.draw(time);
  }, [time]);
  return (
    <canvas
      ref={canvas}
      style={{
        position: 'absolute',
        inset: 0,
        width: saved ? viewport.width : 1920,
        height: saved ? viewport.height : 1080,
      }}
    />
  );
}
