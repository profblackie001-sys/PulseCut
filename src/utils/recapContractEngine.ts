/**
 * Movie Recap Data Contract & Python Auto-Editor Engine
 *
 * Provides timeline schema generation, Python FFmpeg script generator,
 * contract validation, and timeline track assembly.
 */

import { TimelineClip, TimelineTrack, SrtCue, ClipKeyframe } from '../types';
import { createSvgDataUrl } from './scriptPresets';
import { generateMysteryBgmWavUrl } from './sampleAudioAssets';
import { getStickmanVoiceoverWavUrl } from './stickmanNarration';

export const DEFAULT_RECAP_SAMPLE_VIDEO_URL =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

export interface RecapSceneBeat {
  id: string;
  beatTitle: string;
  inSec: number;
  outSec: number;
  narrationText: string;
  voAudioFile: string;
  motion: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'slow_push' | 'static';
  paddingSec: number;
}

export interface RecapAssetConfig {
  sourceMovieFilename: string;
  bgmFilename: string;
  voiceoverFolder: string;
  targetFps: number;
  aspectRatio: '16:9' | '9:16';
  resolutionWidth: number;
  resolutionHeight: number;
  bgmDuckingDb: number;
  enableSubtitles: boolean;
}

export interface RecapContract {
  version: string;
  project_title: string;
  assets: {
    source_movie: string;
    bgm_file: string;
    voiceover_dir: string;
    export_fps: number;
    aspect_ratio: '16:9' | '9:16';
    resolution: {
      width: number;
      height: number;
    };
    audio_ducking_db: number;
  };
  scenes: Array<{
    id: string;
    scene_number: number;
    title: string;
    clip_in_sec: number;
    clip_out_sec: number;
    duration_sec: number;
    voiceover_file: string;
    narration_text: string;
    camera_motion: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'slow_push' | 'static';
    end_padding_sec: number;
  }>;
}

export interface ContractValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    totalScenes: number;
    totalVideoDurationSec: number;
    estimatedVoiceoverDurationSec: number;
  };
}

export const DEFAULT_RECAP_PRESETS: Array<{
  name: string;
  movieFile: string;
  bgmFile: string;
  scenes: RecapSceneBeat[];
}> = [
  {
    name: 'Sci-Fi Cyberpunk Thriller',
    movieFile: 'cyber_heist_source.mp4',
    bgmFile: 'synthwave_tension_bgm.mp3',
    scenes: [
      {
        id: 'scene_01',
        beatTitle: 'Hook / The Impossible Vault',
        inSec: 12.0,
        outSec: 18.5,
        narrationText: 'In Neo-Veridia, security is absolute. Except for one hacker who found the backdoor.',
        voAudioFile: 'vo_scene_01.mp3',
        motion: 'zoom_in',
        paddingSec: 0.3,
      },
      {
        id: 'scene_02',
        beatTitle: 'Inciting Incident / Neural Breach',
        inSec: 45.2,
        outSec: 52.0,
        narrationText: 'Plugging directly into the bio-core, she had exactly 40 seconds before brain-wipe countermeasures activated.',
        voAudioFile: 'vo_scene_02.mp3',
        motion: 'slow_push',
        paddingSec: 0.2,
      },
      {
        id: 'scene_03',
        beatTitle: 'Rising Action / Security Breach',
        inSec: 94.0,
        outSec: 102.5,
        narrationText: 'Guards flanked the perimeter, but they were already ten minutes too late.',
        voAudioFile: 'vo_scene_03.mp3',
        motion: 'pan_left',
        paddingSec: 0.4,
      },
      {
        id: 'scene_04',
        beatTitle: 'Climax / Rooftop Extraction',
        inSec: 148.0,
        outSec: 156.0,
        narrationText: 'With the encrypted drive in hand, the only way out was a sixty-story leap into the thunderstorm below.',
        voAudioFile: 'vo_scene_04.mp3',
        motion: 'zoom_in',
        paddingSec: 0.3,
      },
      {
        id: 'scene_05',
        beatTitle: 'Resolution / The Hidden Truth',
        inSec: 210.0,
        outSec: 217.5,
        narrationText: 'The file wasn’t stolen currency. It was the memory archive of the city’s creator.',
        voAudioFile: 'vo_scene_05.mp3',
        motion: 'slow_push',
        paddingSec: 0.5,
      },
    ],
  },
  {
    name: 'Post-Apocalyptic Survival',
    movieFile: 'wasteland_odyssey.mp4',
    bgmFile: 'dark_ambient_drone.mp3',
    scenes: [
      {
        id: 'scene_01',
        beatTitle: 'Hook / Desert Ruins',
        inSec: 5.0,
        outSec: 11.2,
        narrationText: 'Ten years after the sky burned, water is worth more than gold.',
        voAudioFile: 'vo_scene_01.mp3',
        motion: 'pan_right',
        paddingSec: 0.3,
      },
      {
        id: 'scene_02',
        beatTitle: 'The Signal / Frequency 104',
        inSec: 32.0,
        outSec: 39.5,
        narrationText: 'Every radio station had been dead for a decade. Until a faint morse code cracked the static.',
        voAudioFile: 'vo_scene_02.mp3',
        motion: 'slow_push',
        paddingSec: 0.2,
      },
      {
        id: 'scene_03',
        beatTitle: 'Ambush at Oasis Ridge',
        inSec: 78.4,
        outSec: 86.0,
        narrationText: 'Scavengers were waiting at the canyon choke point, armed with modified harpoons.',
        voAudioFile: 'vo_scene_03.mp3',
        motion: 'zoom_in',
        paddingSec: 0.3,
      },
      {
        id: 'scene_04',
        beatTitle: 'Final Sanctuary',
        inSec: 135.0,
        outSec: 143.0,
        narrationText: 'Beyond the dust barrier lay the last greenhouse colony left on Earth.',
        voAudioFile: 'vo_scene_04.mp3',
        motion: 'slow_push',
        paddingSec: 0.5,
      },
    ],
  },
];


