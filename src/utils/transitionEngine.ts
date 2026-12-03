import type { TransitionType } from '../types.ts';

export interface TransitionPreset {
  id: TransitionType;
  name: string;
  category: 'Basic' | 'Wipe' | 'Motion' | 'Distortion';
  description: string;
  defaultDuration: number;
}

export const TRANSITION_PRESETS: TransitionPreset[] = [
  {
    id: 'dissolve',
    name: 'Cross Dissolve',
    category: 'Basic',
    description: 'Smooth atmospheric alpha cross-fade between clips',
    defaultDuration: 0.8,
  },
  {
    id: 'wipe_right',
    name: 'Wipe Right',
    category: 'Wipe',
    description: 'Crisp horizontal linear wipe sweeping to the right',
    defaultDuration: 0.7,
  },
  {
    id: 'wipe_left',
    name: 'Wipe Left',
    category: 'Wipe',
    description: 'Linear directional sweep transitioning leftward',
    defaultDuration: 0.7,
  },
  {
    id: 'wipe_down',
    name: 'Wipe Down',
    category: 'Wipe',
    description: 'Vertical drop curtain transition sweeping downward',
    defaultDuration: 0.7,
  },
  {
    id: 'wipe_up',
    name: 'Wipe Up',
    category: 'Wipe',
    description: 'Vertical rising transition sweeping upward',
    defaultDuration: 0.7,
  },
  {
    id: 'slide_left',
    name: 'Push Left',
    category: 'Motion',
    description: 'Spatial dynamic slide pushing the outgoing clip left',
    defaultDuration: 0.6,
  },
  {
    id: 'slide_right',
    name: 'Push Right',
    category: 'Motion',
    description: 'Spatial slide pushing the outgoing clip to the right',
    defaultDuration: 0.6,
  },
  {
    id: 'glitch',
    name: 'Digital Glitch',
    category: 'Distortion',
    description: 'Cyberpunk RGB chromatic aberration and scanline slice',
    defaultDuration: 0.5,
  },
];

/**
 * Renders transition between two frame sources (Canvas, Video, or Image)
 * on a 2D rendering canvas context.
 */
export function renderTransitionOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fromSource: CanvasImageSource,
  toSource: CanvasImageSource,
  progress: number, // 0.0 (fromSource) to 1.0 (toSource)
  type: TransitionType
) {
  const p = Math.max(0, Math.min(1, progress));
  ctx.save();

  switch (type) {
    case 'dissolve': {
      // 1. Draw outgoing clip
      ctx.globalAlpha = 1.0;
      ctx.drawImage(fromSource, 0, 0, width, height);

      // 2. Cross-fade incoming clip
      ctx.globalAlpha = p;
      ctx.drawImage(toSource, 0, 0, width, height);
      break;
    }

    case 'wipe_right': {
      // Draw fromSource full
      ctx.drawImage(fromSource, 0, 0, width, height);

      // Clip and draw toSource from left to right
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width * p, height);
      ctx.clip();
      ctx.drawImage(toSource, 0, 0, width, height);
      ctx.restore();

      // Soft light beam on the cut line
      if (p > 0.02 && p < 0.98) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.fillRect(width * p - 2, 0, 3, height);
      }
      break;
    }

    case 'wipe_left': {
      ctx.drawImage(fromSource, 0, 0, width, height);

      ctx.save();
      ctx.beginPath();
      ctx.rect(width * (1 - p), 0, width * p, height);
      ctx.clip();
      ctx.drawImage(toSource, 0, 0, width, height);
      ctx.restore();

      if (p > 0.02 && p < 0.98) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.fillRect(width * (1 - p) - 1, 0, 3, height);
      }
      break;
    }

    case 'wipe_down': {
      ctx.drawImage(fromSource, 0, 0, width, height);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height * p);
      ctx.clip();
      ctx.drawImage(toSource, 0, 0, width, height);
      ctx.restore();

      if (p > 0.02 && p < 0.98) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.fillRect(0, height * p - 2, width, 3);
      }
      break;
    }

    case 'wipe_up': {
      ctx.drawImage(fromSource, 0, 0, width, height);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, height * (1 - p), width, height * p);
      ctx.clip();
      ctx.drawImage(toSource, 0, 0, width, height);
      ctx.restore();

      if (p > 0.02 && p < 0.98) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.fillRect(0, height * (1 - p) - 1, width, 3);
      }
      break;
    }

    case 'slide_left': {
      // Easing curve for snappy desktop editorial motion
      const ease = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;
      const offsetX = ease * width;

      // Draw outgoing moving left
      ctx.drawImage(fromSource, -offsetX, 0, width, height);
      // Draw incoming sliding in from right
      ctx.drawImage(toSource, width - offsetX, 0, width, height);
      break;
    }

    case 'slide_right': {
      const ease = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;
      const offsetX = ease * width;

      ctx.drawImage(fromSource, offsetX, 0, width, height);
      ctx.drawImage(toSource, -width + offsetX, 0, width, height);
      break;
    }

    case 'glitch': {
      // Cyberpunk chromatic aberration & slice displacement
      const sliceCount = 8;
      const sliceHeight = height / sliceCount;
      const intensity = Math.sin(p * Math.PI); // peak glitch at 50%
      const jitter = (Math.random() - 0.5) * 36 * intensity;

      // Draw dominant frame (fromSource for first half, toSource for second half)
      const baseSource = p < 0.5 ? fromSource : toSource;
      const altSource = p < 0.5 ? toSource : fromSource;

      ctx.drawImage(baseSource, 0, 0, width, height);

      // Draw displaced horizontal slices with alternate frame
      if (intensity > 0.05) {
        for (let i = 0; i < sliceCount; i++) {
          if (Math.random() < 0.6) {
            const sy = i * sliceHeight;
            const sxOffset = ((Math.random() - 0.5) * 50 + jitter) * intensity;
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, sy, width, sliceHeight);
            ctx.clip();
            ctx.drawImage(altSource, sxOffset, 0, width, height);
            ctx.restore();
          }
        }

        // Chromatic RGB displacement strip
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = 'rgba(0, 255, 255, 0.25)';
        ctx.fillRect(jitter, 0, width, height);
        ctx.fillStyle = 'rgba(255, 0, 100, 0.25)';
        ctx.fillRect(-jitter, 0, width, height);
        ctx.restore();
      }
      break;
    }

    default: {
      ctx.globalAlpha = 1.0;
      ctx.drawImage(fromSource, 0, 0, width, height);
      ctx.globalAlpha = p;
      ctx.drawImage(toSource, 0, 0, width, height);
      break;
    }
  }

  ctx.restore();
}
