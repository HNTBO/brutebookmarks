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
      amount: { value: 1 },
      axis: { value: 0 },
      phase: { value: 0 },
      opacityK: { value: 1 },
    },
    vertexShader: `
      uniform float amount, axis, phase;
      varying vec2 tex;
      varying vec3 normalView;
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
        normalView=normalMatrix*vec3(-dir*(sin(theta)+slope),cos(theta));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      uniform sampler2D printMap;
      uniform float opacityK,amount;
      varying vec2 tex;
      varying vec3 normalView;
      void main(){
        vec4 paint=texture2D(printMap,tex);
        if(paint.a<.08)discard;
        vec3 N=normalize(normalView)*(gl_FrontFacing?1.:-1.);
        vec3 L=normalize(vec3(-.48,.61,.75));
        float shine=pow(max(0.,dot(N,normalize(L+vec3(0.,0.,1.)))),25.);
        float rim=pow(1.-abs(N.z),3.);
        vec3 body=gl_FrontFacing?paint.rgb:vec3(.65,.82,.86);
        float edge=min(min(tex.x,1.-tex.x),min(tex.y,1.-tex.y));
        vec3 paperEdge=vec3(.76,.92,.95);
        body=mix(body,paperEdge,amount*(1.-smoothstep(.007,.012,edge)));
        vec3 light=body*(.58+.55*max(dot(N,L),0.))+.11*shine+rim*vec3(.09,.16,.18);
        vec3 shaded=mix(paint.rgb,light,amount);
        gl_FragColor=vec4(shaded,paint.a*opacityK);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