const MOTION_ALIASES: Record<string, RecapSceneBeat['motion']> = {
  zoom_in:'zoom_in', slow_zoom_in:'zoom_in', zoom_out:'zoom_out', slow_zoom_out:'zoom_out',
  pan_left:'pan_left', slow_pan_left:'pan_left', pan_right:'pan_right', slow_pan_right:'pan_right',
  slow_push:'slow_push', static:'static',
};
/** Parse scenes from PulseCut contract OR Movie Recap Studio contract (video_cut/voiceover). */
export function parseImportedRecapScenes(parsed:any): RecapSceneBeat[] {
  if(!parsed || !Array.isArray(parsed.scenes)) return [];
  return parsed.scenes.map((s:any, idx:number)=>{
    const vc=s.video_cut||{}; const vo=s.voiceover||{};
    const inSec=[s.clip_in_sec,s.inSec,vc.source_in_seconds].find((v:any)=>typeof v==='number'&&isFinite(v));
    const outSec=[s.clip_out_sec,s.outSec,vc.source_out_seconds].find((v:any)=>typeof v==='number'&&isFinite(v));
    const start=inSec??idx*10; const end=(outSec!==undefined&&outSec>start)?outSec:start+6;
    const rawMotion=String(s.camera_motion||s.motion||vc.motion||'zoom_in');
    return {
      id:s.id||s.scene_id||`scene_0${idx+1}`,
      beatTitle:s.title||s.beatTitle||s.chapter||`Scene Beat ${idx+1}`,
      inSec:start, outSec:end,
      narrationText:s.narration_text||s.narrationText||vo.text||s.narration||'',
      voAudioFile:s.voiceover_file||vo.audio_file||`vo_scene_0${idx+1}.mp3`,
      motion:MOTION_ALIASES[rawMotion]||'zoom_in',
      paddingSec:typeof s.end_padding_sec==='number'?s.end_padding_sec:(typeof vo.post_padding_seconds==='number'?vo.post_padding_seconds:0.2),
    };
  });
}

/**
 * Builds the canonical recap_contract.json object
 */
