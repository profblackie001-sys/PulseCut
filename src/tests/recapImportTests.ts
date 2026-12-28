import { parseImportedRecapScenes } from '../utils/recapContractEngine';
const studio={version:"1.0",global_assets:{source_movie_file:"movie.mp4"},scenes:[
 {scene_id:"scene_01_hook",voiceover:{audio_file:"inputs/vo_scene_01.mp3",text:"Hook line.",post_padding_seconds:0.25},video_cut:{source_in_seconds:372.5,source_out_seconds:381.25,motion:"slow_zoom_in"}},
 {scene_id:"scene_02",voiceover:{text:"Second."},video_cut:{source_in_seconds:900,source_out_seconds:906,motion:"slow_pan_right"}}]};
const a=parseImportedRecapScenes(studio);
console.assert(a[0].inSec===372.5&&a[0].outSec===381.25&&a[0].narrationText==="Hook line."&&a[0].motion==="zoom_in"&&a[0].paddingSec===0.25,"studio parse");
console.assert(a[1].inSec===900&&a[1].motion==="pan_right","studio 2");
const old=parseImportedRecapScenes({scenes:[{id:"s1",title:"T",clip_in_sec:5,clip_out_sec:9,narration_text:"N",camera_motion:"pan_left"}]});
console.assert(old[0].inSec===5&&old[0].outSec===9&&old[0].narrationText==="N","legacy");
console.log("recapImportTests PASS");

// Auto-fit: voice longer than scene holds scene; shorter voice keeps contract length
import { buildRecapContract, convertRecapToTimelineClips } from '../utils/recapContractEngine';
const contract = buildRecapContract({sourceMovieFilename:'m.mp4'} as any, [
  {id:'s1',beatTitle:'A',inSec:10,outSec:16,narrationText:'Long line',voAudioFile:'vo1.mp3',motion:'zoom_in',paddingSec:0.2},
  {id:'s2',beatTitle:'B',inSec:20,outSec:28,narrationText:'Short',voAudioFile:'vo2.mp3',motion:'static',paddingSec:0.2},
] as any);
const {clips} = convertRecapToTimelineClips(contract, {voAudioUrls:{s1:'a',s2:'b'}, voDurations:{s1:9.5, s2:3}});
const vids = clips.filter(c=>c.trackId==='track-video');
console.assert(Math.abs(vids[0].duration-9.7)<0.01, 'auto-fit holds scene to voice+padding, got '+vids[0].duration);
console.assert(Math.abs(vids[1].duration-8.2)<0.01, 'short voice keeps contract length, got '+vids[1].duration);
console.assert(Math.abs(vids[1].startTime-9.7)<0.01, 'next scene starts after held scene');
console.log('autoFitTests PASS');
