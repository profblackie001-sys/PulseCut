export interface VideoExportOptions {
  canvas: HTMLCanvasElement;
  audioBlobOrUrl?: Blob | string | null;
  duration: number; // Total length in seconds
  fps?: number; // Default 30
  format?: 'mp4' | 'webm'; // Target container format
  drawFrame: (time: number) => void; // App's canvas draw function for timestamp
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

/**
 * Robust, sample-accurate video exporter slaved to the Web Audio hardware clock.
 * Pre-decodes audio into raw memory to eliminate latency and avoid dropped tracks.
 */
export async function exportVideoWithSync(
  options: VideoExportOptions
): Promise<{ blob: Blob; mimeType: string }> {
  const {
    canvas,
    audioBlobOrUrl,
    duration,
    fps = 30,
    format = 'mp4',
    drawFrame,
    onProgress,
    signal,
  } = options;

  let audioCtx: AudioContext | null = null;
  let sourceNode: AudioBufferSourceNode | null = null;
  let dest: MediaStreamAudioDestinationNode | null = null;

  // 1. Fetch & decode audio into raw memory (eliminates HTML <audio> delay)
  if (audioBlobOrUrl) {
    try {
      const arrayBuffer =
        typeof audioBlobOrUrl === 'string'
          ? await fetch(audioBlobOrUrl).then((r) => r.arrayBuffer())
          : await audioBlobOrUrl.arrayBuffer();

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      audioCtx = new AudioContextClass({
        sampleRate: 44100,
      });

      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      // 2. Set up audio pipeline to MediaStreamDestination
      dest = audioCtx.createMediaStreamDestination();
      sourceNode = audioCtx.createBufferSource();
      sourceNode.buffer = audioBuffer;

      const masterGain = audioCtx.createGain();
      masterGain.gain.value = 1.0;
      sourceNode.connect(masterGain);
      masterGain.connect(dest);
    } catch (err) {
      console.warn('Audio decoding fallback in exportVideoWithSync:', err);
      if (audioCtx && audioCtx.state !== 'closed') {
        try {
          await audioCtx.close();
        } catch {}
      }
      audioCtx = null;
      sourceNode = null;
      dest = null;
    }
  }

  // 3. Combine canvas stream + audio stream
  const canvasStream = canvas.captureStream(fps);
  if (dest) {
    const audioTrack = dest.stream.getAudioTracks()[0];
    if (audioTrack) {
      canvasStream.addTrack(audioTrack);
    }
  }

  // Pick best supported MIME type based on requested container format
  const mp4Mimes = [
    'video/mp4;codecs=avc1,mp4a',
    'video/mp4;codecs=avc1.4d002a,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/mp4;codecs=h264,aac',
    'video/mp4;codecs=h264',
    'video/mp4',
  ];
  const webmMimes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];

  const candidateMimes =
    format === 'mp4'
      ? [...mp4Mimes, ...webmMimes]
      : [...webmMimes, ...mp4Mimes];

  const chosenMime =
    (typeof MediaRecorder !== 'undefined' &&
      candidateMimes.find((m) => MediaRecorder.isTypeSupported(m))) ||
    (format === 'mp4' ? 'video/mp4' : 'video/webm');

  const recorder = new MediaRecorder(canvasStream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 8_000_000,
  });

  const recordedChunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      recordedChunks.push(e.data);
    }
  };

  const recorderStopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  // 4. Prime the first frame so canvas isn't blank
  drawFrame(0);

  // 5. Start audio source and recorder synchronously
  recorder.start(500);
  let audioStartTime = 0;
  let wallStartTime = performance.now();

  if (sourceNode && audioCtx) {
    sourceNode.start(0);
    audioStartTime = audioCtx.currentTime;
  }

  // 6. Master loop: Lock canvas rendering strictly to the AudioContext clock
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (signal?.aborted) {
        try {
          recorder.stop();
        } catch {}
        if (sourceNode) {
          try {
            sourceNode.stop();
          } catch {}
        }
        if (audioCtx && audioCtx.state !== 'closed') {
          try {
            audioCtx.close();
          } catch {}
        }
        return reject(new DOMException('Export aborted', 'AbortError'));
      }

      // Exact elapsed time dictated by the audio hardware clock
      const currentTime = audioCtx
        ? audioCtx.currentTime - audioStartTime
        : (performance.now() - wallStartTime) / 1000;

      if (currentTime >= duration) {
        drawFrame(duration);
        onProgress?.(1.0);
        resolve();
        return;
      }

      drawFrame(currentTime);
      onProgress?.(Math.min(0.99, currentTime / duration));
      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  });

  // 7. Cleanup and finalize
  if (sourceNode) {
    try {
      sourceNode.stop();
    } catch (_) {}
  }
  recorder.stop();
  await recorderStopped;

  canvasStream.getTracks().forEach((track) => track.stop());
  if (audioCtx && audioCtx.state !== 'closed') {
    try {
      await audioCtx.close();
    } catch {}
  }

  const finalBlob = new Blob(recordedChunks, {
    type: chosenMime.split(';')[0],
  });

  return { blob: finalBlob, mimeType: chosenMime };
}