export function buildRecapContract(
  config: RecapAssetConfig,
  scenes: RecapSceneBeat[],
  title = 'Movie Recap Project'
): RecapContract {
  return {
    version: '1.0.0',
    project_title: title,
    assets: {
      source_movie: config.sourceMovieFilename,
      bgm_file: config.bgmFilename,
      voiceover_dir: config.voiceoverFolder,
      export_fps: config.targetFps,
      aspect_ratio: config.aspectRatio,
      resolution: {
        width: config.resolutionWidth,
        height: config.resolutionHeight,
      },
      audio_ducking_db: config.bgmDuckingDb,
    },
    scenes: scenes.map((s, index) => {
      const duration = Math.max(0.1, Number((s.outSec - s.inSec).toFixed(2)));
      return {
        id: s.id,
        scene_number: index + 1,
        title: s.beatTitle,
        clip_in_sec: Number(s.inSec.toFixed(2)),
        clip_out_sec: Number(s.outSec.toFixed(2)),
        duration_sec: duration,
        voiceover_file: s.voAudioFile,
        narration_text: s.narrationText,
        camera_motion: s.motion,
        end_padding_sec: Number(s.paddingSec.toFixed(2)),
      };
    }),
  };
}

/**
 * Validate contract data for edge cases and safety rules
 */
export function validateRecapContract(contract: RecapContract): ContractValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!contract.assets.source_movie) {
    errors.push('Source movie filename cannot be empty.');
  }
  if (!contract.assets.bgm_file) {
    warnings.push('No background music specified. Recap will render with voiceover only.');
  }
  if (contract.scenes.length === 0) {
    errors.push('Contract has no scenes defined.');
  }

  let totalVideoDuration = 0;
  let estimatedVoWords = 0;

  contract.scenes.forEach((scene, i) => {
    if (scene.clip_in_sec < 0) {
      errors.push(`Scene ${i + 1} (${scene.title}): in-point (${scene.clip_in_sec}s) cannot be negative.`);
    }
    if (scene.clip_out_sec <= scene.clip_in_sec) {
      errors.push(
        `Scene ${i + 1} (${scene.title}): out-point (${scene.clip_out_sec}s) must be greater than in-point (${scene.clip_in_sec}s).`
      );
    }
    if (!scene.voiceover_file) {
      errors.push(`Scene ${i + 1} (${scene.title}): missing voiceover file reference.`);
    }

    const duration = scene.clip_out_sec - scene.clip_in_sec;
    totalVideoDuration += duration + (scene.end_padding_sec || 0);

    const words = scene.narration_text ? scene.narration_text.trim().split(/\s+/).length : 0;
    estimatedVoWords += words;

    // Word count safety check (average narration speed ~2.5 words per second)
    const expectedSpeechTime = words / 2.4;
    if (words > 0 && expectedSpeechTime > duration + 1.5) {
      warnings.push(
        `Scene ${i + 1} (${scene.title}): Narration has ${words} words (~${expectedSpeechTime.toFixed(1)}s speech) which may exceed clip duration (${duration.toFixed(1)}s). Auto-editor will freeze-frame pad.`
      );
    }
  });

  const estimatedVoSec = Number((estimatedVoWords / 2.4).toFixed(1));

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    stats: {
      totalScenes: contract.scenes.length,
      totalVideoDurationSec: Number(totalVideoDuration.toFixed(2)),
      estimatedVoiceoverDurationSec: estimatedVoSec,
    },
  };
}

/**
 * Generates the complete, standalone auto_editor.py script
 */
