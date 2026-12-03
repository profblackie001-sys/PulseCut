/**
 * Procedural synthesis of cinematic sample audio assets for BGM slots and SFX lane.
 * Generates valid data:audio/wav;base64 URIs with zero external network dependencies.
 */

function createWavHeader(sampleRate: number, numChannels: number, numSamples: number): ArrayBuffer {
  const byteRate = sampleRate * numChannels * 2;
  const blockAlign = numChannels * 2;
  const dataSize = numSamples * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');

  // fmt sub-chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample

  // data sub-chunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  return buffer;
}

function writeString(view: DataView, offset: number, string: string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * 1. Tension & Mystery (BGM 1)
 * Ambient drone with slow harmonic beating and low sub rumble (Duration: ~15s)
 */
export function generateMysteryBgmWavUrl(durationSec = 15): string {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Layer 1: 55Hz low root drone (A1)
    const low = Math.sin(2 * Math.PI * 55 * t) * 0.35;
    // Layer 2: 110Hz fifth overtone + subtle chorus detune
    const mid = Math.sin(2 * Math.PI * 110.5 * t) * 0.15 + Math.sin(2 * Math.PI * 164.81 * t) * 0.12;
    // Layer 3: Slow 0.2Hz swell
    const swell = 0.6 + 0.4 * Math.sin(2 * Math.PI * 0.2 * t);
    // Layer 4: Soft background filtered noise
    const noise = (Math.random() * 2 - 1) * 0.02;

    const sample = Math.max(-1, Math.min(1, (low + mid) * swell + noise)) * 0.7;
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 2. Escalation & Crisis (BGM 2)
 * Driving rhythmic pulse with rising synthesizer sweep (Duration: ~15s)
 */
export function generateEscalationBgmWavUrl(durationSec = 15): string {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Rhythmic 120 BPM pulse (period = 0.5s)
    const beatPhase = (t % 0.5) / 0.5;
    const pulseEnv = Math.exp(-beatPhase * 6);
    const bassPulse = Math.sin(2 * Math.PI * 65 * t) * pulseEnv * 0.45;

    // Rising synth sweep over 15s (130Hz -> 260Hz)
    const sweepFreq = 130 + (t / durationSec) * 130;
    const sweep = Math.sin(2 * Math.PI * sweepFreq * t) * 0.22;

    // Hi-hat tick every 0.25s
    const tickPhase = (t % 0.25) / 0.25;
    const tick = (Math.random() * 2 - 1) * Math.exp(-tickPhase * 25) * 0.12;

    const sample = Math.max(-1, Math.min(1, bassPulse + sweep + tick)) * 0.75;
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 3. Cinematic Whoosh (SFX Lane)
 * Smooth frequency noise sweep for visual scene cuts (Duration: ~1.2s)
 */
export function generateCinematicWhooshWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 1.2;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  let filterState = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / durationSec / sampleRate; // 0 to 1

    // Bell-shaped amplitude envelope peaking at t=0.5
    const env = Math.sin(t * Math.PI);
    // Center frequency sweeps from 200Hz -> 1800Hz -> 300Hz
    const cutoff = 0.05 + 0.4 * Math.sin(t * Math.PI);

    const white = Math.random() * 2 - 1;
    filterState += cutoff * (white - filterState);

    const sample = Math.max(-1, Math.min(1, filterState * env * 1.2));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 4. Sub Impact Braam (SFX Lane)
 * Cinematic low brass impact stinger for dramatic revelations (Duration: ~2.5s)
 */
export function generateSubBraamWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 2.5;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    const env = Math.exp(-t * 1.8);
    // Pitch drops from 60Hz down to 42Hz
    const freq = 42 + 18 * Math.exp(-t * 3.5);
    // Fundamental + 2nd and 3rd harmonics for brassy "Braam" timbre
    const f1 = Math.sin(2 * Math.PI * freq * t);
    const f2 = Math.sin(2 * Math.PI * freq * 2 * t) * 0.4;
    const f3 = Math.sin(2 * Math.PI * freq * 3 * t) * 0.25;

    // Soft clip distortion
    let wave = (f1 + f2 + f3) * env * 1.4;
    if (wave > 0.8) wave = 0.8 + (wave - 0.8) * 0.3;
    if (wave < -0.8) wave = -0.8 + (wave + 0.8) * 0.3;

    const intSample = Math.floor(Math.max(-1, Math.min(1, wave * 0.85)) * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 5. Snappy Fast Swoosh (SFX Lane)
 * Sharp high-frequency air cut designed for fast video scene transitions (~0.45s)
 */
export function generateFastSwooshWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 0.45;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  let filterState = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / durationSec / sampleRate; // 0 to 1

    // Quick exponential attack and release peaking at t=0.35
    const env = Math.pow(Math.sin(t * Math.PI), 1.6);
    // Dynamic bandpass sweep from 400Hz up to 3200Hz down to 600Hz
    const cutoff = 0.08 + 0.65 * Math.sin(t * Math.PI);

    const white = Math.random() * 2 - 1;
    filterState += cutoff * (white - filterState);

    const sample = Math.max(-1, Math.min(1, filterState * env * 1.5));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 6. Deep Cinematic Whoosh (SFX Lane)
 * Low-frequency warm air rush with subtle sub-bass body (~0.75s)
 */
export function generateDeepWhooshWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 0.75;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  let filterState = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / durationSec / sampleRate;

    const env = Math.sin(t * Math.PI);
    const sub = Math.sin(2 * Math.PI * 60 * (i / sampleRate)) * Math.sin(t * Math.PI) * 0.35;
    const cutoff = 0.04 + 0.28 * Math.sin(t * Math.PI);

    const white = Math.random() * 2 - 1;
    filterState += cutoff * (white - filterState);

    const sample = Math.max(-1, Math.min(1, (filterState * 1.2 + sub) * env));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 7. Digital Glitch Stinger (SFX Lane)
 * Chromatic bitcrush zap (~0.4s)
 */
export function generateGlitchHitWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 0.4;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 8);

    // Fast modulated square wave with bitcrush
    const modFreq = 180 + Math.sin(t * 80) * 120;
    const raw = Math.sin(2 * Math.PI * modFreq * t) > 0 ? 0.6 : -0.6;
    const noiseBurst = (t > 0.05 && t < 0.15) ? (Math.random() * 2 - 1) * 0.4 : 0;

    const sample = Math.max(-1, Math.min(1, (raw + noiseBurst) * env));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 8. Running / Sprinting Footsteps Loop
 * Rapid alternating shoe strikes with gravel scatter (~2.5s)
 */
export function generateRunningFootstepsWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 2.5;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  const stepInterval = 0.28; // ~214 steps/min running pace

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const stepPhase = (t % stepInterval) / stepInterval;
    const stepIndex = Math.floor(t / stepInterval);
    const isLeft = stepIndex % 2 === 0;

    // Fast thud impact envelope
    const thudEnv = Math.exp(-stepPhase * 28);
    const thudFreq = isLeft ? 85 : 92;
    const thud = Math.sin(2 * Math.PI * thudFreq * (stepPhase * stepInterval)) * thudEnv * 0.7;

    // Heel-to-toe gravel scuff noise
    const scuffEnv = Math.exp(-Math.pow((stepPhase - 0.08) * 18, 2));
    const noise = (Math.random() * 2 - 1) * scuffEnv * 0.35;

    const sample = Math.max(-1, Math.min(1, thud + noise)) * 0.85;
    const intSample = Math.floor(sample * 32767);

    // Pan slightly left/right for running motion realism
    const leftGain = isLeft ? 1.0 : 0.75;
    const rightGain = isLeft ? 0.75 : 1.0;

    view.setInt16(offset, Math.floor(intSample * leftGain), true);
    view.setInt16(offset + 2, Math.floor(intSample * rightGain), true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 9. Dramatic Shock / Horror Gasped Sting
 * High-tension dissonant strings screech with abrupt bass shock (~1.8s)
 */
export function generateShockSuspenseWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 1.8;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Sharp initial attack decaying smoothly
    const env = t < 0.05 ? t / 0.05 : Math.exp(-(t - 0.05) * 2.2);

    // Dissonant minor-second cluster (Bernard Herrmann Psycho screech style: 1046Hz, 1108Hz, 1568Hz)
    const screech1 = Math.sin(2 * Math.PI * 1046.5 * t);
    const screech2 = Math.sin(2 * Math.PI * 1108.7 * t);
    const screech3 = Math.sin(2 * Math.PI * 1567.98 * t) * 0.6;
    const dissonantScreech = (screech1 + screech2 + screech3) * 0.35;

    // Heavy bass impact at onset
    const bassThump = Math.sin(2 * Math.PI * 52 * t) * Math.exp(-t * 6) * 0.8;

    // Sudden gasp/air whoosh burst
    const airBurst = (Math.random() * 2 - 1) * Math.exp(-t * 12) * 0.3;

    const sample = Math.max(-1, Math.min(1, (dissonantScreech + bassThump + airBurst) * env)) * 0.9;
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 10. Deep Cinematic Heartbeat Pulse
 * Resonant double-beat (lub-dub) with visceral sub-bass body (~2.0s)
 */
export function generateHeartbeatWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 2.0;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Beat 1 at t=0.1s
    const b1T = t - 0.1;
    const b1Env = b1T > 0 && b1T < 0.3 ? Math.exp(-b1T * 14) : 0;
    const b1 = Math.sin(2 * Math.PI * 48 * b1T) * b1Env * 0.8;

    // Beat 2 (dub) at t=0.38s
    const b2T = t - 0.38;
    const b2Env = b2T > 0 && b2T < 0.35 ? Math.exp(-b2T * 12) : 0;
    const b2 = Math.sin(2 * Math.PI * 42 * b2T) * b2Env * 0.95;

    // Subtle chest body resonance
    const resonance = (b1 + b2) * 1.1;

    const sample = Math.max(-1, Math.min(1, resonance));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 11. Heavy Cinematic Sub-Boom
 * Deep impact explosion with rumbling low-end decay (~2.4s)
 */
export function generateHeavyBoomWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 2.4;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 2.1);

    // Dropping sub pitch from 80Hz down to 35Hz
    const pitch = 35 + 45 * Math.exp(-t * 6);
    const sub = Math.sin(2 * Math.PI * pitch * t) * 0.85;

    // Punch transient noise at onset
    const punch = (Math.random() * 2 - 1) * Math.exp(-t * 25) * 0.5;

    const sample = Math.max(-1, Math.min(1, (sub + punch) * env)) * 0.9;
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 12. Tension Riser Build
 * Continuous building pitch sweep for dramatic cliffhangers (~2.5s)
 */
export function generateTensionRiserWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 2.5;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = t / durationSec; // 0 to 1

    // Swell envelope peaking right before end
    const env = Math.pow(progress, 1.8);

    // Exponential pitch sweep from 120Hz up to 900Hz
    const freq = 120 * Math.pow(7.5, progress);
    const sweep = Math.sin(2 * Math.PI * freq * t) * 0.45;
    const harmonic = Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.25;

    // Textured wind noise
    const noise = (Math.random() * 2 - 1) * 0.15 * progress;

    const sample = Math.max(-1, Math.min(1, (sweep + harmonic + noise) * env)) * 0.85;
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 13. Clean Crystal Magic Chime
 * Crystalline shimmer bell chime for positive beats (~1.2s)
 */
export function generateSuccessChimeWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 1.2;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Arpeggiated chime notes (C6, E6, G6, C7)
    const n1 = Math.sin(2 * Math.PI * 1046.5 * t) * Math.exp(-t * 4);
    const n2 = t > 0.08 ? Math.sin(2 * Math.PI * 1318.5 * (t - 0.08)) * Math.exp(-(t - 0.08) * 4) : 0;
    const n3 = t > 0.16 ? Math.sin(2 * Math.PI * 1567.98 * (t - 0.16)) * Math.exp(-(t - 0.16) * 3.5) : 0;
    const n4 = t > 0.24 ? Math.sin(2 * Math.PI * 2093 * (t - 0.24)) * Math.exp(-(t - 0.24) * 3) : 0;

    const sample = Math.max(-1, Math.min(1, (n1 + n2 + n3 + n4) * 0.35));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 14. Sneaking & Creeping Footsteps
 * Cautious, muffled rubber/wood footsteps with slow cadence (~2.2s)
 */
export function generateSneakFootstepsWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 2.2;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  const stepInterval = 0.55; // slower, cautious steps

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    const stepIndex = Math.floor(t / stepInterval);
    const stepLocalTime = t % stepInterval;

    if (stepIndex < 4) {
      const env = Math.exp(-stepLocalTime * 18);
      const subThump = Math.sin(2 * Math.PI * 65 * stepLocalTime) * 0.5;
      const floorCreak = Math.sin(2 * Math.PI * (180 + stepIndex * 20) * stepLocalTime) * 0.15 * Math.exp(-stepLocalTime * 12);
      const softFriction = (Math.random() * 2 - 1) * 0.12 * Math.exp(-stepLocalTime * 35);
      sample = (subThump + floorCreak + softFriction) * env * 0.8;
    }

    const clamped = Math.max(-1, Math.min(1, sample));
    const intSample = Math.floor(clamped * 32767);
    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 15. Metallic Blade Impact / Sword Slash
 * Sharp high-frequency metallic clash with bright ringing resonance (~0.9s)
 */
export function generateMetallicBladeWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 0.9;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 4.5);

    // Initial sharp metallic transient scrape
    const scrape = (Math.random() * 2 - 1) * Math.exp(-t * 40) * 0.6;
    // Ringing metal harmonics (in-harmonic blade frequencies)
    const ring1 = Math.sin(2 * Math.PI * 1840 * t) * 0.35 * Math.exp(-t * 3.5);
    const ring2 = Math.sin(2 * Math.PI * 2760 * t) * 0.25 * Math.exp(-t * 4);
    const ring3 = Math.sin(2 * Math.PI * 4120 * t) * 0.18 * Math.exp(-t * 5);

    const sample = Math.max(-1, Math.min(1, (scrape + ring1 + ring2 + ring3) * env)) * 0.85;
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 16. Reverse Cymbal Riser
 * Backward noise swell building tension into a sudden drop (~1.8s)
 */
export function generateReverseCymbalWavUrl(): string {
  const sampleRate = 22050;
  const durationSec = 1.8;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = t / durationSec; // 0 to 1
    // Exponential swell curve
    const env = Math.pow(progress, 2.5);

    // High passed noise + shimmering metallic harmonics
    const noise = (Math.random() * 2 - 1) * 0.45;
    const shimmer = Math.sin(2 * Math.PI * (800 + 1200 * progress) * t) * 0.2;

    const sample = Math.max(-1, Math.min(1, (noise + shimmer) * env)) * 0.85;
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 17. Epic Orchestral Rise (BGM 3)
 * Cinematic low strings, brass swell, and heroic pulse (~15s)
 */
export function generateEpicOrchestralBgmWavUrl(durationSec = 15): string {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // 100 BPM martial rhythm pulse
    const beatPhase = (t % 0.6) / 0.6;
    const drumThump = Math.sin(2 * Math.PI * (48 + 30 * Math.exp(-beatPhase * 15)) * t) * Math.exp(-beatPhase * 6) * 0.4;

    // Orchestral Root strings (D minor: 73.4Hz D2, 110Hz A2, 146.8Hz D3)
    const rootD = Math.sin(2 * Math.PI * 73.42 * t) * 0.25;
    const fifthA = Math.sin(2 * Math.PI * 110.0 * t) * 0.20;
    const brassLead = Math.sin(2 * Math.PI * (220.0 + (t > 7 ? 40 : 0)) * t) * 0.15;

    // Slow cinematic swell over 15s
    const masterSwell = 0.5 + 0.5 * Math.min(1, t / 8);

    const sample = Math.max(-1, Math.min(1, (drumThump + rootD + fifthA + brassLead) * masterSwell * 0.75));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 18. Ambient Lo-Fi Chill Piano (BGM 4)
 * Warm mellow chords with tape warble and relaxing pacing (~15s)
 */
export function generateLoFiPianoBgmWavUrl(durationSec = 15): string {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  const chordLength = 3.5;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.floor(t / chordLength) % 4;
    const chordTime = t % chordLength;
    const env = Math.exp(-chordTime * 0.9);

    // Tape warble vibrato
    const vibrato = Math.sin(2 * Math.PI * 4.5 * t) * 1.5;

    // Chords: Fmaj7 -> Em7 -> Dm7 -> Cmaj7
    const baseFreqs = [
      [174.6, 220.0, 261.6, 329.6], // Fmaj7
      [164.8, 196.0, 246.9, 293.6], // Em7
      [146.8, 174.6, 220.0, 261.6], // Dm7
      [130.8, 164.8, 196.0, 246.9], // Cmaj7
    ][chordIdx];

    let chordSum = 0;
    baseFreqs.forEach((f) => {
      chordSum += Math.sin(2 * Math.PI * (f + vibrato) * chordTime) * 0.12;
    });

    const warmBass = Math.sin(2 * Math.PI * (baseFreqs[0] / 2) * chordTime) * 0.25 * env;
    const vinylCrack = (Math.random() > 0.996 ? (Math.random() * 2 - 1) * 0.05 : 0);

    const sample = Math.max(-1, Math.min(1, (chordSum * env + warmBass + vinylCrack) * 0.8));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

/**
 * 19. Cyberpunk Action Synthwave (BGM 5)
 * Fast 130 BPM arpeggiated bassline with high-energy urgency (~15s)
 */
export function generateCyberpunkBgmWavUrl(durationSec = 15): string {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = createWavHeader(sampleRate, 2, numSamples);
  const view = new DataView(buffer);

  let offset = 44;
  const stepDur = 0.115; // 130 BPM 16th note arpeggio

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const step = Math.floor(t / stepDur) % 8;
    const stepTime = t % stepDur;
    const env = Math.exp(-stepTime * 14);

    // Synthwave 16th note scale: A1 -> A2 -> C2 -> D2 -> E2 -> G2 -> E2 -> D2
    const freqs = [55, 110, 65.4, 73.4, 82.4, 98.0, 82.4, 73.4];
    const synthFreq = freqs[step];
    // Sawtooth wave approximation
    const saw = (2 * ((synthFreq * stepTime) % 1) - 1) * 0.35 * env;

    // Four-on-the-floor kick drum (period = 0.461s)
    const kickPhase = (t % 0.461) / 0.461;
    const kick = Math.sin(2 * Math.PI * (120 * Math.exp(-kickPhase * 18)) * t) * Math.exp(-kickPhase * 8) * 0.45;

    const sample = Math.max(-1, Math.min(1, (saw + kick) * 0.85));
    const intSample = Math.floor(sample * 32767);

    view.setInt16(offset, intSample, true);
    view.setInt16(offset + 2, intSample, true);
    offset += 4;
  }

  return `data:audio/wav;base64,${arrayBufferToBase64(buffer)}`;
}

export interface BuiltinSfxItem {
  id: string;
  name: string;
  category: 'whoosh' | 'movement' | 'shock' | 'impact' | 'stinger';
  duration: number;
  generateUrl: () => string;
  desc: string;
  packName?: string;
}

export interface BuiltinBgmItem {
  id: string;
  name: string;
  mood: string;
  genre: string;
  duration: number;
  generateUrl: (dur?: number) => string;
  desc: string;
  packName: string;
}

export interface CustomAudioItem {
  id: string;
  name: string;
  category: 'whoosh' | 'movement' | 'shock' | 'impact' | 'stinger' | 'bgm';
  duration: number;
  url: string;
  desc: string;
  isExternal?: boolean;
  packName?: string;
  dateAdded: number;
}

export const BUILTIN_SFX_PRESETS: BuiltinSfxItem[] = [
  // 1. Movement & Character Action Pack
  {
    id: 'sfx-running-footsteps',
    name: 'Running Footsteps Sprint',
    category: 'movement',
    duration: 2.5,
    generateUrl: generateRunningFootstepsWavUrl,
    desc: 'High-pace running shoe impacts with gravel texture',
    packName: '🏃 Action & Movement',
  },
  {
    id: 'sfx-sneak-footsteps',
    name: 'Sneaking / Creeping Footsteps',
    category: 'movement',
    duration: 2.2,
    generateUrl: generateSneakFootstepsWavUrl,
    desc: 'Cautious stealth thumps with subtle floor tension',
    packName: '🏃 Action & Movement',
  },
  {
    id: 'sfx-fast-swoosh',
    name: 'Snappy Fast Swoosh',
    category: 'whoosh',
    duration: 0.45,
    generateUrl: generateFastSwooshWavUrl,
    desc: 'Crisp air cut for fast scene cuts and quick moves',
    packName: '💨 Whooshes & Transitions',
  },
  {
    id: 'sfx-deep-whoosh',
    name: 'Deep Cinematic Whoosh',
    category: 'whoosh',
    duration: 0.75,
    generateUrl: generateDeepWhooshWavUrl,
    desc: 'Warm sub-frequency air rush for smooth transitions',
    packName: '💨 Whooshes & Transitions',
  },
  {
    id: 'sfx-cinematic-whoosh',
    name: 'Cinematic Air Sweep',
    category: 'whoosh',
    duration: 1.2,
    generateUrl: generateCinematicWhooshWavUrl,
    desc: 'Wide stereo sweep for major scene shifts',
    packName: '💨 Whooshes & Transitions',
  },
  {
    id: 'sfx-reverse-cymbal',
    name: 'Reverse Cymbal Transition',
    category: 'whoosh',
    duration: 1.8,
    generateUrl: generateReverseCymbalWavUrl,
    desc: 'Backward metallic swell building into cut drops',
    packName: '💨 Whooshes & Transitions',
  },

  // 2. Shock & Tension Reactions Pack
  {
    id: 'sfx-shock-screech',
    name: 'Dramatic Shock Stinger',
    category: 'shock',
    duration: 1.8,
    generateUrl: generateShockSuspenseWavUrl,
    desc: 'Violin screech clash & bass drop for shocking plot twists',
    packName: '😱 Shock & Horror',
  },
  {
    id: 'sfx-heartbeat',
    name: 'Tense Heartbeat Pulse',
    category: 'shock',
    duration: 2.0,
    generateUrl: generateHeartbeatWavUrl,
    desc: 'Deep visceral sub-bass double thumps for fear & anticipation',
    packName: '😱 Shock & Horror',
  },
  {
    id: 'sfx-tension-riser',
    name: 'Cinematic Tension Riser',
    category: 'stinger',
    duration: 2.5,
    generateUrl: generateTensionRiserWavUrl,
    desc: 'Exponential pitch build toward climaxes and drops',
    packName: '😱 Shock & Horror',
  },

  // 3. Cinematic Impacts & Hits Pack
  {
    id: 'sfx-heavy-boom',
    name: 'Heavy Cinematic Boom',
    category: 'impact',
    duration: 2.4,
    generateUrl: generateHeavyBoomWavUrl,
    desc: 'Deep sub-bass impact with thunderous decay',
    packName: '💥 Impacts & Hits',
  },
  {
    id: 'sfx-sub-braam',
    name: 'Sub Impact Braam',
    category: 'impact',
    duration: 2.5,
    generateUrl: generateSubBraamWavUrl,
    desc: 'Inception-style low brass braam hit for dramatic revelations',
    packName: '💥 Impacts & Hits',
  },
  {
    id: 'sfx-metal-blade',
    name: 'Metallic Blade Slash',
    category: 'impact',
    duration: 0.9,
    generateUrl: generateMetallicBladeWavUrl,
    desc: 'Sharp sword clash and high-tension resonant scrape',
    packName: '💥 Impacts & Hits',
  },

  // 4. Sci-Fi & Magic Stingers Pack
  {
    id: 'sfx-glitch-hit',
    name: 'Digital Glitch Zap',
    category: 'stinger',
    duration: 0.4,
    generateUrl: generateGlitchHitWavUrl,
    desc: 'Cyberpunk bitcrush zap for high-tech moments',
    packName: '⚡ Sci-Fi & Magic',
  },
  {
    id: 'sfx-success-chime',
    name: 'Crystal Magic Chime',
    category: 'stinger',
    duration: 1.2,
    generateUrl: generateSuccessChimeWavUrl,
    desc: 'Clean ascending crystal bell chime for achievements',
    packName: '⚡ Sci-Fi & Magic',
  },
];

export const BUILTIN_BGM_PRESETS: BuiltinBgmItem[] = [
  {
    id: 'bgm-mystery',
    name: 'Mystery & Tension Drone',
    mood: 'Suspenseful & Atmospheric',
    genre: 'Dark Cinematic Ambient',
    duration: 15,
    generateUrl: generateMysteryBgmWavUrl,
    desc: 'Low 55Hz sub drone with slow harmonic beating for suspenseful narratives.',
    packName: '🎵 Cinematic BGM Pack',
  },
  {
    id: 'bgm-escalation',
    name: 'Escalation & Crisis (120 BPM)',
    mood: 'Driving / High Urgency',
    genre: 'Action Tension',
    duration: 15,
    generateUrl: generateEscalationBgmWavUrl,
    desc: 'Driving rhythmic 120 BPM pulse with rising synth sweep to match high stakes.',
    packName: '🎵 Cinematic BGM Pack',
  },
  {
    id: 'bgm-epic-orchestral',
    name: 'Epic Orchestral Rise',
    mood: 'Heroic & Triumphant',
    genre: 'Cinematic Orchestral',
    duration: 15,
    generateUrl: generateEpicOrchestralBgmWavUrl,
    desc: 'Cinematic timpani pulse with brass swells and dramatic strings.',
    packName: '🎵 Cinematic BGM Pack',
  },
  {
    id: 'bgm-lofi-piano',
    name: 'Ambient Lo-Fi Chill Piano',
    mood: 'Emotional & Reflective',
    genre: 'Chill / Lo-Fi Piano',
    duration: 15,
    generateUrl: generateLoFiPianoBgmWavUrl,
    desc: 'Warm mellow chords with gentle tape warble and nostalgic mood.',
    packName: '🎵 Cinematic BGM Pack',
  },
  {
    id: 'bgm-cyberpunk-synth',
    name: 'Cyberpunk Action Synthwave (130 BPM)',
    mood: 'Fast Paced & Energetic',
    genre: 'Retro Synthwave',
    duration: 15,
    generateUrl: generateCyberpunkBgmWavUrl,
    desc: 'Aggressive 16th-note synth bassline with four-on-the-floor kick for chase sequences.',
    packName: '🎵 Cinematic BGM Pack',
  },
];

// =========================================================================
// PERMANENT STORAGE FOR EXTERNAL CUSTOM SOUND EFFECTS & BGM PACKS
// =========================================================================
const PERMANENT_CUSTOM_AUDIO_STORAGE_KEY = 'capcut_permanent_custom_audio_pack_v1';

export function loadPermanentCustomAudio(): CustomAudioItem[] {
  try {
    const raw = localStorage.getItem(PERMANENT_CUSTOM_AUDIO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Failed to load permanent custom audio from localStorage', err);
    return [];
  }
}

export function savePermanentCustomAudio(items: CustomAudioItem[]): void {
  try {
    localStorage.setItem(PERMANENT_CUSTOM_AUDIO_STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    console.warn('Failed to save permanent custom audio to localStorage', err);
  }
}

export function addPermanentCustomAudio(item: CustomAudioItem): CustomAudioItem[] {
  const current = loadPermanentCustomAudio();
  const filtered = current.filter((i) => i.id !== item.id);
  const updated = [item, ...filtered];
  savePermanentCustomAudio(updated);
  return updated;
}

export function removePermanentCustomAudio(id: string): CustomAudioItem[] {
  const current = loadPermanentCustomAudio();
  const updated = current.filter((i) => i.id !== id);
  savePermanentCustomAudio(updated);
  return updated;
}



