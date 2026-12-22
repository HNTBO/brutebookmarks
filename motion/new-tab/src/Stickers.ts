import { savedCard } from './detail-crops';
import type { PhoneIcon } from './Phone';
import { cream, type Box } from './motion';
import * as T from 'three';

// Measure the same font as the dashboard, snapping each advance to a low-ink
// column so the type-on reveals whole letters from the captured browser pixels.
function letterStops(ctx: CanvasRenderingContext2D, title: string) {
  ctx.font = '500 24px "Outfit Variable"';
  const metrics = ctx.measureText(title);
  const width = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
  const size = ctx.canvas.width;
  const px = (n: number) => Math.round((n * size) / 256);
  const height = px(52);
  const pixels = ctx.getImageData(0, px(192), size, height).data;
  const ink = Array.from({ length: size }, (_, x) => {
    // Exclude the card border, which is brighter than its fill.
    if (x < px(10) || x > size - 1 - px(10)) return 0;
    let sum = 0;
    for (let y = 0; y < height; y++) sum += Math.max(0, pixels[4 * (y * size + x)] - 60);
    return sum;
  });
  const first = ink.findIndex((v) => v > 100);
  const last = size - 1 - [...ink].reverse().findIndex((v) => v > 100);
  const stops = [0];
  for (let i = 1; i < title.length; i++) {
    const u = (ctx.measureText(title.slice(0, i)).width + metrics.actualBoundingBoxLeft) / width;
    const edge = Math.round(first + (last - first) * u);
    let best = edge;
    for (let x = edge - px(4); x <= edge + px(4); x++) {
      if (ink[x] + Math.abs(x - edge) * 55 < ink[best] + Math.abs(best - edge) * 55) best = x;
    }
    stops.push(best / size);
  }
  return [...stops, 1];
}

