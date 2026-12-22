import { useRef } from 'react';
import { Img, staticFile } from 'remotion';
import { cream, ink, progress as p } from './motion';
import { group, rowCounts, padLeft, padWidth, toolbarWidth, type sizeAt } from './size-path';
import { Screen } from './Design';

type Size = ReturnType<typeof sizeAt>;
const padColor = '#30373a';

// The same two columns of real UI frame the live handle in both views.
export function Controller({ x, y }: Pick<Size, 'x' | 'y'>) {
  return (
    <div style={{ position: 'relative', width: toolbarWidth, height: 100, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: -40, left: toolbarWidth - 1400 }}>
        <Screen name="group" />
      </div>
      <div
        style={{
          position: 'absolute',
          left: padLeft,
          width: padWidth,
          height: 100,
          background: padColor,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            background: cream,
            width: 16,
            height: 16,
            transform: `translate3d(${x - 8}px,${y - 8}px,0)`,
          }}
        />
      </div>
    </div>
  );
}

// Sample the browser artwork once per frame. The wordmark and category
// tabs keep their size as the bars stretch and the bookmark grid reflows.
function paint(ctx: CanvasRenderingContext2D, img: HTMLImageElement, size: Size) {
  const { width, edge, gap } = size;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1600, 940);
  const dpr = img.naturalWidth / 1440;
  const crop = (sx: number, sy: number, w: number, h: number, x: number, y: number, dw = w, dh = h) =>
    ctx.drawImage(img, sx * dpr, sy * dpr, w * dpr, h * dpr, x, y, dw, dh);
  ctx.fillStyle = padColor;
  ctx.fillRect(width - toolbarWidth, 40, toolbarWidth, 100);

  // The cut on either side uses this exact crop. Keep the toolbar separate
  // so its handle can move independently when the camera docks.
  if (width === group.width && edge === group.edge) {
    crop(40, 40, width - toolbarWidth, 100, 0, 40);
    crop(40, 180, width, 720, 0, 180);
    return;
  }
  ctx.fillStyle = cream;
  ctx.fillRect(0, 40, width - toolbarWidth, 100);
  crop(40, 40, 800, 100, 0, 40);

  // The app hides titles when the inner content is 55px wide. Ease that
  // switch around the breakpoint and keep the real minimum icon size.
  const label = p(edge, 96, 114, (u) => u * u * (3 - 2 * u));
  const content = edge - 50; // Remove two 24px insets and two 1px borders.
  const glyph = Math.max(24, content * 0.45) / ((group.edge - 50) * 0.45);
  const text = Math.max(9.5, content * 0.17) / ((group.edge - 50) * 0.17);
  for (const [row, count] of rowCounts.entries()) {
    // 44px bar, 24px inset above the cards and 64px after each row.
    const srcY = Math.round(180 + (132 + group.edge) * row);
    const y = 180 + (132 + edge) * row;
    ctx.fillStyle = '#303739';
    ctx.fillRect(0, y, width, 44);
    crop(40, srcY, 300, 44, 0, y);
    ctx.fillStyle = cream;
    ctx.fillRect(width - 44, y, 44, 44);
    for (let i = 0; i <= count; i++) {
      const srcX = Math.round(40 + (group.edge + group.gap) * i) + 58;
      const x = (edge + gap) * i;
      const top = y + 68;
      const add = i === count;
      if (add) {
        ctx.strokeStyle = cream + '66';
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(x + 0.5, top + 0.5, edge - 1, edge - 1);
      } else {
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(x, top, edge, edge);
        ctx.fillStyle = '#101c27';
        ctx.fillRect(x + 1, top + 1, edge - 2, edge - 2);
      }
      const cx = x + edge / 2,
        cy = top + edge / 2;
      // Center the captured glyph and caption separately so the mark
      // glides into the middle of the card as its name disappears.
      const stamp = (sourceY: number, w: number, h: number, targetY: number, scale = 1) => {
        crop(
          srcX - w / 2,
          srcY + 68 + sourceY - h / 2,
          w,
          h,
          cx - (w * scale) / 2,
          targetY - (h * scale) / 2,
          w * scale,
          h * scale,
        );
      };
      if (add) stamp(48, 40, 40, cy - 10 * label);
      else stamp(55, 40, 40, cy - content * 0.05 * label, glyph);
      if (label > 0) {
        ctx.globalAlpha = label;
        if (add) stamp(80, 44, 20, cy + 22);
        else stamp(97, 100, 22, top + edge - 1 - (edge - 2) * 0.1 - 6.75 * text, text);
        ctx.globalAlpha = 1;
      }
    }
  }
}

export function ResizePlate({ size }: { size: Size }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  return (
    <>
      <canvas
        ref={canvas}
        width={3200}
        height={1880}
        style={{ display: 'block', width: 1600, height: 940 }}
      />
      <Img
        src={staticFile('group.png')}
        style={{ display: 'none' }}
        onImageFrame={(img) => {
          if (canvas.current) paint(canvas.current.getContext('2d')!, img, size);
        }}
      />
    </>
  );
}
