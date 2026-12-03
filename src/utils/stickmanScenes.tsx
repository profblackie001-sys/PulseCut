import React from 'react';

export interface StickmanSceneDef {
  id: string;
  beatIndex: number;
  filename: string;
  title: string;
  scriptText: string;
  duration: number;
  bgGradStart: string;
  bgGradEnd: string;
  accentColor: string;
  renderSvg: (timeInClip: number, isPlaying: boolean) => React.ReactNode;
}

// Reusable SVG Stickman character parts
export const StickmanFace: React.FC<{
  cx: number;
  cy: number;
  r?: number;
  expression: 'curious' | 'shrug' | 'peaceful' | 'neutral' | 'patient' | 'phone_look' | 'happy' | 'skeptical' | 'smug' | 'shocked' | 'worried' | 'sad';
  time?: number;
}> = ({ cx, cy, r = 36, expression, time = 0 }) => {
  // Blinking logic
  const isBlink = (time * 1.5) % 3 < 0.15;

  return (
    <g id={`stickman-head-${expression}`}>
      {/* Head circle */}
      <circle cx={cx} cy={cy} r={r} fill="#ffffff" stroke="#111111" strokeWidth="5" />

      {/* Hair tufts */}
      <path d={`M ${cx - 6} ${cy - r} Q ${cx - 10} ${cy - r - 12} ${cx - 18} ${cy - r - 10}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d={`M ${cx} ${cy - r} Q ${cx} ${cy - r - 15} ${cx - 4} ${cy - r - 16}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d={`M ${cx + 6} ${cy - r} Q ${cx + 12} ${cy - r - 13} ${cx + 18} ${cy - r - 9}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />

      {/* Facial Features based on expression */}
      {isBlink && expression !== 'shocked' ? (
        <g stroke="#111111" strokeWidth="3.5" strokeLinecap="round">
          <line x1={cx - 16} y1={cy - 2} x2={cx - 4} y2={cy - 2} />
          <line x1={cx + 4} y1={cy - 2} x2={cx + 16} y2={cy - 2} />
        </g>
      ) : (
        <>
          {/* Eyes & Eyebrows */}
          {expression === 'shocked' ? (
            <>
              {/* Wide alarmed eyes */}
              <circle cx={cx - 11} cy={cy - 4} r={7.5} fill="#ffffff" stroke="#111111" strokeWidth="3" />
              <circle cx={cx + 11} cy={cy - 4} r={7.5} fill="#ffffff" stroke="#111111" strokeWidth="3" />
              <circle cx={cx - 11} cy={cy - 4} r={3.5} fill="#111111" />
              <circle cx={cx + 11} cy={cy - 4} r={3.5} fill="#111111" />
              {/* Arched high eyebrows */}
              <path d={`M ${cx - 18} ${cy - 16} Q ${cx - 11} ${cy - 22} ${cx - 4} ${cy - 16}`} stroke="#111111" strokeWidth="3.5" fill="none" strokeLinecap="round" />
              <path d={`M ${cx + 4} ${cy - 16} Q ${cx + 11} ${cy - 22} ${cx + 18} ${cy - 16}`} stroke="#111111" strokeWidth="3.5" fill="none" strokeLinecap="round" />
              {/* Small round open mouth */}
              <ellipse cx={cx} cy={cy + 16} rx={5} ry={7} fill="#111111" />
            </>
          ) : expression === 'curious' ? (
            <>
              {/* Looking up right */}
              <circle cx={cx - 10} cy={cy - 4} r={6} fill="#111111" />
              <circle cx={cx - 8} cy={cy - 6} r={2} fill="#ffffff" />
              <circle cx={cx + 12} cy={cy - 4} r={6} fill="#111111" />
              <circle cx={cx + 14} cy={cy - 6} r={2} fill="#ffffff" />
              {/* Eyebrows looking up */}
              <path d={`M ${cx - 16} ${cy - 14} Q ${cx - 10} ${cy - 19} ${cx - 4} ${cy - 15}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
              <path d={`M ${cx + 6} ${cy - 15} Q ${cx + 12} ${cy - 20} ${cx + 18} ${cy - 17}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
              {/* Small open oval mouth */}
              <ellipse cx={cx + 3} cy={cy + 14} rx={4.5} ry={5.5} fill="#111111" />
            </>
          ) : expression === 'peaceful' || expression === 'smug' ? (
            <>
              {/* Happy closed eyes curved up */}
              <path d={`M ${cx - 16} ${cy - 2} Q ${cx - 10} ${cy - 8} ${cx - 4} ${cy - 2}`} stroke="#111111" strokeWidth="3.5" fill="none" strokeLinecap="round" />
              <path d={`M ${cx + 4} ${cy - 2} Q ${cx + 10} ${cy - 8} ${cx + 16} ${cy - 2}`} stroke="#111111" strokeWidth="3.5" fill="none" strokeLinecap="round" />
              {/* Gentle smile */}
              <path d={`M ${cx - 10} ${cy + 12} Q ${cx} ${cy + 20} ${cx + 12} ${cy + 12}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
            </>
          ) : expression === 'worried' || expression === 'sad' ? (
            <>
              {/* Worried eyes */}
              <circle cx={cx - 10} cy={cy - 2} r={5.5} fill="#111111" />
              <circle cx={cx + 10} cy={cy - 2} r={5.5} fill="#111111" />
              {/* Drooping sad eyebrows */}
              <path d={`M ${cx - 17} ${cy - 12} Q ${cx - 10} ${cy - 16} ${cx - 3} ${cy - 10}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
              <path d={`M ${cx + 3} ${cy - 10} Q ${cx + 10} ${cy - 16} ${cx + 17} ${cy - 12}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
              {/* Frown mouth */}
              <path d={`M ${cx - 10} ${cy + 16} Q ${cx} ${cy + 10} ${cx + 10} ${cy + 16}`} stroke="#111111" strokeWidth="3" fill="none" strokeLinecap="round" />
            </>
          ) : (
            <>
              {/* Neutral / mild eyes */}
              <circle cx={cx - 10} cy={cy - 3} r={5} fill="#111111" />
              <circle cx={cx + 10} cy={cy - 3} r={5} fill="#111111" />
              {/* Slight straight line mouth */}
              <line x1={cx - 8} y1={cy + 13} x2={cx + 8} y2={cy + 13} stroke="#111111" strokeWidth="3" strokeLinecap="round" />
            </>
          )}
        </>
      )}
    </g>
  );
};

