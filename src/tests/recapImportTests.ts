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
