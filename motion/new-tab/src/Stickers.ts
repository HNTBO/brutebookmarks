import * as T from 'three';

// Die-cut the backing from the alpha of each actual site icon. An atlas cell
// contains the full image without the app's card, label or surrounding padding.
export function sticker(art: HTMLImageElement, index: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 448;
  const ctx = canvas.getContext('2d')!;
  const print = (x: number, y: number) =>
    ctx.drawImage(art, (index % 6) * 384, Math.floor(index / 6) * 384, 384, 384, x + 32, y + 32, 384, 384);
  for (let n = 0; n < 40; n++) print(23 * Math.sin((n * Math.PI) / 20), 23 * Math.cos((n * Math.PI) / 20));
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#fffef6';
  ctx.fillRect(0, 0, 448, 448);
  ctx.globalCompositeOperation = 'source-over';
  print(0, 0);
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
        float hinge=.22+.105*sin(phase);
        float freeEdge=max(u-hinge,0.);
        float curvature=amount*(6.4+.9*cos(phase));
        float theta=freeEdge*curvature;
        vec3 pos=position;
        if(curvature>.0001){
          pos.xy+=dir*(sin(theta)/curvature-freeEdge);
          pos.z+=(1.-cos(theta))/curvature;
        }
        float wave=amount*.033*sin(u*6.+phase);
        pos.z+=wave;
        float slope=amount*.198*cos(u*6.+phase);
        normalView=normalMatrix*vec3(-dir*(sin(theta)+slope),cos(theta));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      uniform sampler2D printMap;
      uniform float opacityK;
      varying vec2 tex;
      varying vec3 normalView;
      void main(){
        vec4 paint=texture2D(printMap,tex);
        if(paint.a<.08)discard;
        vec3 N=normalize(normalView)*(gl_FrontFacing?1.:-1.);
        vec3 L=normalize(vec3(-.48,.61,.75));
        float shine=pow(max(0.,dot(N,normalize(L+vec3(0.,0.,1.)))),25.);
        float rim=pow(1.-abs(N.z),3.);
        vec3 body=gl_FrontFacing?paint.rgb:vec3(.69,.8,.86);
        vec3 shaded=body*(.54+.53*max(dot(N,L),0.))+.38*shine+rim*vec3(.18,.25,.28);
        gl_FragColor=vec4(shaded,paint.a*opacityK);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
