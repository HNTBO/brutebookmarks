import type { Box } from './motion';
import * as T from 'three';

// A single sheet carries the whole bookmark, including the card fill and label.
export function sticker(img: HTMLImageElement, box: Box) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, box.x * 2, box.y * 2, box.w * 2, box.h * 2, 0, 0, 256, 256);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;

  const geometry = new T.PlaneGeometry(1, 1, 44, 44);
  const material = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    uniforms: {
      printMap: { value: texture },
      backing: { value: new T.Color('#044050') },
      cutEdge: { value: new T.Color('#147389') },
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
        float hinge=.31+.076*sin(phase);
        float freeEdge=max(u-hinge,0.);
        float curvature=amount*(7.1+.65*cos(phase));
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
      uniform sampler2D printMap;
      uniform vec3 backing, cutEdge;
      uniform float opacityK,amount;
      varying vec2 tex;
      varying vec3 surfaceNormal, worldPoint;
      void main(){
        vec4 paint=texture2D(printMap,tex);
        if(paint.a<.08)discard;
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
  return mesh;
}
