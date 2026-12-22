import { staticFile } from 'remotion';
import * as T from 'three';
import { cream, mix, progress as p, swift } from './motion';

// In display order, with the final four in the dock.
const apps = [
  'google-gmail',
  'google-drive',
  'slack-icon',
  'google-calendar',
  'figma',
  'notion-icon',
  'google-meet',
  'todoist-icon',
  'spotify-icon',
  'pinterest',
  'reddit-icon',
  'discord-icon',
  'youtube-icon',
  'netflix-icon',
  'twitch',
  'vimeo-icon',
];
type Art = { id: string; title: string; iconPath: string };
export type PhoneIcon = { slot: number; texture: T.CanvasTexture; title: string };

function print(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w * 3;
  canvas.height = h * 3;
  const c = canvas.getContext('2d')!;
  c.scale(3, 3);
  paint(c);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function rect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string | CanvasGradient,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}

export async function phoneIcons(saved: boolean) {
  const data: Art[] = saved
    ? [{ id: 'orbit', title: 'Orbit Type', iconPath: staticFile('orbit.svg') }]
    : await fetch(staticFile('phone.json')).then((r) => r.json());
  const icons = new Map<string, PhoneIcon>();
  await document.fonts.load('600 16px "Outfit Variable"');
  await Promise.all(
    data.map(async (app) => {
      const slot = apps.indexOf(app.id);
      const img = new Image();
      img.src = app.iconPath;
      await img.decode();
      const texture = print(100, 100, (c) => {
        const dock = slot < 0 || slot >= 12;
        const y = dock ? 14 : 3;
        const size = 51;
        const vb = saved ? null : atob(app.iconPath.split(',')[1]).match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
        const aspect = vb ? Number(vb[1]) / Number(vb[2]) : 1;
        const w = size * Math.min(1, aspect),
          h = size * Math.min(1, 1 / aspect);
        c.drawImage(img, 50 - w / 2, y + 36 - h / 2, w, h);
        if (!dock) {
          c.fillStyle = 'white';
          c.font = '500 15px "Outfit Variable"';
          c.textAlign = 'center';
          c.shadowBlur = 7;
          c.shadowColor = '#00101f';
          c.shadowOffsetY = 2;
          c.fillText(app.title, 50, 94);
        }
      });
      icons.set(app.id, { slot, texture, title: app.title });
    }),
  );
  return icons;
}

function wallpaper(c: CanvasRenderingContext2D) {
  c.beginPath();
  c.roundRect(0, 0, 408, 840, 55);
  c.clip();
  const base = c.createLinearGradient(0, 0, 320, 840);
  base.addColorStop(0, '#021223');
  base.addColorStop(0.4, '#2b4056');
  base.addColorStop(1, '#02091c');
  c.fillStyle = base;
  c.fillRect(0, 0, 408, 840);
  // Sweeping folds under the icons, with a bright lip on the crest.
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(0, i * 143);
    const grad = c.createLinearGradient(65, 345, 0, 481);
    grad.addColorStop(0, [cream, '#d6bb88', '#8ba4c4', '#f4ead4'][i]);
    grad.addColorStop(0.36, ['#506882', '#886d49', '#354c66', '#675e4e'][i]);
    grad.addColorStop(1, '#020d29');
    c.beginPath();
    c.moveTo(-2, 360);
    c.bezierCurveTo(205, 409, 206, 125, 435, 71);
    c.lineTo(435, 900);
    c.lineTo(-2, 900);
    c.closePath();
    c.fillStyle = grad;
    c.fill();
    c.restore();
  }
  const shade = c.createLinearGradient(0, 0, 0, 840);
  shade.addColorStop(0, '#00000000');
  shade.addColorStop(0.48, '#010b2335');
  shade.addColorStop(1, '#000412c9');
  c.fillStyle = shade;
  c.fillRect(0, 0, 408, 840);
  rect(c, 13, 691, 382, 102, 34, '#c7e9ff35');
  for (let i = 0; i < 3; i++) rect(c, 184 + 16 * i, 647, 8, 8, 4, i ? '#ffffff65' : '#fff');
  rect(c, 134, 818, 140, 5, 3, '#f5fcff');
  // Status display, lens and gesture area.
  rect(c, 195, 14, 18, 18, 9, '#010206');
  rect(c, 199, 18, 10, 10, 5, '#071224');
  rect(c, 201, 19, 4, 4, 2, '#20416c');
  c.fillStyle = 'white';
  c.font = '600 16px "Outfit Variable"';
  c.fillText('9:41', 36, 34);
  for (let i = 0; i < 4; i++) rect(c, 293 + 5 * i, 30 - 3 * i, 3.8, 4 + 3 * i, 1, '#fff');
  c.strokeStyle = 'white';
  c.lineWidth = 2.3;
  for (const r of [2, 6, 10]) {
    c.beginPath();
    c.arc(330, 33, r, -2.36, -0.78);
    c.stroke();
  }
  rect(c, 348, 22, 25, 12, 3, '#fff');
  rect(c, 374, 25, 2, 6, 1, '#ffffffaa');
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.font = '500 82px "Outfit Variable"';
  c.fillText('9:41', 204, 151);
  c.font = '500 20px "Outfit Variable"';
  c.shadowColor = '#001325';
  c.shadowBlur = 10;
  c.fillText('Thursday, December 17', 204, 188);
}

