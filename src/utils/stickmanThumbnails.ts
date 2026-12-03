// Provides SVG data URIs for all 14 Stickman Story beats

export function getStickmanSceneSvgUri(beatIndex: number): string {
  // Returns clean SVG data URL for instant thumbnail and media item rendering
  const svgMap: Record<number, string> = {
    1: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="175" fill="#dbeafe"/>
      <rect y="175" width="400" height="50" fill="#cbd5e1"/>
      <rect x="250" y="20" width="130" height="110" fill="#e0f2fe" stroke="#475569" stroke-width="3" rx="2"/>
      <rect x="180" y="40" width="40" height="50" fill="#ffffff" stroke="#334155" stroke-width="2" rx="2"/>
      <text x="200" y="55" text-anchor="middle" font-size="8" font-weight="bold" fill="#3b82f6" font-family="sans-serif">Tuesday</text>
      <circle cx="60" cy="55" r="30" fill="#ffffff" stroke="#1e293b" stroke-width="3"/>
      <line x1="60" y1="55" x2="45" y2="70" stroke="#000" stroke-width="3" stroke-linecap="round"/>
      <line x1="60" y1="55" x2="78" y2="60" stroke="#000" stroke-width="2" stroke-linecap="round"/>
      <g transform="translate(130, 80)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="80" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="45" x2="-15" y2="70" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="45" x2="15" y2="70" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="80" x2="-10" y2="120" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="80" x2="10" y2="120" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    2: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#090d16"/>
      <polygon points="380,20 280,225 180,225 320,20" fill="rgba(148,163,184,0.12)"/>
      <rect x="80" y="120" width="160" height="80" fill="#161f30" stroke="#1e293b" stroke-width="2"/>
      <g transform="translate(200, 70)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
        <path d="M 0 45 L -20 60 L -35 45" stroke="#000" stroke-width="3" fill="none"/>
        <path d="M 0 45 L 20 60 L 35 45" stroke="#000" stroke-width="3" fill="none"/>
        <line x1="0" y1="85" x2="-10" y2="130" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="85" x2="10" y2="130" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    3: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#0f172a"/>
      <rect x="80" y="80" width="240" height="60" fill="#334155" rx="4"/>
      <circle cx="260" cy="80" r="12" fill="#fff" stroke="#000" stroke-width="2"/>
      <circle cx="300" cy="85" r="12" fill="#fff" stroke="#000" stroke-width="2"/>
      <rect x="60" y="140" width="280" height="85" fill="#475569" rx="6"/>
      <ellipse cx="140" cy="145" rx="35" ry="15" fill="#fff"/>
      <circle cx="140" cy="125" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
    </svg>`,

    4: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#090d16"/>
      <rect x="320" y="20" width="80" height="205" fill="#1e293b"/>
      <rect x="335" y="80" width="20" height="30" fill="#f8fafc" rx="2"/>
      <polygon points="180,120 345,70 345,130" fill="rgba(254, 240, 138, 0.4)"/>
      <g transform="translate(150, 70)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="45" x2="30" y2="55" stroke="#000" stroke-width="3"/>
        <rect x="28" y="52" width="15" height="6" fill="#64748b"/>
        <path d="M 0 45 L 40 35 L 85 40" stroke="#000" stroke-width="3" fill="none"/>
        <line x1="0" y1="85" x2="-8" y2="130" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="85" x2="8" y2="130" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    5: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#f1f5f9"/>
      <text x="200" y="30" text-anchor="middle" font-size="11" font-weight="bold" fill="#1e293b" font-family="sans-serif">Waiting patiently for the guest to arrive...</text>
      <circle cx="280" cy="80" r="26" fill="#ffffff" stroke="#334155" stroke-width="2"/>
      <g transform="translate(150, 70)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
        <circle cx="0" cy="55" r="7" fill="#000"/>
        <line x1="0" y1="85" x2="-8" y2="130" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="85" x2="8" y2="130" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    6: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#05070c"/>
      <text x="200" y="125" text-anchor="middle" font-size="32" font-weight="900" fill="#ffffff" font-family="sans-serif">NOTHING.</text>
    </svg>`,

    7: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#0b0f19"/>
      <circle cx="200" cy="120" r="80" fill="rgba(56, 189, 248, 0.25)"/>
      <g transform="translate(200, 70)">
        <circle cx="0" cy="18" r="18" fill="#fff" stroke="#000" stroke-width="3"/>
        <rect x="-12" y="55" width="24" height="40" fill="#334155" rx="3"/>
        <rect x="-9" y="58" width="18" height="32" fill="#e0f2fe" rx="2"/>
      </g>
    </svg>`,

    8: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#0f172a"/>
      <text x="90" y="70" font-size="10" font-weight="bold" fill="#fff" font-family="sans-serif">Phew, still plenty</text>
      <text x="90" y="85" font-size="10" font-weight="bold" fill="#fff" font-family="sans-serif">of battery.</text>
      <rect x="260" y="55" width="65" height="32" rx="6" fill="#1e293b" stroke="#475569" stroke-width="2"/>
      <rect x="264" y="59" width="57" height="24" rx="4" fill="#22c55e"/>
      <text x="292" y="110" text-anchor="middle" font-size="18" font-weight="900" fill="#fff" font-family="sans-serif">96%</text>
      <g transform="translate(180, 100)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    9: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#e2e8f0"/>
      <g transform="translate(140, 70)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
      </g>
      <g transform="translate(220, 45)">
        <rect width="100" height="150" rx="10" fill="#1e293b"/>
        <rect x="5" y="8" width="90" height="134" rx="6" fill="#fff"/>
        <rect x="5" y="8" width="90" height="24" fill="#0284c7" rx="6"/>
        <text x="50" y="24" text-anchor="middle" font-size="8" font-weight="900" fill="#fff" font-family="sans-serif">STICK-NEWS</text>
      </g>
    </svg>`,

    10: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#0f172a"/>
      <rect x="80" y="80" width="240" height="70" fill="#334155" rx="4"/>
      <rect x="60" y="145" width="280" height="80" fill="#64748b" rx="6"/>
      <circle cx="150" cy="120" r="18" fill="#fff" stroke="#000" stroke-width="3"/>
    </svg>`,

    11: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#1e293b"/>
      <rect y="150" width="400" height="75" fill="#0f172a"/>
      <path d="M 180 150 L 180 50 L 260 50" stroke="#0f172a" stroke-width="5" fill="none"/>
      <rect x="235" y="40" width="35" height="18" fill="#020617" stroke="#334155" rx="2"/>
      <circle cx="242" cy="49" r="3" fill="#333"/>
      <circle cx="252" cy="49" r="3" fill="#333"/>
      <circle cx="262" cy="49" r="3" fill="#333"/>
      <g transform="translate(110, 80)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <circle cx="3" cy="24" r="5" fill="#000"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    12: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <defs>
        <linearGradient id="sunset1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f97316"/>
          <stop offset="100%" stop-color="#fed7aa"/>
        </linearGradient>
      </defs>
      <rect width="400" height="135" fill="url(#sunset1)"/>
      <rect y="135" width="400" height="90" fill="#334155"/>
      <rect x="20" y="145" width="55" height="25" fill="#facc15" rx="3"/>
      <rect x="80" y="145" width="60" height="25" fill="#3b82f6" rx="3"/>
      <rect x="145" y="145" width="50" height="25" fill="#ef4444" rx="3"/>
      <g transform="translate(280, 100)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    13: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#cbd5e1"/>
      <rect x="60" y="30" width="130" height="170" fill="#94a3b8" stroke="#475569" stroke-width="3"/>
      <line x1="125" y1="30" x2="125" y2="200" stroke="#334155" stroke-width="2"/>
      <rect x="95" y="15" width="60" height="14" fill="#020617" rx="2"/>
      <text x="125" y="26" text-anchor="middle" font-size="10" font-weight="bold" fill="#ef4444" font-family="monospace">405</text>
      <rect x="95" y="85" width="60" height="35" fill="#ffffff" stroke="#000" rx="1"/>
      <text x="125" y="105" text-anchor="middle" font-size="6" font-weight="bold" fill="#dc2626" font-family="sans-serif">OUT OF ORDER</text>
      <g transform="translate(260, 80)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,

    14: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="400" height="225">
      <rect width="400" height="225" fill="#0b0f19"/>
      <rect y="140" width="180" height="85" fill="#334155"/>
      <rect x="170" y="140" width="10" height="85" fill="#facc15"/>
      <rect x="190" y="60" width="210" height="110" rx="4" fill="#cbd5e1" stroke="#475569" stroke-width="3"/>
      <rect x="190" y="130" width="210" height="12" fill="#e11d48"/>
      <g transform="translate(110, 90)">
        <circle cx="0" cy="18" r="16" fill="#fff" stroke="#000" stroke-width="3"/>
        <line x1="0" y1="34" x2="0" y2="85" stroke="#000" stroke-width="3"/>
      </g>
    </svg>`,
  };

  const rawSvg = svgMap[beatIndex] || svgMap[1];
  return `data:image/svg+xml;utf8,${encodeURIComponent(rawSvg)}`;
}
