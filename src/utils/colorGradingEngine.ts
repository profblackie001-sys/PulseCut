import { ClipColorGrade, ColorWheelValue } from '../types';

export interface LutPreset {
  id: string;
  name: string;
  category: 'Cinematic' | 'Film' | 'Creative' | 'Monochrome';
  description: string;
  previewColor: string; // CSS gradient for swatch
  apply: (r: number, g: number, b: number) => [number, number, number];
}

export const LUT_PRESETS: LutPreset[] = [
  {
    id: 'teal_orange',
    name: 'Teal & Orange',
    category: 'Cinematic',
    description: 'Hollywood blockbuster look: cool teal shadows and warm amber skin tones',
    previewColor: 'linear-gradient(135deg, #00828a 0%, #e07a3f 100%)',
    apply: (r, g, b) => {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      // Push shadows toward teal
      const tealR = r * (0.8 + 0.2 * lum);
      const tealG = g * (1.0 + 0.1 * (1 - lum));
      const tealB = b * (1.2 + 0.3 * (1 - lum));
      // Push highlights toward orange
      const orangeR = tealR + 35 * lum;
      const orangeG = tealG + 12 * lum;
      const orangeB = tealB - 20 * lum;
      return [orangeR, orangeG, orangeB];
    },
  },
  {
    id: 'kodak_2383',
    name: 'Kodak 2383 Print',
    category: 'Film',
    description: 'Legendary film print stock with rich density, deep blacks and golden highlights',
    previewColor: 'linear-gradient(135deg, #1b262c 0%, #d4a373 100%)',
    apply: (r, g, b) => {
      const rNew = Math.pow(r / 255, 1.1) * 255 * 1.05;
      const gNew = Math.pow(g / 255, 1.15) * 255 * 0.98;
      const bNew = Math.pow(b / 255, 1.25) * 255 * 0.92;
      return [rNew, gNew, bNew];
    },
  },
  {
    id: 'fuji_eterna',
    name: 'Fuji Eterna Vivid',
    category: 'Film',
    description: 'Pastel organic tones, gentle highlights and muted emerald filmic shadows',
    previewColor: 'linear-gradient(135deg, #283618 0%, #dda15e 100%)',
    apply: (r, g, b) => {
      const rNew = r * 0.95 + 10;
      const gNew = g * 1.02 + 8;
      const bNew = b * 0.92 + 12;
      return [rNew, gNew, bNew];
    },
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    category: 'Creative',
    description: 'Vibrant neon aesthetics: electric cyan undertones with hot magenta highlights',
    previewColor: 'linear-gradient(135deg, #00f2fe 0%, #fe0979 100%)',
    apply: (r, g, b) => {
      const lum = (r + g + b) / 3;
      const rNew = lum > 128 ? r * 1.3 : r * 0.8;
      const gNew = g * 0.9;
      const bNew = lum < 128 ? b * 1.4 + 20 : b * 1.1;
      return [rNew, gNew, bNew];
    },
  },
  {
    id: 'vintage_super8',
    name: 'Vintage Super 8',
    category: 'Film',
    description: '1970s home-movie nostalgia: faded warm grain, soft shadows and sunny yellow glow',
    previewColor: 'linear-gradient(135deg, #78350f 0%, #fef08a 100%)',
    apply: (r, g, b) => {
      const rNew = r * 1.15 + 15;
      const gNew = g * 1.05 + 10;
      const bNew = b * 0.82;
      return [rNew, gNew, bNew];
    },
  },
  {
    id: 'moody_noir',
    name: 'Moody B&W Noir',
    category: 'Monochrome',
    description: 'High-contrast cinematic black and white with deep crushed shadows',
    previewColor: 'linear-gradient(135deg, #0a0a0a 0%, #ffffff 100%)',
    apply: (r, g, b) => {
      const gray = r * 0.299 + g * 0.587 + b * 0.114;
      // High contrast S-curve
      const contrast = Math.pow(gray / 255, 1.3) * 255;
      return [contrast, contrast, contrast];
    },
  },
];

/**
 * Generates an optimized CSS filter string for ultra-smooth real-time UI previews.
 */
export function generateCssFilterFromGrade(grade?: ClipColorGrade): string {
  if (!grade || !grade.enabled) return 'none';

  const filters: string[] = [];

  // Exposure (-100 to +100 -> 0.4 to 1.6)
  if (grade.exposure !== 0) {
    const brightness = 1 + grade.exposure / 100;
    filters.push(`brightness(${brightness.toFixed(2)})`);
  }

  // Contrast (-100 to +100 -> 0.5 to 2.0)
  if (grade.contrast !== 0) {
    const contrast = 1 + grade.contrast / 100;
    filters.push(`contrast(${contrast.toFixed(2)})`);
  }

  // Saturation (-100 to +100 -> 0 to 2.0)
  if (grade.saturation !== 0) {
    const sat = 1 + grade.saturation / 100;
    filters.push(`saturate(${sat.toFixed(2)})`);
  }

  // Temperature (-100 to +100 -> sepia + hue-rotate approximation)
  if (grade.temperature > 0) {
    filters.push(`sepia(${(grade.temperature * 0.35).toFixed(1)}%)`);
  } else if (grade.temperature < 0) {
    filters.push(`hue-rotate(${((grade.temperature / 100) * 25).toFixed(1)}deg)`);
  }

  return filters.length > 0 ? filters.join(' ') : 'none';
}

