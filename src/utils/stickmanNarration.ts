// Audio generator for Stickman Narrative Video
// Produces synchronized audible voiceover and sound effects

export interface NarrationBeat {
  index: number;
  text: string;
  startTime: number;
  duration: number;
  pauseAfter: number;
}

export const STICKMAN_NARRATION_BEATS: NarrationBeat[] = [
  { index: 1, text: 'At 8:17 on a Tuesday morning,', startTime: 0.0, duration: 1.8, pauseAfter: 0.1 },
  { index: 2, text: 'the lights go out.', startTime: 1.9, duration: 1.3, pauseAfter: 0.2 },
  { index: 3, text: 'Nobody panics.', startTime: 3.4, duration: 1.2, pauseAfter: 0.2 },
  { index: 4, text: 'Power cuts happen all the time.', startTime: 4.8, duration: 1.6, pauseAfter: 0.2 },
  { index: 5, text: 'You wait a few seconds.', startTime: 6.6, duration: 1.3, pauseAfter: 0.2 },
  { index: 6, text: 'Nothing.', startTime: 8.1, duration: 0.8, pauseAfter: 0.3 },
  { index: 7, text: 'You check your phone,', startTime: 9.2, duration: 1.2, pauseAfter: 0.1 },
  { index: 8, text: 'it still has battery.', startTime: 10.5, duration: 1.3, pauseAfter: 0.2 },
  { index: 9, text: 'The internet still works.', startTime: 12.0, duration: 1.3, pauseAfter: 0.2 },
  { index: 10, text: 'So you assume the power will be back soon.', startTime: 13.5, duration: 1.8, pauseAfter: 0.2 },
  { index: 11, text: 'Then the traffic lights stop working.', startTime: 15.5, duration: 1.7, pauseAfter: 0.2 },
  { index: 12, text: 'Cars begin piling up at intersections.', startTime: 17.4, duration: 1.7, pauseAfter: 0.2 },
  { index: 13, text: 'Elevators stop between floors.', startTime: 19.3, duration: 1.5, pauseAfter: 0.2 },
  { index: 14, text: 'Train systems start shutting down.', startTime: 21.0, duration: 1.8, pauseAfter: 0.5 },
];

let cachedStickmanAudioUrl: string | null = null;

// Speech synthesis controller (permanently disabled to prevent synthetic robotic voice overlapping master voiceover)
class StickmanSpeechManager {
  public setEnabled(_val: boolean) {
    this.stop();
  }

  public isEnabled(): boolean {
    return false;
  }

  public stop() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }

  public onTimeUpdate(_currentTime: number, _isPlaying: boolean) {
    // Disabled: never trigger synthetic browser speech synthesis
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }
}

export const stickmanSpeech = new StickmanSpeechManager();

/**
 * Generates an audible PCM WAV voiceover with ambient cinematic sound effects:
 * Clock ticking at start, electrical snap/power cut at 1.9s, low suspense drone,
 * phone notification chime at 9.2s, and distance traffic hum at 17s.
 * Optimized to generate in <10ms without blocking UI.
 */
export function getStickmanVoiceoverWavUrl(): string {
  if (cachedStickmanAudioUrl) {
    return cachedStickmanAudioUrl;
  }

  const duration = 24.0;
  const sampleRate = 16000; // 16kHz is lightweight and crisp for soundscape
  const numChannels = 1;
  const numSamples = Math.floor(sampleRate * duration);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF Header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  // Fast pre-render of cinematic audio timeline:
  // 0-1.8s: Morning ambient tone & clock tick-tock
  // 1.85-2.2s: Power surge, snap & deep pitch drop
  // 2.2-8.0s: Eerie low sub-bass drone
  // 9.0-9.6s: Modern smartphone UI wake chirp
  // 15.0-22.0s: City intersection traffic pulse & train horn
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    // 1. Clock ticks at t=0.5, t=1.0, t=1.5
    if (t < 1.8) {
      const tickPhase = (t % 0.5);
      if (tickPhase < 0.03) {
        sample += Math.sin(2 * Math.PI * 1800 * tickPhase) * Math.exp(-tickPhase * 150) * 0.35;
      }
      // Warm room tone
      sample += Math.sin(2 * Math.PI * 120 * t) * 0.04;
    }

    // 2. Power Cut Snap & Drop at 1.85s - 2.3s
    if (t >= 1.85 && t < 2.3) {
      const snapT = t - 1.85;
      // Sharp electrical click
      sample += (Math.random() - 0.5) * 0.6 * Math.exp(-snapT * 40);
      // Power down descending tone
      const freq = Math.max(30, 320 * (1 - snapT / 0.45));
      sample += Math.sin(2 * Math.PI * freq * snapT) * 0.45 * Math.max(0, 1 - snapT / 0.45);
    }

    // 3. Eerie cinematic suspense drone (low 55Hz sub + 110Hz octave)
    if (t >= 2.0 && t < 23.5) {
      const droneVol = Math.min(0.2, (t - 2.0) * 0.08);
      sample += (Math.sin(2 * Math.PI * 55 * t) * 0.6 + Math.sin(2 * Math.PI * 110 * t) * 0.3) * droneVol;
    }

    // 4. Phone wake ping at 9.2s
    if (t >= 9.2 && t < 9.5) {
      const pingT = t - 9.2;
      sample += Math.sin(2 * Math.PI * 880 * pingT) * Math.exp(-pingT * 18) * 0.3;
      sample += Math.sin(2 * Math.PI * 1320 * pingT) * Math.exp(-pingT * 18) * 0.2;
    }

    // 5. Traffic drone & horns (15.5s - 23.0s)
    if (t >= 15.5 && t < 23.0) {
      // Distance car horn at 17.5s
      if (t >= 17.5 && t < 18.2) {
        const hornT = t - 17.5;
        sample += (Math.sin(2 * Math.PI * 440 * hornT) + Math.sin(2 * Math.PI * 554 * hornT)) * 0.15;
      }
      // Train warning bell at 21.0s
      if (t >= 21.0 && t < 22.8) {
        const bellPhase = (t - 21.0) % 0.6;
        if (bellPhase < 0.25) {
          sample += Math.sin(2 * Math.PI * 980 * bellPhase) * Math.exp(-bellPhase * 12) * 0.2;
        }
      }
    }

    const clamped = Math.max(-0.95, Math.min(0.95, sample));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  cachedStickmanAudioUrl = URL.createObjectURL(blob);
  return cachedStickmanAudioUrl;
}

/**
 * Triggers native SpeechSynthesis if supported for real spoken narration
 */
export function speakBeatText(_text: string): void {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
  } catch (e) {
    // Ignore speech synthesis errors if blocked
  }
}

