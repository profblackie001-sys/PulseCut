import { useEffect, useRef, useState, useCallback } from 'react';
import { TimelineClip, TimelineTrack, SrtCue } from '../types';
import {
  extractSpeechIntervals,
  calculateFadeGain,
  calculateAutoDuckingGain,
  DEFAULT_AUTO_DUCKING_CONFIG,
} from '../utils/audioMixingEngine';

interface UseTimelinePlaybackProps {
  duration: number;
  fps?: number;
  initialTime?: number;
  audioUrl?: string;
  isMuted?: boolean;
  volume?: number;
  clips?: TimelineClip[];
  tracks?: TimelineTrack[];
  srtCues?: SrtCue[];
  onTimeUpdate?: (time: number) => void;
}

export function useTimelinePlayback({
  duration,
  fps = 30,
  initialTime = 0,
  audioUrl,
  isMuted = false,
  volume = 1,
  clips = [],
  tracks = [],
  srtCues = [],
  onTimeUpdate,
}: UseTimelinePlaybackProps) {
  const [currentTime, setCurrentTime] = useState<number>(initialTime);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Master HTMLAudioElement for true hardware-synced playback (Voiceover / Primary)
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Secondary audio elements for multi-track BGM and SFX playback
  const auxAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingPlayIdsRef = useRef<Set<string>>(new Set());

  // Refs to prevent closure stale states in requestAnimationFrame loop
  const isPlayingRef = useRef<boolean>(false);
  const currentTimeRef = useRef<number>(initialTime);
  const lastTimeRef = useRef<number>(0);
  const lastStateSyncTimeRef = useRef<number>(0);
  const animFrameIdRef = useRef<number | null>(null);
  const durationRef = useRef<number>(duration);
  const isMutedRef = useRef<boolean>(isMuted);
  const volumeRef = useRef<number>(volume);
  const clipsRef = useRef<TimelineClip[]>(clips);
  const tracksRef = useRef<TimelineTrack[]>(tracks);
  const srtCuesRef = useRef<SrtCue[]>(srtCues);

  // Precomputed audio routing & ducking refs (updated only when clips/tracks/srtCues change, never at 60fps)
  const trackMapRef = useRef<Map<string, TimelineTrack>>(new Map());
  const voiceClipsRef = useRef<TimelineClip[]>([]);
  const otherClipsRef = useRef<TimelineClip[]>([]);
  const speechIntervalsRef = useRef<ReturnType<typeof extractSpeechIntervals>>([]);

  durationRef.current = duration;
  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;
  isMutedRef.current = isMuted;
  volumeRef.current = volume;
  clipsRef.current = clips;
  tracksRef.current = tracks;
  srtCuesRef.current = srtCues;

  // Initialize master HTMLAudioElement
  useEffect(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audioRef.current = audio;
    }
  }, []);

  // Helper: release an HTMLAudioElement cleanly so mobile Chrome frees native MediaPlayer/decoder memory
  const releaseAudioElement = useCallback((id: string, el: HTMLAudioElement) => {
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {}
    auxAudiosRef.current.delete(id);
    pendingPlayIdsRef.current.delete(id);
  }, []);

  // Pre-compute track maps, speech intervals, and sync only near-playhead audio elements (max 8 on mobile/desktop)
  useEffect(() => {
    const trackMap = new Map<string, TimelineTrack>(tracks.map((t) => [t.id, t]));
    trackMapRef.current = trackMap;

    const voiceClips = clips.filter(
      (c) =>
        c.type === 'audio' &&
        (c.trackId === 'track-audio-voice' || trackMap.get(c.trackId)?.audioRole === 'voice')
    );
    const otherClips = clips
      .filter(
        (c) =>
          c.type === 'audio' &&
          c.trackId !== 'track-audio-voice' &&
          trackMap.get(c.trackId)?.audioRole !== 'voice'
      )
      .sort((a, b) => a.startTime - b.startTime);

    voiceClipsRef.current = voiceClips;
    otherClipsRef.current = otherClips;
    speechIntervalsRef.current = extractSpeechIntervals(voiceClips, srtCues);

    const clipById = new Map<string, TimelineClip>();
    otherClips.forEach((c) => {
      if (c.mediaUrl) clipById.set(c.id, c);
    });

    // Release removed clips or clips whose source URL changed
    auxAudiosRef.current.forEach((el, id) => {
      const match = clipById.get(id);
      if (!match || el.src !== match.mediaUrl) {
        releaseAudioElement(id, el);
      }
    });

    // Only pre-warm at most 4 immediate clips near the current playhead (never preload 100+ SFX at once!)
    const nowTime = currentTimeRef.current;
    const warmCandidates = otherClips.filter((c) => {
      if (!c.mediaUrl) return false;
      const isBgm = trackMap.get(c.trackId)?.audioRole === 'bgm' || c.trackId.startsWith('track-audio-bgm');
      if (isBgm) return true;
      return nowTime >= c.startTime - 1.5 && nowTime <= c.startTime + c.duration + 4.0;
    });

    for (const clip of warmCandidates.slice(0, 4)) {
      if (!auxAudiosRef.current.has(clip.id) && auxAudiosRef.current.size < 6) {
        const el = new Audio();
        el.preload = 'metadata';
        el.src = clip.mediaUrl!;
        el.muted = isMutedRef.current;
        auxAudiosRef.current.set(clip.id, el);
      }
    }
  }, [clips, tracks, srtCues, releaseAudioElement]);

  // Update master audio source when audioUrl changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audioUrl && audio.src !== audioUrl) {
      const wasPlaying = isPlayingRef.current;
      audio.src = audioUrl;
      audio.load();
      if (wasPlaying) {
        audio.currentTime = currentTimeRef.current;
        audio.play().catch(() => {});
      }
    } else if (!audioUrl && audio.src) {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {}
    }
  }, [audioUrl]);

  // Update master audio volume and mute settings safely
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.muted = isMuted;
      audio.volume = Math.max(0, Math.min(1, volume));
    }
    // Update mute on all aux audios
    auxAudiosRef.current.forEach((el) => {
      el.muted = isMuted;
    });
  }, [isMuted, volume]);

  // Clean up on complete unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.removeAttribute('src');
          audioRef.current.load();
        } catch {}
        audioRef.current = null;
      }
      auxAudiosRef.current.forEach((el) => {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {}
      });
      auxAudiosRef.current.clear();
      pendingPlayIdsRef.current.clear();
    };
  }, []);

  // Sync aux audios for a given timestamp using a strict window & max 8 hardware audio slots
  const syncAuxAudiosAtTime = useCallback(
    (targetTime: number, shouldPlay: boolean) => {
      const trackMap = trackMapRef.current;
      const voiceClips = voiceClipsRef.current;
      const otherClips = otherClipsRef.current;
      const speechIntervals = speechIntervalsRef.current;
      const MAX_ACTIVE_AUX = 8;

      let maxActiveSfxBoost = 1.0;
      let hasActiveSfx = false;

      // 1. Release any element that is no longer near the playhead (keeps mobile Chrome decoder memory flat)
      const clipLookup = new Map<string, TimelineClip>();
      for (const c of otherClips) {
        if (c.mediaUrl) clipLookup.set(c.id, c);
      }

      auxAudiosRef.current.forEach((el, id) => {
        const c = clipLookup.get(id);
        if (!c) {
          releaseAudioElement(id, el);
          return;
        }
        const track = trackMap.get(c.trackId);
        const isBgm = track?.audioRole === 'bgm' || c.trackId.startsWith('track-audio-bgm');
        if (isBgm) return;
        const inKeepWindow =
          targetTime >= c.startTime - 2.0 && targetTime <= c.startTime + c.duration + 1.5;
        if (!inKeepWindow) {
          releaseAudioElement(id, el);
        }
      });

      // 2. Process active clips and pre-warm up to 3 upcoming clips in [targetTime, targetTime + 4s]
      let prewarmedUpcoming = 0;

      for (const clip of otherClips) {
        if (!clip.mediaUrl) continue;
        const clipStart = clip.startTime;
        const clipEnd = clip.startTime + clip.duration;

        // Fast skip for sorted clips completely outside window
        const track = trackMap.get(clip.trackId);
        const isBgm = track?.audioRole === 'bgm' || clip.trackId.startsWith('track-audio-bgm');
        const isSfx = track?.audioRole === 'sfx' || clip.trackId.startsWith('track-audio-sfx');

        const isActive = targetTime >= clipStart && targetTime < clipEnd;
        const isUpcomingSoon =
          shouldPlay && !isActive && clipStart > targetTime && clipStart <= targetTime + 4.0;

        if (!isActive && !isUpcomingSoon && !isBgm) {
          continue;
        }

        if (track && track.isMuted) {
          const el = auxAudiosRef.current.get(clip.id);
          if (el && !el.paused) el.pause();
          continue;
        }

        if (isUpcomingSoon) {
          if (!auxAudiosRef.current.has(clip.id) && prewarmedUpcoming < 3 && auxAudiosRef.current.size < MAX_ACTIVE_AUX) {
            const warmEl = new Audio();
            warmEl.preload = 'auto';
            warmEl.src = clip.mediaUrl;
            warmEl.muted = isMutedRef.current;
            auxAudiosRef.current.set(clip.id, warmEl);
            prewarmedUpcoming++;
          }
          continue;
        }

        let el = auxAudiosRef.current.get(clip.id);

        if (isActive) {
          if (!el) {
            // If pool reached cap, evict oldest non-playing element first
            if (auxAudiosRef.current.size >= MAX_ACTIVE_AUX) {
              for (const [oldId, oldEl] of auxAudiosRef.current.entries()) {
                if (oldEl.paused) {
                  releaseAudioElement(oldId, oldEl);
                  break;
                }
              }
            }
            el = new Audio();
            el.preload = 'auto';
            el.src = clip.mediaUrl;
            auxAudiosRef.current.set(clip.id, el);
          }

          const localTime = Math.max(0, targetTime - clipStart + (clip.trimStart || 0));

          // Calculate Fade Gain
          const fadeGain = calculateFadeGain(
            targetTime,
            clipStart,
            clip.duration,
            clip.audioProps.fadeIn ?? 0,
            clip.audioProps.fadeOut ?? 0
          );

          // Calculate Auto-ducking (for BGM tracks)
          const duckConfig = track?.autoDucking || DEFAULT_AUTO_DUCKING_CONFIG;
          const duckGain =
            isBgm && duckConfig.enabled && !clip.audioProps.duckingExempt
              ? calculateAutoDuckingGain(targetTime, speechIntervals, duckConfig)
              : 1.0;

          const rawClipVol = clip.audioProps.volume ?? 1.0;
          const clipIsMuted = isMutedRef.current || (clip.audioProps.isMuted ?? false);
          if (isSfx && !clipIsMuted && rawClipVol > 0.05) {
            hasActiveSfx = true;
            maxActiveSfxBoost = Math.max(maxActiveSfxBoost, rawClipVol);
          }

          const finalVol = Math.max(
            0,
            Math.min(1, rawClipVol * fadeGain * duckGain * volumeRef.current)
          );

          el.muted = clipIsMuted;
          el.volume = finalVol;

          if (shouldPlay) {
            if (el.paused) {
              if (!pendingPlayIdsRef.current.has(clip.id)) {
                if (el.readyState >= 1 && Math.abs(el.currentTime - localTime) > 0.08) {
                  try {
                    el.currentTime = localTime;
                  } catch {}
                }
                pendingPlayIdsRef.current.add(clip.id);
                el.play()
                  .catch(() => {})
                  .finally(() => {
                    pendingPlayIdsRef.current.delete(clip.id);
                  });
              }
            } else if (
              !pendingPlayIdsRef.current.has(clip.id) &&
              el.readyState >= 2 &&
              Math.abs(el.currentTime - localTime) > 0.4
            ) {
              try {
                el.currentTime = localTime;
              } catch {}
            }
          } else {
            if (!el.paused) el.pause();
            if (el.readyState >= 1 && Math.abs(el.currentTime - localTime) > 0.06) {
              try {
                el.currentTime = localTime;
              } catch {}
            }
          }
        } else if (el) {
          if (!el.paused) {
            el.pause();
          }
          const cuePoint = clip.trimStart || 0;
          if (el.readyState >= 1 && Math.abs(el.currentTime - cuePoint) > 0.05) {
            try {
              el.currentTime = cuePoint;
            } catch {}
          }
        }
      }

      // Apply voiceover clip volume and subtle ducking when SFX is active so SFX is clearly audible
      if (audioRef.current) {
        const voiceTrack = trackMap.get('track-audio-voice');
        const voiceClip = voiceClips[0];
        const voiceClipVol = voiceClip?.audioProps?.volume ?? 1.0;
        const voiceMuted =
          isMutedRef.current ||
          (voiceTrack?.isMuted ?? false) ||
          (voiceClip?.audioProps?.isMuted ?? false);
        const sfxRelativeDuck = hasActiveSfx
          ? maxActiveSfxBoost > 1.0
            ? Math.max(0.35, 0.82 / maxActiveSfxBoost)
            : 0.82
          : 1.0;
        audioRef.current.muted = voiceMuted;
        audioRef.current.volume = Math.max(
          0,
          Math.min(1, volumeRef.current * voiceClipVol * sfxRelativeDuck)
        );
      }
    },
    [releaseAudioElement]
  );

  // Safe seek handler that updates ref, state, and audio hardware clock
  const seek = useCallback(
    (targetTime: number) => {
      const clamped = Math.max(0, Math.min(durationRef.current, targetTime));
      currentTimeRef.current = clamped;
      setCurrentTime(clamped);

      if (audioRef.current) {
        try {
          audioRef.current.currentTime = clamped;
        } catch {}
      }

      syncAuxAudiosAtTime(clamped, isPlayingRef.current);

      if (onTimeUpdate) {
        onTimeUpdate(clamped);
      }
    },
    [onTimeUpdate, syncAuxAudiosAtTime]
  );

  const stepFrames = useCallback(
    (frameCount: number) => {
      const frameDuration = 1 / fps;
      seek(currentTimeRef.current + frameCount * frameDuration);
    },
    [fps, seek]
  );

  const play = useCallback(() => {
    if (currentTimeRef.current >= durationRef.current - 0.05) {
      currentTimeRef.current = 0;
      setCurrentTime(0);
      if (audioRef.current) {
        try {
          audioRef.current.currentTime = 0;
        } catch {}
      }
    }

    isPlayingRef.current = true;
    lastTimeRef.current = performance.now();
    setIsPlaying(true);

    if (audioRef.current && audioRef.current.src) {
      audioRef.current.muted = isMutedRef.current;
      audioRef.current.volume = volumeRef.current;
      try {
        audioRef.current.currentTime = currentTimeRef.current;
      } catch {}

      audioRef.current.play().catch((err) => {
        console.warn('Audio play request handled:', err);
      });
    }

    syncAuxAudiosAtTime(currentTimeRef.current, true);
  }, [syncAuxAudiosAtTime]);

  const pause = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);

    if (audioRef.current) {
      audioRef.current.pause();
    }

    auxAudiosRef.current.forEach((el) => {
      if (!el.paused) el.pause();
    });
    pendingPlayIdsRef.current.clear();
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      pause();
    } else {
      play();
    }
  }, [play, pause]);

  // Master synchronization loop — runs ONLY while playing to avoid idle rAF drain on mobile Chrome
  useEffect(() => {
    if (!isPlaying) return;
    let active = true;
    lastTimeRef.current = performance.now();

    const tick = (now: number) => {
      if (!active || !isPlayingRef.current) return;

      const audio = audioRef.current;
      let nextTime: number;

      if (audio && !audio.paused && Number.isFinite(audio.currentTime)) {
        nextTime = audio.currentTime;
      } else {
        const last = lastTimeRef.current || now;
        const delta = Math.min(0.1, Math.max(0, (now - last) / 1000));
        nextTime = currentTimeRef.current + delta;
      }

      lastTimeRef.current = now;

      if (nextTime >= durationRef.current || (audio && audio.ended)) {
        const finalTime = durationRef.current;
        currentTimeRef.current = finalTime;
        setCurrentTime(finalTime);
        pause();
        if (onTimeUpdate) onTimeUpdate(finalTime);
      } else {
        currentTimeRef.current = nextTime;

        syncAuxAudiosAtTime(nextTime, true);

        if (now - lastStateSyncTimeRef.current >= 33) {
          lastStateSyncTimeRef.current = now;
          setCurrentTime(nextTime);
          if (onTimeUpdate) onTimeUpdate(nextTime);
        }

        animFrameIdRef.current = requestAnimationFrame(tick);
      }
    };

    animFrameIdRef.current = requestAnimationFrame(tick);

    return () => {
      active = false;
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
    };
  }, [isPlaying, pause, onTimeUpdate, syncAuxAudiosAtTime]);

  return {
    currentTime,
    isPlaying,
    currentTimeRef,
    seek,
    togglePlay,
    play,
    pause,
    stepFrames,
    audioElement: audioRef.current,
  };
}