// All 14 Scenes matching the uploaded sample video
export const STICKMAN_STORY_SCENES: StickmanSceneDef[] = [
  // Scene 1: At 8:17 on a Tuesday morning
  {
    id: 'stickman-beat-01',
    beatIndex: 1,
    filename: '1. At 8:17 on a Tuesday morning.png',
    title: 'At 8:17 on a Tuesday morning',
    scriptText: 'At 8:17 on a Tuesday morning,',
    duration: 1.8,
    bgGradStart: '#e8f0f8',
    bgGradEnd: '#d0dfec',
    accentColor: '#38bdf8',
    renderSvg: (t) => {
      // Clock hand angles at 8:17
      const hourAngle = (8 + 17 / 60) * 30;
      const minuteAngle = 17 * 6;
      return (
        <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="wall-grad1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#dbeafe" />
              <stop offset="100%" stopColor="#bfdbfe" />
            </linearGradient>
            <linearGradient id="sunbeam1" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#fffbeb" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#fef3c7" stopOpacity="0.05" />
            </linearGradient>
          </defs>

          {/* Wall & Floor */}
          <rect x="0" y="0" width="1280" height="560" fill="url(#wall-grad1)" />
          <rect x="0" y="560" width="1280" height="160" fill="#cbd5e1" />
          <line x1="0" y1="560" x2="1280" y2="560" stroke="#94a3b8" strokeWidth="4" />

          {/* Window on right */}
          <rect x="760" y="50" width="460" height="380" fill="#e0f2fe" stroke="#475569" strokeWidth="8" rx="4" />
          <path d="M 760 160 L 1220 160 M 990 50 L 990 430" stroke="#475569" strokeWidth="6" />
          {/* City skyline outside window */}
          <rect x="790" y="200" width="50" height="220" fill="#93c5fd" />
          <rect x="850" y="160" width="70" height="260" fill="#60a5fa" />
          <rect x="930" y="240" width="60" height="180" fill="#93c5fd" />
          <rect x="1000" y="140" width="80" height="280" fill="#3b82f6" />
          <rect x="1090" y="210" width="60" height="210" fill="#60a5fa" />

          {/* Sunlight beams streaming from window */}
          <polygon points="1220,50 800,720 400,720 760,430" fill="url(#sunbeam1)" pointerEvents="none" />

          {/* Bookshelf on left */}
          <rect x="30" y="400" width="220" height="260" fill="#78350f" stroke="#451a03" strokeWidth="6" />
          <line x1="30" y1="520" x2="250" y2="520" stroke="#451a03" strokeWidth="6" />
          <rect x="50" y="430" width="25" height="85" fill="#ef4444" />
          <rect x="80" y="420" width="30" height="95" fill="#3b82f6" />
          <rect x="115" y="440" width="20" height="75" fill="#10b981" />
          <rect x="140" y="425" width="28" height="90" fill="#f59e0b" />

          {/* Wall Calendar: Tuesday */}
          <rect x="580" y="140" width="130" height="150" fill="#ffffff" stroke="#334155" strokeWidth="4" rx="4" />
          <rect x="580" y="140" width="130" height="36" fill="#3b82f6" rx="4" />
          <text x="645" y="164" textAnchor="middle" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="sans-serif">Tuesday</text>
          <text x="645" y="235" textAnchor="middle" fill="#1e293b" fontSize="56" fontWeight="900" fontFamily="sans-serif">14</text>

          {/* Wall Clock showing 8:17 */}
          <g transform="translate(180, 180)">
            <circle cx="0" cy="0" r="100" fill="#ffffff" stroke="#1e293b" strokeWidth="10" />
            <circle cx="0" cy="0" r="4" fill="#0f172a" />
            {/* Hour markers 1-12 */}
            {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n, i) => {
              const rad = ((i * 30 - 90) * Math.PI) / 180;
              const x = Math.cos(rad) * 76;
              const y = Math.sin(rad) * 76 + 6;
              return (
                <text key={n} x={x} y={y} textAnchor="middle" fontSize="18" fontWeight="bold" fill="#1e293b" fontFamily="sans-serif">
                  {n}
                </text>
              );
            })}
            {/* Clock Hands: 8:17 */}
            <line x1="0" y1="0" x2={Math.cos(((hourAngle - 90) * Math.PI) / 180) * 48} y2={Math.sin(((hourAngle - 90) * Math.PI) / 180) * 48} stroke="#0f172a" strokeWidth="7" strokeLinecap="round" />
            <line x1="0" y1="0" x2={Math.cos(((minuteAngle - 90) * Math.PI) / 180) * 70} y2={Math.sin(((minuteAngle - 90) * Math.PI) / 180) * 70} stroke="#0f172a" strokeWidth="5" strokeLinecap="round" />
            <circle cx="0" cy="0" r="7" fill="#0f172a" />
          </g>

          {/* Potted monstera plant by window */}
          <path d="M 720 480 Q 690 420 720 380 Q 750 420 720 480" fill="#15803d" />
          <path d="M 740 470 Q 780 410 750 370 Q 720 410 740 470" fill="#16a34a" />
          <rect x="705" y="475" width="40" height="45" fill="#ea580c" rx="3" />

          {/* Stickman Character standing center-left looking up at clock */}
          <g transform="translate(420, 240)">
            {/* Shadow */}
            <ellipse cx="0" cy="380" rx="45" ry="12" fill="rgba(0,0,0,0.18)" />
            {/* Legs & Shoes */}
            <line x1="-10" y1="210" x2="-22" y2="375" stroke="#111111" strokeWidth="7" strokeLinecap="round" />
            <line x1="10" y1="210" x2="18" y2="375" stroke="#111111" strokeWidth="7" strokeLinecap="round" />
            <ellipse cx="-28" cy="378" rx="14" ry="7" fill="#111111" />
            <ellipse cx="24" cy="378" rx="14" ry="7" fill="#111111" />
            {/* Spine */}
            <line x1="0" y1="70" x2="0" y2="210" stroke="#111111" strokeWidth="7" strokeLinecap="round" />
            {/* Arms - one loose, one slightly raised */}
            <line x1="0" y1="95" x2="-35" y2="180" stroke="#111111" strokeWidth="6" strokeLinecap="round" />
            <line x1="0" y1="95" x2="35" y2="175" stroke="#111111" strokeWidth="6" strokeLinecap="round" />
            <circle cx="-36" cy="183" r="7" fill="#111111" />
            <circle cx="36" cy="178" r="7" fill="#111111" />
            {/* Head looking up curiously */}
            <StickmanFace cx={0} cy={35} r={38} expression="curious" time={t} />
          </g>
        </svg>
      );
    },
  },

  // Scene 2: the lights go out
  {
    id: 'stickman-beat-02',
    beatIndex: 2,
    filename: '2. the lights go out.png',
    title: 'The lights go out',
    scriptText: 'the lights go out.',
    duration: 1.4,
    bgGradStart: '#0f172a',
    bgGradEnd: '#020617',
    accentColor: '#64748b',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        {/* Dark Bedroom */}
        <rect x="0" y="0" width="1280" height="720" fill="#090d16" />
        {/* Faint moonlight from window */}
        <polygon points="1200,80 850,720 550,720 1000,80" fill="rgba(148, 163, 184, 0.08)" />

        {/* Bedroom furniture silhouettes */}
        <rect x="250" y="380" width="500" height="240" fill="#161f30" stroke="#1e293b" strokeWidth="5" rx="4" />
        <rect x="230" y="300" width="540" height="100" fill="#111827" rx="6" />
        <rect x="280" y="370" width="140" height="60" fill="#cbd5e1" opacity="0.3" rx="8" />
        <rect x="450" y="370" width="140" height="60" fill="#cbd5e1" opacity="0.3" rx="8" />
        <rect x="800" y="440" width="110" height="160" fill="#161f30" stroke="#1e293b" strokeWidth="4" />
        {/* Dead lamp on nightstand */}
        <path d="M 855 440 L 855 390 M 830 390 L 880 390 L 870 340 L 840 340 Z" stroke="#334155" strokeWidth="4" fill="#1e293b" />

        {/* Stickman standing in center of dark room, shrugging */}
        <g transform="translate(640, 240)">
          {/* Subtle foot shadow */}
          <ellipse cx="0" cy="380" rx="55" ry="12" fill="rgba(0,0,0,0.5)" />
          {/* Legs */}
          <line x1="-12" y1="210" x2="-25" y2="375" stroke="#000000" strokeWidth="7" strokeLinecap="round" />
          <line x1="12" y1="210" x2="25" y2="375" stroke="#000000" strokeWidth="7" strokeLinecap="round" />
          <ellipse cx="-28" cy="378" rx="14" ry="7" fill="#000000" />
          <ellipse cx="28" cy="378" rx="14" ry="7" fill="#000000" />
          {/* Spine */}
          <line x1="0" y1="70" x2="0" y2="210" stroke="#000000" strokeWidth="7" strokeLinecap="round" />
          {/* Shrugging Arms bent upward with open hands */}
          <path d="M 0 95 L -45 130 L -80 90" stroke="#000000" strokeWidth="6" fill="none" strokeLinecap="round" />
          <path d="M 0 95 L 45 130 L 80 90" stroke="#000000" strokeWidth="6" fill="none" strokeLinecap="round" />
          <circle cx="-82" cy="88" r="8" fill="#000000" />
          <circle cx="82" cy="88" r="8" fill="#000000" />
          {/* Head with puzzled/shrugging expression */}
          <StickmanFace cx={0} cy={35} r={38} expression="shrug" time={t} />
        </g>
      </svg>
    ),
  },

  // Scene 3: Nobody panics
  {
    id: 'stickman-beat-03',
    beatIndex: 3,
    filename: '3. Nobody panics.png',
    title: 'Nobody panics',
    scriptText: 'Nobody panics.',
    duration: 1.6,
    bgGradStart: '#0f172a',
    bgGradEnd: '#1e1b4b',
    accentColor: '#818cf8',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        {/* Bedroom at night */}
        <rect x="0" y="0" width="1280" height="720" fill="#0f172a" />
        {/* Bed headboard */}
        <rect x="280" y="260" width="720" height="200" fill="#334155" stroke="#1e293b" strokeWidth="6" rx="8" />

        {/* 2 Stickmen standing in background smiling serenely */}
        <g transform="translate(820, 220)">
          <line x1="0" y1="70" x2="0" y2="180" stroke="#111" strokeWidth="6" />
          <StickmanFace cx={0} cy={35} r={32} expression="peaceful" time={t + 0.5} />
        </g>
        <g transform="translate(1000, 240)">
          <line x1="0" y1="70" x2="0" y2="180" stroke="#111" strokeWidth="6" />
          <StickmanFace cx={0} cy={35} r={30} expression="peaceful" time={t + 1.2} />
        </g>

        {/* Foreground Bed & Pillow */}
        <rect x="240" y="440" width="800" height="280" fill="#475569" stroke="#1e293b" strokeWidth="6" rx="10" />
        <ellipse cx="440" cy="460" rx="90" ry="40" fill="#f8fafc" stroke="#94a3b8" strokeWidth="4" />
        {/* Blanket tucking stickman */}
        <path d="M 240 500 Q 640 460 1040 500 L 1040 720 L 240 720 Z" fill="#64748b" stroke="#334155" strokeWidth="6" />

        {/* Main Stickman tucked into bed, smiling peacefully */}
        <g transform="translate(440, 390)">
          <StickmanFace cx={0} cy={35} r={40} expression="peaceful" time={t} />
        </g>
      </svg>
    ),
  },

  // Scene 4: Power cuts happen all the time
  {
    id: 'stickman-beat-04',
    beatIndex: 4,
    filename: '4. Power cuts happen all the time.png',
    title: 'Power cuts happen all the time',
    scriptText: 'Power cuts happen all the time.',
    duration: 1.4,
    bgGradStart: '#090d16',
    bgGradEnd: '#000000',
    accentColor: '#facc15',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          {/* Bright Flashlight Beam cone */}
          <radialGradient id="flashlight-beam" cx="0%" cy="50%" r="100%">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.9" />
            <stop offset="40%" stopColor="#fef08a" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#fef08a" stopOpacity="0.0" />
          </radialGradient>
        </defs>

        {/* Pitch dark room */}
        <rect x="0" y="0" width="1280" height="720" fill="#090d16" />

        {/* Wall & doorframe on right */}
        <rect x="1000" y="80" width="280" height="640" fill="#1e293b" stroke="#0f172a" strokeWidth="6" />
        {/* Light switch plate on wall */}
        <rect x="1040" y="270" width="55" height="90" fill="#f8fafc" stroke="#475569" strokeWidth="3" rx="4" />
        {/* Switch toggle flipped down */}
        <rect x="1062" y="305" width="12" height="24" fill="#0f172a" rx="2" />

        {/* Flashlight Beam shining from Stickman's hand toward switch */}
        <polygon points="560,385 1060,240 1060,420" fill="url(#flashlight-beam)" />

        {/* Stickman Character holding flashlight and reaching switch */}
        <g transform="translate(480, 230)">
          {/* Legs */}
          <line x1="-10" y1="210" x2="-22" y2="385" stroke="#000" strokeWidth="7" strokeLinecap="round" />
          <line x1="10" y1="210" x2="20" y2="385" stroke="#000" strokeWidth="7" strokeLinecap="round" />
          <ellipse cx="-26" cy="388" rx="14" ry="7" fill="#000" />
          <ellipse cx="26" cy="388" rx="14" ry="7" fill="#000" />
          {/* Spine */}
          <line x1="0" y1="70" x2="0" y2="210" stroke="#000" strokeWidth="7" />
          {/* Left arm holding flashlight forward */}
          <line x1="0" y1="95" x2="80" y2="155" stroke="#000" strokeWidth="6" strokeLinecap="round" />
          {/* Flashlight body */}
          <rect x="75" y="148" width="40" height="15" fill="#64748b" stroke="#334155" strokeWidth="2" rx="2" transform="rotate(-5 75 148)" />
          {/* Right arm reaching toward switch */}
          <path d="M 0 95 L 120 70 L 260 85" stroke="#000" strokeWidth="6" fill="none" strokeLinecap="round" />
          <circle cx="262" cy="85" r="7" fill="#000" />
          {/* Head composed */}
          <StickmanFace cx={0} cy={35} r={38} expression="neutral" time={t} />
        </g>
      </svg>
    ),
  },

  // Scene 5: You wait a few seconds
  {
    id: 'stickman-beat-05',
    beatIndex: 5,
    filename: '5. You wait a few seconds.png',
    title: 'You wait a few seconds',
    scriptText: 'You wait a few seconds.',
    duration: 1.4,
    bgGradStart: '#f8fafc',
    bgGradEnd: '#e2e8f0',
    accentColor: '#0284c7',
    renderSvg: (t) => {
      const secondAngle = (t * 60) % 360;
      return (
        <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
          {/* Bright hallway */}
          <rect x="0" y="0" width="1280" height="720" fill="#f1f5f9" />
          {/* Floor */}
          <rect x="0" y="580" width="1280" height="140" fill="#cbd5e1" />
          <line x1="0" y1="580" x2="1280" y2="580" stroke="#94a3b8" strokeWidth="4" />

          {/* Top text banner from video: "Waiting patiently for the guest to arrive..." */}
          <text x="640" y="80" textAnchor="middle" fill="#1e293b" fontSize="28" fontWeight="600" fontFamily="sans-serif">
            Waiting patiently for the guest to arrive...
          </text>

          {/* Wall Clock ticking */}
          <g transform="translate(860, 240)">
            <circle cx="0" cy="0" r="75" fill="#ffffff" stroke="#334155" strokeWidth="6" />
            {/* Clock numbers */}
            {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n, i) => {
              const rad = ((i * 30 - 90) * Math.PI) / 180;
              return (
                <text key={n} x={Math.cos(rad) * 55} y={Math.sin(rad) * 55 + 5} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#334155" fontFamily="sans-serif">
                  {n}
                </text>
              );
            })}
            <line x1="0" y1="0" x2="0" y2="-40" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
            <line x1="0" y1="0" x2="35" y2="0" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
            {/* Red animated ticking second hand */}
            <line x1="0" y1="0" x2={Math.cos(((secondAngle - 90) * Math.PI) / 180) * 50} y2={Math.sin(((secondAngle - 90) * Math.PI) / 180) * 50} stroke="#ef4444" strokeWidth="2.5" />
            <circle cx="0" cy="0" r="5" fill="#1e293b" />
          </g>

          {/* Wall switch on left */}
          <rect x="60" y="280" width="45" height="75" fill="#ffffff" stroke="#94a3b8" strokeWidth="3" rx="4" />
          <rect x="78" y="310" width="10" height="20" fill="#334155" rx="2" />

          {/* Stickman leaning with hands clasped, waiting */}
          <g transform="translate(480, 240)">
            <line x1="-10" y1="210" x2="-18" y2="380" stroke="#000" strokeWidth="7" strokeLinecap="round" />
            <line x1="10" y1="210" x2="16" y2="380" stroke="#000" strokeWidth="7" strokeLinecap="round" />
            <ellipse cx="-24" cy="383" rx="14" ry="7" fill="#000" />
            <ellipse cx="22" cy="383" rx="14" ry="7" fill="#000" />
            <line x1="0" y1="70" x2="0" y2="210" stroke="#000" strokeWidth="7" />
            {/* Hands clasped in front of chest */}
            <path d="M 0 95 L -35 140 L 0 160" stroke="#000" strokeWidth="6" fill="none" strokeLinecap="round" />
            <path d="M 0 95 L 35 140 L 0 160" stroke="#000" strokeWidth="6" fill="none" strokeLinecap="round" />
            <circle cx="0" cy="160" r="14" fill="#000" />
            <StickmanFace cx={0} cy={35} r={38} expression="patient" time={t} />
          </g>
        </svg>
      );
    },
  },

  // Scene 6: Nothing
  {
    id: 'stickman-beat-06',
    beatIndex: 6,
    filename: '6. Nothing.png',
    title: 'Nothing',
    scriptText: 'Nothing.',
    duration: 0.8,
    bgGradStart: '#000000',
    bgGradEnd: '#090d16',
    accentColor: '#ef4444',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="1280" height="720" fill="#05070c" />
        {/* Big dramatic text "NOTHING." */}
        <text x="640" y="380" textAnchor="middle" fill="#ffffff" fontSize="72" fontWeight="900" letterSpacing="4" fontFamily="sans-serif">
          NOTHING.
        </text>
        <circle cx="640" cy="450" r="6" fill="#ef4444" />
      </svg>
    ),
  },

  // Scene 7: You check your phone
  {
    id: 'stickman-beat-07',
    beatIndex: 7,
    filename: '7. You check your phone.png',
    title: 'You check your phone',
    scriptText: 'You check your phone,',
    duration: 1.2,
    bgGradStart: '#0b0f19',
    bgGradEnd: '#020617',
    accentColor: '#38bdf8',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="phone-screen-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.75" />
            <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect x="0" y="0" width="1280" height="720" fill="#0b0f19" />
        {/* Glow from phone casting onto face */}
        <circle cx="640" cy="380" r="280" fill="url(#phone-screen-glow)" />

        {/* Stickman holding smartphone in bed */}
        <g transform="translate(640, 240)">
          {/* Head looking down at phone */}
          <StickmanFace cx={0} cy={35} r={44} expression="phone_look" time={t} />
          {/* Hands holding phone */}
          <path d="M -30 110 L -40 180 L -10 200" stroke="#000" strokeWidth="6" fill="none" strokeLinecap="round" />
          <path d="M 30 110 L 40 180 L 10 200" stroke="#000" strokeWidth="6" fill="none" strokeLinecap="round" />
          {/* Smartphone body */}
          <rect x="-35" y="160" width="70" height="110" fill="#334155" stroke="#1e293b" strokeWidth="4" rx="8" />
          {/* Glowing screen */}
          <rect x="-28" y="170" width="56" height="90" fill="#e0f2fe" rx="4" />
        </g>
      </svg>
    ),
  },

  // Scene 8: it still has battery (96% Battery Indicator)
  {
    id: 'stickman-beat-08',
    beatIndex: 8,
    filename: '8. it still has battery.png',
    title: 'It still has battery',
    scriptText: 'it still has battery.',
    duration: 1.4,
    bgGradStart: '#0f172a',
    bgGradEnd: '#020617',
    accentColor: '#22c55e',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="1280" height="720" fill="#0f172a" />

        {/* Bed & Candle on nightstand */}
        <rect x="180" y="440" width="920" height="280" fill="#334155" rx="8" />
        <ellipse cx="280" cy="460" rx="40" ry="20" fill="#1e293b" />
        {/* Flickering candle */}
        <rect x="274" y="420" width="12" height="30" fill="#f8fafc" rx="2" />
        <path d="M 280 420 Q 285 405 280 395 Q 275 405 280 420" fill="#f59e0b" />
        <circle cx="280" cy="405" r="14" fill="rgba(245, 158, 11, 0.25)" />

        {/* Caption text above stickman */}
        <text x="320" y="240" fill="#ffffff" fontSize="24" fontWeight="600" fontFamily="sans-serif">
          Phew, still plenty
        </text>
        <text x="320" y="275" fill="#ffffff" fontSize="24" fontWeight="600" fontFamily="sans-serif">
          of battery.
        </text>

        {/* Stickman smiling in bed holding phone */}
        <g transform="translate(620, 320)">
          <StickmanFace cx={0} cy={35} r={42} expression="happy" time={t} />
          {/* Phone held in hands */}
          <rect x="-25" y="130" width="50" height="85" fill="#1e293b" stroke="#475569" strokeWidth="3" rx="6" />
          <rect x="-20" y="138" width="40" height="68" fill="#e2e8f0" rx="3" />
        </g>

        {/* Huge Floating Battery Widget: 96% Green */}
        <g transform="translate(860, 200)">
          {/* Battery outer shell */}
          <rect x="0" y="0" width="170" height="80" rx="16" fill="rgba(15, 23, 42, 0.85)" stroke="#475569" strokeWidth="5" />
          {/* Battery positive terminal cap */}
          <path d="M 170 25 L 180 25 L 180 55 L 170 55 Z" fill="#475569" />
          {/* Inner green charge bar (96%) */}
          <rect x="8" y="8" width="146" height="64" rx="10" fill="#22c55e" />
          {/* 96% Text overlay */}
          <text x="85" y="130" textAnchor="middle" fill="#ffffff" fontSize="42" fontWeight="900" fontFamily="sans-serif">
            96%
          </text>
        </g>
      </svg>
    ),
  },

  // Scene 9: The internet still works (STICK-NEWS)
  {
    id: 'stickman-beat-09',
    beatIndex: 9,
    filename: '9. The internet still works.png',
    title: 'The internet still works',
    scriptText: 'The internet still works.',
    duration: 1.4,
    bgGradStart: '#e2e8f0',
    bgGradEnd: '#cbd5e1',
    accentColor: '#3b82f6',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="1280" height="720" fill="#e2e8f0" />

        {/* Stickman holding up phone to viewer */}
        <g transform="translate(440, 200)">
          <StickmanFace cx={0} cy={35} r={46} expression="skeptical" time={t} />
          <line x1="0" y1="80" x2="0" y2="280" stroke="#000" strokeWidth="8" />
          <path d="M 0 110 L 120 180 L 180 220" stroke="#000" strokeWidth="7" fill="none" strokeLinecap="round" />
        </g>

        {/* Smartphone showing "STICK-NEWS" website */}
        <g transform="translate(680, 160)">
          {/* Phone body */}
          <rect x="0" y="0" width="280" height="460" rx="28" fill="#1e293b" stroke="#0f172a" strokeWidth="8" />
          {/* Screen */}
          <rect x="14" y="24" width="252" height="412" rx="16" fill="#ffffff" />
          {/* Header Bar */}
          <rect x="14" y="24" width="252" height="60" fill="#0284c7" rx="16" />
          <text x="140" y="62" textAnchor="middle" fill="#ffffff" fontSize="22" fontWeight="900" letterSpacing="1" fontFamily="sans-serif">
            STICK-NEWS
          </text>
          {/* Globe logo */}
          <circle cx="50" cy="54" r="14" fill="#38bdf8" stroke="#ffffff" strokeWidth="2" />
          <line x1="36" y1="54" x2="64" y2="54" stroke="#ffffff" strokeWidth="2" />
          <ellipse cx="50" cy="54" rx="8" ry="14" fill="none" stroke="#ffffff" strokeWidth="2" />

          {/* News headlines placeholder */}
          <rect x="34" y="110" width="212" height="120" fill="#e0f2fe" rx="6" />
          <rect x="34" y="245" width="160" height="16" fill="#334155" rx="4" />
          <rect x="34" y="275" width="212" height="10" fill="#94a3b8" rx="2" />
          <rect x="34" y="295" width="190" height="10" fill="#94a3b8" rx="2" />
          <rect x="34" y="315" width="212" height="10" fill="#94a3b8" rx="2" />

          {/* Status badge: "Internet: Stable" */}
          <rect x="34" y="370" width="212" height="40" fill="#dcfce7" stroke="#22c55e" strokeWidth="2" rx="8" />
          <circle cx="56" cy="390" r="6" fill="#22c55e" />
          <text x="74" y="396" fill="#15803d" fontSize="14" fontWeight="bold" fontFamily="sans-serif">
            Network: Stable
          </text>
        </g>
      </svg>
    ),
  },

  // Scene 10: So you assume the power will be back soon
  {
    id: 'stickman-beat-10',
    beatIndex: 10,
    filename: '10. So you assume the power will be back soon.png',
    title: 'Assume power back soon',
    scriptText: 'So you assume the power will be back soon.',
    duration: 1.6,
    bgGradStart: '#0f172a',
    bgGradEnd: '#1e293b',
    accentColor: '#38bdf8',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="1280" height="720" fill="#0f172a" />
        {/* Bed headboard */}
        <rect x="220" y="260" width="840" height="240" fill="#334155" stroke="#1e293b" strokeWidth="6" rx="8" />
        {/* Pillow */}
        <ellipse cx="440" cy="460" rx="90" ry="40" fill="#f8fafc" stroke="#94a3b8" strokeWidth="4" />
        {/* Blanket */}
        <path d="M 220 500 Q 640 460 1060 500 L 1060 720 L 220 720 Z" fill="#64748b" stroke="#334155" strokeWidth="6" />

        {/* Stickman tucked in bed with smug smile, tucking phone into front pyjama pocket */}
        <g transform="translate(440, 380)">
          <StickmanFace cx={0} cy={35} r={42} expression="smug" time={t} />
          {/* Arm slipping phone into pocket */}
          <path d="M 20 80 L 70 120 L 40 160" stroke="#000" strokeWidth="6" fill="none" strokeLinecap="round" />
          {/* Phone partially visible in pocket */}
          <rect x="35" y="145" width="25" height="35" fill="#38bdf8" rx="3" />
        </g>
      </svg>
    ),
  },

  // Scene 11: Then the traffic lights stop working
  {
    id: 'stickman-beat-11',
    beatIndex: 11,
    filename: '11. Then the traffic lights stop working.png',
    title: 'Traffic lights stop working',
    scriptText: 'Then the traffic lights stop working.',
    duration: 1.6,
    bgGradStart: '#1e293b',
    bgGradEnd: '#0f172a',
    accentColor: '#f59e0b',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        {/* Dusk City Skyline */}
        <rect x="0" y="0" width="1280" height="720" fill="#1e293b" />
        <rect x="0" y="480" width="1280" height="240" fill="#0f172a" />

        {/* City buildings silhouette */}
        <rect x="100" y="240" width="120" height="240" fill="#334155" />
        <rect x="250" y="180" width="140" height="300" fill="#475569" />
        <rect x="750" y="220" width="160" height="260" fill="#334155" />
        <rect x="940" y="160" width="180" height="320" fill="#475569" />

        {/* Road & Crosswalk */}
        <polygon points="120,480 1160,480 1280,720 0,720" fill="#1e293b" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect key={i} x={180 + i * 140} y="540" width="80" height="30" fill="#f8fafc" opacity="0.6" transform="skewX(-20)" />
        ))}

        {/* Dead Traffic Lights overhead gantry */}
        <path d="M 520 480 L 520 180 L 760 180" stroke="#0f172a" strokeWidth="12" fill="none" strokeLinecap="round" />
        {/* Horizontal traffic light housing */}
        <rect x="680" y="150" width="100" height="50" fill="#020617" stroke="#334155" strokeWidth="4" rx="6" />
        {/* 3 dark UNLIT bulbs */}
        <circle cx="700" cy="175" r="10" fill="#262626" stroke="#404040" strokeWidth="2" />
        <circle cx="730" cy="175" r="10" fill="#262626" stroke="#404040" strokeWidth="2" />
        <circle cx="760" cy="175" r="10" fill="#262626" stroke="#404040" strokeWidth="2" />

        {/* Stickman standing in foreground looking shocked, hand over mouth */}
        <g transform="translate(360, 280)">
          <line x1="-12" y1="210" x2="-22" y2="385" stroke="#000" strokeWidth="8" strokeLinecap="round" />
          <line x1="12" y1="210" x2="22" y2="385" stroke="#000" strokeWidth="8" strokeLinecap="round" />
          <ellipse cx="-26" cy="388" rx="16" ry="8" fill="#000" />
          <ellipse cx="26" cy="388" rx="16" ry="8" fill="#000" />
          <line x1="0" y1="70" x2="0" y2="210" stroke="#000" strokeWidth="8" />
          {/* Hand raised to cover mouth in shock */}
          <path d="M 0 95 L 35 125 L 12 70" stroke="#000" strokeWidth="7" fill="none" strokeLinecap="round" />
          <circle cx="10" cy="65" r="10" fill="#000" />
          {/* Other arm loose */}
          <line x1="0" y1="95" x2="-35" y2="180" stroke="#000" strokeWidth="7" strokeLinecap="round" />
          <StickmanFace cx={0} cy={35} r={46} expression="shocked" time={t} />
        </g>
      </svg>
    ),
  },

  // Scene 12: Cars begin piling up at intersections (Sunset Traffic Jam)
  {
    id: 'stickman-beat-12',
    beatIndex: 12,
    filename: '12. Cars begin piling up at intersections.png',
    title: 'Cars piling up at intersections',
    scriptText: 'Cars begin piling up at intersections.',
    duration: 1.6,
    bgGradStart: '#ea580c',
    bgGradEnd: '#7c2d12',
    accentColor: '#f97316',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sunset-sky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="50%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#fed7aa" />
          </linearGradient>
        </defs>

        {/* Sunset Sky between city buildings */}
        <rect x="0" y="0" width="1280" height="420" fill="url(#sunset-sky)" />
        {/* Buildings on sides */}
        <rect x="0" y="100" width="280" height="500" fill="#7c2d12" stroke="#431407" strokeWidth="6" />
        <rect x="1000" y="80" width="280" height="520" fill="#7c2d12" stroke="#431407" strokeWidth="6" />

        {/* Street & Sidewalk */}
        <rect x="0" y="420" width="1280" height="300" fill="#334155" />
        <rect x="780" y="520" width="500" height="200" fill="#94a3b8" />
        <line x1="780" y1="520" x2="780" y2="720" stroke="#475569" strokeWidth="8" />

        {/* Traffic Jam: 3 Cartoon Cars bumper to bumper */}
        {/* 1. Yellow Taxi */}
        <g transform="translate(100, 440)">
          <rect x="0" y="30" width="160" height="70" fill="#facc15" stroke="#713f12" strokeWidth="4" rx="8" />
          <path d="M 30 30 L 55 0 L 125 0 L 145 30 Z" fill="#fde047" stroke="#713f12" strokeWidth="4" />
          <circle cx="40" cy="100" r="22" fill="#1e293b" />
          <circle cx="120" cy="100" r="22" fill="#1e293b" />
          <rect x="75" y="-14" width="30" height="14" fill="#000000" rx="3" />
        </g>

        {/* 2. Blue Sedan bumping taxi */}
        <g transform="translate(280, 440)">
          <rect x="0" y="30" width="170" height="70" fill="#3b82f6" stroke="#1e3a8a" strokeWidth="4" rx="8" />
          <path d="M 35 30 L 60 0 L 135 0 L 155 30 Z" fill="#60a5fa" stroke="#1e3a8a" strokeWidth="4" />
          <circle cx="40" cy="100" r="22" fill="#1e293b" />
          <circle cx="130" cy="100" r="22" fill="#1e293b" />
        </g>

        {/* 3. Red Compact Car */}
        <g transform="translate(470, 440)">
          <rect x="0" y="30" width="150" height="70" fill="#ef4444" stroke="#7f1d1d" strokeWidth="4" rx="8" />
          <path d="M 30 30 L 50 0 L 120 0 L 135 30 Z" fill="#f87171" stroke="#7f1d1d" strokeWidth="4" />
          <circle cx="35" cy="100" r="22" fill="#1e293b" />
          <circle cx="115" cy="100" r="22" fill="#1e293b" />
        </g>

        {/* Stickman standing on sidewalk watching the chaos */}
        <g transform="translate(860, 320)">
          <line x1="-12" y1="210" x2="-20" y2="380" stroke="#000" strokeWidth="8" strokeLinecap="round" />
          <line x1="12" y1="210" x2="20" y2="380" stroke="#000" strokeWidth="8" strokeLinecap="round" />
          <ellipse cx="-24" cy="383" rx="16" ry="8" fill="#000" />
          <ellipse cx="24" cy="383" rx="16" ry="8" fill="#000" />
          <line x1="0" y1="70" x2="0" y2="210" stroke="#000" strokeWidth="8" />
          <line x1="0" y1="95" x2="-35" y2="180" stroke="#000" strokeWidth="7" strokeLinecap="round" />
          <line x1="0" y1="95" x2="35" y2="180" stroke="#000" strokeWidth="7" strokeLinecap="round" />
          <StickmanFace cx={0} cy={35} r={44} expression="worried" time={t} />
        </g>
      </svg>
    ),
  },

  // Scene 13: Elevators stop between floors (OUT OF ORDER)
  {
    id: 'stickman-beat-13',
    beatIndex: 13,
    filename: '13. Elevators stop between floors.png',
    title: 'Elevators stop between floors',
    scriptText: 'Elevators stop between floors.',
    duration: 1.4,
    bgGradStart: '#e2e8f0',
    bgGradEnd: '#94a3b8',
    accentColor: '#ef4444',
    renderSvg: (t) => {
      // Blinking red 405 LED
      const isLedBlink = (t * 2) % 1 > 0.3;
      return (
        <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
          {/* Hallway Wall & Ceiling */}
          <rect x="0" y="0" width="1280" height="580" fill="#cbd5e1" />
          <rect x="0" y="580" width="1280" height="140" fill="#64748b" />
          <line x1="0" y1="580" x2="1280" y2="580" stroke="#475569" strokeWidth="6" />

          {/* Elevator Doors Frame */}
          <rect x="180" y="80" width="380" height="500" fill="#94a3b8" stroke="#475569" strokeWidth="8" />
          {/* Split doors */}
          <line x1="370" y1="80" x2="370" y2="580" stroke="#334155" strokeWidth="6" />

          {/* Red Digital LED display above door: 405 */}
          <rect x="290" y="30" width="160" height="42" fill="#020617" stroke="#334155" strokeWidth="3" rx="4" />
          {isLedBlink && (
            <text x="370" y="60" textAnchor="middle" fill="#ef4444" fontSize="28" fontWeight="bold" fontFamily="monospace" letterSpacing="2">
              405
            </text>
          )}

          {/* Paper sign on door: "OUT OF ORDER" */}
          <rect x="290" y="240" width="160" height="90" fill="#ffffff" stroke="#0f172a" strokeWidth="3" rx="2" transform="rotate(-3 290 240)" />
          <text x="365" y="280" textAnchor="middle" fill="#dc2626" fontSize="18" fontWeight="900" fontFamily="sans-serif" transform="rotate(-3 290 240)">
            OUT OF ORDER
          </text>

          {/* Call buttons on wall */}
          <rect x="580" y="320" width="30" height="60" fill="#475569" rx="4" />
          <circle cx="595" cy="338" r="7" fill="#ef4444" />
          <circle cx="595" cy="362" r="7" fill="#334155" />

          {/* Stickman standing next to elevator, hands clasped sad */}
          <g transform="translate(800, 240)">
            <line x1="-12" y1="210" x2="-20" y2="380" stroke="#000" strokeWidth="8" strokeLinecap="round" />
            <line x1="12" y1="210" x2="20" y2="380" stroke="#000" strokeWidth="8" strokeLinecap="round" />
            <ellipse cx="-24" cy="383" rx="16" ry="8" fill="#000" />
            <ellipse cx="24" cy="383" rx="16" ry="8" fill="#000" />
            <line x1="0" y1="70" x2="0" y2="210" stroke="#000" strokeWidth="8" />
            {/* Hands clasped sad in front of chest */}
            <path d="M 0 95 L -35 150 L 0 170" stroke="#000" strokeWidth="7" fill="none" strokeLinecap="round" />
            <path d="M 0 95 L 35 150 L 0 170" stroke="#000" strokeWidth="7" fill="none" strokeLinecap="round" />
            <circle cx="0" cy="170" r="14" fill="#000" />
            <StickmanFace cx={0} cy={35} r={46} expression="sad" time={t} />
          </g>
        </svg>
      );
    },
  },

  // Scene 14: Train systems start shutting down (Subway Platform)
  {
    id: 'stickman-beat-14',
    beatIndex: 14,
    filename: '14. Train systems start shutting down.png',
    title: 'Train systems shutting down',
    scriptText: 'Train systems start shutting down.',
    duration: 1.6,
    bgGradStart: '#090d16',
    bgGradEnd: '#020617',
    accentColor: '#e11d48',
    renderSvg: (t) => (
      <svg viewBox="0 0 1280 720" className="w-full h-full select-none" xmlns="http://www.w3.org/2000/svg">
        {/* Dark Train Station Platform */}
        <rect x="0" y="0" width="1280" height="720" fill="#0b0f19" />

        {/* Platform Concrete Floor */}
        <rect x="0" y="440" width="600" height="280" fill="#334155" />
        {/* Yellow tactile safety line on edge of platform */}
        <rect x="570" y="440" width="30" height="280" fill="#facc15" />

        {/* Train Tracks on right */}
        <rect x="600" y="440" width="680" height="280" fill="#020617" />
        <line x1="680" y1="440" x2="680" y2="720" stroke="#94a3b8" strokeWidth="8" />
        <line x1="1050" y1="440" x2="1050" y2="720" stroke="#94a3b8" strokeWidth="8" />

        {/* Stopped Passenger Train */}
        <g transform="translate(620, 180)">
          <rect x="0" y="0" width="660" height="320" rx="12" fill="#cbd5e1" stroke="#475569" strokeWidth="8" />
          {/* Red decorative stripe */}
          <rect x="0" y="240" width="660" height="35" fill="#e11d48" />
          {/* Dark / dead train windows */}
          {[20, 150, 280, 410, 540].map((wx, idx) => (
            <rect key={idx} x={wx} y="60" width="90" height="110" rx="8" fill="#1e293b" stroke="#475569" strokeWidth="4" />
          ))}
        </g>

        {/* Overhead black dead train announcement display */}
        <g transform="translate(180, 60)">
          <line x1="80" y1="0" x2="80" y2="60" stroke="#64748b" strokeWidth="8" />
          <line x1="280" y1="0" x2="280" y2="60" stroke="#64748b" strokeWidth="8" />
          <rect x="20" y="60" width="320" height="100" fill="#020617" stroke="#334155" strokeWidth="6" rx="6" />
        </g>

        {/* Stickman standing lonely on platform looking at the dead train */}
        <g transform="translate(420, 280)">
          <line x1="-12" y1="210" x2="-20" y2="385" stroke="#000" strokeWidth="8" strokeLinecap="round" />
          <line x1="12" y1="210" x2="20" y2="385" stroke="#000" strokeWidth="8" strokeLinecap="round" />
          <ellipse cx="-24" cy="388" rx="16" ry="8" fill="#000" />
          <ellipse cx="24" cy="388" rx="16" ry="8" fill="#000" />
          <line x1="0" y1="70" x2="0" y2="210" stroke="#000" strokeWidth="8" />
          <line x1="0" y1="95" x2="-35" y2="180" stroke="#000" strokeWidth="7" strokeLinecap="round" />
          <line x1="0" y1="95" x2="35" y2="180" stroke="#000" strokeWidth="7" strokeLinecap="round" />
          <StickmanFace cx={0} cy={35} r={46} expression="worried" time={t} />
        </g>
      </svg>
    ),
  },
];

// Helper to look up scene by beat index or filename
export function getStickmanSceneByBeat(beatIndex: number): StickmanSceneDef | undefined {
  return STICKMAN_STORY_SCENES.find((s) => s.beatIndex === beatIndex);
}

export function getStickmanSceneByFilename(filename: string): StickmanSceneDef | undefined {
  if (!filename) return undefined;
  const lower = filename.toLowerCase();
  return STICKMAN_STORY_SCENES.find(
    (s) =>
      s.filename.toLowerCase() === lower ||
      s.filename.toLowerCase().includes(lower) ||
      lower.includes(s.filename.toLowerCase()) ||
      lower.includes(s.scriptText.toLowerCase())
  );
}