export function sticker(img: HTMLImageElement, box: Box, icon?: PhoneIcon) {
  const canvas = document.createElement('canvas');
  // Match the projected bookmark in the UHD close-up.
  const closeup = box.id === 'orbit';
  const size = closeup ? 1152 : 256;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const source = closeup ? savedCard : { x: 0, y: 0, width: 1440 };
  const dpr = img.naturalWidth / source.width;
  ctx.drawImage(
    img,
    (box.x - source.x) * dpr,
    (box.y - source.y) * dpr,
    box.w * dpr,
    box.h * dpr,
    0,
    0,
    size,
    size,
  );
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;

  const geometry = new T.PlaneGeometry(1, 1, 44, 44);
  const material = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    uniforms: {
      printMap: { value: texture },
      iconMap: { value: icon?.texture ?? texture },
      iconY: { value: icon && icon.slot >= 0 && icon.slot < 12 ? 0.61 : 0.5 },
      shrink: { value: 0 },
      white: { value: 1 },
      caption: { value: 0 },
      trace: { value: icon ? 0 : 1 },
      textEdge: { value: icon ? 0 : 1 },
      traceColor: { value: new T.Color(cream) },
      backing: { value: new T.Color('#494336') },
      cutEdge: { value: new T.Color('#928468') },
      amount: { value: 1 },
      axis: { value: 0 },
      phase: { value: 0 },
      opacityK: { value: 1 },
    },
    vertexShader: `
      uniform float amount, axis, phase;
      varying vec2 tex;
      varying vec3 surfaceNormal, worldPoint;
      void main(){
        tex=uv;
        vec2 dir=vec2(cos(axis),sin(axis));
        float u=dot(position.xy,dir);
        // Roll the free corner over a cylinder. Its arc length equals the
        // original paper length so the artwork never stretches at the fold.
        float hinge=.21+.053*sin(phase);
        float freeEdge=max(u-hinge,0.);
        float curvature=amount*(8.4+.65*cos(phase));
        float theta=freeEdge*curvature;
        vec3 pos=position;
        if(curvature>.0001){
          pos.xy+=dir*(sin(theta)/curvature-freeEdge);
          pos.z+=(1.-cos(theta))/curvature;
        }
        float wave=amount*.048*sin(u*6.+phase);
        pos.z+=wave;
        float slope=amount*.288*cos(u*6.+phase);
        // Transform the deformed normal back out of view space.
        vec3 n=normalMatrix*vec3(-dir*(sin(theta)+slope),cos(theta));
        surfaceNormal=vec3(vec4(n,0.)*viewMatrix);
        worldPoint=(modelMatrix*vec4(pos,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      uniform sampler2D printMap,iconMap;
      uniform float shrink,iconY,white,caption,trace,textEdge;
      uniform vec3 backing, cutEdge, traceColor;
      uniform float opacityK,amount;
      varying vec2 tex;
      varying vec3 surfaceNormal, worldPoint;
      void main(){
        vec4 paint=texture2D(printMap,tex);
        if(trace<1.){
          // The white stock peels off before a separate frame draws around
          // the landed mark. The rounded icon never morphs into a square.
          float size=1.-.49*shrink;
          vec2 pos=tex-vec2(.5,mix(iconY,.526,shrink));
          vec2 uv=pos/size+vec2(.5,iconY);
          vec4 glyph=texture2D(iconMap,clamp(uv,0.,1.));
          if(iconY>.55&&uv.y<.22)glyph.a*=caption;
          vec2 d=abs(pos/size)-.18;
          float sd=length(max(d,0.))+min(max(d.x,d.y),0.)-.18;
          float aa=max(fwidth(sd),.001);
          float stock=white*(1.-smoothstep(-aa*.5,aa*.5,sd));
          float alpha=glyph.a+stock*(1.-glyph.a);
          vec3 face=(glyph.rgb*glyph.a+vec3(stock)*(1.-glyph.a))/max(.001,alpha);
          if(trace>0.){
            vec2 q=vec2(tex.x,1.-tex.y);
            vec2 dist=min(q,1.-q);
            float path=dist.y<dist.x ? (q.y<.5?q.x:3.-q.x) : (q.x>.5?1.+q.y:4.-q.y);
            float line=1.-smoothstep(.012,.024,min(dist.x,dist.y));
            float tip=trace*4.12;
            line*=(1.-smoothstep(tip-.09,tip,path))*(1.-smoothstep(.72,1.,trace));
            float fill=smoothstep(.22,.94,trace);
            vec3 card=tex.y<.26?texture2D(printMap,vec2(tex.x,.32)).rgb:paint.rgb;
            face=mix(mix(card,face,alpha*(1.-fill)),traceColor,line);
            alpha=max(max(alpha,fill),line);
          }
          paint=vec4(face,alpha);
        } else if(tex.y<.26&&tex.y>.055&&tex.x>textEdge&&tex.x<.97){
          paint=texture2D(printMap,vec2(tex.x,.32));
        }
        if(paint.a<.02)discard;
        vec3 N=normalize(surfaceNormal)*(gl_FrontFacing?1.:-1.);
        vec3 V=normalize(cameraPosition-worldPoint);
        // Fixed upper-left key. The reflection depends on where the sheet
        // is in the orbit as well as which way each piece of it faces.
        vec3 toKey=vec3(-920.,1040.,1640.)-worldPoint;
        vec3 L=normalize(toKey);
        float diffuse=max(0.,dot(N,L));
        float power=4.2e6/(2.2e6+dot(toKey,toKey));
        float sheen=pow(max(0.,dot(N,normalize(L+V))),16.);
        float edge=min(min(tex.x,1.-tex.x),min(tex.y,1.-tex.y));
        vec3 body=gl_FrontFacing?paint.rgb:backing;
        body=mix(body,cutEdge,amount*(1.-smoothstep(.002,.011,edge)));
        vec3 fill=vec3(.44,.49,.53)+.09*N.y;
        vec3 light=body*fill+power*diffuse*(body*.92+.016*sheen);
        vec3 shaded=gl_FrontFacing?mix(paint.rgb,light,amount):light;
        gl_FragColor=vec4(shaded,paint.a*opacityK);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const stops = icon ? letterStops(ctx, icon.title) : [1];
  function lettering(fraction: number) {
    material.uniforms.textEdge.value = stops[Math.floor(fraction * (stops.length - 1))];
  }
  return { mesh, lettering };
}