export function generatePythonAutoEditorScript(contract: RecapContract): string {
  const jsonIndent = JSON.stringify(contract, null, 2);

  return `#!/usr/bin/env python3
"""
=============================================================================
MOVIE RECAP AUTO-EDITOR RUNNER (System B)
Automatically cuts, syncs voiceover, applies Ken Burns motion, ducks BGM,
and exports 16:9 widescreen and 9:16 vertical Shorts.
=============================================================================
Usage:
  python auto_editor.py
  python auto_editor.py --contract recap_contract.json --format 16:9
  python auto_editor.py --contract recap_contract.json --format 9:16
=============================================================================
Folder Structure Required:
  inputs/
    ├── ${contract.assets.source_movie}
    ├── ${contract.assets.bgm_file}
    └── ${contract.assets.voiceover_dir}/
${contract.scenes.map((s) => `        ├── ${s.voiceover_file}`).join('\n')}
  outputs/
    └── (rendered recap videos will be saved here)
=============================================================================
"""

import os
import sys
import json
import argparse
import subprocess
import shutil
from pathlib import Path

# Built-in Default Contract Fallback
DEFAULT_CONTRACT = ${jsonIndent}


def run_command(cmd, desc="Running command"):
    print(f"\\n[INFO] {desc}...")
    print(f"[CMD] {' '.join(cmd)}")
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if result.returncode != 0:
        print(f"[ERROR] Command failed with returncode {result.returncode}")
        print(result.stderr[-800:] if len(result.stderr) > 800 else result.stderr)
        sys.exit(1)
    return result


def get_audio_duration(file_path):
    """Probe exact audio duration in seconds using ffprobe."""
    if not os.path.exists(file_path):
        return None
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        file_path
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        return float(res.stdout.strip())
    except Exception:
        return None


def get_video_motion_filter(motion, width, height, fps, duration_sec):
    """
    Generate Ken Burns pan/zoom filter for FFmpeg zoompan filter.
    """
    frames = int(duration_sec * fps)
    if frames <= 0:
        frames = 30

    if motion == "zoom_in":
        return f"zoompan=z='min(zoom+0.0015,1.25)':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={width}x{height}:fps={fps}"
    elif motion == "zoom_out":
        return f"zoompan=z='if(lte(zoom,1.0),1.25,max(1.001,zoom-0.0015))':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={width}x{height}:fps={fps}"
    elif motion == "pan_left":
        return f"zoompan=z='1.15':x='if(lte(on,1),(iw-iw/zoom)/2,max(0,x-1.5))':y='(ih-ih/zoom)/2':d={frames}:s={width}x{height}:fps={fps}"
    elif motion == "pan_right":
        return f"zoompan=z='1.15':x='if(lte(on,1),0,min(iw-iw/zoom,x+1.5))':y='(ih-ih/zoom)/2':d={frames}:s={width}x{height}:fps={fps}"
    elif motion == "slow_push":
        return f"zoompan=z='min(zoom+0.0008,1.12)':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={width}x{height}:fps={fps}"
    else:
        return f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2"


def main():
    parser = argparse.ArgumentParser(description="Movie Recap Auto-Editor Runner")
    parser.add_argument("--contract", default="recap_contract.json", help="Path to recap_contract.json")
    parser.add_argument("--inputs-dir", default="inputs", help="Path to inputs directory")
    parser.add_argument("--outputs-dir", default="outputs", help="Path to outputs directory")
    parser.add_argument("--format", choices=["16:9", "9:16"], default=None, help="Target aspect ratio override")
    args = parser.parse_args()

    # 1. Load Contract
    if os.path.exists(args.contract):
        with open(args.contract, 'r', encoding='utf-8') as f:
            contract = json.load(f)
        print(f"[OK] Loaded contract from {args.contract}")
    else:
        print(f"[WARN] {args.contract} not found. Using embedded default contract.")
        contract = DEFAULT_CONTRACT

    inputs_dir = Path(args.inputs_dir)
    outputs_dir = Path(args.outputs_dir)
    temp_dir = outputs_dir / "temp_segments"
    outputs_dir.mkdir(parents=True, exist_ok=True)
    temp_dir.mkdir(parents=True, exist_ok=True)

    assets = contract.get("assets", {})
    movie_path = inputs_dir / assets.get("source_movie", "movie.mp4")
    bgm_path = inputs_dir / assets.get("bgm_file", "bgm.mp3")
    vo_dir = inputs_dir / assets.get("voiceover_dir", "voiceover")
    target_fps = assets.get("export_fps", 30)
    aspect_ratio = args.format or assets.get("aspect_ratio", "16:9")

    # Dimensions
    if aspect_ratio == "9:16":
        out_w, out_h = 1080, 1920
    else:
        out_w, out_h = 1920, 1080

    print("=" * 60)
    print(f"🎬 MOVIE RECAP AUTO-EDITOR")
    print(f"• Source Movie:  {movie_path}")
    print(f"• Aspect Ratio:  {aspect_ratio} ({out_w}x{out_h}) @ {target_fps} FPS")
    print(f"• Total Scenes:  {len(contract.get('scenes', []))}")
    print("=" * 60)

    if not movie_path.exists():
        print(f"[ERROR] Source video '{movie_path}' not found! Please place it in inputs/ folder.")
        sys.exit(1)

    scene_video_files = []
    scene_audio_files = []

    # 2. Process each scene
    for i, sc in enumerate(contract.get("scenes", [])):
        sc_num = i + 1
        sc_id = sc.get("id", f"scene_{sc_num:02d}")
        in_sec = sc.get("clip_in_sec", 0.0)
        out_sec = sc.get("clip_out_sec", in_sec + 5.0)
        base_dur = max(0.1, out_sec - in_sec)
        vo_filename = sc.get("voiceover_file", f"vo_scene_{sc_num:02d}.mp3")
        vo_path = vo_dir / vo_filename
        motion = sc.get("camera_motion", "slow_push")
        padding_sec = sc.get("end_padding_sec", 0.3)

        # Check VO Duration
        vo_dur = get_audio_duration(str(vo_path))
        if vo_dur is None:
            print(f"[INFO] Scene {sc_num}: Voiceover {vo_path} not found. Using video clip length ({base_dur}s).")
            target_scene_dur = base_dur + padding_sec
        else:
            # If voiceover is longer than clip, freeze frame at the end or slow clip
            target_scene_dur = max(base_dur, vo_dur) + padding_sec
            print(f"[INFO] Scene {sc_num}: VO is {vo_dur:.2f}s, video is {base_dur:.2f}s -> total {target_scene_dur:.2f}s")

        seg_video_out = temp_dir / f"seg_{sc_num:02d}_video.mp4"
        seg_audio_out = temp_dir / f"seg_{sc_num:02d}_audio.wav"

        # Slicing Video with motion & aspect ratio
        motion_filter = get_video_motion_filter(motion, out_w, out_h, target_fps, target_scene_dur)

        # Handle freeze frame extension if VO is longer than available cut
        if target_scene_dur > base_dur:
            freeze_dur = target_scene_dur - base_dur
            v_filter = f"[0:v]trim=start={in_sec}:end={out_sec},setpts=PTS-STARTPTS,{motion_filter},tpad=stop_mode=clone:stop_duration={freeze_dur}[v]"
        else:
            v_filter = f"[0:v]trim=start={in_sec}:end={in_sec + target_scene_dur},setpts=PTS-STARTPTS,{motion_filter}[v]"

        cmd_slice_v = [
            "ffmpeg", "-y",
            "-ss", str(in_sec),
            "-i", str(movie_path),
            "-filter_complex", v_filter,
            "-map", "[v]",
            "-r", str(target_fps),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-t", str(target_scene_dur),
            str(seg_video_out)
        ]
        run_command(cmd_slice_v, f"Slicing Scene {sc_num} video ({sc.get('title')})")

        # Audio setup for this segment
        if vo_path.exists():
            # Pad audio to match segment duration
            cmd_vo = [
                "ffmpeg", "-y",
                "-i", str(vo_path),
                "-af", f"apad=pad_dur={padding_sec}",
                "-t", str(target_scene_dur),
                str(seg_audio_out)
            ]
            run_command(cmd_vo, f"Preparing Scene {sc_num} audio")
        else:
            # Create silent audio track
            cmd_silent = [
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", f"anullsrc=r=44100:cl=stereo",
                "-t", str(target_scene_dur),
                str(seg_audio_out)
            ]
            run_command(cmd_silent, f"Creating placeholder silent audio for Scene {sc_num}")

        scene_video_files.append(seg_video_out)
        scene_audio_files.append(seg_audio_out)

    # 3. Concatenate video segments
    concat_list_file = temp_dir / "concat_list.txt"
    with open(concat_list_file, "w", encoding="utf-8") as f:
        for vf in scene_video_files:
            f.write(f"file '{vf.absolute()}'\\n")

    concatenated_video = temp_dir / "concatenated_video.mp4"
    run_command([
        "ffmpeg", "-y",
        "-f", "concat", "-safe", "0",
        "-i", str(concat_list_file),
        "-c", "copy",
        str(concatenated_video)
    ], "Concatenating video segments")

    # 4. Concatenate voiceover audio segments
    concat_audio_list = temp_dir / "concat_audio.txt"
    with open(concat_audio_list, "w", encoding="utf-8") as f:
        for af in scene_audio_files:
            f.write(f"file '{af.absolute()}'\\n")

    concatenated_audio = temp_dir / "concatenated_voiceover.wav"
    run_command([
        "ffmpeg", "-y",
        "-f", "concat", "-safe", "0",
        "-i", str(concat_audio_list),
        "-c", "copy",
        str(concatenated_audio)
    ], "Concatenating voiceover audio")

    # 5. Final Assembly with Background Music & Ducking
    final_output = outputs_dir / f"recap_{aspect_ratio.replace(':', '_')}.mp4"
    ducking_db = assets.get("audio_ducking_db", -18)

    if bgm_path.exists():
        print(f"[INFO] Applying BGM ducking ({ducking_db}dB) with {bgm_path}")
        # Mix VO with ducked background music
        filter_audio = (
            f"[1:a]volume=1.0[vo];"
            f"[2:a]volume=0.25[bgm];"
            f"[bgm][vo]sidechaincompress=threshold=0.12:ratio=4:attack=50:release=300[ducked_bgm];"
            f"[vo][ducked_bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]"
        )
        cmd_final = [
            "ffmpeg", "-y",
            "-i", str(concatenated_video),
            "-i", str(concatenated_audio),
            "-stream_loop", "-1", "-i", str(bgm_path),
            "-filter_complex", filter_audio,
            "-map", "0:v",
            "-map", "[aout]",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "192k",
            "-shortest",
            str(final_output)
        ]
    else:
        cmd_final = [
            "ffmpeg", "-y",
            "-i", str(concatenated_video),
            "-i", str(concatenated_audio),
            "-map", "0:v",
            "-map", "1:a",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "192k",
            str(final_output)
        ]

    run_command(cmd_final, "Rendering final synced Movie Recap video")
    print("=" * 60)
    print(f"🎉 SUCCESS! Final Movie Recap rendered to:")
    print(f"👉 {final_output.resolve()}")
    print("=" * 60)


if __name__ == "__main__":
    main()
`;
}