// Rounded extrusions keep the machined edge and buttons visible through the turn.
function slab(w: number, h: number, r: number, depth: number, bevel: number, material: T.Material) {
  const shape = new T.Shape(),
    x = w / 2 - r,
    y = h / 2 - r;
  shape.absarc(x, y, r, 0, Math.PI / 2, false);
  shape.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
  shape.absarc(-x, -y, r, Math.PI, 1.5 * Math.PI, false);
  shape.absarc(x, -y, r, 1.5 * Math.PI, 2 * Math.PI, false);
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 6,
    curveSegments: 18,
  });
  geometry.translate(0, 0, -depth / 2);
  return new T.Mesh(geometry, material);
}

export function handset() {
  const group = new T.Group();
  const titanium = new T.ShaderMaterial({
    vertexShader: `
    varying vec3 n,v;
    void main(){
      vec4 pos=modelViewMatrix*vec4(position,1.);
      n=normalMatrix*normal;
      v=-pos.xyz;
      gl_Position=projectionMatrix*pos;
    }`,
    fragmentShader: `
    varying vec3 n,v;
    void main(){
      vec3 r=reflect(-normalize(v),normalize(n));
      float u=r.y+.22*r.x;
      float strip=exp(-pow(abs(u-.13)*12.,2.))+.72*exp(-pow(abs(u+.25)*22.,2.));
      vec3 metal=vec3(.039,.075,.105)+vec3(.13,.21,.28)*(.5+.5*r.x)+vec3(.59,.8,.93)*strip;
      gl_FragColor=vec4(metal,1.);
      #include <colorspace_fragment>
    }`,
  });
  const rim = slab(428, 860, 64, 24, 5, titanium);
  const glass = slab(426, 858, 63, 2, 2, new T.MeshBasicMaterial({ color: '#020408' }));
  glass.position.z = 17;
  group.add(rim, glass);
  for (const [side, y, h] of [
    [1, 79, 106],
    [-1, 185, 69],
    [-1, 96, 69],
  ]) {
    const button = slab(10, h, 5, 3, 1.7, titanium);
    button.rotation.y = (side * Math.PI) / 2;
    button.position.set(side * 220, y, 0);
    group.add(button);
  }
  const screen = new T.Mesh(
    new T.PlaneGeometry(408, 840),
    new T.MeshBasicMaterial({
      map: print(408, 840, wallpaper),
      alphaTest: 0.5,
    }),
  );
  screen.position.z = 21;
  group.add(screen);
  return group;
}

// A long lens keeps the handset rectangular even at the side of the frame.
export const phoneFocal = 6000;
export function pose(phone: T.Group, t: number) {
  const intro = p(t, -0.16, 0.94, swift);
  const recoil = p(t, 2.13, 2.72, (u) => u * u * (3 - 2 * u));
  const turn = p(t, 2.08, 3.045, (u) => u * u * (3 - 2 * u));
  const collapse = p(t, 2.43, 3.045, (u) => u * u * (3 - 2 * u));
  // Keep the pivot clear of the question so the two ends of the phone
  // are visible all the way to the same vanishing point.
  const x = 508 + 58 * (1 - intro) - 34 * p(t, 0, 2.18) + 154 * recoil;
  phone.position.set(x, 8 * Math.sin(t * 2.7) * (1 - recoil), 15 + 38 * intro);
  const yaw = -Math.atan2(x, phoneFocal - phone.position.z);
  phone.rotation.set(
    0.022 * (1 - turn),
    yaw + mix(-0.11, 0.045, p(t, -0.35, 2.2)) * (1 - turn) - (turn * Math.PI) / 2,
    (-0.056 + 0.019 * intro + 0.021 * t) * (1 - turn),
    'YXZ',
  );
  const k = 0.95 + intro * 0.045 + 0.033 * p(t, 0, 2.15);
  phone.scale.setScalar(k * (1 - collapse));
  phone.visible = collapse < 1;
  phone.updateMatrixWorld();
}

export function slotPosition(slot: number) {
  return new T.Vector3(((slot % 4) - 1.5) * 95, [139, 8, -123, -322][Math.floor(slot / 4)], 23);
}
