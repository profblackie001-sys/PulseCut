import { ClipMaskConfig } from '../types';

/**
 * Generates an optimized CSS clip-path string for real-time preview rendering.
 */
export function generateMaskCssClipPath(mask?: ClipMaskConfig): string {
  if (!mask || !mask.enabled) return 'none';

  const cx = 50 + mask.centerX;
  const cy = 50 + mask.centerY;
  const halfW = mask.rectWidth / 2;
  const halfH = mask.rectHeight / 2;

  switch (mask.shape) {
    case 'rectangle': {
      const top = Math.max(0, cy - halfH);
      const right = Math.max(0, 100 - (cx + halfW));
      const bottom = Math.max(0, 100 - (cy + halfH));
      const left = Math.max(0, cx - halfW);
      const radius = mask.roundness ? `${mask.roundness * 0.4}%` : '0px';
      return `inset(${top.toFixed(1)}% ${right.toFixed(1)}% ${bottom.toFixed(1)}% ${left.toFixed(1)}% round ${radius})`;
    }

    case 'ellipse': {
      const rx = halfW;
      const ry = halfH;
      return `ellipse(${rx.toFixed(1)}% ${ry.toFixed(1)}% at ${cx.toFixed(1)}% ${cy.toFixed(1)}%)`;
    }

    case 'split': {
      // Linear split at angle
      const rad = ((mask.splitAngle || 90) * Math.PI) / 180;
      const dx = Math.cos(rad) * 100;
      const dy = Math.sin(rad) * 100;
      const p1x = 50 - dx;
      const p1y = 50 - dy;
      const p2x = 50 + dx;
      const p2y = 50 + dy;
      return `polygon(${p1x.toFixed(1)}% ${p1y.toFixed(1)}%, ${p2x.toFixed(1)}% ${p2y.toFixed(1)}%, 100% 100%, 0% 100%)`;
    }

    default:
      return 'none';
  }
}

/**
 * Renders a masked frame onto a target 2D canvas with full support for
 * feathering and mask inversion.
 */
export function renderMaskedCanvas(
  targetCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  source: CanvasImageSource,
  mask: ClipMaskConfig
) {
  if (!mask.enabled) {
    targetCtx.drawImage(source, 0, 0, width, height);
    return;
  }

  // Create temporary offscreen mask canvas
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const mCtx = maskCanvas.getContext('2d');
  if (!mCtx) return;

  const cx = width * (0.5 + mask.centerX / 100);
  const cy = height * (0.5 + mask.centerY / 100);
  const w = width * (mask.rectWidth / 100);
  const h = height * (mask.rectHeight / 100);

  mCtx.save();

  if (mask.feather > 0) {
    mCtx.filter = `blur(${mask.feather}px)`;
  }

  mCtx.fillStyle = '#ffffff';

  if (!mask.inverted) {
    // Normal mask: draw shape as opaque white
    mCtx.beginPath();
    if (mask.shape === 'rectangle') {
      const radius = (mask.roundness / 100) * (Math.min(w, h) / 2);
      mCtx.roundRect(cx - w / 2, cy - h / 2, w, h, radius);
    } else if (mask.shape === 'ellipse') {
      mCtx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else if (mask.shape === 'split') {
      const angle = (mask.splitAngle || 90) * (Math.PI / 180);
      mCtx.arc(cx, cy, Math.max(width, height), angle, angle + Math.PI);
    }
    mCtx.fill();
  } else {
    // Inverted mask: fill screen and subtract shape via destination-out
    mCtx.fillRect(0, 0, width, height);
    mCtx.globalCompositeOperation = 'destination-out';
    mCtx.beginPath();
    if (mask.shape === 'rectangle') {
      const radius = (mask.roundness / 100) * (Math.min(w, h) / 2);
      mCtx.roundRect(cx - w / 2, cy - h / 2, w, h, radius);
    } else if (mask.shape === 'ellipse') {
      mCtx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
    }
    mCtx.fill();
  }
  mCtx.restore();

  // Composite: Draw source then mask with destination-in
  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const cCtx = compCanvas.getContext('2d');
  if (!cCtx) return;

  cCtx.drawImage(source, 0, 0, width, height);
  cCtx.globalCompositeOperation = 'destination-in';
  cCtx.drawImage(maskCanvas, 0, 0);

  // Draw final masked content onto targetCtx
  targetCtx.drawImage(compCanvas, 0, 0);
}