/**
 * Converts the recap contract into direct timeline tracks (Video, VO Audio, BGM Audio, Subtitles)
 */
export function convertRecapToTimelineClips(
  contract: RecapContract,
  options: {
    sourceVideoName?: string;
    sourceVideoUrl?: string;
    sourceVideoMediaId?: string;
    bgmName?: string;
    bgmUrl?: string;
    bgmMediaId?: string;
    masterVoName?: string;
    masterVoUrl?: string;
    masterVoDuration?: number;
    masterVoMediaId?: string;
    voAudioUrls?: Record<string, string>;
    voDurations?: Record<string, number>;
  } = {}
): {
  clips: TimelineClip[];
  srtCues: SrtCue[];
} {
  const clips: TimelineClip[] = [];
  const srtCues: SrtCue[] = [];

  let currentTime = 0;
  const bgmName = options.bgmName || contract.assets.bgm_file;
  const sourceVideoUrl = options.sourceVideoUrl || DEFAULT_RECAP_SAMPLE_VIDEO_URL;
  const defaultVoUrl = getStickmanVoiceoverWavUrl();

  contract.scenes.forEach((scene, index) => {
    const rawDuration = Math.max(0.1, scene.clip_out_sec - scene.clip_in_sec);
    const padding = scene.end_padding_sec || 0.2;
    // Auto-fit: if generated voiceover is longer than the contract scene,
    // hold the scene (video keeps playing from clip_in) until voice + padding ends.
    const voDur = options.voDurations?.[scene.id] ?? (scene.voiceover_file ? options.voDurations?.[scene.voiceover_file] : undefined);
    const sceneTotalDuration = Number(Math.max(rawDuration + padding, voDur ? voDur + padding : 0).toFixed(2));
    const ts = Date.now();

    // Build real animated Ken Burns keyframes matching scene.camera_motion
    const keyframes: ClipKeyframe[] = [];
    if (scene.camera_motion === 'zoom_in') {
      keyframes.push(
        { id: `kf_${scene.id}_s0`, timeOffset: 0, property: 'scale', value: 1.0, easing: 'easeInOut' },
        { id: `kf_${scene.id}_s1`, timeOffset: sceneTotalDuration, property: 'scale', value: 1.22, easing: 'easeInOut' }
      );
    } else if (scene.camera_motion === 'zoom_out') {
      keyframes.push(
        { id: `kf_${scene.id}_s0`, timeOffset: 0, property: 'scale', value: 1.22, easing: 'easeInOut' },
        { id: `kf_${scene.id}_s1`, timeOffset: sceneTotalDuration, property: 'scale', value: 1.0, easing: 'easeInOut' }
      );
    } else if (scene.camera_motion === 'slow_push') {
      keyframes.push(
        { id: `kf_${scene.id}_s0`, timeOffset: 0, property: 'scale', value: 1.0, easing: 'linear' },
        { id: `kf_${scene.id}_s1`, timeOffset: sceneTotalDuration, property: 'scale', value: 1.12, easing: 'linear' }
      );
    } else if (scene.camera_motion === 'pan_left') {
      keyframes.push(
        { id: `kf_${scene.id}_x0`, timeOffset: 0, property: 'positionX', value: 24, easing: 'easeInOut' },
        { id: `kf_${scene.id}_x1`, timeOffset: sceneTotalDuration, property: 'positionX', value: -24, easing: 'easeInOut' }
      );
    } else if (scene.camera_motion === 'pan_right') {
      keyframes.push(
        { id: `kf_${scene.id}_x0`, timeOffset: 0, property: 'positionX', value: -24, easing: 'easeInOut' },
        { id: `kf_${scene.id}_x1`, timeOffset: sceneTotalDuration, property: 'positionX', value: 24, easing: 'easeInOut' }
      );
    }

    // 1. Video Clip
    const videoClip: TimelineClip = {
      id: `recap_v_${scene.id}_${ts}_${index}`,
      trackId: 'track-video',
      mediaId: options.sourceVideoMediaId,
      name: `Clip ${index + 1}: ${scene.title}`,
      type: 'video',
      mediaUrl: sourceVideoUrl,
      thumbnailUrl: createSvgDataUrl(index + 1, scene.title, (index * 48 + 195) % 360),
      scriptText: scene.narration_text,
      color: '#00d2ff',
      startTime: currentTime,
      duration: sceneTotalDuration,
      trimStart: scene.clip_in_sec,
      transform: {
        scale:
          scene.camera_motion === 'zoom_in' ||
          scene.camera_motion === 'pan_left' ||
          scene.camera_motion === 'pan_right'
            ? 1.15
            : 1.0,
        positionX:
          scene.camera_motion === 'pan_left'
            ? -15
            : scene.camera_motion === 'pan_right'
            ? 15
            : 0,
        positionY: 0,
        rotation: 0,
        opacity: 1,
      },
      keyframes: keyframes.length > 0 ? keyframes : undefined,
      audioProps: {
        volume: 0,
        fadeIn: 0,
        fadeOut: 0,
      },
    };
    clips.push(videoClip);

    // 2. Voiceover Audio Clip (Per-scene only when no single continuous masterVoUrl is provided)
    if (!options.masterVoUrl) {
      const voUrl =
        (options.voAudioUrls && scene.voiceover_file && options.voAudioUrls[scene.voiceover_file]) ||
        (options.voAudioUrls && options.voAudioUrls[scene.id]) ||
        defaultVoUrl;

      const voClip: TimelineClip = {
        id: `recap_vo_${scene.id}_${ts}_${index}`,
        trackId: 'track-audio-voice',
        name: `VO ${index + 1}: ${scene.voiceover_file}`,
        type: 'audio',
        mediaUrl: voUrl,
        color: '#38bdf8',
        startTime: currentTime,
        duration: voDur ? Number(voDur.toFixed(2)) : sceneTotalDuration,
        trimStart: 0,
        transform: {
          scale: 1,
          positionX: 0,
          positionY: 0,
          rotation: 0,
          opacity: 1,
        },
        audioProps: {
          volume: 1.0,
          fadeIn: 0.1,
          fadeOut: 0.1,
          duckingExempt: true,
        },
        waveformPeaks: [0.3, 0.6, 0.9, 0.7, 0.4, 0.2],
      };
      clips.push(voClip);
    }

    // 3. Subtitle Cue
    if (scene.narration_text) {
      srtCues.push({
        id: index + 1,
        start: currentTime,
        end: Number((currentTime + sceneTotalDuration).toFixed(2)),
        text: scene.narration_text,
      });

      const subtitleClip: TimelineClip = {
        id: `recap_sub_${scene.id}_${ts}_${index}`,
        trackId: 'track-text',
        name: `Sub: ${scene.narration_text.slice(0, 24)}...`,
        type: 'text',
        color: '#ffd600',
        startTime: currentTime,
        duration: sceneTotalDuration,
        trimStart: 0,
        transform: {
          scale: 1,
          positionX: 0,
          positionY: 35,
          rotation: 0,
          opacity: 1,
        },
        audioProps: {
          volume: 0,
          fadeIn: 0,
          fadeOut: 0,
        },
        textProps: {
          content: scene.narration_text,
          fontSize: 28,
          fontFamily: 'Montserrat, sans-serif',
          color: '#ffffff',
          strokeColor: '#000000',
          strokeWidth: 3,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          fontWeight: '700',
          textAlign: 'center',
        },
      };
      clips.push(subtitleClip);
    }

    currentTime = Number((currentTime + sceneTotalDuration).toFixed(2));
  });

  // 2B. Single Continuous Master Voiceover Track (e.g. ElevenLabs master plan.mp3)
  if (options.masterVoUrl && currentTime > 0) {
    const voTotalDur = options.masterVoDuration
      ? Math.max(currentTime, Number(options.masterVoDuration.toFixed(2)))
      : currentTime;
    const masterVoClip: TimelineClip = {
      id: `recap_master_vo_${Date.now()}`,
      trackId: 'track-audio-voice',
      mediaId: options.masterVoMediaId,
      name: `VO: ${options.masterVoName || 'master plan.mp3'}`,
      type: 'audio',
      mediaUrl: options.masterVoUrl,
      color: '#38bdf8',
      startTime: 0,
      duration: voTotalDur,
      trimStart: 0,
      transform: {
        scale: 1,
        positionX: 0,
        positionY: 0,
        rotation: 0,
        opacity: 1,
      },
      audioProps: {
        volume: 1.0,
        fadeIn: 0.1,
        fadeOut: 0.2,
        duckingExempt: true,
      },
      waveformPeaks: [0.4, 0.75, 0.9, 0.65, 0.85, 0.7, 0.5, 0.8, 0.6, 0.3],
    };
    clips.push(masterVoClip);
  }

  // 4. Background Music Track (spanning full duration)
  if (currentTime > 0 && bgmName) {
    const fallbackBgmUrl = generateMysteryBgmWavUrl(Math.min(25, Math.max(10, Math.ceil(currentTime))));
    const bgmClip: TimelineClip = {
      id: `recap_bgm_${Date.now()}`,
      trackId: 'track-audio-bgm',
      mediaId: options.bgmMediaId,
      name: `BGM: ${bgmName}`,
      type: 'audio',
      color: '#13253b',
      mediaUrl: options.bgmUrl || fallbackBgmUrl,
      startTime: 0,
      duration: currentTime,
      trimStart: 0,
      transform: {
        scale: 1,
        positionX: 0,
        positionY: 0,
        rotation: 0,
        opacity: 1,
      },
      audioProps: {
        volume: 0.22,
        fadeIn: 1.0,
        fadeOut: 2.0,
        duckingExempt: false,
      },
      waveformPeaks: [0.2, 0.4, 0.5, 0.4, 0.6, 0.5, 0.4, 0.3],
    };
    clips.push(bgmClip);
  }

  return { clips, srtCues };
}