/**
 * Pixel-perfect color grade transformer applying Lift/Gamma/Gain,
 * temperature, tint, tones, and 3D LUT to Canvas ImageData.
 */
export function applyColorGradeToImageData(
  data: Uint8ClampedArray,
  grade: ClipColorGrade
): void {
  if (!grade.enabled) return;

  const len = data.length;
  const tempOffset = (grade.temperature / 100) * 40; // Warm (adds R, drops B) vs Cool
  const tintOffset = (grade.tint / 100) * 35; // Magenta (drops G) vs Green (adds G)
  const exposureMult = 1 + grade.exposure / 100;
  const contrastFactor = (259 * (grade.contrast + 255)) / (255 * (259 - grade.contrast));
  const satMult = 1 + grade.saturation / 100;

  // Lift (Shadows offset)
  const liftR = grade.lift.x * 30 + grade.lift.intensity * 0.5;
  const liftG = -grade.lift.y * 30 + grade.lift.intensity * 0.5;
  const liftB = (-grade.lift.x - grade.lift.y) * 15 + grade.lift.intensity * 0.5;

  // Gain (Highlights multiplier)
  const gainR = 1 + (grade.gain.x * 0.4 + grade.gain.intensity * 0.005);
  const gainG = 1 + (-grade.gain.y * 0.4 + grade.gain.intensity * 0.005);
  const gainB = 1 + ((-grade.gain.x - grade.gain.y) * 0.2 + grade.gain.intensity * 0.005);

  // Gamma power
  const gammaP = 1 / Math.max(0.2, 1 + grade.gamma.intensity * 0.01);

  // Active LUT lookup
  const activeLut = grade.activeLutId ? LUT_PRESETS.find((l) => l.id === grade.activeLutId) : null;
  const lutWeight = grade.lutIntensity ?? 1.0;

  for (let i = 0; i < len; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // 1. Exposure
    r *= exposureMult;
    g *= exposureMult;
    b *= exposureMult;

    // 2. Temperature & Tint
    r += tempOffset;
    b -= tempOffset;
    g -= tintOffset;

    // 3. Contrast S-curve
    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;

    // 4. Three-Way Wheels: Lift, Gamma, Gain
    // Normalize [0..1]
    let nr = Math.max(0, Math.min(1, r / 255));
    let ng = Math.max(0, Math.min(1, g / 255));
    let nb = Math.max(0, Math.min(1, b / 255));

    // Lift (affects shadows predominantly)
    nr = nr + (liftR / 255) * (1 - nr);
    ng = ng + (liftG / 255) * (1 - ng);
    nb = nb + (liftB / 255) * (1 - nb);

    // Gain (affects highlights)
    nr *= gainR;
    ng *= gainG;
    nb *= gainB;

    // Gamma (midtones exponent)
    nr = Math.pow(Math.max(0, nr), gammaP);
    ng = Math.pow(Math.max(0, ng), gammaP);
    nb = Math.pow(Math.max(0, nb), gammaP);

    r = nr * 255;
    g = ng * 255;
    b = nb * 255;

    // 5. Saturation
    if (satMult !== 1) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + satMult * (r - gray);
      g = gray + satMult * (g - gray);
      b = gray + satMult * (b - gray);
    }

    // 6. 3D LUT Presets
    if (activeLut) {
      const [lr, lg, lb] = activeLut.apply(r, g, b);
      r = r * (1 - lutWeight) + lr * lutWeight;
      g = g * (1 - lutWeight) + lg * lutWeight;
      b = b * (1 - lutWeight) + lb * lutWeight;
    }

    // Clamp
    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, g));
    data[i + 2] = Math.max(0, Math.min(255, b));
  }
}

/**
 * Parses Adobe / DaVinci Resolve .cube 3D LUT text file into parsed title and point count.
 */
export function parseCubeLut(cubeText: string): { title: string; size: number } {
  let title = 'Custom LUT';
  let size = 33;
  const lines = cubeText.split('\n');

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('TITLE')) {
      title = line.replace('TITLE', '').replace(/"/g, '').trim();
    } else if (line.startsWith('LUT_3D_SIZE')) {
      const s = parseInt(line.replace('LUT_3D_SIZE', '').trim(), 10);
      if (!isNaN(s)) size = s;
    }
  }

  return { title, size };
}
