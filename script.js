// ═══════════════════════════════════════════════════════════════
// ── V2 HAND-DRAWN PENCIL-ART NIGHT-TO-DAY ENTREPRENEURSHIP JOURNEY ──
// Reusable SVG builders:
//   - buildSharedDefs
//   - createStarField & createCelestials (Moon -> Sun)
//   - InnovationSketches (Switchable Lightbulb, CW/CCW Gears, Rocket, Graph, Sprout)
//   - PencilBridge (Fixed enhanced viaduct bridge)
//   - PencilTrain (4 coaches at night -> +3 coaches couple on scroll -> 7 coaches)
//   - AnimatedWater (Night -> Sunrise shimmer -> Daylight waves)
//   - EntrepreneurshipScene
// ═══════════════════════════════════════════════════════════════
(function initPencilHeroScene() {
  const mount = document.getElementById('entrepreneurshipSceneMount');
  if (!mount) return;

  // Exact NEXCELL vector mark & horizontal logo matching images/nexcell-horizontal-dark.svg
  const NEXCELL_MARK_GEOMETRY = `
    <path d="M 98,9 C 61,9 45,38 32.5,66.2 C 62,63.5 84.5,83 100,106 C 115.5,129 130,163.2 164,163.2 C 196,163.2 215,133 226.5,105.8 C 197,115.5 175.5,93 165.8,66 C 156,39 133,9 98,9 Z"/>
    <circle cx="42.07" cy="126.6" r="38.23"/>
    <circle cx="214.67" cy="41.58" r="38.24"/>
  `;

  function buildSharedDefs(prefix, isMobile) {
    return `
      <defs>
        <!-- Night Sky Gradient -->
        <linearGradient id="${prefix}SkyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#05112b" stop-opacity="${isMobile ? '0' : '1'}"/>
          <stop offset="22%" stop-color="#081a40" stop-opacity="${isMobile ? '0.8' : '1'}"/>
          <stop offset="56%" stop-color="#0b1f4b"/>
          <stop offset="82%" stop-color="#133372"/>
          <stop offset="100%" stop-color="#091b42"/>
        </linearGradient>

        <!-- Dawn Horizon Glow Gradient -->
        <linearGradient id="${prefix}DawnGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#122e66" stop-opacity="${isMobile ? '0' : '0.85'}"/>
          <stop offset="45%" stop-color="#1e4b8f" stop-opacity="0.72"/>
          <stop offset="72%" stop-color="#d98a5b" stop-opacity="0.48"/>
          <stop offset="100%" stop-color="#f3c98b" stop-opacity="0.58"/>
        </linearGradient>

        <!-- Daylight Blueprint Sky Gradient -->
        <linearGradient id="${prefix}DaySkyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#b9d6f4" stop-opacity="${isMobile ? '0' : '1'}"/>
          <stop offset="28%" stop-color="#cde2f7" stop-opacity="${isMobile ? '0.92' : '1'}"/>
          <stop offset="68%" stop-color="#e3effa"/>
          <stop offset="100%" stop-color="#f2efe2"/>
        </linearGradient>

        <!-- Night & Day Water Gradients (crossfaded via opacity for 100% browser support) -->
        <linearGradient id="${prefix}WaterNightGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#0b2354"/>
          <stop offset="44%" stop-color="#07183d"/>
          <stop offset="100%" stop-color="#040d23"/>
        </linearGradient>

        <linearGradient id="${prefix}WaterDayGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#4e8fd6"/>
          <stop offset="44%" stop-color="#2d6cb3"/>
          <stop offset="100%" stop-color="#194a85"/>
        </linearGradient>

        <!-- Bright Golden Yellow Lightbulb Glow (Vibrant at night, off at day) -->
        <radialGradient id="${prefix}BulbGlow" cx="50%" cy="42%" r="50%">
          <stop offset="0%" stop-color="#fffbeb" stop-opacity="0.95"/>
          <stop offset="28%" stop-color="#fef08a" stop-opacity="0.85"/>
          <stop offset="55%" stop-color="#facc15" stop-opacity="0.45"/>
          <stop offset="78%" stop-color="#eab308" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#ca8a04" stop-opacity="0"/>
        </radialGradient>

        <!-- Radiant Lunar White Moon Atmospheric Halo -->
        <radialGradient id="${prefix}MoonHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
          <stop offset="25%" stop-color="rgba(255, 255, 255, 0.65)"/>
          <stop offset="55%" stop-color="rgba(224, 242, 254, 0.32)"/>
          <stop offset="80%" stop-color="rgba(186, 230, 253, 0.12)"/>
          <stop offset="100%" stop-color="rgba(186, 230, 253, 0)"/>
        </radialGradient>

        <!-- Sun Warm Golden Halo -->
        <radialGradient id="${prefix}SunHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(255, 250, 214, 0.86)"/>
          <stop offset="38%" stop-color="rgba(253, 224, 132, 0.42)"/>
          <stop offset="72%" stop-color="rgba(251, 191, 106, 0.14)"/>
          <stop offset="100%" stop-color="rgba(251, 191, 106, 0)"/>
        </radialGradient>

        <!-- Sun Reflection Shimmer on Water -->
        <radialGradient id="${prefix}WaterSunShimmer" cx="50%" cy="0%" r="70%">
          <stop offset="0%" stop-color="rgba(254, 240, 168, 0.55)"/>
          <stop offset="55%" stop-color="rgba(253, 214, 130, 0.2)"/>
          <stop offset="100%" stop-color="rgba(253, 214, 130, 0)"/>
        </radialGradient>

        <!-- Locomotive Headlamp Beam -->
        <linearGradient id="${prefix}HeadlampBeam" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stop-color="rgba(243, 241, 226, 0.38)"/>
          <stop offset="35%" stop-color="rgba(128, 0, 32, 0.18)"/>
          <stop offset="100%" stop-color="rgba(128, 0, 32, 0)"/>
        </linearGradient>

        <!-- Subtle sketchbook hatching patterns using dynamic ink variable -->
        <pattern id="${prefix}HatchLight" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
          <line x1="0" y1="0" x2="0" y2="9" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="0.75" stroke-opacity="0.28"/>
        </pattern>
        <pattern id="${prefix}HatchDense" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(42)">
          <line x1="0" y1="0" x2="0" y2="7" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="0.7" stroke-opacity="0.35"/>
          <line x1="0" y1="3.5" x2="7" y2="3.5" style="stroke: var(--grid-color, #2b4c8a)" stroke-width="0.55" stroke-opacity="0.42"/>
        </pattern>

        <!-- Technical blueprint grid -->
        <pattern id="${prefix}DraftGrid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M 48 0 L 0 0 0 48" fill="none" style="stroke: var(--grid-color, #2b4c8a)" stroke-width="0.6" stroke-opacity="0.24"/>
          <path d="M 24 0 L 24 48 M 0 24 L 48 24" fill="none" style="stroke: var(--grid-color, #2b4c8a)" stroke-width="0.38" stroke-opacity="0.14" stroke-dasharray="2 4"/>
        </pattern>

        <!-- Official NEXCELL horizontal logo symbol for passenger coaches -->
        <symbol id="${prefix}NexcellCoachLogo" viewBox="0 0 505 150">
          <g fill="#061431">
            <g transform="translate(4 3) scale(0.84)">
              ${NEXCELL_MARK_GEOMETRY}
            </g>
            <text x="236" y="77" font-family="Arial, Helvetica, sans-serif" font-size="57" font-weight="700" letter-spacing="-1.5">NEXCELL</text>
            <text x="239" y="114" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="600" letter-spacing="0.2">MSOT Bengaluru</text>
          </g>
        </symbol>

        <!-- Official NEXCELL standalone emblem for locomotive cab -->
        <symbol id="${prefix}NexcellEmblem" viewBox="0 0 260 175">
          <g fill="#f3f1e2">
            ${NEXCELL_MARK_GEOMETRY}
          </g>
        </symbol>

        <!-- Clip paths for water area -->
        <clipPath id="${prefix}WaterClip">
          <rect x="0" y="${prefix === 'd' ? 758 : 746}" width="${prefix === 'd' ? 1600 : 800}" height="${prefix === 'd' ? 242 : 174}"/>
        </clipPath>
      </defs>
    `;
  }

  function createStarField(isMobile) {
    // Lightweight grouped starfield (4 twinkle groups instead of per-star DOM animations)
    const stars = isMobile
      ? [
          { x: 65, y: 360, r: 1.3, g: 0 }, { x: 145, y: 395, r: 1.8, g: 1 }, { x: 240, y: 375, r: 1.1, g: 2 },
          { x: 350, y: 358, r: 1.5, g: 3 }, { x: 470, y: 382, r: 1.9, g: 0 }, { x: 565, y: 362, r: 1.2, g: 1 },
          { x: 635, y: 392, r: 1.4, g: 2 }, { x: 755, y: 370, r: 1.6, g: 3 }, { x: 185, y: 445, r: 1.1, g: 2 },
          { x: 525, y: 432, r: 1.3, g: 1 }, { x: 615, y: 465, r: 1.2, g: 0 }, { x: 305, y: 422, r: 1.4, g: 3 }
        ]
      : [
          { x: 590, y: 120, r: 1.2, g: 0 }, { x: 665, y: 165, r: 1.8, g: 1 }, { x: 745, y: 112, r: 1.1, g: 2 },
          { x: 830, y: 148, r: 2.1, g: 3 }, { x: 910, y: 108, r: 1.3, g: 0 }, { x: 970, y: 175, r: 1.5, g: 2 },
          { x: 1095, y: 118, r: 1.2, g: 1 }, { x: 1185, y: 152, r: 2.2, g: 3 }, { x: 1265, y: 115, r: 1.4, g: 0 },
          { x: 1350, y: 145, r: 1.9, g: 2 }, { x: 1520, y: 128, r: 1.5, g: 1 }, { x: 1555, y: 215, r: 1.2, g: 3 },
          { x: 615, y: 325, r: 1.3, g: 2 }, { x: 790, y: 350, r: 1.6, g: 0 }, { x: 945, y: 335, r: 1.2, g: 3 },
          { x: 1075, y: 345, r: 1.9, g: 1 }, { x: 1235, y: 365, r: 1.4, g: 2 }, { x: 1475, y: 318, r: 1.7, g: 0 },
          { x: 1535, y: 405, r: 1.2, g: 1 }, { x: 650, y: 475, r: 1.3, g: 3 }, { x: 1020, y: 488, r: 1.4, g: 0 },
          { x: 1390, y: 472, r: 1.5, g: 2 }, { x: 540, y: 215, r: 1.1, g: 1 }, { x: 1135, y: 280, r: 1.3, g: 3 }
        ];

    const fourPoints = isMobile
      ? [{ x: 225, y: 392, s: 0.85, c: '#f3f1e2' }, { x: 585, y: 410, s: 0.9, c: '#800020' }, { x: 445, y: 372, s: 0.7, c: '#c5d4f0' }]
      : [
          { x: 860, y: 156, s: 1.0, c: '#f3f1e2' },
          { x: 1165, y: 138, s: 1.1, c: '#f3f1e2' },
          { x: 1368, y: 162, s: 0.9, c: '#800020' },
          { x: 642, y: 218, s: 0.8, c: '#c5d4f0' },
          { x: 1510, y: 285, s: 0.85, c: '#f3f1e2' }
        ];

    const groups = [[], [], [], []];
    stars.forEach((st) => {
      const glow = st.r > 1.7
        ? `<circle cx="${st.x}" cy="${st.y}" r="${(st.r * 2.4).toFixed(1)}" fill="rgba(243, 241, 226, 0.14)"/>`
        : '';
      groups[st.g].push(`${glow}<circle cx="${st.x}" cy="${st.y}" r="${st.r}" fill="#f3f1e2"/>`);
    });

    fourPoints.forEach((fp, idx) => {
      const sz = 7.5 * fp.s;
      groups[idx % 4].push(`
        <path d="M ${fp.x} ${fp.y - sz} Q ${fp.x} ${fp.y} ${fp.x + sz} ${fp.y} Q ${fp.x} ${fp.y} ${fp.x} ${fp.y + sz} Q ${fp.x} ${fp.y} ${fp.x - sz} ${fp.y} Q ${fp.x} ${fp.y} ${fp.x} ${fp.y - sz} Z" fill="${fp.c}"/>
      `);
    });

    return `
      <g class="hero-stars-svg">
        <g class="star-twinkle-group star-g-0">${groups[0].join('')}</g>
        <g class="star-twinkle-group star-g-1">${groups[1].join('')}</g>
        <g class="star-twinkle-group star-g-2">${groups[2].join('')}</g>
        <g class="star-twinkle-group star-g-3">${groups[3].join('')}</g>
      </g>
    `;
  }

  function createCelestials(isMobile, prefix) {
    const cx = isMobile ? 692 : 1435;
    const cy = isMobile ? 412 : 192;
    const scale = isMobile ? 0.78 : 1;

    // 12 hand-sketched alternating sun rays
    const rays = [];
    for (let i = 0; i < 12; i++) {
      const deg = i * 30;
      const r1 = 42;
      const r2 = i % 2 === 0 ? 64 : 54;
      rays.push(`<line x1="0" y1="${-r1}" x2="0" y2="${-r2}" stroke="#d97706" stroke-width="${i % 2 === 0 ? 2.1 : 1.5}" stroke-linecap="round" transform="rotate(${deg})"/>`);
    }

    return `
      <g class="hero-sketch-interactive celestials-anchor sketch-celestial" data-interactive="celestial" data-tooltip="That's The Business." data-tooltip-pos="bottom" transform="translate(${cx}, ${cy}) scale(${scale})" role="button" tabindex="0" title="That's The Business.">
        <circle cx="0" cy="0" r="75" fill="transparent"/>
        <!-- Night Moon: radiant bright white crescent giving brilliant white moonlight around it -->
        <g class="moon-celestial-group">
          <g class="moon-exit-motion">
            <!-- Radiant outer white moonlight aura circles -->
            <circle cx="0" cy="0" r="102" fill="url(#${prefix}MoonHalo)" class="moon-halo-pulse"/>
            <circle cx="0" cy="0" r="62" fill="none" stroke="rgba(255, 255, 255, 0.45)" stroke-width="1.2" stroke-dasharray="3 5"/>
            <circle cx="0" cy="0" r="38" fill="rgba(255, 255, 255, 0.22)" stroke="rgba(255, 255, 255, 0.75)" stroke-width="1.4" stroke-dasharray="4 5"/>
            <!-- Bright luminous white crescent moon with silver accents -->
            <path d="M -8 -31 A 32 32 0 1 0 28 19 A 25 25 0 1 1 -8 -31 Z" fill="#ffffff" fill-opacity="0.98" stroke="#e2e8f0" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M -18 -8 A 18 18 0 0 0 -4 18" fill="none" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round"/>
            <circle cx="-16" cy="-12" r="2.2" fill="none" stroke="#e2e8f0" stroke-width="1.1"/>
            <circle cx="-8" cy="14" r="3" fill="none" stroke="#e2e8f0" stroke-width="1.1"/>
          </g>
        </g>

        <!-- Hand-Drawn Sun: rises smoothly into the same spot AFTER moon exits -->
        <g class="sun-celestial-group">
          <g class="sun-rise-motion">
            <circle cx="0" cy="0" r="98" fill="url(#${prefix}SunHalo)"/>
            <g class="sun-rays-rotator">
              ${rays.join('')}
            </g>
            <circle cx="0" cy="0" r="34" fill="#fef3c7" stroke="#b45309" stroke-width="2.4"/>
            <circle cx="0" cy="0" r="28" fill="#fffbeb" fill-opacity="0.72" stroke="#d97706" stroke-width="1.2" stroke-dasharray="9 4"/>
            <path d="M -18 -14 Q -4 -22 14 -12" fill="none" stroke="#f59e0b" stroke-width="1.2" stroke-linecap="round"/>
            <path d="M -12 18 Q 6 24 20 11" fill="none" stroke="#d97706" stroke-width="1" stroke-linecap="round" stroke-opacity="0.65"/>
          </g>
        </g>
      </g>
    `;
  }

  function createSpokedWheel(cx, cy, r, spokeCount, spinClass) {
    const spokes = [];
    for (let i = 0; i < spokeCount; i++) {
      const deg = (360 / spokeCount) * i;
      spokes.push(`<line x1="0" y1="${-(r - 2)}" x2="0" y2="${r - 2}" stroke="#c5d4f0" stroke-width="1.15" transform="rotate(${deg})"/>`);
    }
    return `
      <g class="pencil-wheel ${spinClass}" transform="translate(${cx}, ${cy})">
        <g class="wheel-rotator">
          <circle cx="0" cy="0" r="${r}" fill="#061431" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2"/>
          <circle cx="0" cy="0" r="${(r * 0.72).toFixed(1)}" fill="none" stroke="#9cb8ea" stroke-width="1.05"/>
          ${spokes.join('')}
          <circle cx="0" cy="0" r="${Math.max(2.1, r * 0.23).toFixed(1)}" fill="#800020" stroke="#061431" stroke-width="0.9"/>
        </g>
      </g>
    `;
  }

  const COACH_VALUES = [
    {
      letter: 'N',
      word: 'Nurturing',
      title: 'N – Nurturing',
      line1: 'Developing ideas, talent, and',
      line2: 'entrepreneurial mindsets.'
    },
    {
      letter: 'E',
      word: 'Entrepreneurship',
      title: 'E – Entrepreneurship',
      line1: 'Encouraging students to transform ideas',
      line2: 'into businesses and opportunities.'
    },
    {
      letter: 'X',
      word: 'eXploration',
      title: 'X – eXploration',
      line1: 'Exploring new possibilities, taking initiative,',
      line2: 'and thinking beyond boundaries.'
    },
    {
      letter: 'C',
      word: 'Creativity',
      title: 'C – Creativity',
      line1: 'Turning innovative thoughts into',
      line2: 'meaningful solutions.'
    },
    {
      letter: 'E',
      word: 'Empowerment',
      title: 'E – Empowerment',
      line1: 'Building confidence and empowering',
      line2: 'future entrepreneurs.'
    },
    {
      letter: 'L',
      word: 'Leadership',
      title: 'L – Leadership',
      line1: 'Inspiring individuals to lead, collaborate,',
      line2: 'and make a difference.'
    },
    {
      letter: 'L',
      word: 'Legacy',
      title: 'L – Legacy',
      line1: 'Creating a lasting impact through',
      line2: 'innovation and entrepreneurship.'
    }
  ];

  function createPassengerCoach({ x, railY, width, height, prefix, isMobile, coachIndex = 0 }) {
    const val = COACH_VALUES[coachIndex % COACH_VALUES.length];
    const bodyTop = railY - (isMobile ? 12 : 16) - height;
    const bodyBottom = railY - (isMobile ? 12 : 16);
    const roofTop = bodyTop - (isMobile ? 6 : 9);
    const wheelR = isMobile ? 6.8 : 9.5;
    const wheelY = railY - wheelR;

    const panelW = isMobile ? Math.min(62, width * 0.82) : Math.min(104, width * 0.7);
    const panelH = isMobile ? Math.min(24, height * 0.57) : Math.min(36, height * 0.56);
    const panelX = x + (width - panelW) / 2;
    const panelY = bodyTop + (height - panelH) / 2 + 1;
    const wheelCountSpokes = isMobile ? 4 : 6;

    // Speech bubble positioning directly above coach roof
    const centerX = x + width / 2;
    const bubbleW = isMobile ? 156 : 210;
    const bubbleH = isMobile ? 44 : 52;
    const tailH = isMobile ? 6 : 8;
    const bubbleX = centerX - bubbleW / 2;
    const bubbleY = roofTop - bubbleH - tailH - (isMobile ? 4 : 7);

    return `
      <g class="pencil-coach passenger-coach" data-passenger-coach="true" data-coach-index="${coachIndex}" data-coach-word="${val.word}" role="button" aria-label="Interactive Coach ${coachIndex + 1}: ${val.title}" tabindex="0">
        <!-- Underframe truss & bogie mounts -->
        <rect x="${x + 4}" y="${bodyBottom}" width="${width - 8}" height="${isMobile ? 4.5 : 6}" fill="#061431" stroke="#9cb8ea" stroke-width="${isMobile ? 1 : 1.3}"/>
        <rect x="${x + width * 0.38}" y="${bodyBottom + 1}" width="${width * 0.24}" height="${isMobile ? 5.5 : 8}" fill="url(#${prefix}HatchDense)" stroke="#9cb8ea" stroke-width="0.9"/>

        <!-- Rotating spoked wheels (4 per coach, resting flush on railY) -->
        ${createSpokedWheel(x + width * 0.16, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}
        ${createSpokedWheel(x + width * 0.32, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}
        ${createSpokedWheel(x + width * 0.68, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}
        ${createSpokedWheel(x + width * 0.84, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}

        <!-- Arched clerestory roof & vents -->
        <path d="M ${x - 1.5} ${bodyTop + 1} Q ${x + width / 2} ${roofTop - 2} ${x + width + 1.5} ${bodyTop + 1} Z" fill="#0d2557" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="${isMobile ? 1.5 : 2}"/>
        <rect x="${x + width * 0.25}" y="${roofTop - 0.5}" width="${isMobile ? 7 : 10}" height="${isMobile ? 3 : 4.5}" fill="#08193d" stroke="#c5d4f0" stroke-width="0.9"/>
        <rect x="${x + width * 0.67}" y="${roofTop - 0.5}" width="${isMobile ? 7 : 10}" height="${isMobile ? 3 : 4.5}" fill="#08193d" stroke="#c5d4f0" stroke-width="0.9"/>

        <!-- Main hand-sketched coach body -->
        <rect x="${x}" y="${bodyTop}" width="${width}" height="${height}" rx="2" style="fill: var(--coach-body, #081a40); stroke: var(--ink-primary, #f3f1e2)" stroke-width="${isMobile ? 1.8 : 2.3}"/>
        <rect x="${x + 2}" y="${bodyTop + 2}" width="${width - 4}" height="${height - 4}" fill="url(#${prefix}HatchLight)" opacity="0.45"/>

        <!-- Coach accent beltline stripe -->
        <line x1="${x + 1.5}" y1="${bodyBottom - (isMobile ? 5 : 7)}" x2="${x + width - 1.5}" y2="${bodyBottom - (isMobile ? 5 : 7)}" style="stroke: var(--coach-accent, #800020)" stroke-width="${isMobile ? 1.6 : 2.2}" stroke-opacity="0.95"/>

        ${!isMobile ? `
          <!-- End doors & side windows -->
          <rect x="${x + 4}" y="${bodyTop + 8}" width="9" height="${height - 10}" fill="#061431" stroke="#c5d4f0" stroke-width="1"/>
          <rect x="${x + width - 13}" y="${bodyTop + 8}" width="9" height="${height - 10}" fill="#061431" stroke="#c5d4f0" stroke-width="1"/>
          <rect x="${x + 15}" y="${bodyTop + 12}" width="6" height="15" rx="1" fill="rgba(243, 241, 226, 0.16)" stroke="#f3f1e2" stroke-width="1"/>
          <rect x="${x + width - 21}" y="${bodyTop + 12}" width="6" height="15" rx="1" fill="rgba(243, 241, 226, 0.16)" stroke="#f3f1e2" stroke-width="1"/>
        ` : `
          <rect x="${x + 2}" y="${bodyTop + 5}" width="4" height="${height - 7}" fill="#061431" stroke="#9cb8ea" stroke-width="0.7"/>
          <rect x="${x + width - 6}" y="${bodyTop + 5}" width="4" height="${height - 7}" fill="#061431" stroke="#9cb8ea" stroke-width="0.7"/>
        `}

        <!-- High-contrast ivory NEXCELL coach destination plaque with theme badge and word -->
        <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="2" fill="#f3f1e2" style="stroke: var(--coach-accent, #800020)" stroke-width="${isMobile ? 1.2 : 1.6}"/>
        <rect x="${panelX + 2}" y="${panelY + 2}" width="${panelW - 4}" height="${panelH - 4}" fill="none" style="stroke: var(--coach-accent, #800020)" stroke-width="0.75" stroke-opacity="0.35"/>
        <g transform="translate(${panelX + (isMobile ? 3 : 5)}, ${panelY + (isMobile ? 2.5 : 4)})">
          <rect x="0" y="0" width="${isMobile ? 13 : 19}" height="${panelH - (isMobile ? 5 : 8)}" rx="2" style="fill: var(--coach-accent, #800020)"/>
          <text x="${isMobile ? 6.5 : 9.5}" y="${(panelH - (isMobile ? 5 : 8)) * 0.5}" text-anchor="middle" dominant-baseline="central" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="${isMobile ? 8 : 11}" style="fill: var(--text-accent, #ffffff)">${val.letter}</text>
          <text x="${isMobile ? 16 : 24}" y="${(panelH - (isMobile ? 5 : 8)) * 0.5}" dominant-baseline="central" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="800" font-size="${isMobile ? 5.8 : 8.5}" style="fill: var(--coach-accent, #800020)" letter-spacing="${isMobile ? '0.2' : '0.4'}" textLength="${panelW - (isMobile ? 22 : 33)}" lengthAdjust="spacingAndGlyphs">${val.word.toUpperCase()}</text>
        </g>

        <!-- 3-Second Interactive Word Speech Bubble on hover or click (Customizable Theme Card) -->
        <g class="coach-word-bubble" pointer-events="none">
          <rect x="${bubbleX}" y="${bubbleY}" width="${bubbleW}" height="${bubbleH}" rx="6" style="fill: var(--bubble-bg, #180408); stroke: var(--coach-accent, #800020)" stroke-width="1.8"/>
          <rect x="${bubbleX + 2}" y="${bubbleY + 2}" width="${bubbleW - 4}" height="3.5" rx="1.5" style="fill: var(--coach-accent, #800020)"/>
          <polygon points="${centerX - 6},${bubbleY + bubbleH - 0.5} ${centerX + 6},${bubbleY + bubbleH - 0.5} ${centerX},${bubbleY + bubbleH + tailH}" style="fill: var(--bubble-bg, #180408); stroke: var(--coach-accent, #800020)" stroke-width="1.8"/>
          <line x1="${centerX - 5.5}" y1="${bubbleY + bubbleH - 0.5}" x2="${centerX + 5.5}" y2="${bubbleY + bubbleH - 0.5}" style="stroke: var(--bubble-bg, #180408)" stroke-width="2.5"/>
          ${!isMobile ? `
            <rect x="${bubbleX + 8}" y="${bubbleY + 8}" width="18" height="15" rx="3" style="fill: var(--coach-accent, #800020)"/>
            <text x="${bubbleX + 17}" y="${bubbleY + 19}" text-anchor="middle" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="10.5" style="fill: var(--text-accent, #ffffff)">${val.letter}</text>
            <text x="${bubbleX + 32}" y="${bubbleY + 19.5}" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="800" font-size="11.5" style="fill: var(--text-accent, #ffffff)" letter-spacing="0.3">${val.title}</text>
            <text x="${bubbleX + 10}" y="${bubbleY + 34}" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="500" font-size="8.8" fill="#e5d0d4">
              <tspan x="${bubbleX + 10}" dy="0">${val.line1}</tspan>
              <tspan x="${bubbleX + 10}" dy="11.5">${val.line2}</tspan>
            </text>
          ` : `
            <rect x="${bubbleX + 6}" y="${bubbleY + 7}" width="15" height="13" rx="2.5" style="fill: var(--coach-accent, #800020)"/>
            <text x="${bubbleX + 13.5}" y="${bubbleY + 16.5}" text-anchor="middle" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="9" style="fill: var(--text-accent, #ffffff)">${val.letter}</text>
            <text x="${bubbleX + 26}" y="${bubbleY + 17}" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="800" font-size="9.5" style="fill: var(--text-accent, #ffffff)">${val.title}</text>
            <text x="${bubbleX + 8}" y="${bubbleY + 29}" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="500" font-size="7.4" fill="#e5d0d4">
              <tspan x="${bubbleX + 8}" dy="0">${val.line1}</tspan>
              <tspan x="${bubbleX + 8}" dy="9.5">${val.line2}</tspan>
            </text>
          `}
        </g>
      </g>
    `;
  }

  function createOpenWelcomeCoach({ x, railY, width, height, prefix, isMobile }) {
    const bodyTop = railY - (isMobile ? 12 : 16) - height;
    const bodyBottom = railY - (isMobile ? 12 : 16);
    const roofTop = bodyTop - (isMobile ? 6 : 9);
    const wheelR = isMobile ? 6.8 : 9.5;
    const wheelY = railY - wheelR;
    const wheelCountSpokes = isMobile ? 4 : 6;
    const actorScale = isMobile ? 0.72 : 1.0;
    const railingTop = bodyBottom - (isMobile ? 11 : 15);
    const railingMid = bodyBottom - (isMobile ? 5 : 8);

    const plaqueW = isMobile ? 42 : 62;
    const plaqueH = isMobile ? 10 : 13;
    const plaqueX = x + (width - plaqueW) / 2;
    const plaqueY = bodyBottom - (isMobile ? 9 : 13);

    // Positions relative to carriage x
    const boyX = isMobile ? x + 20 : x + 34;
    const dogX = isMobile ? x + 50 : x + 78;
    const bubbleX = isMobile ? x + 26 : x + 44;
    const bubbleY = bodyBottom - (isMobile ? 38 : 50);

    // Balcony railing vertical bars
    const railingBars = [];
    const barStep = isMobile ? 9 : 11;
    for (let rx = x + 6; rx < x + width - 4; rx += barStep) {
      railingBars.push(`<line x1="${rx}" y1="${railingTop}" x2="${rx}" y2="${bodyBottom - 3}" stroke="#7ca3e6" stroke-width="${isMobile ? 0.9 : 1.2}"/>`);
    }

    return `
      <g class="pencil-coach welcome-coach" id="${prefix}WelcomeCoach" data-welcome-coach="true" role="button" aria-label="Interactive Welcome Coach with Boy and Dog" tabindex="0">
        <!-- Underframe chassis & bogie mounts -->
        <rect x="${x + 4}" y="${bodyBottom}" width="${width - 8}" height="${isMobile ? 4.5 : 6}" fill="#061431" stroke="#9cb8ea" stroke-width="${isMobile ? 1 : 1.3}"/>
        <rect x="${x + width * 0.38}" y="${bodyBottom + 1}" width="${width * 0.24}" height="${isMobile ? 5.5 : 8}" fill="url(#${prefix}HatchDense)" stroke="#9cb8ea" stroke-width="0.9"/>

        <!-- Rotating spoked wheels -->
        ${createSpokedWheel(x + width * 0.16, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}
        ${createSpokedWheel(x + width * 0.32, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}
        ${createSpokedWheel(x + width * 0.68, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}
        ${createSpokedWheel(x + width * 0.84, wheelY, wheelR, wheelCountSpokes, 'wheel-spin-coach')}

        <!-- Sturdy observation platform deck -->
        <rect x="${x}" y="${bodyBottom - 3}" width="${width}" height="${isMobile ? 4.5 : 6}" rx="1" fill="#08193d" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="${isMobile ? 1.5 : 2}"/>
        <rect x="${x + 2}" y="${bodyBottom - 2}" width="${width - 4}" height="${isMobile ? 2.5 : 3.5}" fill="url(#${prefix}HatchLight)" opacity="0.6"/>

        <!-- Canopy Roof Support Pillars (Open-air observation styling with reinforced protective brackets) -->
        <line x1="${x + 3}" y1="${bodyBottom - 3}" x2="${x + 3}" y2="${bodyTop + 4}" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="${isMobile ? 1.5 : 2}"/>
        <line x1="${x + width - 3}" y1="${bodyBottom - 3}" x2="${x + width - 3}" y2="${bodyTop + 4}" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="${isMobile ? 1.5 : 2}"/>
        <!-- Curved Structural Safety Canopy Brackets -->
        <path d="M ${x + 3} ${bodyTop + 14} Q ${x + 10} ${bodyTop + 5} ${x + 18} ${bodyTop + 5}" fill="none" stroke="#7ca3e6" stroke-width="${isMobile ? 1.1 : 1.4}" stroke-linecap="round"/>
        <path d="M ${x + width - 3} ${bodyTop + 14} Q ${x + width - 10} ${bodyTop + 5} ${x + width - 18} ${bodyTop + 5}" fill="none" stroke="#7ca3e6" stroke-width="${isMobile ? 1.1 : 1.4}" stroke-linecap="round"/>

        <!-- Arched Open Observation Canopy Roof -->
        <path d="M ${x - 1.5} ${bodyTop + 3} Q ${x + width / 2} ${roofTop - 2} ${x + width + 1.5} ${bodyTop + 3} Z" fill="#0d2557" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="${isMobile ? 1.6 : 2.1}"/>
        <line x1="${x}" y1="${bodyTop + 4.5}" x2="${x + width}" y2="${bodyTop + 4.5}" stroke="#800020" stroke-width="${isMobile ? 1.2 : 1.6}"/>

        <!-- Protective Safety Glass Observation Balcony Screen (Clear & safe protection, characters 100% visible) -->
        <rect x="${x + 2}" y="${railingTop - (isMobile ? 3 : 5)}" width="${width - 4}" height="${bodyBottom - railingTop + (isMobile ? 3 : 5)}" rx="2" fill="rgba(243, 241, 226, 0.08)" stroke="#9cb8ea" stroke-width="${isMobile ? 0.9 : 1.2}" stroke-dasharray="8 4"/>

        <!-- Observation Balcony Railing: Dual Safety Rails + Safety Spindles -->
        <line x1="${x + 2}" y1="${railingTop}" x2="${x + width - 2}" y2="${railingTop}" stroke="#800020" stroke-width="${isMobile ? 1.5 : 2.2}"/>
        <line x1="${x + 3}" y1="${railingMid}" x2="${x + width - 3}" y2="${railingMid}" stroke="#7ca3e6" stroke-width="${isMobile ? 0.9 : 1.3}"/>
        ${railingBars.join('')}

        <!-- Safety Corner Posts with caps -->
        <rect x="${x + 2}" y="${railingTop - 2}" width="${isMobile ? 2.5 : 3.5}" height="${bodyBottom - railingTop}" fill="#061431" stroke="#f3f1e2" stroke-width="0.8"/>
        <circle cx="${x + (isMobile ? 3.2 : 3.7)}" cy="${railingTop - 2}" r="${isMobile ? 1.2 : 1.6}" fill="#800020"/>
        <rect x="${x + width - (isMobile ? 4.5 : 5.5)}" y="${railingTop - 2}" width="${isMobile ? 2.5 : 3.5}" height="${bodyBottom - railingTop}" fill="#061431" stroke="#f3f1e2" stroke-width="0.8"/>
        <circle cx="${x + width - (isMobile ? 3.2 : 3.7)}" cy="${railingTop - 2}" r="${isMobile ? 1.2 : 1.6}" fill="#800020"/>

        <!-- High-contrast ivory NEXCELL Observation Plaque -->
        <rect x="${plaqueX}" y="${plaqueY}" width="${plaqueW}" height="${plaqueH}" rx="1.5" fill="#f3f1e2" stroke="#061431" stroke-width="${isMobile ? 1.1 : 1.5}"/>
        <rect x="${plaqueX + 1.5}" y="${plaqueY + 1.5}" width="${plaqueW - 3}" height="${plaqueH - 3}" fill="none" stroke="#800020" stroke-width="0.8"/>
        <text x="${plaqueX + plaqueW / 2}" y="${plaqueY + plaqueH * 0.72}" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="${isMobile ? 6 : 8.5}" fill="#061431" text-anchor="middle" letter-spacing="1">NEXCELL</text>

        <!-- ═══════════════════════════════════════════════════════════════
             ACTORS GROUP: FRIENDLY BOY & ADORABLE 4-LEGGED PUPPY
             ═══════════════════════════════════════════════════════════════ -->
        <g class="welcome-actors" transform="translate(0, ${bodyBottom - 3})">
          
          <!-- ── BOY CHARACTER (Wrapped in position container so CSS transform never resets x) ── -->
          <g transform="translate(${boyX}, 0) scale(${actorScale})">
            <g class="welcome-boy">
              <!-- Shoes / Sneakers with dark soles -->
              <path d="M -9 0 L -1 0 Q 0 -1 -1 -4 L -9 -4 Z" fill="#f3f1e2" stroke="#061431" stroke-width="1.3" stroke-linejoin="round"/>
              <path d="M 2 0 L 10 0 Q 11 -1 10 -4 L 2 -4 Z" fill="#f3f1e2" stroke="#061431" stroke-width="1.3" stroke-linejoin="round"/>
              <line x1="-9" y1="-1" x2="-1" y2="-1" stroke="#061431" stroke-width="0.8"/>
              <line x1="2" y1="-1" x2="10" y2="-1" stroke="#061431" stroke-width="0.8"/>

              <!-- Legs / Trousers -->
              <path d="M -8 -4 L -8 -16 L -1 -16 L -2 -4 Z" fill="#081a40" stroke="#061431" stroke-width="1.4"/>
              <path d="M 1 -4 L 2 -16 L 9 -16 L 8 -4 Z" fill="#081a40" stroke="#061431" stroke-width="1.4"/>
              <line x1="-5" y1="-4" x2="-5" y2="-15" stroke="#9cb8ea" stroke-width="0.8"/>
              <line x1="5" y1="-4" x2="5" y2="-15" stroke="#9cb8ea" stroke-width="0.8"/>

              <!-- Torso / Casual Navy Hoodie -->
              <g class="boy-torso-group">
                <path d="M -10 -16 L -12 -28 L 12 -28 L 10 -16 Z" fill="#0c2557" stroke="#061431" stroke-width="1.8" stroke-linejoin="round"/>
                <!-- Lime Zipper & White V-Collar -->
                <line x1="0" y1="-16" x2="0" y2="-27" stroke="#800020" stroke-width="1.4"/>
                <path d="M -7 -28 L 0 -22 L 7 -28" fill="none" stroke="#f3f1e2" stroke-width="1.2"/>
                <!-- Lime Drawstrings -->
                <line x1="-3" y1="-23" x2="-3" y2="-18" stroke="#800020" stroke-width="0.9" stroke-linecap="round"/>
                <line x1="3" y1="-23" x2="3" y2="-18" stroke="#800020" stroke-width="0.9" stroke-linecap="round"/>

                <!-- Left Arm (Resting on Handrail) -->
                <path d="M -11 -27 Q -17 -22 -15 -16 Q -13 -13 -12 -16" fill="none" stroke="#0c2557" stroke-width="3.6" stroke-linecap="round"/>
                <path d="M -11 -27 Q -17 -22 -15 -16 Q -13 -13 -12 -16" fill="none" stroke="#061431" stroke-width="1.1" stroke-linecap="round"/>
                <circle cx="-13" cy="-15" r="2.2" fill="#fbe8d0" stroke="#061431" stroke-width="0.9"/>

                <!-- Neck -->
                <rect x="-2.5" y="-30" width="5" height="3" fill="#fbe8d0" stroke="#061431" stroke-width="0.8"/>

                <!-- Boy Head & Expressive Friendly Face -->
                <g class="boy-head-group">
                  <!-- Face Contour -->
                  <ellipse cx="0" cy="-35" rx="6.5" ry="7.2" fill="#fbe8d0" stroke="#061431" stroke-width="1.5"/>
                  <!-- Ears -->
                  <circle cx="-6.5" cy="-35" r="1.6" fill="#fbe8d0" stroke="#061431" stroke-width="0.8"/>
                  <circle cx="6.5" cy="-35" r="1.6" fill="#fbe8d0" stroke="#061431" stroke-width="0.8"/>
                  <!-- Eyes with pupils & catchlights -->
                  <circle cx="-2.5" cy="-35.5" r="1.2" fill="#061431"/>
                  <circle cx="-2.2" cy="-35.8" r="0.4" fill="#ffffff"/>
                  <circle cx="2.5" cy="-35.5" r="1.2" fill="#061431"/>
                  <circle cx="2.8" cy="-35.8" r="0.4" fill="#ffffff"/>
                  <!-- Eyebrows -->
                  <path d="M -4 -38 Q -2.5 -39 -1 -38" fill="none" stroke="#061431" stroke-width="0.85" stroke-linecap="round"/>
                  <path d="M 1 -38 Q 2.5 -39 4 -38" fill="none" stroke="#061431" stroke-width="0.85" stroke-linecap="round"/>
                  <!-- Smile & Cheeks -->
                  <path d="M -2.8 -32.5 Q 0 -30 2.8 -32.5" fill="none" stroke="#061431" stroke-width="1.2" stroke-linecap="round"/>
                  <circle cx="-4" cy="-33" r="1.1" fill="#fca5a5" opacity="0.6"/>
                  <circle cx="4" cy="-33" r="1.1" fill="#fca5a5" opacity="0.6"/>
                  <!-- Tousled Brown/Dark Hair -->
                  <path d="M -7 -36 C -8 -42, -5 -45, 0 -45 C 5 -45, 8 -42, 7 -36 C 5 -41, 2 -42, -1 -41 C -4 -40, -6 -38, -7 -36 Z" fill="#291b12" stroke="#061431" stroke-width="1.3" stroke-linejoin="round"/>
                  <path d="M -3 -42 Q 0 -45 4 -43" fill="none" stroke="#fef08a" stroke-width="0.8" stroke-linecap="round"/>
                </g>

                <!-- Waving Right Arm: Rooted permanently at shoulder (8, -26) with zero detachment -->
                <g transform="translate(8, -26)">
                  <g class="boy-arm-rotator">
                    <!-- Upper Arm (from shoulder 0,0 to elbow 7,-10) -->
                    <path d="M 0 0 Q 5 -5 7 -10" fill="none" stroke="#0c2557" stroke-width="3.8" stroke-linecap="round"/>
                    <path d="M 0 0 Q 5 -5 7 -10" fill="none" stroke="#061431" stroke-width="1.1" stroke-linecap="round"/>
                    <!-- Forearm & Hand: Rooted permanently at elbow (7, -10) -->
                    <g transform="translate(7, -10)">
                      <g class="boy-forearm-rotator">
                        <path d="M 0 0 L 4 -7" stroke="#0c2557" stroke-width="3.4" stroke-linecap="round"/>
                        <path d="M 0 0 L 4 -7" stroke="#061431" stroke-width="1" stroke-linecap="round"/>
                        <!-- Hand Palm & Visible Waving Fingers -->
                        <path d="M 3 -6 C 3 -10, 6 -11, 8 -9 C 9 -7, 8 -5, 7 -4 C 8 -6, 10 -7, 11 -5 C 11 -3, 9 -2, 7 -2 C 9 -2, 10 0, 8 1 C 6 1, 3 -2, 3 -6 Z" fill="#fbe8d0" stroke="#061431" stroke-width="0.9" stroke-linejoin="round"/>
                        <!-- Friendly Wave Motion Accents -->
                        <path d="M 10 -11 Q 13 -8 11 -5" fill="none" stroke="#800020" stroke-width="1" stroke-linecap="round"/>
                        <path d="M 13 -12 Q 16 -8 14 -3" fill="none" stroke="#800020" stroke-width="1" stroke-linecap="round"/>
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            </g>
          </g>

          <!-- ── DOG CHARACTER (Wrapped in position container so CSS transform never resets x) ── -->
          <g transform="translate(${dogX}, 0) scale(${actorScale})">
            <g class="welcome-dog">
              <!-- 4 Recognisable Canine Legs & Paws (Resting on floor y=0) -->
              <!-- Back Far Leg (Hind Left) -->
              <path d="M 10 -9 L 10 -3 Q 9 0 7 0 L 11 0 Q 13 0 12 -3 L 12 -9 Z" fill="#c67d3e" stroke="#061431" stroke-width="1.1"/>
              <!-- Front Far Leg (Fore Left) -->
              <path d="M -7 -9 L -7 -3 Q -8 0 -10 0 L -6 0 Q -5 0 -5 -3 L -5 -9 Z" fill="#c67d3e" stroke="#061431" stroke-width="1.1"/>

              <!-- Dog Torso & Rump -->
              <g class="dog-body-group">
                <!-- Main Torso (Warm Tan/Caramel Coat) -->
                <path d="M -8 -13 C -10 -9, -9 -5, -4 -4 L 14 -4 C 18 -4, 19 -8, 17 -13 C 15 -17, 10 -17, 3 -16 C -3 -16, -6 -16, -8 -13 Z" fill="#e29d62" stroke="#061431" stroke-width="1.6" stroke-linejoin="round"/>
                <!-- Cream Chest & Belly Patch -->
                <path d="M -8 -11 C -9 -7, -7 -5, -3 -5 C 2 -5, 6 -6, 7 -8 C 4 -12, -2 -14, -8 -11 Z" fill="#fffbeb" stroke="#061431" stroke-width="0.8"/>

                <!-- Near Hind Leg (Hind Right) -->
                <path d="M 14 -11 Q 17 -8 15 -3 Q 15 0 12 0 L 17 0 Q 19 0 18 -4 Q 19 -8 16 -12 Z" fill="#e29d62" stroke="#061431" stroke-width="1.4"/>
                <line x1="14" y1="-1" x2="16" y2="-1" stroke="#061431" stroke-width="0.7"/>

                <!-- Near Foreleg (Fore Right) -->
                <path d="M -3 -8 L -3 -3 Q -4 0 -6 0 L -1 0 Q 0 0 0 -3 L 0 -8 Z" fill="#e29d62" stroke="#061431" stroke-width="1.4"/>
                <line x1="-4" y1="-1" x2="-2" y2="-1" stroke="#061431" stroke-width="0.7"/>

                <!-- Joyful Wagging Puppy Tail: Rooted permanently at rump (16, -11) with zero detachment -->
                <g transform="translate(16, -11)">
                  <g class="dog-tail-rotator">
                    <path d="M 0 0 C 5 -2, 9 -7, 7 -11 C 4 -10, 2 -5, 0 0 Z" fill="#e29d62" stroke="#061431" stroke-width="1.3" stroke-linejoin="round"/>
                    <path d="M 5 -9 Q 8 -12 6 -13 Q 4 -11 4 -9 Z" fill="#fffbeb"/>
                    <!-- Wag motion lines -->
                    <path d="M 8 -12 Q 11 -10 9 -7" fill="none" stroke="#800020" stroke-width="0.9" stroke-linecap="round"/>
                    <path d="M 10 -14 Q 13 -11 11 -7" fill="none" stroke="#800020" stroke-width="0.9" stroke-linecap="round"/>
                  </g>
                </g>

                <!-- Lime NexCell Collar & Gold Charm -->
                <path d="M -8 -14 L -4 -12 L -5 -15 L -9 -17 Z" fill="#800020" stroke="#061431" stroke-width="0.9"/>
                <circle cx="-5.5" cy="-11.5" r="1.3" fill="#fef08a" stroke="#061431" stroke-width="0.7"/>

                <!-- Canine Head, Muzzle & Ears -->
                <g class="dog-head-group">
                  <!-- Head Base -->
                  <circle cx="-9" cy="-19" r="6" fill="#e29d62" stroke="#061431" stroke-width="1.5"/>

                  <!-- Protruding Canine Muzzle (rounded dog snout) -->
                  <path d="M -11 -17 C -14 -17, -17 -16.5, -17 -15 C -17 -13.5, -14 -13, -10 -13 Z" fill="#fffbeb" stroke="#061431" stroke-width="1.3" stroke-linejoin="round"/>
                  <!-- Black Puppy Nose -->
                  <ellipse cx="-16.5" cy="-16" rx="1.6" ry="1.2" fill="#061431"/>
                  <!-- Open Happy Mouth with tiny pink tongue -->
                  <path d="M -15 -14 Q -13 -12 -11 -13.5" fill="none" stroke="#061431" stroke-width="0.9" stroke-linecap="round"/>
                  <path d="M -14 -13 Q -13 -11.5 -12 -13" fill="#f472b6" stroke="#061431" stroke-width="0.6"/>

                  <!-- Expressive Eyes with white glint catchlights -->
                  <circle cx="-11.5" cy="-20" r="1.2" fill="#061431"/>
                  <circle cx="-11.2" cy="-20.3" r="0.4" fill="#ffffff"/>
                  <circle cx="-7" cy="-20" r="1.2" fill="#061431"/>
                  <circle cx="-6.7" cy="-20.3" r="0.4" fill="#ffffff"/>

                  <!-- Cute Floppy Puppy Ears -->
                  <g class="dog-ears-group">
                    <!-- Left Floppy Ear (hanging naturally over cheek) -->
                    <path d="M -12 -23 C -16 -23, -17 -19, -15 -16 C -13 -17, -12 -20, -11 -22 Z" fill="#c67d3e" stroke="#061431" stroke-width="1.2" stroke-linejoin="round"/>
                    <!-- Right Perky Puppy Ear -->
                    <path d="M -6 -24 C -5 -28, -2 -27, -3 -23 Z" fill="#c67d3e" stroke="#061431" stroke-width="1.2" stroke-linejoin="round"/>
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>

        <!-- ── SPEECH CARD: "Hi !" [Waving Hand] (Top SVG layer so it is NEVER blocked) ── -->
        <g transform="translate(${bubbleX}, ${bubbleY}) scale(${actorScale})">
          <g class="welcome-speech-bubble">
            <!-- Hand-drawn High-Contrast Ivory Card with Pointer Tail on the left toward the boy -->
            <path d="M 6 -13 L 0 -8 L 6 -3 L 6 9 Q 6 13 10 13 L 52 13 Q 56 13 56 9 L 56 -17 Q 56 -21 52 -21 L 10 -21 Q 6 -21 6 -17 Z" fill="#fdfae8" stroke="#061431" stroke-width="1.8" stroke-linejoin="round"/>
            <line x1="8" y1="-19" x2="52" y2="-19" stroke="#800020" stroke-width="1.2"/>
            <text x="11" y="-4" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="12" fill="#061431" letter-spacing="0.5">Hi !</text>
            <!-- SVG Waving Hand Icon (Pure vector art, zero emoji) -->
            <g transform="translate(37, -15) scale(0.65)">
              <path d="M 12 18 C 12 14 10 12 8 8 C 7 6 5 7 5 9 L 6 12 C 5 10 3 11 3 13 L 5 15 C 3 14 2 15 2 17 L 4 19 C 2 18 1 20 2 21 C 4 26 10 27 12 24 Z" fill="#800020" stroke="#061431" stroke-width="1.2" stroke-linejoin="round"/>
              <path d="M 14 8 C 17 11 17 15 14 18" fill="none" stroke="#2b4c8a" stroke-width="1.1" stroke-linecap="round"/>
              <path d="M 17 6 C 21 10 21 17 17 21" fill="none" stroke="#800020" stroke-width="1" stroke-linecap="round"/>
            </g>
          </g>
        </g>
      </g>
    `;
  }

  function createCoupler(x, railY, gap, isMobile) {
    const y = railY - (isMobile ? 16 : 22);
    return `
      <g class="pencil-coupler">
        <rect x="${x - 1}" y="${y - 2}" width="${gap + 2}" height="4" fill="#061431" stroke="#c5d4f0" stroke-width="1.1"/>
        <path d="M ${x + 1} ${y - (isMobile ? 18 : 26)} L ${x + gap - 1} ${y - (isMobile ? 18 : 26)} L ${x + gap - 1} ${y - 2} L ${x + 1} ${y - 2} Z" fill="#061431" stroke="#7ca3e6" stroke-width="0.9"/>
      </g>
    `;
  }

  function createLocomotive({ x, railY, scale, prefix }) {
    const s = scale || 1;
    return `
      <g class="pencil-locomotive" id="${prefix}TrainEngine" data-train-engine="true" role="button" aria-label="Interactive Train Engine with Horn" tabindex="0" transform="translate(${x}, ${railY}) scale(${s})">
        <g class="locomotive-body-shake">
          <!-- Soft headlamp beam cone ahead of locomotive -->
          <polygon class="loco-headlamp-beam" points="214,-82 365,-118 365,-24 214,-66" fill="url(#${prefix}HeadlampBeam)"/>

          <!-- Animated pencil smoke curls drifting from chimney -->
          <g class="loco-smoke-group">
            <path class="smoke-puff puff-1" d="M 186 -128 C 176 -140, 158 -142, 148 -134 C 136 -144, 118 -140, 112 -128" fill="none" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.5" stroke-linecap="round"/>
            <path class="smoke-puff puff-2" d="M 182 -136 C 166 -156, 134 -162, 110 -150 C 90 -160, 62 -152, 48 -138" fill="none" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.2" stroke-dasharray="6 4" stroke-linecap="round"/>
            <path class="smoke-puff puff-3" d="M 172 -146 C 150 -174, 108 -178, 76 -166" fill="none" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1" stroke-linecap="round"/>
          </g>

          <!-- Underframe chassis & cowcatcher pilot -->
          <rect x="6" y="-28" width="206" height="10" fill="#061431" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2"/>
          <path d="M 212 -28 L 244 -5 L 210 -5 Z" style="fill: var(--coach-body, #08193d); stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.2" stroke-linejoin="round"/>
          <line x1="216" y1="-22" x2="233" y2="-6" stroke="#9cb8ea" stroke-width="1.2"/>
          <line x1="214" y1="-15" x2="225" y2="-6" stroke="#9cb8ea" stroke-width="1.2"/>

          <!-- Engineer Cab (rear of locomotive) -->
          <path d="M 4 -106 Q 38 -114 74 -106 L 74 -28 L 4 -28 Z" style="fill: var(--coach-body, #081a40); stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.5"/>
          <path d="M 0 -106 Q 38 -118 78 -106" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.8" stroke-linecap="round"/>
          <rect x="15" y="-94" width="26" height="24" rx="3" fill="rgba(243, 241, 226, 0.18)" stroke="#f3f1e2" stroke-width="1.6"/>
          <line x1="28" y1="-94" x2="28" y2="-70" stroke="#9cb8ea" stroke-width="1.1"/>
          <!-- Smaller NEXCELL emblem painted on locomotive cab -->
          <rect x="44" y="-82" width="24" height="19" rx="2" fill="#061431" stroke="#800020" stroke-width="1.3"/>
          <use href="#${prefix}NexcellEmblem" x="46.5" y="-79.5" width="19" height="14"/>
          <line x1="6" y1="-36" x2="72" y2="-36" stroke="#800020" stroke-width="2"/>

          <!-- Cylindrical Boiler & Smokebox -->
          <path d="M 74 -92 L 204 -92 C 216 -92, 218 -34, 204 -34 L 74 -34 Z" style="fill: var(--coach-body, #0a204d); stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.6"/>
          <rect x="76" y="-88" width="124" height="50" fill="url(#${prefix}HatchLight)" opacity="0.5"/>
          <line x1="108" y1="-92" x2="108" y2="-34" stroke="#c5d4f0" stroke-width="1.5"/>
          <line x1="142" y1="-92" x2="142" y2="-34" stroke="#c5d4f0" stroke-width="1.5"/>
          <line x1="176" y1="-92" x2="176" y2="-34" stroke="#f3f1e2" stroke-width="2"/>
          <line x1="74" y1="-44" x2="206" y2="-44" stroke="#800020" stroke-width="2"/>
          <line x1="78" y1="-76" x2="198" y2="-76" stroke="#f3f1e2" stroke-width="1.3"/>

          <!-- Steam dome, sand dome & flared smokestack -->
          <path d="M 114 -92 C 114 -107, 136 -107, 136 -92 Z" fill="#0d2557" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2"/>
          <path d="M 148 -92 C 148 -104, 166 -104, 166 -92 Z" fill="#0d2557" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.8"/>
          <path d="M 181 -92 L 179 -120 L 173 -126 L 199 -126 L 193 -120 L 191 -92 Z" fill="#061431" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.2" stroke-linejoin="round"/>
          <line x1="176" y1="-122" x2="196" y2="-122" stroke="#800020" stroke-width="1.5"/>

          <!-- Front headlamp & cylinder -->
          <rect x="206" y="-82" width="10" height="16" rx="2" fill="#061431" stroke="#f3f1e2" stroke-width="1.6"/>
          <circle cx="215" cy="-74" r="4.5" fill="#800020"/>
          <rect x="166" y="-32" width="32" height="16" rx="2" fill="#061431" stroke="#f3f1e2" stroke-width="1.9"/>
          <line x1="170" y1="-24" x2="194" y2="-24" stroke="#9cb8ea" stroke-width="1.1"/>

          <!-- Locomotive wheels (resting flush on railY = 0) -->
          ${createSpokedWheel(30, -10.5, 10.5, 6, 'wheel-spin-coach')}
          ${createSpokedWheel(88, -16, 16, 8, 'wheel-spin-driver')}
          ${createSpokedWheel(134, -16, 16, 8, 'wheel-spin-driver')}
          ${createSpokedWheel(198, -10.5, 10.5, 6, 'wheel-spin-coach')}

          <!-- Animated connecting rod linking driving wheels to piston -->
          <g class="loco-connecting-rod">
            <line x1="88" y1="-12" x2="170" y2="-22" stroke="#f3f1e2" stroke-width="2.4" stroke-linecap="round"/>
            <circle cx="88" cy="-12" r="2.8" fill="#800020"/>
            <circle cx="134" cy="-16" r="2.8" fill="#800020"/>
          </g>
        </g>
      </g>
    `;
  }

  function createInnovationSketches(isMobile, prefix) {
    if (isMobile) {
      return `
        <g class="innovation-sketches sketches-mobile">
          <!-- Subtle drafting trajectory arc -->
          <path d="M 88 505 Q 400 422 708 498" fill="none" style="stroke: var(--grid-color, #2b4c8a)" stroke-width="1.1" stroke-dasharray="5 7"/>

          <!-- 1. Interactive Idea Lightbulb (Click to toggle on/off) -->
          <g class="hero-sketch-interactive sketch-bulb" data-interactive="bulb" data-tooltip="Think" transform="translate(88, 500) scale(0.76)" role="button" tabindex="0" title="Think">
            <circle cx="0" cy="-6" r="62" fill="transparent"/>
            <g class="bulb-on-layer">
              <circle cx="0" cy="-10" r="56" fill="url(#${prefix}BulbGlow)"/>
              <path d="M 0 -36 C -20 -36, -30 -18, -22 -1 C -17 9, -12 16, -12 24 L 12 24 C 12 16, 17 9, 22 -1 C 30 -18, 20 -36, 0 -36 Z" fill="#facc15" fill-opacity="0.25"/>
              <line x1="0" y1="-54" x2="0" y2="-43" stroke="#facc15" stroke-width="2.6" stroke-linecap="round"/>
              <line x1="-32" y1="-41" x2="-24" y2="-33" stroke="#fef08a" stroke-width="2.1" stroke-linecap="round"/>
              <line x1="32" y1="-41" x2="24" y2="-33" stroke="#fef08a" stroke-width="2.1" stroke-linecap="round"/>
              <line x1="-42" y1="-12" x2="-33" y2="-12" stroke="#facc15" stroke-width="1.8" stroke-linecap="round"/>
              <line x1="42" y1="-12" x2="33" y2="-12" stroke="#facc15" stroke-width="1.8" stroke-linecap="round"/>
            </g>
            <!-- Bulb glass & cap -->
            <path d="M 0 -36 C -20 -36, -30 -18, -22 -1 C -17 9, -12 16, -12 24 L 12 24 C 12 16, 17 9, 22 -1 C 30 -18, 20 -36, 0 -36 Z" fill="rgba(11, 31, 75, 0.16)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.4"/>
            <path class="bulb-filament-on" d="M -7 13 L -5 -5 C -5 -11, 5 -11, 5 -5 L 7 13" fill="none" stroke="#fef08a" stroke-width="2.6" stroke-linecap="round"/>
            <path class="bulb-filament-off" d="M -7 13 L -5 -5 C -5 -11, 5 -11, 5 -5 L 7 13" fill="none" style="stroke: var(--ink-muted, #64748b)" stroke-width="1.3" stroke-linecap="round"/>
            <rect x="-10" y="24" width="20" height="12" rx="2" fill="url(#${prefix}HatchDense)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.8"/>
            <line x1="-10" y1="30" x2="10" y2="30" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.1"/>
          </g>

          <!-- 5. Interactive Startup Plant (Click to wave hi) -->
          <g class="hero-sketch-interactive sketch-plant" data-interactive="plant" data-tooltip="plan" transform="translate(230, 520) scale(0.68)" role="button" tabindex="0" title="plan">
            <rect x="-35" y="-52" width="70" height="85" fill="transparent"/>
            <path d="M -26 22 Q 0 16 26 22" fill="none" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.7" stroke-linecap="round"/>
            <g class="plant-stem-wrap">
              <path d="M 0 22 C -2 4, 2 -14, 0 -30" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.2" stroke-linecap="round"/>
              <path d="M 0 -8 C -18 -14, -28 -30, -12 -38 C 0 -42, 4 -24, 0 -8 Z" fill="rgba(128, 0, 32, 0.16)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.9"/>
              <path d="M 0 -16 C 18 -24, 30 -38, 15 -45 C 2 -49, -2 -30, 0 -16 Z" fill="rgba(128, 0, 32, 0.16)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.9"/>
              <line x1="-12" y1="-26" x2="-2" y2="-13" style="stroke: var(--accent-green, #800020)" stroke-width="1.3"/>
              <line x1="14" y1="-33" x2="2" y2="-20" style="stroke: var(--accent-green, #800020)" stroke-width="1.3"/>
            </g>
          </g>

          <!-- 2. Interactive Interlocking Gears (Click to toggle rotating on/off) -->
          <g class="hero-sketch-interactive sketch-gears" data-interactive="gears" data-tooltip="Execute" transform="translate(382, 502) scale(0.58)" role="button" tabindex="0" title="Execute">
            <rect x="-55" y="-55" width="150" height="120" fill="transparent"/>
            <g class="gear-cw">
              <path d="M -8 -44 L 8 -44 L 11 -35 L 22 -30 L 30 -35 L 39 -26 L 34 -18 L 38 -8 L 46 -5 L 46 9 L 37 12 L 32 22 L 38 30 L 28 39 L 20 34 L 10 38 L 7 46 L -7 46 L -10 37 L -20 33 L -28 39 L -38 29 L -32 21 L -36 11 L -45 8 L -45 -7 L -36 -10 L -31 -20 L -37 -28 L -27 -37 L -19 -32 L -10 -36 Z" fill="rgba(8, 25, 61, 0.25)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.4" stroke-linejoin="round"/>
              <circle cx="0" cy="0" r="24" fill="url(#${prefix}HatchLight)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.4"/>
              <circle cx="0" cy="0" r="10" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="2"/>
              <line x1="-30" y1="0" x2="30" y2="0" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1"/>
              <line x1="0" y1="-30" x2="0" y2="30" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1"/>
            </g>
            <g transform="translate(56, 32)">
              <g class="gear-ccw">
                <path d="M -5 -26 L 5 -26 L 7 -20 L 14 -17 L 19 -20 L 25 -14 L 21 -9 L 23 -3 L 28 -1 L 28 7 L 22 9 L 19 15 L 23 20 L 17 26 L 11 22 L 5 24 L 3 29 L -5 29 L -7 23 L -13 20 L -18 24 L -24 18 L -20 12 L -22 6 L -27 4 L -27 -4 L -21 -6 L -18 -13 L -22 -18 L -16 -24 L -10 -20 L -5 -22 Z" fill="rgba(8, 25, 61, 0.25)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="2" stroke-linejoin="round"/>
                <circle cx="0" cy="1.5" r="8.5" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.5"/>
                <line x1="-16" y1="1.5" x2="16" y2="1.5" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="0.9"/>
              </g>
            </g>
          </g>

          <!-- 7. Interactive Morphing Shape (Rectangle -> Circle -> Square) -->
          <g class="hero-sketch-interactive sketch-morph-shape" data-interactive="shape" data-tooltip="test" data-shape-state="0" transform="translate(535, 510) scale(0.68)" role="button" tabindex="0" title="test">
            <rect x="-42" y="-30" width="84" height="60" fill="transparent"/>
            <g class="shape-body-group">
              <g class="shape-state-rect">
                <rect x="-38" y="-18" width="76" height="36" rx="2" fill="rgba(8, 25, 61, 0.18)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="2" stroke-linejoin="round"/>
                <rect x="-28" y="-10" width="56" height="20" rx="1" fill="none" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.2" stroke-dasharray="4 3"/>
                <line x1="-30" y1="18" x2="-30" y2="10" style="stroke: var(--accent-green, #800020)" stroke-width="1.4"/>
                <line x1="0" y1="18" x2="0" y2="8" style="stroke: var(--accent-green, #800020)" stroke-width="1.6"/>
                <line x1="30" y1="18" x2="30" y2="10" style="stroke: var(--accent-green, #800020)" stroke-width="1.4"/>
              </g>
              <g class="shape-state-circle" style="display:none;">
                <circle cx="0" cy="0" r="25" fill="rgba(8, 25, 61, 0.18)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="2"/>
                <circle cx="0" cy="0" r="16" fill="none" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.2" stroke-dasharray="3 3"/>
                <circle cx="0" cy="0" r="4" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="1.4"/>
                <line x1="-28" y1="0" x2="28" y2="0" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
                <line x1="0" y1="-28" x2="0" y2="28" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
              </g>
              <g class="shape-state-square" style="display:none;">
                <rect x="-24" y="-24" width="48" height="48" rx="2" fill="rgba(8, 25, 61, 0.18)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="2"/>
                <rect x="-16" y="-16" width="32" height="32" rx="1" fill="none" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.2" stroke-dasharray="3 3"/>
                <line x1="-24" y1="-24" x2="24" y2="24" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
                <line x1="-24" y1="24" x2="24" y2="-24" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
              </g>
            </g>
          </g>

          <!-- 3. Interactive Growth Graph (Click to animate) -->
          <g class="hero-sketch-interactive sketch-graph" data-interactive="graph" data-tooltip="Grow" transform="translate(680, 494) scale(0.72)" role="button" tabindex="0" title="Grow">
            <rect x="-80" y="-36" width="135" height="100" fill="transparent"/>
            <polyline points="-42,28 -42,-28 -42,28 32,28" fill="none" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.5"/>
            <polyline class="graph-trend-line" points="-35,18 -14,6 3,12 26,-18" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
            <polyline class="graph-arrowhead" points="17,-18 26,-18 26,-9" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="2.2" stroke-linecap="round"/>
            <circle class="graph-node node-1" cx="-14" cy="6" r="2.8" style="fill: var(--ink-primary, #f3f1e2)"/>
            <circle class="graph-node node-2" cx="3" cy="12" r="2.8" style="fill: var(--ink-primary, #f3f1e2)"/>
          </g>

          <!-- 4. Interactive Rocket (Click to blast fire) -->
          <g class="hero-sketch-interactive sketch-rocket" data-interactive="rocket" data-tooltip="Ship the product" transform="translate(738, 452) scale(0.72) rotate(-36)" role="button" tabindex="0" title="Ship the product">
            <rect x="-25" y="-45" width="50" height="110" fill="transparent"/>
            <g class="rocket-body-group">
              <path d="M 0 -22 C 9 -10, 10 6, 6 18 L -6 18 C -10 6, -9 -10, 0 -22 Z" fill="rgba(8, 25, 61, 0.35)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2"/>
              <circle cx="0" cy="-2" r="3.5" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="1.5"/>
              <path d="M -7 10 L -14 20 L -6 17 M 7 10 L 14 20 L 6 17" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.6"/>
              <!-- Rocket booster flame -->
              <g class="rocket-thruster-fire">
                <path class="flame-outer" d="M -5 18 Q 0 32 -6 48 Q 0 40 0 54 Q 0 40 6 48 Q 0 32 5 18 Z" fill="#f97316" stroke="#ef4444" stroke-width="1.2"/>
                <path class="flame-inner" d="M -2 18 Q 0 28 -3 38 Q 0 30 0 42 Q 0 30 3 38 Q 0 28 2 18 Z" fill="#fef08a"/>
                <circle cx="-2" cy="40" r="1.5" fill="#fef08a" class="flame-spark spark-1"/>
                <circle cx="2" cy="44" r="1.2" fill="#fbbf24" class="flame-spark spark-2"/>
              </g>
            </g>
          </g>
        </g>
      `;
    }

    return `
      <g class="innovation-sketches sketches-desktop">
        <!-- Sketchbook blueprint guidelines connecting idea -> engineering -> growth -->
        <path d="M 650 370 Q 950 130 1350 252" fill="none" style="stroke: var(--grid-color, #2b4c8a)" stroke-width="1.2" stroke-dasharray="6 8"/>
        <circle cx="1015" cy="225" r="88" fill="none" style="stroke: var(--grid-color, #2b4c8a)" stroke-width="0.95" stroke-dasharray="3 6"/>
        <circle cx="1295" cy="250" r="112" fill="none" style="stroke: var(--grid-color, #2b4c8a)" stroke-width="0.85" stroke-dasharray="2 7"/>

        <!-- 1. Interactive Idea Lightbulb (Click to turn on/off) -->
        <g class="hero-sketch-interactive sketch-bulb" data-interactive="bulb" data-tooltip="Think" transform="translate(725, 252)" role="button" tabindex="0" title="Think">
          <circle cx="0" cy="-6" r="62" fill="transparent"/>
          <!-- Bright golden yellow glow & rays fade smoothly as bulb switches off -->
          <g class="bulb-on-layer">
            <circle cx="0" cy="-10" r="64" fill="url(#${prefix}BulbGlow)"/>
            <path d="M 0 -42 C -23 -42, -35 -21, -26 -2 C -20 11, -14 18, -14 28 L 14 28 C 14 18, 20 11, 26 -2 C 35 -21, 23 -42, 0 -42 Z" fill="#facc15" fill-opacity="0.22"/>
            <line x1="0" y1="-63" x2="0" y2="-50" stroke="#facc15" stroke-width="2.6" stroke-linecap="round"/>
            <line x1="-40" y1="-46" x2="-30" y2="-37" stroke="#fef08a" stroke-width="2.2" stroke-linecap="round"/>
            <line x1="40" y1="-46" x2="30" y2="-37" stroke="#fef08a" stroke-width="2.2" stroke-linecap="round"/>
            <line x1="-52" y1="-12" x2="-40" y2="-12" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>
            <line x1="52" y1="-12" x2="40" y2="-12" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>
            <line x1="-36" y1="14" x2="-27" y2="8" stroke="#fef08a" stroke-width="1.6" stroke-linecap="round"/>
            <line x1="36" y1="14" x2="27" y2="8" stroke="#fef08a" stroke-width="1.6" stroke-linecap="round"/>
          </g>

          <!-- Outer pencil-drawn bulb glass & base -->
          <path d="M 0 -42 C -23 -42, -35 -21, -26 -2 C -20 11, -14 18, -14 28 L 14 28 C 14 18, 20 11, 26 -2 C 35 -21, 23 -42, 0 -42 Z" fill="rgba(11, 31, 75, 0.14)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.6"/>
          <path d="M -18 -24 Q -10 -33 2 -32" fill="none" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.1" stroke-linecap="round"/>

          <!-- Illuminated filament vs unlit wire filament -->
          <g class="bulb-filament-on">
            <path d="M -8 14 L -6 -6 C -6 -13, 6 -13, 6 -6 L 8 14" fill="none" stroke="#facc15" stroke-width="2.6" stroke-linecap="round"/>
            <path d="M -5 -7 L 0 -1 L 5 -7" fill="none" stroke="#fffbeb" stroke-width="1.8"/>
          </g>
          <g class="bulb-filament-off">
            <path d="M -8 14 L -6 -6 C -6 -13, 6 -13, 6 -6 L 8 14" fill="none" style="stroke: var(--ink-muted, #5b7eb8)" stroke-width="1.3" stroke-linecap="round"/>
            <path d="M -5 -7 L 0 -1 L 5 -7" fill="none" style="stroke: var(--ink-subtle, #5b7eb8)" stroke-width="1"/>
          </g>

          <rect x="-12" y="28" width="24" height="14" rx="2" fill="url(#${prefix}HatchDense)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2"/>
          <line x1="-12" y1="35" x2="12" y2="35" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.1"/>
          <path d="M -7 42 L 7 42 L 4 48 L -4 48 Z" fill="none" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.5"/>
        </g>

        <!-- 2. Interactive Interlocking Gears (Click to toggle rotating on/off) -->
        <g class="hero-sketch-interactive sketch-gears" data-interactive="gears" data-tooltip="Execute" transform="translate(1015, 225)" role="button" tabindex="0" title="Execute">
          <rect x="-55" y="-55" width="150" height="120" fill="transparent"/>
          <!-- Primary 10-tooth gear -->
          <g class="gear-cw">
            <path d="M -8 -44 L 8 -44 L 11 -35 L 22 -30 L 30 -35 L 39 -26 L 34 -18 L 38 -8 L 46 -5 L 46 9 L 37 12 L 32 22 L 38 30 L 28 39 L 20 34 L 10 38 L 7 46 L -7 46 L -10 37 L -20 33 L -28 39 L -38 29 L -32 21 L -36 11 L -45 8 L -45 -7 L -36 -10 L -31 -20 L -37 -28 L -27 -37 L -19 -32 L -10 -36 Z" fill="rgba(8, 25, 61, 0.22)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.3" stroke-linejoin="round"/>
            <circle cx="0" cy="0" r="24" fill="url(#${prefix}HatchLight)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.4"/>
            <circle cx="0" cy="0" r="10" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="2"/>
            <line x1="-32" y1="0" x2="32" y2="0" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1" stroke-dasharray="4 3"/>
            <line x1="0" y1="-32" x2="0" y2="32" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1" stroke-dasharray="4 3"/>
            <circle cx="16" cy="0" r="2.2" style="fill: var(--ink-primary, #f3f1e2)"/>
            <circle cx="-16" cy="0" r="2.2" style="fill: var(--ink-primary, #f3f1e2)"/>
            <circle cx="0" cy="16" r="2.2" style="fill: var(--ink-primary, #f3f1e2)"/>
            <circle cx="0" cy="-16" r="2.2" style="fill: var(--ink-primary, #f3f1e2)"/>
          </g>

          <!-- Secondary 8-tooth pinion gear -->
          <g transform="translate(56, 33)">
            <g class="gear-ccw">
              <path d="M -5 -26 L 5 -26 L 7 -20 L 14 -17 L 19 -20 L 25 -14 L 21 -9 L 23 -3 L 28 -1 L 28 7 L 22 9 L 19 15 L 23 20 L 17 26 L 11 22 L 5 24 L 3 29 L -5 29 L -7 23 L -13 20 L -18 24 L -24 18 L -20 12 L -22 6 L -27 4 L -27 -4 L -21 -6 L -18 -13 L -22 -18 L -16 -24 L -10 -20 L -5 -22 Z" fill="rgba(8, 25, 61, 0.2)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.9" stroke-linejoin="round"/>
              <circle cx="0" cy="1.5" r="9" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.5"/>
              <line x1="-17" y1="1.5" x2="17" y2="1.5" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="0.9"/>
              <line x1="0" y1="-15.5" x2="0" y2="18.5" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="0.9"/>
            </g>
          </g>
        </g>

        <!-- 3. Interactive Upward Growth Graph (Click to animate trajectory) -->
        <g class="hero-sketch-interactive sketch-graph" data-interactive="graph" data-tooltip="Grow" transform="translate(1285, 272)" role="button" tabindex="0" title="Grow">
          <rect x="-80" y="-36" width="135" height="100" fill="transparent"/>
          <polyline points="-72,56 -72,-32 -72,56 48,56" fill="none" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.7" stroke-linecap="round"/>
          <line x1="-76" y1="26" x2="-68" y2="26" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.1"/>
          <line x1="-76" y1="-4" x2="-68" y2="-4" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.1"/>
          <polyline class="graph-trend-line" points="-64,44 -34,26 -10,33 18,4 42,-24" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <polyline class="graph-arrowhead" points="30,-24 42,-24 42,-12" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle class="graph-node node-1" cx="-34" cy="26" r="3" style="fill: var(--ink-primary, #f3f1e2)"/>
          <circle class="graph-node node-2" cx="18" cy="4" r="3" style="fill: var(--ink-primary, #f3f1e2)"/>
        </g>

        <!-- 6. Interactive Startup Rocket (Click to blast booster fire) -->
        <g class="hero-sketch-interactive sketch-rocket" data-interactive="rocket" data-tooltip="Ship the product" transform="translate(1349, 220) rotate(-38)" role="button" tabindex="0" title="Ship the product">
          <rect x="-25" y="-45" width="50" height="110" fill="transparent"/>
          <g class="rocket-body-group">
            <path d="M 0 -36 C 14 -16, 15 10, 9 28 L -9 28 C -15 10, -14 -16, 0 -36 Z" fill="rgba(8, 25, 61, 0.35)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.3"/>
            <path d="M -8 -10 Q 0 -14 8 -10" fill="none" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.2"/>
            <circle cx="0" cy="0" r="5.5" fill="rgba(6, 20, 49, 0.6)" style="stroke: var(--accent-green, #800020)" stroke-width="1.6"/>
            <path d="M -10 14 L -20 31 L -8 26 M 10 14 L 20 31 L 8 26" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.9" stroke-linejoin="round"/>
            <path d="M -5 28 L 0 42 L 5 28" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="1.8" stroke-linecap="round"/>
            <path d="M -3 46 C -9 56, 7 62, -2 74" fill="none" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.1" stroke-dasharray="3 3"/>
            <!-- Animated Rocket Thruster Flame Plume -->
            <g class="rocket-thruster-fire">
              <path class="flame-outer" d="M -6 28 Q 0 44 -8 68 Q 0 54 0 76 Q 0 54 8 68 Q 0 44 6 28 Z" fill="#f97316" stroke="#ef4444" stroke-width="1.4"/>
              <path class="flame-inner" d="M -3 28 Q 0 40 -4 54 Q 0 44 0 60 Q 0 44 4 54 Q 0 40 3 28 Z" fill="#fef08a"/>
              <circle cx="-3" cy="56" r="2" fill="#fef08a" class="flame-spark spark-1"/>
              <circle cx="3" cy="62" r="1.6" fill="#fbbf24" class="flame-spark spark-2"/>
              <circle cx="0" cy="74" r="2.2" fill="#ef4444" class="flame-spark spark-3"/>
            </g>
          </g>
        </g>

        <!-- 5. Interactive Startup Growth Sprout (Click to bend and say hi for 900ms) -->
        <g class="hero-sketch-interactive sketch-plant" data-interactive="plant" data-tooltip="plan" transform="translate(868, 435)" role="button" tabindex="0" title="plan">
          <rect x="-35" y="-52" width="70" height="85" fill="transparent"/>
          <path d="M -34 26 Q 0 18 34 26" fill="none" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.7" stroke-linecap="round"/>
          <g class="plant-stem-wrap">
            <path d="M 0 22 C -2 4, 2 -14, 0 -30" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.2" stroke-linecap="round"/>
            <path d="M 0 -8 C -18 -14, -28 -30, -12 -38 C 0 -42, 4 -24, 0 -8 Z" fill="rgba(128, 0, 32, 0.16)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.9"/>
            <path d="M 0 -16 C 18 -24, 30 -38, 15 -45 C 2 -49, -2 -30, 0 -16 Z" fill="rgba(128, 0, 32, 0.16)" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.9"/>
            <line x1="-12" y1="-26" x2="-2" y2="-13" style="stroke: var(--accent-green, #800020)" stroke-width="1.3"/>
            <line x1="14" y1="-33" x2="2" y2="-20" style="stroke: var(--accent-green, #800020)" stroke-width="1.3"/>
          </g>
        </g>

        <!-- 7. Interactive Morphing Shape (Click to change Rectangle -> Circle -> Square -> Rectangle) -->
        <g class="hero-sketch-interactive sketch-morph-shape" data-interactive="shape" data-tooltip="test" data-shape-state="0" transform="translate(1165, 422)" role="button" tabindex="0" title="test">
          <rect x="-42" y="-30" width="84" height="60" fill="transparent"/>
          <g class="shape-body-group">
            <!-- State 0: Normal Drafting Rectangle (Default) -->
            <g class="shape-state-rect">
              <rect x="-38" y="-18" width="76" height="36" rx="2" fill="rgba(8, 25, 61, 0.18)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="2" stroke-linejoin="round"/>
              <rect x="-28" y="-10" width="56" height="20" rx="1" fill="none" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.2" stroke-dasharray="4 3"/>
              <line x1="-30" y1="18" x2="-30" y2="10" style="stroke: var(--accent-green, #800020)" stroke-width="1.4"/>
              <line x1="-15" y1="18" x2="-15" y2="12" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
              <line x1="0" y1="18" x2="0" y2="8" style="stroke: var(--accent-green, #800020)" stroke-width="1.6"/>
              <line x1="15" y1="18" x2="15" y2="12" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
              <line x1="30" y1="18" x2="30" y2="10" style="stroke: var(--accent-green, #800020)" stroke-width="1.4"/>
            </g>
            <!-- State 1: Compass Drafting Circle -->
            <g class="shape-state-circle" style="display:none;">
              <circle cx="0" cy="0" r="25" fill="rgba(8, 25, 61, 0.18)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="2"/>
              <circle cx="0" cy="0" r="16" fill="none" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.2" stroke-dasharray="3 3"/>
              <circle cx="0" cy="0" r="4" fill="none" style="stroke: var(--accent-green, #800020)" stroke-width="1.4"/>
              <line x1="-28" y1="0" x2="28" y2="0" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
              <line x1="0" y1="-28" x2="0" y2="28" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
            </g>
            <!-- State 2: Architectural Drafting Square -->
            <g class="shape-state-square" style="display:none;">
              <rect x="-24" y="-24" width="48" height="48" rx="2" fill="rgba(8, 25, 61, 0.18)" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="2"/>
              <rect x="-16" y="-16" width="32" height="32" rx="1" fill="none" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1.2" stroke-dasharray="3 3"/>
              <line x1="-24" y1="-24" x2="24" y2="24" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
              <line x1="-24" y1="24" x2="24" y2="-24" style="stroke: var(--accent-green, #800020)" stroke-width="1.2"/>
            </g>
          </g>
        </g>
      </g>
    `;
  }

  function createPencilBridge(isMobile, prefix) {
    const width = isMobile ? 800 : 1600;
    const railY = isMobile ? 678 : 674;
    const deckBottom = railY + 22;
    const waterY = isMobile ? 746 : 758;
    const pierBottom = waterY + 56;
    const pierPositions = isMobile ? [52, 400, 748] : [112, 456, 800, 1144, 1488];

    // Individual hand-drawn wooden sleepers along the rails
    const sleepers = [];
    const step = isMobile ? 16 : 20;
    for (let sx = 4; sx < width; sx += step) {
      const jitter = ((sx * 7) % 3) - 1;
      sleepers.push(`<line x1="${sx}" y1="${railY - 1}" x2="${sx + 9}" y2="${railY + 5 + jitter * 0.4}" style="stroke: var(--ink-muted, #c5d4f0)" stroke-width="1.5" stroke-linecap="round"/>`);
    }

    // Subtle background handrail posts (thin stroke)
    const railPosts = [];
    for (let px = 28; px < width; px += (isMobile ? 48 : 52)) {
      railPosts.push(`<line x1="${px}" y1="${railY - 13}" x2="${px}" y2="${railY}" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="0.95" stroke-opacity="0.62"/>`);
    }

    // Arched viaduct spans & diagonal truss struts
    const arches = [];
    for (let i = 0; i < pierPositions.length - 1; i++) {
      const x1 = pierPositions[i] + 18;
      const x2 = pierPositions[i + 1] - 18;
      const mid = (x1 + x2) / 2;
      const archCrownY = deckBottom + 10;
      const archSpringY = waterY + 12;

      const struts = [];
      const strutCount = isMobile ? 6 : 8;
      const ctrlY = 2 * archCrownY - archSpringY;
      for (let s = 1; s < strutCount; s++) {
        const t = s / strutCount;
        const sx = x1 + (x2 - x1) * t;
        const sy = (1 - t) * (1 - t) * archSpringY + 2 * (1 - t) * t * ctrlY + t * t * archSpringY;
        struts.push(`<line x1="${sx.toFixed(1)}" y1="${deckBottom}" x2="${sx.toFixed(1)}" y2="${sy.toFixed(1)}" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.25"/>`);
        if (s < strutCount - 1) {
          const tNext = (s + 1) / strutCount;
          const sxNext = x1 + (x2 - x1) * tNext;
          const syNext = (1 - tNext) * (1 - tNext) * archSpringY + 2 * (1 - tNext) * tNext * ctrlY + tNext * tNext * archSpringY;
          struts.push(`<line x1="${sx.toFixed(1)}" y1="${deckBottom}" x2="${sxNext.toFixed(1)}" y2="${syNext.toFixed(1)}" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="0.85" stroke-opacity="0.72"/>`);
        }
      }

      arches.push(`
        <g class="bridge-arch-span">
          ${struts.join('')}
          <path d="M ${x1} ${archSpringY} Q ${mid} ${ctrlY} ${x2} ${archSpringY}" fill="none" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.9" stroke-linecap="round"/>
          <path d="M ${x1 + 5} ${archSpringY} Q ${mid} ${ctrlY + 13} ${x2 - 5} ${archSpringY}" fill="none" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.5" stroke-linecap="round"/>
        </g>
      `);
    }

    // Structural supporting piers descending into the water
    const piers = pierPositions.map((px) => `
      <g class="bridge-pier">
        <path d="M ${px - 19} ${deckBottom} L ${px - 23} ${pierBottom} L ${px + 23} ${pierBottom} L ${px + 19} ${deckBottom} Z" style="fill: var(--bridge-fill, #07173b); stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.3"/>
        <path d="M ${px + 4} ${deckBottom + 2} L ${px + 20} ${pierBottom - 2} L ${px + 18} ${deckBottom + 2} Z" fill="url(#${prefix}HatchDense)"/>
        <rect x="${px - 23}" y="${deckBottom - 2}" width="46" height="8" style="fill: var(--bridge-fill, #0b1f4b); stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.8"/>
        <line x1="${px - 18}" y1="${deckBottom + 24}" x2="${px + 18}" y2="${deckBottom + 24}" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.1"/>
        <line x1="${px - 20}" y1="${deckBottom + 50}" x2="${px + 20}" y2="${deckBottom + 50}" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.1"/>
        <line x1="${px}" y1="${deckBottom + 8}" x2="${px}" y2="${pierBottom - 4}" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1" stroke-dasharray="6 4"/>
      </g>
    `).join('');

    const leftBankW = pierPositions[0] - 18;
    const rightBankX = pierPositions[pierPositions.length - 1] + 18;
    const signalX = isMobile ? 732 : 1456;

    return `
      <g class="pencil-bridge">
        <!-- Left & Right masonry abutments -->
        <path d="M 0 ${deckBottom} L ${leftBankW} ${deckBottom} L ${leftBankW + 10} ${pierBottom} L 0 ${pierBottom} Z" style="fill: var(--bridge-fill, #07173b); stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.3"/>
        <path d="M 0 ${deckBottom + 4} L ${leftBankW - 4} ${deckBottom + 4} L ${leftBankW} ${pierBottom - 6} L 0 ${pierBottom - 6} Z" fill="url(#${prefix}HatchDense)"/>
        <path d="M ${rightBankX} ${deckBottom} L ${width} ${deckBottom} L ${width} ${pierBottom} L ${rightBankX - 10} ${pierBottom} Z" style="fill: var(--bridge-fill, #07173b); stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.3"/>
        <path d="M ${rightBankX + 4} ${deckBottom + 4} L ${width} ${deckBottom + 4} L ${width} ${pierBottom - 6} L ${rightBankX} ${pierBottom - 6} Z" fill="url(#${prefix}HatchDense)"/>

        <!-- Arches & Piers -->
        ${arches.join('')}
        ${piers}

        <!-- Background parapet safety railing -->
        <line x1="0" y1="${railY - 13}" x2="${width}" y2="${railY - 13}" style="stroke: var(--ink-subtle, #7ca3e6)" stroke-width="1" stroke-opacity="0.65"/>
        ${railPosts.join('')}

        <!-- 2. Interactive Railway Signal Gantry (Click to stop/run train) -->
        <g class="hero-sketch-interactive sketch-signal" data-interactive="signal" transform="translate(${signalX}, ${railY})" role="button" tabindex="0" title="Click signal: Red stops train, Green starts train">
          <rect x="-16" y="-102" width="36" height="112" fill="transparent"/>
          <line x1="0" y1="0" x2="0" y2="-92" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2"/>
          <line x1="-6" y1="0" x2="-6" y2="-84" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1"/>
          <line x1="-6" y1="-20" x2="0" y2="-20" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="0.9"/>
          <line x1="-6" y1="-40" x2="0" y2="-40" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="0.9"/>
          <line x1="-6" y1="-60" x2="0" y2="-60" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="0.9"/>
          <rect x="-4" y="-96" width="14" height="24" rx="2" fill="#061431" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.6"/>
          <!-- Green lamp (top, default lit) -->
          <circle class="signal-lamp-green" cx="3" cy="-89" r="3.6" fill="#22c55e" style="filter: drop-shadow(0 0 5px rgba(34, 197, 94, 0.9));"/>
          <circle class="signal-halo-green" cx="3" cy="-89" r="6" fill="none" stroke="rgba(34, 197, 94, 0.4)" stroke-width="1"/>
          <!-- Red lamp (bottom, default unlit) -->
          <circle class="signal-lamp-red" cx="3" cy="-78" r="3.6" fill="#3b1111"/>
          <circle class="signal-halo-red" cx="3" cy="-78" r="6" fill="none" stroke="transparent" stroke-width="1"/>
        </g>

        <!-- Main horizontal bridge deck girder -->
        <rect x="0" y="${railY + 4}" width="${width}" height="18" style="fill: var(--bridge-fill, #08193d); stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.4"/>
        <rect x="0" y="${railY + 7}" width="${width}" height="12" fill="url(#${prefix}HatchLight)"/>
        <line x1="0" y1="${railY + 13}" x2="${width}" y2="${railY + 13}" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1" stroke-dasharray="18 8"/>

        <!-- Sleepers/ties & double steel rails -->
        ${sleepers.join('')}
        <line x1="0" y1="${railY}" x2="${width}" y2="${railY}" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="2.5"/>
        <line x1="0" y1="${railY + 3.2}" x2="${width}" y2="${railY + 3.2}" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.3"/>
      </g>
    `;
  }

  function createPencilTrain(isMobile, prefix) {
    const railY = isMobile ? 678 : 674;
    const coachW = isMobile ? 72 : 118;
    const coachH = isMobile ? 40 : 56;
    const gap = isMobile ? 6 : 8;
    const pitch = coachW + gap;

    // Special open-air observation welcome coach at the absolute rear
    const welcomeCoachX = -pitch;
    const welcomeCoachHtml = createOpenWelcomeCoach({ x: welcomeCoachX, railY, width: coachW, height: coachH, prefix, isMobile });
    const rearCouplerHtml = createCoupler(welcomeCoachX + coachW, railY, gap, isMobile);

    // 7 passenger coaches + 1 locomotive present at ALL times
    const coaches = [];
    const couplers = [];
    for (let i = 0; i < 7; i++) {
      const cx = i * pitch;
      coaches.push(createPassengerCoach({ x: cx, railY, width: coachW, height: coachH, prefix, isMobile, coachIndex: i }));
      couplers.push(createCoupler(cx + coachW, railY, gap, isMobile));
    }
    const locoX = 7 * pitch;
    const locoScale = isMobile ? 0.54 : 0.78;

    return `
      <g class="pencil-train-track">
        <g class="pencil-train-mover" data-train-mover="${isMobile ? 'mobile' : 'desktop'}">
          ${welcomeCoachHtml}
          ${rearCouplerHtml}
          ${coaches.join('')}
          ${couplers.join('')}
          ${createLocomotive({ x: locoX, railY, scale: locoScale, prefix })}
        </g>
      </g>
    `;
  }

  function buildPeriodicWavePath(periodWidth, cycles, baseY, amp, stepCurve) {
    const totalW = periodWidth * 2;
    const segW = periodWidth / cycles;
    let d = `M 0 ${baseY}`;
    for (let x = 0; x < totalW; x += segW) {
      const midX = x + segW * 0.5;
      const endX = x + segW;
      const yPeak = (baseY - amp).toFixed(1);
      const yTrough = (baseY + amp).toFixed(1);
      d += ` Q ${(x + segW * 0.25).toFixed(1)} ${yPeak}, ${midX.toFixed(1)} ${baseY}`;
      d += ` Q ${(x + segW * 0.75).toFixed(1)} ${stepCurve ? (baseY + amp * 1.1).toFixed(1) : yTrough}, ${endX.toFixed(1)} ${baseY}`;
    }
    return d;
  }

  function createAnimatedWater(isMobile, prefix) {
    const width = isMobile ? 800 : 1600;
    const waterY = isMobile ? 746 : 758;
    const height = isMobile ? 920 : 1000;
    const pierPositions = isMobile ? [52, 400, 748] : [112, 456, 800, 1144, 1488];
    const sunX = isMobile ? 692 : 1435;

    const pierReflections = pierPositions.map((px) => `
      <g opacity="0.34">
        <line x1="${px - 14}" y1="${waterY + 4}" x2="${px - 16}" y2="${waterY + 72}" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.3" stroke-dasharray="7 5"/>
        <line x1="${px}" y1="${waterY + 6}" x2="${px}" y2="${waterY + 96}" style="stroke: var(--ink-primary, #f3f1e2)" stroke-width="1.1" stroke-dasharray="10 6"/>
        <line x1="${px + 14}" y1="${waterY + 4}" x2="${px + 16}" y2="${waterY + 68}" style="stroke: var(--ink-muted, #9cb8ea)" stroke-width="1.3" stroke-dasharray="6 6"/>
      </g>
    `).join('');

    const w1 = buildPeriodicWavePath(width, isMobile ? 5 : 8, waterY + 24, 5.5, false);
    const w2 = buildPeriodicWavePath(width, isMobile ? 4 : 7, waterY + 56, 7.5, true);
    const w3 = buildPeriodicWavePath(width, isMobile ? 3 : 6, waterY + 96, 9, false);
    const w4 = buildPeriodicWavePath(width, isMobile ? 4 : 5, waterY + 138, 6.5, true);

    const ripplesA = [];
    const ripplesB = [];
    for (let rx = 35; rx < width * 2; rx += (isMobile ? 95 : 110)) {
      ripplesA.push(`<line x1="${rx}" y1="${waterY + 40}" x2="${rx + 28}" y2="${waterY + 40}" style="stroke: var(--water-wave-b, #c5d4f0)" stroke-width="1.05" stroke-opacity="0.52" stroke-linecap="round"/>`);
      ripplesB.push(`<line x1="${rx + 40}" y1="${waterY + 116}" x2="${rx + 74}" y2="${waterY + 116}" stroke="#800020" stroke-width="1.15" stroke-opacity="0.44" stroke-linecap="round"/>`);
    }

    return `
      <g class="animated-water" clip-path="url(#${prefix}WaterClip)">
        <!-- Night & Daylight Water Bodies (smoothly crossfaded via opacity) -->
        <rect x="0" y="${waterY}" width="${width}" height="${height - waterY}" fill="url(#${prefix}WaterNightGrad)"/>
        <rect class="water-day-layer" x="0" y="${waterY}" width="${width}" height="${height - waterY}" fill="url(#${prefix}WaterDayGrad)"/>

        <!-- Warm sunrise/daylight sun reflection shimmering on the water -->
        <g class="water-sun-reflection">
          <ellipse cx="${sunX}" cy="${waterY + 12}" rx="${isMobile ? 85 : 155}" ry="${isMobile ? 75 : 110}" fill="url(#${prefix}WaterSunShimmer)"/>
          <line x1="${sunX - 48}" y1="${waterY + 18}" x2="${sunX + 48}" y2="${waterY + 18}" stroke="#fef3c7" stroke-width="2" stroke-opacity="0.7" stroke-linecap="round"/>
          <line x1="${sunX - 34}" y1="${waterY + 34}" x2="${sunX + 34}" y2="${waterY + 34}" stroke="#fde68a" stroke-width="1.6" stroke-opacity="0.6" stroke-linecap="round"/>
          <line x1="${sunX - 20}" y1="${waterY + 52}" x2="${sunX + 20}" y2="${waterY + 52}" stroke="#fef3c7" stroke-width="1.3" stroke-opacity="0.48" stroke-linecap="round"/>
        </g>

        <!-- Waterline sketch horizon -->
        <line x1="0" y1="${waterY}" x2="${width}" y2="${waterY}" style="stroke: var(--water-wave-b, #9cb8ea)" stroke-width="1.8" stroke-opacity="0.85"/>

        <!-- Bridge pier reflections -->
        ${pierReflections}

        <!-- Subtle moving train reflection synchronized via JS rAF -->
        <g class="water-train-reflection-wrap" opacity="0.22">
          <g class="pencil-train-mover" data-train-refl="${isMobile ? 'mobile' : 'desktop'}">
            <rect x="${isMobile ? -78 : -126}" y="${waterY + 12}" width="${isMobile ? 730 : 1170}" height="9" rx="4" style="fill: var(--water-wave-b, #9cb8ea)" opacity="0.35"/>
            <line x1="${isMobile ? -72 : -120}" y1="${waterY + 25}" x2="${isMobile ? 730 : 1170}" y2="${waterY + 25}" stroke="#800020" stroke-width="1.3" stroke-dasharray="16 12"/>
          </g>
        </g>

        <!-- Layer 1: Distant slow left-to-right waves -->
        <g class="water-wave-bob wave-bob-1">
          <g class="water-wave-layer ${isMobile ? 'wave-ltr-mobile-1' : 'wave-ltr-desktop-1'}">
            <path d="${w1}" fill="none" style="stroke: var(--water-wave-a, #6892d8)" stroke-width="1.25" stroke-opacity="0.76"/>
          </g>
        </g>

        <!-- Layer 2: Mid-water right-to-left waves + pencil ripple dashes -->
        <g class="water-wave-bob wave-bob-2">
          <g class="water-wave-layer ${isMobile ? 'wave-rtl-mobile-2' : 'wave-rtl-desktop-2'}">
            <path d="${w2}" fill="none" style="stroke: var(--water-wave-b, #9cb8ea)" stroke-width="1.65" stroke-opacity="0.82"/>
            ${ripplesA.join('')}
          </g>
        </g>

        <!-- Layer 3: Foreground left-to-right waves -->
        <g class="water-wave-bob wave-bob-3">
          <g class="water-wave-layer ${isMobile ? 'wave-ltr-mobile-3' : 'wave-ltr-desktop-3'}">
            <path d="${w3}" fill="none" style="stroke: var(--water-wave-c, #c5d4f0)" stroke-width="1.9" stroke-opacity="0.68"/>
            ${ripplesB.join('')}
          </g>
        </g>

        <!-- Layer 4: Lower deep-water current lines -->
        <g class="water-wave-layer ${isMobile ? 'wave-rtl-mobile-4' : 'wave-rtl-desktop-4'}">
          <path d="${w4}" fill="none" style="stroke: var(--water-wave-a, #537cc4)" stroke-width="1.35" stroke-opacity="0.62" stroke-dasharray="28 10"/>
        </g>
      </g>
    `;
  }


  function createJumpingCreatures(isMobile, prefix) {
    const waterY = isMobile ? 746 : 758;

    // Small Fish Component (Tailored for short, punchy 3-5 letter innovation words)
    function buildSmallFish(id, text, xOffset, yOffset, scale, delay) {
      const s = scale || 1;
      const d = delay || '0s';
      return `
        <g class="creature-bay creature-bay-small" transform="translate(${xOffset}, ${waterY + yOffset}) scale(${s})" style="--creature-delay: ${d};">
          <!-- Emerge Splash -->
          <g class="creature-splash splash-emerge" transform="translate(8, 0)">
            <ellipse cx="0" cy="0" rx="9" ry="2.6" fill="none" stroke="#800020" stroke-width="0.9" opacity="0.8"/>
            <line x1="-4" y1="-1" x2="-8" y2="-7" stroke="#f3f1e2" stroke-width="0.8" stroke-linecap="round"/>
            <line x1="4" y1="-1" x2="8" y2="-7" stroke="#f3f1e2" stroke-width="0.8" stroke-linecap="round"/>
          </g>
          <!-- Jumping Small Fish -->
          <g class="jumping-creature creature-small-fish" id="${prefix}Fish_${id}">
            <path d="M 30 0 C 20 -8, 8 -8, -14 -3 L -22 -8 L -18 0 L -22 8 L -14 3 C 8 8, 20 8, 30 0 Z" 
                  fill="#0c2456" stroke="var(--ink-primary, #f3f1e2)" stroke-width="1.5" stroke-linejoin="round"/>
            <!-- Fins -->
            <path d="M 2 -7 Q -3 -12 -7 -3" fill="none" stroke="var(--ink-primary, #f3f1e2)" stroke-width="1.2"/>
            <path d="M 6 4 Q 2 10 9 6" fill="none" stroke="#800020" stroke-width="1"/>
            <!-- Eye -->
            <circle cx="22" cy="-2" r="1.4" fill="#800020"/>
            <!-- Innovation Text Badge -->
            <rect x="-10.5" y="-5" width="21" height="10" rx="2" fill="#061431" fill-opacity="0.92" stroke="#800020" stroke-width="0.65"/>
            <text x="0" y="2.2" font-family="'Courier New', monospace, sans-serif" font-size="6" font-weight="800" text-anchor="middle" fill="#f3f1e2" letter-spacing="0.5">${text}</text>
          </g>
          <!-- Dive Splash -->
          <g class="creature-splash splash-dive" transform="translate(68, 0)">
            <ellipse cx="0" cy="0" rx="10" ry="2.8" fill="none" stroke="#800020" stroke-width="0.9" opacity="0.8"/>
            <line x1="-5" y1="-1" x2="-9" y2="-8" stroke="#f3f1e2" stroke-width="0.8" stroke-linecap="round"/>
            <line x1="5" y1="-1" x2="9" y2="-8" stroke="#f3f1e2" stroke-width="0.8" stroke-linecap="round"/>
          </g>
        </g>
      `;
    }

    // Dolphin Component (Tailored for medium innovation words)
    function buildDolphin(id, text, xOffset, yOffset, scale, delay) {
      const s = scale || 1;
      const d = delay || '0s';
      return `
        <g class="creature-bay creature-bay-dolphin" transform="translate(${xOffset}, ${waterY + yOffset}) scale(${s})" style="--creature-delay: ${d};">
          <!-- Emerge Splash -->
          <g class="creature-splash splash-emerge" transform="translate(14, 0)">
            <ellipse cx="0" cy="0" rx="15" ry="4" fill="none" stroke="#800020" stroke-width="1.1" opacity="0.85"/>
            <line x1="-7" y1="-1" x2="-14" y2="-11" stroke="#f3f1e2" stroke-width="1.1" stroke-linecap="round"/>
            <line x1="7" y1="-1" x2="14" y2="-11" stroke="#f3f1e2" stroke-width="1.1" stroke-linecap="round"/>
          </g>
          <!-- Leaping Dolphin -->
          <g class="jumping-creature creature-dolphin" id="${prefix}Dolphin_${id}">
            <path d="M 44 2 C 36 -7, 16 -16, -6 -16 C -28 -16, -44 -9, -58 -2 L -72 -13 L -65 -2 L -72 8 L -58 2 C -44 9, -22 14, 2 12 C 22 10, 36 6, 44 2 Z"
                  fill="#0a204d" stroke="var(--ink-primary, #f3f1e2)" stroke-width="1.9" stroke-linejoin="round"/>
            <!-- Dorsal Fin -->
            <path d="M 4 -16 Q -5 -27 -13 -14 Z" fill="#081a40" stroke="var(--ink-primary, #f3f1e2)" stroke-width="1.5"/>
            <!-- Pectoral Flipper -->
            <path d="M 12 7 Q 2 19 19 11 Z" fill="#061433" stroke="var(--ink-primary, #f3f1e2)" stroke-width="1.3"/>
            <!-- Eye & Snout -->
            <circle cx="32" cy="-2" r="1.7" fill="#800020"/>
            <path d="M 44 2 L 34 2" fill="none" stroke="var(--ink-primary, #f3f1e2)" stroke-width="0.9"/>
            <path d="M -42 1 C -18 7, 6 6, 24 3" fill="none" stroke="#7ca3e6" stroke-width="0.85" stroke-dasharray="3 2"/>
            <!-- Flank Text Badge -->
            <rect x="-23" y="-6.5" width="43" height="13" rx="3" fill="#061431" fill-opacity="0.9" stroke="#800020" stroke-width="0.85"/>
            <text x="-1.5" y="3" font-family="'Courier New', monospace, sans-serif" font-size="7.4" font-weight="800" text-anchor="middle" fill="#f3f1e2" letter-spacing="0.8">${text}</text>
          </g>
          <!-- Dive Splash -->
          <g class="creature-splash splash-dive" transform="translate(95, 0)">
            <ellipse cx="0" cy="0" rx="16" ry="4.2" fill="none" stroke="#800020" stroke-width="1.1" opacity="0.85"/>
            <line x1="-8" y1="-1" x2="-15" y2="-12" stroke="#f3f1e2" stroke-width="1.1" stroke-linecap="round"/>
            <line x1="8" y1="-1" x2="15" y2="-12" stroke="#f3f1e2" stroke-width="1.1" stroke-linecap="round"/>
          </g>
        </g>
      `;
    }

    if (isMobile) {
      return `
        <g class="jumping-creatures-group jumping-creatures-mobile">
          ${buildSmallFish('m1', 'IDEA', 140, 12, 0.85, '0s')}
          ${buildSmallFish('m2', 'BUILD', 270, 16, 0.85, '2.8s')}
          ${buildDolphin('m1', 'INNOVATE', 480, 10, 0.82, '1.6s')}
          ${buildSmallFish('m3', 'SHIP', 680, 14, 0.85, '4.6s')}
        </g>
      `;
    } else {
      return `
        <g class="jumping-creatures-group jumping-creatures-desktop">
          ${buildSmallFish('d1', 'IDEA', 230, 8, 1.0, '0.4s')}
          ${buildSmallFish('d2', 'CODE', 350, 10, 0.95, '2.9s')}
          ${buildSmallFish('d3', 'BUILD', 520, 8, 1.0, '1.6s')}
          ${buildDolphin('d1', 'INNOVATE', 680, 6, 1.0, '2.2s')}
          ${buildDolphin('d2', 'VENTURE', 980, 6, 1.0, '4.6s')}
          ${buildSmallFish('d4', 'SHIP', 1440, 10, 1.0, '3.8s')}
        </g>
      `;
    }
  }

  function createEntrepreneurshipScene(isMobile) {
    const prefix = isMobile ? 'm' : 'd';
    const vb = isMobile ? '0 0 800 920' : '0 0 1600 1000';
    const w = isMobile ? 800 : 1600;
    const h = isMobile ? 920 : 1000;

    return `
      <svg class="pencil-scene-svg ${isMobile ? 'scene-mobile' : 'scene-desktop'}" viewBox="${vb}" preserveAspectRatio="${isMobile ? 'xMidYMax meet' : 'xMidYMid slice'}" xmlns="http://www.w3.org/2000/svg">
        ${buildSharedDefs(prefix, isMobile)}
        <!-- Layer 1: Night -> Dawn -> Daylight Sky + Technical Grid -->
        <rect x="0" y="0" width="${w}" height="${h}" fill="url(#${prefix}SkyGrad)"/>
        <rect class="sky-dawn-layer" x="0" y="0" width="${w}" height="${h}" fill="url(#${prefix}DawnGrad)"/>
        <rect class="sky-day-layer" x="0" y="0" width="${w}" height="${h}" fill="url(#${prefix}DaySkyGrad)"/>
        <rect x="0" y="0" width="${w}" height="${h}" fill="url(#${prefix}DraftGrid)" opacity="${isMobile ? '0.55' : '1'}"/>

        <!-- Layer 2: Twinkling Night Stars & Transforming Moon -> Sun -->
        ${createStarField(isMobile)}
        ${createCelestials(isMobile, prefix)}

        <!-- Layer 3: Entrepreneurial Background Sketches -->
        ${createInnovationSketches(isMobile, prefix)}

        <!-- Layer 4: Fixed Hand-Sketched Railway Bridge -->
        ${createPencilBridge(isMobile, prefix)}

        <!-- Layer 5: Scroll-Expanding 4->7 Coach NEXCELL Train -->
        ${createPencilTrain(isMobile, prefix)}

        <!-- Layer 6: Multi-Layer Animated Water -->
        ${createAnimatedWater(isMobile, prefix)}

        <!-- Layer 7: Jumping Innovation Creatures (Small Fish & Dolphins) -->
        ${createJumpingCreatures(isMobile, prefix)}
      </svg>
    `;
  }

  mount.innerHTML = createEntrepreneurshipScene(false) + createEntrepreneurshipScene(true);
})();

// ── V2 Sticky Scroll Controller: Night -> Moon Exit -> Sun Rise -> Day UI + 7-Coach Train ──
(function initPixelHeroStage() {
  const stage = document.getElementById('heroStage');
  const heroSection = document.getElementById('hero');
  const hpCopy = document.getElementById('hpCopy');
  const hpLogoImg = document.getElementById('hpLogoImg');
  const navbarEl = document.getElementById('navbar');
  if (!stage || !heroSection) return;

  const desktopMover = stage.querySelector('[data-train-mover="desktop"]');
  const mobileMover = stage.querySelector('[data-train-mover="mobile"]');
  const desktopRefl = stage.querySelector('[data-train-refl="desktop"]');
  const mobileRefl = stage.querySelector('[data-train-refl="mobile"]');

  const LANDSCAPE_QUERY = '(min-width: 640px) and (min-aspect-ratio: 5/4)';
  const motionOk = window.matchMedia('(prefers-reduced-motion: no-preference)');

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function lerpNum(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    const r = Math.round(lerpNum(c1[0], c2[0], t));
    const g = Math.round(lerpNum(c1[1], c2[1], t));
    const b = Math.round(lerpNum(c1[2], c2[2], t));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function lerpRgba(c1, c2, t) {
    const r = Math.round(lerpNum(c1[0], c2[0], t));
    const g = Math.round(lerpNum(c1[1], c2[1], t));
    const b = Math.round(lerpNum(c1[2], c2[2], t));
    const a = lerpNum(c1[3], c2[3], t).toFixed(3);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function computeLayoutVars() {
    const vh = window.innerHeight || 800;
    const isLandscape = window.matchMedia(LANDSCAPE_QUERY).matches;
    const copyHeight = hpCopy ? hpCopy.offsetHeight : 0;
    const rawLift = isLandscape ? Math.min(0, (vh * 0.44 - copyHeight) * 0.45) : 0;
    const clampedLift = Math.max(-0.12 * (stage.offsetHeight || vh), rawLift);

    stage.style.setProperty('--lift', `${clampedLift.toFixed(1)}px`);
    stage.style.setProperty('--logo-b', `${(hpLogoImg ? hpLogoImg.offsetHeight : 90)}px`);
    stage.style.setProperty('--bank-max', `${Math.round(vh * 0.14)}px`);
  }

  // Scroll & Pointer state
  let targetScroll = 0;
  let curScroll = 0;
  let targetMx = 0;
  let targetMy = 0;
  let curMx = 0;
  let curMy = 0;

  // Continuous 7-coach train state (all 7 coaches visible right across the bridge on load)
  let trainXDesktop = 240;
  let trainXMobile = 52;
  let isTrainHalted = false;
  let stopTrainSounds = null;
  let lastFrameTime = performance.now();
  let lastScrollApplied = -1;
  let lastMxApplied = -9;
  let lastMyApplied = -9;

  function computeTargetScroll() {
    if (!motionOk.matches) {
      targetScroll = 0;
      return;
    }
    const maxScroll = Math.max(1, heroSection.offsetHeight - (window.innerHeight || 800));
    const rect = heroSection.getBoundingClientRect();
    targetScroll = clamp(-rect.top / maxScroll, 0, 1);
  }

  function applyScrollChoreography(p) {
    // 1. Night -> Moon glides out -> Dawn -> Sun rises in -> Smooth Day UI
    const bulbP = clamp(1 - p / 0.28, 0, 1);
    const moonExit = smoothstep(0.06, 0.48, p);
    const starsP = clamp(1 - (p - 0.14) / 0.42, 0, 1);
    const dawnP = Math.sin(smoothstep(0.22, 0.72, p) * Math.PI);
    const sunEnter = smoothstep(0.46, 0.86, p);
    const skyP = smoothstep(0.32, 0.90, p);
    const waterDayP = smoothstep(0.34, 0.90, p);
    const uiDay = smoothstep(0.42, 0.92, p);

    stage.style.setProperty('--scroll-p', p.toFixed(4));
    stage.style.setProperty('--bulb-p', bulbP.toFixed(4));
    stage.style.setProperty('--moon-exit', moonExit.toFixed(4));
    stage.style.setProperty('--stars-p', starsP.toFixed(4));
    stage.style.setProperty('--dawn-p', dawnP.toFixed(4));
    stage.style.setProperty('--sun-enter', sunEnter.toFixed(4));
    stage.style.setProperty('--sky-p', skyP.toFixed(4));
    stage.style.setProperty('--water-day-p', waterDayP.toFixed(4));
    stage.style.setProperty('--ui-day', uiDay.toFixed(4));

    // Pencil illustration colors (crisp ivory at night -> crisp deep blueprint navy in day)
    const inkT = smoothstep(0.44, 0.88, p);
    stage.style.setProperty('--ink-primary', lerpRgb([243, 241, 226], [13, 33, 74], inkT));
    stage.style.setProperty('--ink-muted', lerpRgb([156, 184, 234], [43, 74, 130], inkT));
    stage.style.setProperty('--ink-subtle', lerpRgb([124, 163, 230], [72, 108, 168], inkT));
    stage.style.setProperty('--grid-color', lerpRgb([43, 76, 138], [130, 162, 214], inkT));
    stage.style.setProperty('--bridge-fill', lerpRgb([8, 25, 61], [218, 233, 248], inkT));
    stage.style.setProperty('--coach-body', lerpRgb([8, 26, 64], [14, 42, 96], inkT));
    stage.style.setProperty('--accent-green', lerpRgb([128, 0, 32], [160, 24, 48], inkT));

    stage.style.setProperty('--water-wave-a', lerpRgb([104, 146, 216], [228, 241, 255], waterDayP));
    stage.style.setProperty('--water-wave-b', lerpRgb([156, 184, 234], [255, 255, 255], waterDayP));
    stage.style.setProperty('--water-wave-c', lerpRgb([197, 212, 240], [18, 55, 110], waterDayP));

    // Hero panel & single inline logo smooth transition (dark navy -> warm ivory parchment)
    stage.style.setProperty('--panel-bg', lerpRgba([6, 20, 49, 0.78], [246, 243, 231, 0.92], uiDay));
    stage.style.setProperty('--panel-border', lerpRgba([43, 76, 138, 0.72], [116, 144, 189, 0.65], uiDay));
    stage.style.setProperty('--panel-text', lerpRgb([243, 241, 226], [11, 31, 75], uiDay));
    stage.style.setProperty('--panel-subtext', lerpRgb([197, 212, 240], [36, 65, 122], uiDay));
    stage.style.setProperty('--panel-logo-ink', lerpRgb([243, 241, 226], [11, 31, 75], uiDay));
    stage.style.setProperty('--panel-divider', lerpRgba([197, 212, 240, 0.45], [11, 31, 75, 0.35], uiDay));
    stage.style.setProperty('--btn-sec-bg', lerpRgba([6, 20, 49, 0.84], [11, 31, 75, 0.94], uiDay));
    stage.style.setProperty('--btn-sec-border', lerpRgb([43, 76, 138], [11, 31, 75], uiDay));

    if (navbarEl) {
      navbarEl.style.setProperty('--nav-hero-bg', lerpRgba([6, 20, 49, 0.42], [18, 49, 107, 0.94], uiDay));
      navbarEl.style.setProperty('--nav-hero-border', lerpRgba([43, 76, 138, 0.40], [92, 133, 204, 0.55], uiDay));
    }
  }

  function frameLoop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (!motionOk.matches) {
      curScroll = 0; curMx = 0; curMy = 0;
      applyScrollChoreography(0);
      stage.style.setProperty('--mx', '0');
      stage.style.setProperty('--my', '0');
      if (desktopMover) desktopMover.style.transform = 'translate3d(240px, 0, 0)';
      if (desktopRefl) desktopRefl.style.transform = 'translate3d(240px, 0, 0)';
      if (mobileMover) mobileMover.style.transform = 'translate3d(52px, 0, 0)';
      if (mobileRefl) mobileRefl.style.transform = 'translate3d(52px, 0, 0)';
      return;
    }

    curScroll += (targetScroll - curScroll) * 0.12;
    if (Math.abs(targetScroll - curScroll) < 0.0003) curScroll = targetScroll;

    curMx += (targetMx - curMx) * 0.085;
    curMy += (targetMy - curMy) * 0.085;

    if (Math.abs(curScroll - lastScrollApplied) > 0.0002) {
      applyScrollChoreography(curScroll);
      lastScrollApplied = curScroll;
    }
    if (Math.abs(curMx - lastMxApplied) > 0.0006 || Math.abs(curMy - lastMyApplied) > 0.0006) {
      stage.style.setProperty('--mx', curMx.toFixed(4));
      stage.style.setProperty('--my', curMy.toFixed(4));
      lastMxApplied = curMx;
      lastMyApplied = curMy;
    }

    // Continuous calm left-to-right 8-coach train travel (halted when railway signal is Red)
    if (!isTrainHalted) {
      trainXDesktop += dt * 66;
      if (trainXDesktop > 1750) {
        trainXDesktop = -1240;
      }
    }
    if (desktopMover) desktopMover.style.transform = `translate3d(${trainXDesktop.toFixed(2)}px, 0, 0)`;
    if (desktopRefl) desktopRefl.style.transform = `translate3d(${trainXDesktop.toFixed(2)}px, 0, 0)`;

    if (!isTrainHalted) {
      trainXMobile += dt * 40;
      if (trainXMobile > 900) {
        trainXMobile = -780;
      }
    }
    if (mobileMover) mobileMover.style.transform = `translate3d(${trainXMobile.toFixed(2)}px, 0, 0)`;
    if (mobileRefl) mobileRefl.style.transform = `translate3d(${trainXMobile.toFixed(2)}px, 0, 0)`;

    requestAnimationFrame(frameLoop);
  }

  // ── Train Interactive Audio & Animation System: Engine Horn, Coach Sounds & Welcome Coach ──
  function initTrainAudioInteraction() {
    const welcomeCoaches = stage.querySelectorAll('[data-welcome-coach="true"]');
    const trainEngines = stage.querySelectorAll('[data-train-engine="true"]');
    const passengerCoaches = stage.querySelectorAll('[data-passenger-coach="true"]');

    let greetingTimer = null;
    let engineAnimTimer = null;
    let coachAnimTimer = null;

    let barkAudio = null;
    let hornAudio = null;
    let vestibuleAudio = null;
    let audioCtx = null;

    function getBarkAudio() {
      if (!barkAudio) {
        barkAudio = new Audio('audio/dog-bark.mp3');
        barkAudio.preload = 'auto';
      }
      return barkAudio;
    }

    function getHornAudio() {
      if (!hornAudio) {
        hornAudio = new Audio('audio/train-horn.mp3');
        hornAudio.preload = 'auto';
      }
      return hornAudio;
    }

    function getVestibuleAudio() {
      if (!vestibuleAudio) {
        vestibuleAudio = new Audio('audio/train-vestibule.mp3');
        vestibuleAudio.preload = 'auto';
      }
      return vestibuleAudio;
    }

    // Stop and silence all train running sounds (called when stop red signal is activated)
    stopTrainSounds = function () {
      if (hornAudio) {
        try {
          hornAudio.pause();
          hornAudio.currentTime = 0;
        } catch (_) {}
      }
      if (vestibuleAudio) {
        try {
          vestibuleAudio.pause();
          vestibuleAudio.currentTime = 0;
        } catch (_) {}
      }
      trainEngines.forEach((eng) => eng.classList.remove('is-blasting'));
      passengerCoaches.forEach((pc) => pc.classList.remove('is-rumbling'));
    };

    function playAudio(audioObj) {
      if (!audioObj) return;
      try {
        audioObj.currentTime = 0; // Rewind to start for immediate retrigger on rapid clicks
        const p = audioObj.play();
        if (p !== undefined) {
          p.catch(() => {});
        }
      } catch (_) {}
    }

    function playSynthesizedBark() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtx) audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const now = audioCtx.currentTime;

        const osc1 = audioCtx.createOscillator();
        const gain1 = audioCtx.createGain();
        const filter1 = audioCtx.createBiquadFilter();

        filter1.type = 'bandpass';
        filter1.frequency.setValueAtTime(840, now);
        filter1.Q.setValueAtTime(3.0, now);

        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(460, now);
        osc1.frequency.exponentialRampToValueAtTime(230, now + 0.12);

        gain1.gain.setValueAtTime(0, now);
        gain1.gain.linearRampToValueAtTime(0.42, now + 0.015);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

        osc1.connect(filter1);
        filter1.connect(gain1);
        gain1.connect(audioCtx.destination);

        osc1.start(now);
        osc1.stop(now + 0.16);
      } catch (_) {}
    }

    function playPuppyBark() {
      try {
        const audio = getBarkAudio();
        audio.currentTime = 0;
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => playSynthesizedBark());
        }
      } catch (_) {
        playSynthesizedBark();
      }
    }

    // ── 1. CLICK ON WELCOME COACH (Boy & Dog): ONLY puppy bark + Hi greeting, NEVER horn or vestibule ──
    function triggerGreeting(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }

      playPuppyBark();

      welcomeCoaches.forEach((c) => {
        c.classList.remove('is-greeting');
        void c.offsetWidth;
        c.classList.add('is-greeting');
      });

      if (greetingTimer) clearTimeout(greetingTimer);
      greetingTimer = setTimeout(() => {
        welcomeCoaches.forEach((c) => c.classList.remove('is-greeting'));
        greetingTimer = null;
      }, 3000);
    }

    // ── 2. CLICK ON TRAIN ENGINE: Train horn + interior vestibule sound (disabled when train stopped) ──
    function triggerEngineHorn(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }

      // If train is stopped (red light), do NOT play locomotive click/horn sound
      if (isTrainHalted) {
        return;
      }

      playAudio(getHornAudio());
      playAudio(getVestibuleAudio());

      trainEngines.forEach((eng) => {
        eng.classList.remove('is-blasting');
        void eng.offsetWidth;
        eng.classList.add('is-blasting');
      });

      if (engineAnimTimer) clearTimeout(engineAnimTimer);
      engineAnimTimer = setTimeout(() => {
        trainEngines.forEach((eng) => eng.classList.remove('is-blasting'));
        engineAnimTimer = null;
      }, 2600);
    }

    // ── 3. CLICK OR HOVER ON ANY PASSENGER COACH: Word visible for 3s + Interior vestibule sound (disabled when train stopped) ──
    function showCoachWord(coachEl) {
      if (!coachEl) return;
      coachEl.classList.add('is-word-active');
      if (coachEl._wordTimer) {
        clearTimeout(coachEl._wordTimer);
      }
      coachEl._wordTimer = setTimeout(() => {
        coachEl.classList.remove('is-word-active');
        coachEl._wordTimer = null;
      }, 3000);
    }

    function handleCoachHover(e) {
      const targetCoach = e.currentTarget || e.target.closest('[data-passenger-coach="true"]');
      if (targetCoach) {
        showCoachWord(targetCoach);
      }
    }

    function triggerPassengerCoach(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }

      const targetCoach = e.currentTarget || e.target.closest('[data-passenger-coach="true"]');
      if (targetCoach) {
        showCoachWord(targetCoach);
      }

      // If train is stopped (red light), do NOT play train vestibule/movement sound
      if (isTrainHalted) {
        return;
      }

      playAudio(getVestibuleAudio());

      if (targetCoach) {
        targetCoach.classList.remove('is-rumbling');
        void targetCoach.offsetWidth;
        targetCoach.classList.add('is-rumbling');
      }

      if (coachAnimTimer) clearTimeout(coachAnimTimer);
      coachAnimTimer = setTimeout(() => {
        passengerCoaches.forEach((pc) => pc.classList.remove('is-rumbling'));
        coachAnimTimer = null;
      }, 2200);
    }

    // Attach listeners to Welcome Coach
    welcomeCoaches.forEach((coach) => {
      coach.addEventListener('click', triggerGreeting, { passive: false });
      coach.addEventListener('touchend', triggerGreeting, { passive: false });
      coach.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') triggerGreeting(e);
      });
    });

    // Attach listeners to Train Engine
    trainEngines.forEach((engine) => {
      engine.addEventListener('click', triggerEngineHorn, { passive: false });
      engine.addEventListener('touchend', triggerEngineHorn, { passive: false });
      engine.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') triggerEngineHorn(e);
      });
    });

    // Attach listeners to Regular Passenger Coaches
    passengerCoaches.forEach((pCoach) => {
      pCoach.addEventListener('mouseenter', handleCoachHover);
      pCoach.addEventListener('click', triggerPassengerCoach, { passive: false });
      pCoach.addEventListener('touchend', triggerPassengerCoach, { passive: false });
      pCoach.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') triggerPassengerCoach(e);
      });
    });
  }

  // ── Hero Interactive Pencil Sketches (Bulb, Train Signal, Graph, Gears, Plant, Rocket, Shapes) ──
  function initHeroSketchInteractions() {
    // 1. Light Bulb (Default ON in night mode -> Click toggles OFF / ON)
    const bulbNodes = stage.querySelectorAll('[data-interactive="bulb"]');
    let isBulbOff = false;
    bulbNodes.forEach(bulbEl => {
      const toggleBulb = (e) => {
        if (e) e.stopPropagation();
        isBulbOff = !isBulbOff;
        bulbNodes.forEach(node => {
          node.classList.toggle('is-bulb-off', isBulbOff);
        });
      };
      bulbEl.addEventListener('click', toggleBulb);
      bulbEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleBulb(e);
        }
      });
    });

    // 2. Train Signal Light (Click signal: Red stops train, Green starts train)
    const signalNodes = stage.querySelectorAll('[data-interactive="signal"]');
    signalNodes.forEach(signalEl => {
      const toggleSignal = (e) => {
        if (e) e.stopPropagation();
        isTrainHalted = !isTrainHalted;
        signalNodes.forEach(node => {
          node.classList.toggle('signal-red', isTrainHalted);
        });
        stage.classList.toggle('train-is-halted', isTrainHalted);

        // When train stops (red signal), immediately stop any currently playing train sounds!
        if (isTrainHalted && typeof stopTrainSounds === 'function') {
          stopTrainSounds();
        }
      };
      signalEl.addEventListener('click', toggleSignal);
      signalEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleSignal(e);
        }
      });
    });

    // 3. Upward Growth Graph (Tap re-animates from starting to end top)
    const graphNodes = stage.querySelectorAll('[data-interactive="graph"]');
    graphNodes.forEach(graphEl => {
      const animateGraph = (e) => {
        if (e) e.stopPropagation();
        graphNodes.forEach(node => {
          node.classList.remove('is-animating');
          void node.offsetWidth; // Force reflow to replay CSS keyframe
          node.classList.add('is-animating');
        });
      };
      graphEl.addEventListener('click', animateGraph);
      graphEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          animateGraph(e);
        }
      });
    });

    // 4. Interlocking Gears (Click toggles rotation ON / OFF)
    const gearNodes = stage.querySelectorAll('[data-interactive="gears"]');
    let isGearsPaused = false;
    gearNodes.forEach(gearEl => {
      const toggleGears = (e) => {
        if (e) e.stopPropagation();
        isGearsPaused = !isGearsPaused;
        gearNodes.forEach(node => {
          node.classList.toggle('gears-paused', isGearsPaused);
        });
      };
      gearEl.addEventListener('click', toggleGears);
      gearEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleGears(e);
        }
      });
    });

    // 5. Plant / Seedling (Click bends for 900ms saying hi)
    const plantNodes = stage.querySelectorAll('[data-interactive="plant"]');
    let plantTimer = null;
    plantNodes.forEach(plantEl => {
      const wavePlant = (e) => {
        if (e) e.stopPropagation();
        if (plantTimer) clearTimeout(plantTimer);
        plantNodes.forEach(node => {
          node.classList.remove('is-saying-hi');
          void node.offsetWidth;
          node.classList.add('is-saying-hi');
        });
        plantTimer = setTimeout(() => {
          plantNodes.forEach(node => {
            node.classList.remove('is-saying-hi');
          });
        }, 900);
      };
      plantEl.addEventListener('click', wavePlant);
      plantEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          wavePlant(e);
        }
      });
    });

    // 6. Startup Rocket (Click toggles thruster fire coming from its back ON / OFF)
    const rocketNodes = stage.querySelectorAll('[data-interactive="rocket"]');
    let isRocketFiring = false;
    rocketNodes.forEach(rocketEl => {
      const toggleRocketFire = (e) => {
        if (e) e.stopPropagation();
        isRocketFiring = !isRocketFiring;
        rocketNodes.forEach(node => {
          node.classList.toggle('is-firing', isRocketFiring);
        });
      };
      rocketEl.addEventListener('click', toggleRocketFire);
      rocketEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleRocketFire(e);
        }
      });
    });

    // 7. Drafting Shape (Rectangle -> Circle -> Square -> Rectangle)
    const shapeNodes = stage.querySelectorAll('[data-interactive="shape"]');
    let shapeCycle = 0; // 0: Rectangle, 1: Circle, 2: Square
    let morphTimer = null;
    shapeNodes.forEach(shapeEl => {
      const cycleShape = (e) => {
        if (e) e.stopPropagation();
        shapeCycle = (shapeCycle + 1) % 3;
        if (morphTimer) clearTimeout(morphTimer);
        shapeNodes.forEach(node => {
          node.setAttribute('data-shape-state', shapeCycle);
          const rect = node.querySelector('.shape-state-rect');
          const circle = node.querySelector('.shape-state-circle');
          const square = node.querySelector('.shape-state-square');
          if (rect) rect.style.display = shapeCycle === 0 ? 'block' : 'none';
          if (circle) circle.style.display = shapeCycle === 1 ? 'block' : 'none';
          if (square) square.style.display = shapeCycle === 2 ? 'block' : 'none';

          node.classList.remove('is-morphing');
          void node.offsetWidth;
          node.classList.add('is-morphing');
        });
        morphTimer = setTimeout(() => {
          shapeNodes.forEach(node => node.classList.remove('is-morphing'));
        }, 360);
      };
      shapeEl.addEventListener('click', cycleShape);
      shapeEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          cycleShape(e);
        }
      });
    });

    // 8. Interactive Hover Popup Badges (Think, plan, Execute, test, Grow, Ship the product, That's The Business.)
    const popupEl = document.getElementById('heroSketchPopup');
    let tooltipTimer = null;

    function showTooltipFor(node) {
      if (!popupEl || !stage) return;
      const text = node.getAttribute('data-tooltip');
      if (!text) return;
      popupEl.textContent = text;

      const stageRect = stage.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();

      // Check if element explicitly requests bottom position or is too close to top edge
      const isPosBelow = node.getAttribute('data-tooltip-pos') === 'bottom' || 
                         (nodeRect.top - stageRect.top < 85);

      const rawCenterX = (nodeRect.left + nodeRect.width / 2) - stageRect.left;
      const centerX = Math.max(65, Math.min(stageRect.width - 65, rawCenterX));

      popupEl.classList.toggle('pos-below', isPosBelow);

      let topY;
      if (isPosBelow) {
        if (node.classList.contains('sketch-celestial')) {
          // Center of moon/sun disk + offset so it sits cleanly below the moon/sun
          const centerY = (nodeRect.top + nodeRect.height / 2) - stageRect.top;
          topY = centerY + 48;
        } else {
          topY = (nodeRect.bottom - stageRect.top) + 8;
        }
      } else {
        topY = nodeRect.top - stageRect.top;
      }

      popupEl.style.left = `${Math.round(centerX)}px`;
      popupEl.style.top = `${Math.round(topY)}px`;
      popupEl.classList.add('is-visible');
    }

    function hideTooltip() {
      if (tooltipTimer) clearTimeout(tooltipTimer);
      if (popupEl) popupEl.classList.remove('is-visible');
    }

    const tooltipTargets = stage.querySelectorAll('[data-tooltip]');
    tooltipTargets.forEach((target) => {
      target.addEventListener('mouseenter', () => {
        if (tooltipTimer) clearTimeout(tooltipTimer);
        showTooltipFor(target);
      });
      target.addEventListener('mouseleave', () => {
        hideTooltip();
      });
      target.addEventListener('focus', () => {
        showTooltipFor(target);
      });
      target.addEventListener('blur', () => {
        hideTooltip();
      });
      target.addEventListener('click', () => {
        if (tooltipTimer) clearTimeout(tooltipTimer);
        showTooltipFor(target);
        tooltipTimer = setTimeout(hideTooltip, 2200);
      });
      target.addEventListener('touchstart', () => {
        if (tooltipTimer) clearTimeout(tooltipTimer);
        showTooltipFor(target);
        tooltipTimer = setTimeout(hideTooltip, 2200);
      }, { passive: true });
    });
  }

  initTrainAudioInteraction();
  initHeroSketchInteractions();

  let readySet = false;
  function revealStage() {
    if (readySet) return;
    readySet = true;
    computeLayoutVars();
    computeTargetScroll();
    curScroll = targetScroll;
    applyScrollChoreography(curScroll);
    lastScrollApplied = curScroll;
    stage.dataset.ready = 'true';
    stage.dataset.intro = 'done';
    lastFrameTime = performance.now();
    requestAnimationFrame(frameLoop);
  }

  requestAnimationFrame(revealStage);

  window.addEventListener('scroll', () => {
    computeTargetScroll();
  }, { passive: true });

  window.addEventListener('resize', () => {
    computeLayoutVars();
    computeTargetScroll();
  }, { passive: true });

  if (motionOk.matches) {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetMx = clamp((e.clientX / w - 0.5) * 2, -1, 1);
      targetMy = clamp((e.clientY / h - 0.5) * 2, -1, 1);
    }, { passive: true });

    document.addEventListener('mouseleave', () => {
      targetMx = 0;
      targetMy = 0;
    });
  }
})();

// ── High-Performance Scroll & Navigation Handler ──
const navbar = document.querySelector('.navbar');
const navItems = document.querySelectorAll('.nav-links a');
const sections = document.querySelectorAll('.section[id]');

// Navbar fixed position and background toggle
let scrollScheduled = false;
function updateNavbarScrollState() {
  if (!navbar) return;
  const scrollY = window.scrollY;

  // 1. Keep navbar fixed: smoothly transition from 38px (below ticker) to 0px (top of screen)
  if (scrollY < 38) {
    navbar.style.top = `${38 - scrollY}px`;
  } else {
    navbar.style.top = '0px';
  }

  // 2. Check when user has scrolled past the 3D background image section
  const heroSection = document.getElementById('hero');
  if (heroSection) {
    const heroBottom = (heroSection.offsetTop || 0) + heroSection.offsetHeight - (navbar.offsetHeight || 74) - 40;
    const isOutOfHero = scrollY >= Math.max(heroBottom, 120);
    navbar.classList.toggle('scrolled', isOutOfHero);
  } else {
    navbar.classList.toggle('scrolled', scrollY > 80);
  }
}

window.addEventListener('scroll', () => {
  if (!scrollScheduled) {
    scrollScheduled = true;
    requestAnimationFrame(() => {
      updateNavbarScrollState();
      scrollScheduled = false;
    });
  }
}, { passive: true });

window.addEventListener('resize', () => {
  updateNavbarScrollState();
}, { passive: true });

// Check immediately on script load
updateNavbarScrollState();

// Active nav link highlight using IntersectionObserver instead of synchronous offsetTop loops
const navObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      const id = entry.target.getAttribute('id');
      navItems.forEach(a => {
        a.classList.toggle('active', a.getAttribute('href') === '#' + id);
      });
    }
  });
}, { rootMargin: '-20% 0px -70% 0px', threshold: 0 });

sections.forEach(sec => navObserver.observe(sec));

// ── Mobile hamburger & navigation ──
const hamburger = document.querySelector('.hamburger');
const navLinks = document.querySelector('.nav-links');

function closeMobileMenu() {
  if (!navLinks) return;
  navLinks.classList.remove('open');
  document.body.classList.remove('nav-open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', 'false');
    const spans = hamburger.querySelectorAll('span');
    spans.forEach(s => { s.style.transform = ''; s.style.opacity = ''; });
  }
}

function openMobileMenu() {
  if (!navLinks) return;
  navLinks.classList.add('open');
  document.body.classList.add('nav-open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', 'true');
    const spans = hamburger.querySelectorAll('span');
    if (spans.length >= 3) {
      spans[0].style.transform = 'rotate(45deg) translate(5px, 5px)';
      spans[1].style.opacity = '0';
      spans[2].style.transform = 'rotate(-45deg) translate(5px, -5px)';
    }
  }
}

if (hamburger && navLinks) {
  hamburger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (navLinks.classList.contains('open')) {
      closeMobileMenu();
    } else {
      openMobileMenu();
    }
  });

  // Close menu on link click (excluding dropdown triggers)
  navLinks.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', (e) => {
      if (a.classList.contains('dropdown-trigger')) {
        if (window.innerWidth <= 1024) {
          e.preventDefault();
          const parent = a.parentElement;
          const menu = parent ? parent.querySelector('.dropdown-menu') : null;
          if (parent) parent.classList.toggle('active');
          if (menu) menu.classList.toggle('open');
        }
        return;
      }
      closeMobileMenu();
    });
  });

  // Close menu when tapping outside
  document.addEventListener('click', (e) => {
    if (navLinks.classList.contains('open') && !navLinks.contains(e.target) && !hamburger.contains(e.target)) {
      closeMobileMenu();
    }
  });

  // Close menu on ESC key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navLinks.classList.contains('open')) {
      closeMobileMenu();
    }
  });

  // Close menu on window resize > 1024px
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024 && navLinks.classList.contains('open')) {
      closeMobileMenu();
    }
  });
}

// ── Scroll reveal ──
document.addEventListener('DOMContentLoaded', () => {
  const observerOptions = {
    threshold: 0.01,
    rootMargin: '0px 0px -20px 0px'
  };

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        observer.unobserve(e.target);
      }
    });
  }, observerOptions);

  document.querySelectorAll('.fade-up').forEach(el => observer.observe(el));
});

// ── Counter animation ──
function animateCounters() {
  document.querySelectorAll('.stat-value[data-target]').forEach(el => {
    const target = el.getAttribute('data-target');
    const isNumber = !isNaN(parseInt(target));
    if (!isNumber) { el.textContent = target; return; }
    const num = parseInt(target);
    const suffix = target.replace(String(num), '');
    let start = 0;
    const step = Math.max(1, Math.floor(num / 60));
    const timer = setInterval(() => {
      start += step;
      if (start >= num) { start = num; clearInterval(timer); }
      el.textContent = start.toLocaleString('en-IN') + suffix;
    }, 25);
  });
}
const statsObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => { if (e.isIntersecting) { animateCounters(); statsObserver.unobserve(e.target); } });
}, { threshold: 0.3 });
const statsGrid = document.querySelector('.stats-grid');
if (statsGrid) statsObserver.observe(statsGrid);

// ── Review form ──
const formStars = document.querySelectorAll('.form-star');
const ratingInput = document.getElementById('reviewRating');
let selectedRating = 5;

formStars.forEach((star, i) => {
  star.addEventListener('mouseenter', () => {
    formStars.forEach((s, j) => s.classList.toggle('active', j <= i));
  });
  star.addEventListener('click', () => {
    selectedRating = i + 1;
    if (ratingInput) ratingInput.value = selectedRating;
    formStars.forEach((s, j) => s.classList.toggle('active', j <= i));
  });
});

const starsContainer = document.querySelector('.form-stars');
if (starsContainer) {
  starsContainer.addEventListener('mouseleave', () => {
    formStars.forEach((s, i) => s.classList.toggle('active', i < selectedRating));
  });
}

const reviewForm = document.getElementById('reviewForm');
const formStatus = document.getElementById('formStatus');

if (reviewForm) {
  reviewForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const submitBtn = reviewForm.querySelector('.btn-submit');
    const originalBtnText = submitBtn.innerHTML;
    
    // Get values for local update
    const name = document.getElementById('reviewName').value.trim();
    const email = document.getElementById('reviewEmail').value.trim();
    const role = document.getElementById('reviewRole').value.trim();
    const text = document.getElementById('reviewText').value.trim();
    
    if (!name || !text || !email) {
      alert('Please fill in all required fields.');
      return;
    }

    // Prepare data for Formspree
    const formData = new FormData(reviewForm);
    
    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = 'Sending...';
      
      const response = await fetch(reviewForm.action, {
        method: reviewForm.method,
        body: formData,
        headers: {
          'Accept': 'application/json'
        }
      });

      if (response.ok) {
        // Success feedback
        if (formStatus) {
          formStatus.textContent = "Thanks! Your review has been sent successfully.";
          formStatus.className = "form-status success";
        }
        
        reviewForm.reset();
        selectedRating = 5;
        if (ratingInput) ratingInput.value = 5;
        formStars.forEach(s => s.classList.add('active'));
        
        setTimeout(() => {
          if (formStatus) formStatus.textContent = "";
        }, 5000);

      } else {
        const data = await response.json();
        if (Object.hasOwn(data, 'errors')) {
          throw new Error(data["errors"].map(error => error["message"]).join(", "));
        } else {
          throw new Error("Oops! There was a problem submitting your form");
        }
      }
    } catch (error) {
      if (formStatus) {
        formStatus.textContent = error.message;
        formStatus.className = "form-status error";
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalBtnText;
    }
  });
}

// ── Custom Cursor (desktop only, with idle sleeping) ──
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const cursorDot = document.querySelector('.cursor-dot');
  const cursorOutline = document.querySelector('.cursor-outline');

  let mouseX = 0, mouseY = 0;
  let outlineX = 0, outlineY = 0;
  let isFirstMove = true;
  let cursorActive = false;

  function runCursorLoop() {
    if (cursorActive) return;
    cursorActive = true;
    requestAnimationFrame(function update() {
      const lerp = 0.2;
      const dx = mouseX - outlineX;
      const dy = mouseY - outlineY;
      outlineX += dx * lerp;
      outlineY += dy * lerp;

      cursorOutline.style.left = `${outlineX}px`;
      cursorOutline.style.top = `${outlineY}px`;

      if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
        requestAnimationFrame(update);
      } else {
        cursorActive = false;
      }
    });
  }

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;

    if (isFirstMove) {
      isFirstMove = false;
      cursorDot.style.opacity = '1';
      cursorOutline.style.opacity = '1';
      outlineX = mouseX;
      outlineY = mouseY;
    }

    cursorDot.style.left = `${mouseX}px`;
    cursorDot.style.top = `${mouseY}px`;
    runCursorLoop();
  }, { passive: true });

  // Cursor Hover Effects (Delegation)
  let isHovering = false;
  document.addEventListener('mouseover', (e) => {
    const shouldHover = !!e.target.closest('a, button, img, .feature-card, .team-card, .review-card, .form-star, .stat-card, .winner-card, .edition-badge');
    
    if (shouldHover !== isHovering) {
      isHovering = shouldHover;
      if (isHovering) {
        document.body.classList.add('cursor-hover');
      } else {
        document.body.classList.remove('cursor-hover');
      }
    }
  });
}

// ── Smooth scroll for CTA buttons ──
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener('click', (e) => {
    const target = document.querySelector(a.getAttribute('href'));
    if (target) { e.preventDefault(); target.scrollIntoView({ behavior: 'smooth' }); }
  });
});

// ── Show More Team Members ──
const showMoreBtn = document.getElementById('showMoreBtn');
if (showMoreBtn) {
  showMoreBtn.addEventListener('click', () => {
    const hiddenCards = document.querySelectorAll('.team-card.hidden-card');
    hiddenCards.forEach(card => {
      card.classList.remove('hidden-card');
      card.classList.add('visible'); // Trigger fade-up
    });
    showMoreBtn.parentElement.style.display = 'none';
  });
}

// ── Feature Cards Mouse Effect (desktop with hover only, cached rect) ──
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const featureCards = document.querySelectorAll('.feature-card');
  featureCards.forEach(card => {
    let rect = null;
    let frameId = null;

    card.addEventListener('mouseenter', () => {
      rect = card.getBoundingClientRect();
    });

    card.addEventListener('mousemove', (e) => {
      if (!rect) rect = card.getBoundingClientRect();
      const clientX = e.clientX;
      const clientY = e.clientY;

      if (!frameId) {
        frameId = requestAnimationFrame(() => {
          const x = clientX - rect.left;
          const y = clientY - rect.top;
          
          card.style.setProperty('--mouse-x', `${x}px`);
          card.style.setProperty('--mouse-y', `${y}px`);
          
          const centerX = rect.width / 2;
          const centerY = rect.height / 2;
          const rotateX = (centerY - y) / 14;
          const rotateY = (x - centerX) / 14;
          const moveX = (x - centerX) / 16;
          const moveY = (y - centerY) / 16;
          
          card.style.transform = `translate(${moveX}px, ${moveY - 8}px) scale(1.03) perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
          frameId = null;
        });
      }
    }, { passive: true });
    
    card.addEventListener('mouseleave', () => {
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      rect = null;
      card.style.transform = '';
    });
  });
}

// ── Team Card Image Loading & Fallback Resilience ──
function getInitialsAvatar(name) {
  const parts = (name || 'NexCell Member').trim().split(/\s+/).filter(Boolean);
  const initials = parts.length > 1
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : (parts[0] ? parts[0].slice(0, 2).toUpperCase() : 'NC');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 720" width="560" height="720">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0b0f1d"/>
        <stop offset="50%" stop-color="#111936"/>
        <stop offset="100%" stop-color="#070a14"/>
      </linearGradient>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#4a7cff"/>
        <stop offset="100%" stop-color="#00d2ff"/>
      </linearGradient>
      <radialGradient id="cg" cx="50%" cy="45%" r="50%">
        <stop offset="0%" stop-color="rgba(74,124,255,0.25)"/>
        <stop offset="100%" stop-color="rgba(74,124,255,0)"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <circle cx="280" cy="320" r="160" fill="url(#cg)"/>
    <circle cx="280" cy="320" r="100" fill="none" stroke="url(#g)" stroke-width="3" stroke-dasharray="6 4" opacity="0.6"/>
    <circle cx="280" cy="320" r="92" fill="#0d142b" stroke="rgba(74,124,255,0.3)" stroke-width="2"/>
    <text x="280" y="345" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" font-size="64" font-weight="800" fill="#ffffff" text-anchor="middle" letter-spacing="2">${initials}</text>
    <text x="280" y="470" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" font-size="16" font-weight="600" fill="#88a0db" text-anchor="middle" letter-spacing="3">NEXCELL MEMBER</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function initTeamImages() {
  const teamCards = document.querySelectorAll('.team-card');
  teamCards.forEach(card => {
    const img = card.querySelector('img');
    if (!img) return;
    const nameEl = card.querySelector('.team-name');
    const memberName = nameEl ? nameEl.textContent.trim() : '';

    const markLoaded = () => img.classList.add('is-loaded');

    const handleImgResult = () => {
      // If ImgBB served the 180x180 "Image Not Found" error graphic
      if (img.naturalWidth === 180 && img.naturalHeight === 180) {
        img.src = getInitialsAvatar(memberName);
      }
      markLoaded();
    };

    if (img.complete && img.naturalWidth > 0) {
      handleImgResult();
    } else {
      img.addEventListener('load', handleImgResult, { once: true });
      img.addEventListener('error', () => {
        img.src = getInitialsAvatar(memberName);
        markLoaded();
      }, { once: true });
    }
  });
}

function initTeamExpandInteraction() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 769px)').matches) return;

  const rows = document.querySelectorAll('.team-expand-row');
  rows.forEach(row => {
    const cards = row.querySelectorAll('.team-card');
    cards.forEach(card => {
      card.addEventListener('mouseenter', () => {
        cards.forEach(c => c.setAttribute('aria-expanded', c === card ? 'true' : 'false'));
      });
      card.addEventListener('focusin', () => {
        cards.forEach(c => c.setAttribute('aria-expanded', c === card ? 'true' : 'false'));
      });
    });

    row.addEventListener('mouseleave', () => {
      cards.forEach(c => c.removeAttribute('aria-expanded'));
    });
    row.addEventListener('focusout', (e) => {
      if (!row.contains(e.relatedTarget)) {
        cards.forEach(c => c.removeAttribute('aria-expanded'));
      }
    });
  });
}

function initTeamAll() {
  initTeamImages();
  initTeamExpandInteraction();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTeamAll);
} else {
  initTeamAll();
}

// ── Dynamic Brand Theme Applier (Full Color Customization from Admin) ──
function applySiteTheme(theme) {
  if (!theme) return;
  const p = theme.accent_primary || '#800020';
  const b = theme.accent_bright || '#9f1239';
  const card = theme.bubble_card_bg || '#180408';
  const bg1 = theme.bg_primary || '#0b1f4b';
  const bg2 = theme.bg_secondary || '#061431';
  const txt = theme.text_accent || '#ffffff';

  const root = document.documentElement;
  root.style.setProperty('--accent-maroon', p);
  root.style.setProperty('--coach-accent', p);
  root.style.setProperty('--accent-green', p);
  root.style.setProperty('--acid-green', p);
  root.style.setProperty('--accent-bright', b);
  root.style.setProperty('--bubble-bg', card);
  root.style.setProperty('--bg-primary', bg1);
  root.style.setProperty('--bg-secondary', bg2);
  root.style.setProperty('--text-accent', txt);

  const stage = document.getElementById('heroStage');
  if (stage) {
    stage.style.setProperty('--coach-accent', p);
    stage.style.setProperty('--accent-green', p);
    stage.style.setProperty('--accent-maroon', p);
    stage.style.setProperty('--bubble-bg', card);
    stage.style.setProperty('--text-accent', txt);
  }

  // Update dynamic elements across navbar, buttons, and popups
  document.querySelectorAll('.nav-tag-badge').forEach(badge => {
    badge.style.background = p;
    badge.style.color = txt;
  });

  document.querySelectorAll('.hero-sketch-popup').forEach(pop => {
    pop.style.borderColor = p;
  });
}

// Immediate theme bootstrap from cache before network
try {
  const cachedSiteData = localStorage.getItem('nexcell_site_data');
  if (cachedSiteData) {
    const parsed = JSON.parse(cachedSiteData);
    if (parsed && parsed.theme) applySiteTheme(parsed.theme);
  }
} catch (e) {}

// ── Dynamic Content Hydration from Admin Data ──
async function syncSiteData() {
  let data = null;

  try {
    const res = await fetch('/api/site-content?v=' + Date.now(), { cache: 'no-store' });
    if (res.ok) {
      data = await res.json();
      localStorage.setItem('nexcell_site_data', JSON.stringify(data));
    }
  } catch (e) {
    console.warn('Could not fetch live content from server:', e);
  }

  if (!data) {
    const local = localStorage.getItem('nexcell_site_data');
    if (local) {
      try { data = JSON.parse(local); } catch (e) {}
    }
  }

  if (!data) return;

  // 0. Sync Brand Theme Colors if customized in Admin
  if (data.theme) {
    applySiteTheme(data.theme);
  }

  // 1. Sync live top announcements
  if (data.announcements && data.announcements.length > 0) {
    const halves = document.querySelectorAll('.top-announcement-strip .announcement-half');
    halves.forEach(half => {
      const groups = half.querySelectorAll('.announcement-group');
      groups.forEach(grp => {
        let itemsHtml = '';
        data.announcements.forEach((text) => {
          itemsHtml += `
            <div class="strip-item">
              <svg class="strip-icon" width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              <span>${text}</span>
            </div>
            <svg class="strip-sep-icon" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          `;
        });
        grp.innerHTML = itemsHtml;
      });
    });
  }

  // 2. Sync Hero section
  if (data.hero) {
    const h = data.hero;
    const badge = document.querySelector('.manifesto-pill span');
    if (badge && h.manifesto_badge) badge.textContent = h.manifesto_badge;

    const highlight = document.querySelector('.hero-title .highlight-acid');
    if (highlight && h.title_highlight) highlight.textContent = h.title_highlight;

    const heroDesc = document.querySelector('.hero-desc');
    if (heroDesc && h.description) heroDesc.textContent = h.description;

    const heroImg = document.querySelector('.flat-photo-frame img');
    if (heroImg && h.image) heroImg.src = h.image;

    const stickerTop = document.querySelector('.sticker-top-right span');
    if (stickerTop && h.sticker_top) stickerTop.textContent = h.sticker_top;

    const stickerBottom = document.querySelector('.sticker-bottom-left span:last-child');
    if (stickerBottom && h.sticker_bottom) stickerBottom.textContent = h.sticker_bottom;
  }

  // 3. Sync Winners Podium images and names
  if (data.winners && data.winners.length > 0) {
    const winnerCards = document.querySelectorAll('.winner-card');
    data.winners.forEach((w, i) => {
      let card = null;
      if (w.tier === 'gold') card = document.querySelector('.winner-card.winner-gold');
      else if (w.tier === 'silver') card = document.querySelector('.winner-card.winner-silver');
      else if (w.tier === 'bronze') card = document.querySelector('.winner-card.winner-bronze');
      
      if (!card && winnerCards[i]) card = winnerCards[i];
      if (card) {
        const img = card.querySelector('img');
        if (img && w.image) img.src = w.image;
        const nameEl = card.querySelector('.winner-name');
        if (nameEl && w.team_name) nameEl.textContent = w.team_name;
      }
    });
  }

  // 4. Sync Lookback gallery
  if (data.gallery && data.gallery.length > 0) {
    const sliders = document.querySelectorAll('.lookback-slider');
    sliders.forEach(slider => {
      const existingImgs = slider.querySelectorAll('.lookback-img img');
      data.gallery.forEach((photo, idx) => {
        if (existingImgs[idx]) {
          existingImgs[idx].src = photo;
        }
      });
    });
  }

  // 5. Sync live Team Roster dynamically from siteData.team
  if (data.team && Array.isArray(data.team) && data.team.length > 0) {
    syncTeamSection(data.team);
  }
}

function syncTeamSection(team) {
  const teamSection = document.getElementById('team');
  if (!teamSection) return;

  const leaders = team.filter(m => {
    const combined = ((m.role || '') + ' ' + (m.badge || '')).toLowerCase();
    return combined.includes('president') || combined.includes('treasurer');
  });
  const members = team.filter(m => !leaders.includes(m));

  const esc = (str) => {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  };

  const buildSocials = (m) => {
    let out = '';
    if (m.linkedin) {
      out += `<a href="${esc(m.linkedin)}" class="team-social" aria-label="LinkedIn" target="_blank" rel="noopener noreferrer"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.2V10.9H6.46M7.83 6.25c-.96 0-1.74.78-1.74 1.74s.78 1.74 1.74 1.74 1.74-.78 1.74-1.74-.78-1.74-1.74-1.74Z"/></svg></a>`;
    }
    if (m.instagram) {
      out += `<a href="${esc(m.instagram)}" class="team-social" aria-label="Instagram" target="_blank" rel="noopener noreferrer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg></a>`;
    }
    if (m.github) {
      out += `<a href="${esc(m.github)}" class="team-social" aria-label="GitHub" target="_blank" rel="noopener noreferrer"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5C5.65.5.5 5.65.5 12A11.5 11.5 0 0 0 8.36 22.1c.58.11.79-.25.79-.56v-2.16c-3.18.69-3.85-1.35-3.85-1.35-.52-1.31-1.27-1.66-1.27-1.66-1.04-.71.08-.69.08-.69 1.15.08 1.76 1.19 1.76 1.19 1.02 1.75 2.68 1.24 3.34.95.1-.74.4-1.24.72-1.52-2.54-.29-5.21-1.27-5.21-5.65 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.14 1.18a10.84 10.84 0 0 1 5.72 0c2.18-1.49 3.14-1.18 3.14-1.18.62 1.58.23 2.75.11 3.04.73.8 1.18 1.83 1.18 3.08 0 4.39-2.67 5.36-5.22 5.65.41.35.77 1.03.77 2.08v3.08c0 .31.21.68.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg></a>`;
    }
    return out;
  };

  const buildTags = (m) => {
    const tags = Array.isArray(m.tags) ? m.tags : ['Engineering', 'Innovation', 'Builder'];
    return tags.map(t => `<span class="team-tag">${esc(t)}</span>`).join('');
  };

  const buildCard = (m) => {
    const isPresident = (m.role || '').toLowerCase().includes('president') && !(m.role || '').toLowerCase().includes('vice');
    const extraClass = isPresident ? ' team-card-president' : '';
    const badge = esc(m.badge || m.role || 'Member');
    const bio = esc(m.bio || 'Venture Cell Core Builder contributing to innovation, technical architecture, and student ecosystem cohorts.');
    const socials = buildSocials(m);
    const tags = buildTags(m);

    return `
      <div class="team-card${extraClass}" tabindex="0">
        <span class="team-badge">${badge}</span>
        <div class="team-card-inner">
          <div class="team-portrait-col">
            <div class="team-img-wrap">
              <img src="${esc(m.image || 'https://i.ibb.co/LXTydtj1/Nex.png')}" alt="${esc(m.name)} - NexCell ${esc(m.role || 'Member')}" loading="lazy" decoding="async" width="280" height="320">
            </div>
            <div class="team-info team-collapsed-info">
              <div class="team-name">${esc(m.name)}</div>
              <div class="team-role">${esc(m.role || 'Member')}</div>
              <div class="team-socials">
                ${socials}
              </div>
            </div>
          </div>
          <div class="team-expanded-details">
            <div class="team-detail-header">
              <div class="team-expanded-name">${esc(m.name)}</div>
              <div class="team-expanded-role">${esc(m.role || 'Member')}</div>
            </div>
            <p class="team-bio">${bio}</p>
            <div class="team-tags-group">
              <span class="team-tag-label">Core Focus</span>
              <div class="team-tags-list">
                ${tags}
              </div>
            </div>
            <div class="team-expanded-socials">
              ${socials}
            </div>
          </div>
        </div>
      </div>
    `;
  };

  const updateCardContent = (card, m) => {
    if (!card || !m) return;
    
    // Badge
    const badgeEl = card.querySelector('.team-badge');
    if (badgeEl && (m.badge || m.role)) badgeEl.textContent = m.badge || m.role || 'Member';
    
    // Image
    const imgEl = card.querySelector('.team-img-wrap img');
    if (imgEl && m.image) {
      imgEl.src = m.image;
      imgEl.alt = `${m.name || 'Member'} - NexCell ${m.role || 'Member'}`;
    }
    
    // Names & Roles
    const nameEls = card.querySelectorAll('.team-name, .team-expanded-name');
    nameEls.forEach(el => { if (m.name) el.textContent = m.name; });

    const roleEls = card.querySelectorAll('.team-role, .team-expanded-role');
    roleEls.forEach(el => { if (m.role) el.textContent = m.role; });
    
    // Bio
    const bioEl = card.querySelector('.team-bio');
    if (bioEl && m.bio) bioEl.textContent = m.bio;
    
    // Tags
    const tagsListEl = card.querySelector('.team-tags-list');
    if (tagsListEl && m.tags) {
      tagsListEl.innerHTML = buildTags(m);
    }
    
    // Socials (LinkedIn, Instagram, GitHub)
    const socialsHtml = buildSocials(m);
    const socialsEls = card.querySelectorAll('.team-socials, .team-expanded-socials');
    socialsEls.forEach(el => {
      el.innerHTML = socialsHtml;
    });
  };

  // 1. Sync Leadership cards in place
  const leadRow = teamSection.querySelector('.team-leadership-row');
  if (leadRow && leaders.length > 0) {
    const leadCards = leadRow.querySelectorAll('.team-card');
    leaders.forEach((leader, idx) => {
      if (leadCards[idx]) {
        updateCardContent(leadCards[idx], leader);
      }
    });
  }

  // 2. Sync Members cards in place
  const existingCards = teamSection.querySelectorAll('.team-members-row .team-card');
  members.forEach((member, idx) => {
    if (existingCards[idx]) {
      updateCardContent(existingCards[idx], member);
      existingCards[idx].style.display = '';
    } else {
      // Append extra card if new member was added in admin
      const memberRows = teamSection.querySelectorAll('.team-members-row');
      const lastRow = memberRows[memberRows.length - 1];
      if (lastRow) {
        lastRow.insertAdjacentHTML('beforeend', buildCard(member));
      }
    }
  });

  // If members were deleted in admin, hide the removed cards
  for (let i = members.length; i < existingCards.length; i++) {
    existingCards[i].style.display = 'none';
  }

  // Ensure all member rows, cards, and section headings stay 100% visible
  const allRows = teamSection.querySelectorAll('.team-expand-row');
  allRows.forEach(r => {
    r.classList.add('visible');
    r.style.opacity = '1';
    r.style.transform = 'none';
    r.style.visibility = 'visible';
    r.style.display = 'flex';
  });

  const memberHeadings = teamSection.querySelectorAll('.team-subgroup-header, .fade-up');
  memberHeadings.forEach(h => {
    h.classList.add('visible');
    h.style.opacity = '1';
    h.style.transform = 'none';
    h.style.visibility = 'visible';
  });

  // Re-bind hover expand interactions and avatars for dynamically created team cards
  if (typeof initTeamAll === 'function') {
    initTeamAll();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', syncSiteData);
} else {
  syncSiteData();
}

// ═══════════════════════════════════════════════════════════════
// ── 3D COIN ENHANCED REFLECTIONS & POLISHED MIRROR SHINE ──
// ═══════════════════════════════════════════════════════════════
// ── 3D COIN ENHANCED REFLECTIONS & POLISHED MIRROR SHINE ──
// ═══════════════════════════════════════════════════════════════
const heroCoinViewer = document.getElementById('nexcellCoin3D');
const modalCoinViewer = document.getElementById('coinModalViewer');

function applyPolishedMaterials(viewer) {
  if (!viewer) return;
  const enhance = () => {
    const model = viewer.model;
    if (model && model.materials) {
      model.materials.forEach(mat => {
        const pbr = mat.pbrMetallicRoughness;
        if (pbr) {
          const name = mat.name || '';
          if (name.includes('Silver') || name.includes('Gold')) {
            if (pbr.setBaseColorFactor) {
              pbr.setBaseColorFactor([0.98, 0.76, 0.22, 1.0]);
            }
            pbr.setMetallicFactor(0.98);
            pbr.setRoughnessFactor(0.08);
          } else if (name.includes('Outer') || name.includes('Recess')) {
            pbr.setMetallicFactor(0.78);
            pbr.setRoughnessFactor(0.14);
          } else if (name.includes('Gradient')) {
            pbr.setMetallicFactor(0.70);
            pbr.setRoughnessFactor(0.10);
          }
        }
      });
    }
  };

  viewer.addEventListener('load', enhance);
  if (viewer.model) {
    enhance();
  }
}

if (heroCoinViewer) applyPolishedMaterials(heroCoinViewer);
if (modalCoinViewer) applyPolishedMaterials(modalCoinViewer);
const navCoinViewer = document.getElementById('navCoin3D');
if (navCoinViewer) applyPolishedMaterials(navCoinViewer);

// ═══════════════════════════════════════════════════════════════
// ── 3D COIN HOVER PAUSE & FULLSCREEN VIEWPORT MODAL ──
// ═══════════════════════════════════════════════════════════════
const heroCoinWrapper = document.getElementById('heroCoinWrapper');
const navCoinWrapper = document.getElementById('navCoinWrapper');
const coinModal = document.getElementById('coinModal');
const closeCoinModalBtn = document.getElementById('closeCoinModalBtn');
const coinModalBackdrop = document.getElementById('coinModalBackdrop');

if (navCoinWrapper) {
  navCoinWrapper.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openCoinModal();
  });
}

// 1. Mouse hover pause & resume on Hero Coin
if (heroCoinViewer) {
  heroCoinViewer.addEventListener('mouseenter', () => {
    heroCoinViewer.autoRotate = false;
  });
  heroCoinViewer.addEventListener('mouseleave', () => {
    heroCoinViewer.autoRotate = true;
  });
}

// 2. Open / Close Modal Functions
function openCoinModal() {
  if (!coinModal) return;
  // Sync camera orbit from hero coin so the transition looks seamless
  if (heroCoinViewer && modalCoinViewer && heroCoinViewer.cameraOrbit) {
    modalCoinViewer.cameraOrbit = heroCoinViewer.cameraOrbit;
  }
  coinModal.classList.add('active');
  coinModal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('coin-modal-open');
}

function closeCoinModal() {
  if (!coinModal) return;
  coinModal.classList.remove('active');
  coinModal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('coin-modal-open');
}

// 3. Click detection for Hero Coin (distinguishes quick click from drag)
if (heroCoinWrapper) {
  let startX = 0;
  let startY = 0;
  let startTime = 0;

  heroCoinWrapper.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
    startY = e.clientY;
    startTime = Date.now();
  });

  heroCoinWrapper.addEventListener('pointerup', (e) => {
    const diffX = Math.abs(e.clientX - startX);
    const diffY = Math.abs(e.clientY - startY);
    const timeDiff = Date.now() - startTime;
    // If movement is under 8px and click duration under 350ms, open modal
    if (diffX < 8 && diffY < 8 && timeDiff < 350) {
      openCoinModal();
    }
  });

  // Also support direct click on any hint element inside wrapper
  const clickHint = heroCoinWrapper.querySelector('.coin-click-hint');
  if (clickHint) {
    clickHint.addEventListener('click', (e) => {
      e.stopPropagation();
      openCoinModal();
    });
  }
}

const openHeroCoinBtn = document.getElementById('openHeroCoinBtn');
if (openHeroCoinBtn) {
  openHeroCoinBtn.addEventListener('click', () => {
    openCoinModal();
  });
}

// 4. Modal Close Triggers
if (closeCoinModalBtn) {
  closeCoinModalBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeCoinModal();
  });
}

// Click anywhere on overlay or backdrop to close
if (coinModal) {
  coinModal.addEventListener('click', (e) => {
    if (e.target.closest('#closeCoinModalBtn')) return;
    if (!e.target.closest('#coinModalViewer')) {
      closeCoinModal();
    }
  });
}

if (coinModalBackdrop) {
  coinModalBackdrop.addEventListener('click', (e) => {
    e.stopPropagation();
    closeCoinModal();
  });
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && coinModal && coinModal.classList.contains('active')) {
    closeCoinModal();
  }
});

// 5. Modal Viewer Hover, Drag & Click-Outside Mesh Detection
if (modalCoinViewer) {
  let modalDownX = 0;
  let modalDownY = 0;
  let modalDownTime = 0;

  modalCoinViewer.addEventListener('pointerdown', (e) => {
    modalDownX = e.clientX;
    modalDownY = e.clientY;
    modalDownTime = Date.now();
  });

  modalCoinViewer.addEventListener('pointerup', (e) => {
    const moveDist = Math.hypot(e.clientX - modalDownX, e.clientY - modalDownY);
    const elapsed = Date.now() - modalDownTime;

    // If dragging to inspect / rotate the 3D model, keep modal active
    if (moveDist > 6 || elapsed > 350) {
      return;
    }

    // It was a stationary click inside the viewer!
    // Check if clicked outside the 3D coin mesh using model-viewer raycast
    if (typeof modalCoinViewer.positionAndNormalFromPoint === 'function') {
      try {
        const rect = modalCoinViewer.getBoundingClientRect();
        const hit = modalCoinViewer.positionAndNormalFromPoint(e.clientX - rect.left, e.clientY - rect.top);
        if (!hit) {
          // Clicked on transparent empty space outside the coin mesh!
          closeCoinModal();
        }
      } catch (err) {
        // Fallback: do nothing if method is not supported
      }
    }
  });

  modalCoinViewer.addEventListener('mouseenter', () => {
    modalCoinViewer.autoRotate = false;
  });
  modalCoinViewer.addEventListener('mouseleave', () => {
    modalCoinViewer.autoRotate = true;
  });
}

// ═══════════════════════════════════════════════════════════════
// ── 3D CURSOR INTERACTION BURST ──
// ═══════════════════════════════════════════════════════════════
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return; // Left click only
  const burst = document.createElement('div');
  burst.className = 'cursor-3d-burst';
  burst.style.left = `${e.clientX}px`;
  burst.style.top = `${e.clientY}px`;
  document.body.appendChild(burst);
  burst.addEventListener('animationend', () => {
    burst.remove();
  }, { once: true });
});

// ═══════════════════════════════════════════════════════════════
// ── REGISTER MODAL & SUPABASE OAUTH (GOOGLE & GITHUB ONLY) ──
// ═══════════════════════════════════════════════════════════════
(function initHomeRegisterAuth() {
  const modal = document.getElementById('registerModal');
  const backdrop = document.getElementById('registerModalBackdrop');
  const closeBtn = document.getElementById('closeRegisterModalBtn');
  const triggers = document.querySelectorAll('[data-register-trigger]');
  const actionsWrap = document.getElementById('homeRegActions');
  const subtitleEl = document.getElementById('homeRegSubtitle');
  const statusEl = document.getElementById('homeRegStatus');
  if (!modal || !triggers.length) return;

  let sbClient = null;
  let sbReady = false;
  let currentUser = null;

  async function initClient() {
    if (sbClient) return sbClient;
    try {
      let cfg = null;
      try {
        const res = await fetch('/api/auth/config');
        if (res.ok) cfg = await res.json();
      } catch (_) {}

      const url = (cfg && cfg.url) || 'https://cjjpmhygaqqxsnwbwnhu.supabase.co';
      const anonKey = (cfg && cfg.anonKey) || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNqanBtaHlnYXFxeHNud2J3bmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4ODgwNjcsImV4cCI6MjExMTQ2NDA2N30.-ZaIPLvYVZG77CuforH7Pk5HErrAtoyweiJ_mpLGNts';

      if (window.supabase?.createClient) {
        sbClient = window.supabase.createClient(url, anonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        sbReady = true;
        const { data } = await sbClient.auth.getSession();
        currentUser = data?.session?.user || null;
        if (currentUser) renderSignedInState();
      }
    } catch (err) {
      console.warn('[Supabase Auth] Client init error:', err);
    }
    return sbClient;
  }

  function renderSignedInState() {
    if (!currentUser || !actionsWrap) return;
    const email = currentUser.email || currentUser.user_metadata?.email || 'Verified Account';
    if (subtitleEl) subtitleEl.textContent = `Signed in as ${email}. Open your Member Dashboard to browse events, form teams, and submit projects.`;
    actionsWrap.innerHTML = `
      <a href="/dashboard" class="nx-reg-oauth-btn google" style="text-decoration: none; background: #800020; color: #ffffff; border-color: #9f1239;">
        <span>Open Member Dashboard →</span>
      </a>
      <a href="/dashboard/events" class="nx-reg-oauth-btn github" style="text-decoration: none;">
        <span>Browse Events →</span>
      </a>
      <button type="button" class="nx-reg-oauth-btn github" id="homeSignOutBtn">
        <span>Sign Out</span>
      </button>
    `;
    document.getElementById('homeSignOutBtn')?.addEventListener('click', () => {
      if (typeof window.performFullLogout === 'function') {
        window.performFullLogout();
      } else {
        window.location.href = '/?logged_out=' + Date.now();
      }
    });
  }

  function openRegisterModal(e) {
    if (document.body.classList.contains('is-logged-in')) {
      return; // Logged in: do not intercept, allow direct navigation to /dashboard
    }
    const target = (e && (e.currentTarget || e.target)) ? (e.currentTarget || e.target).closest('a, button') : null;
    if (target && target.getAttribute('href') === '/dashboard') {
      return;
    }
    if (e) e.preventDefault();
    initClient();
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeRegisterModal() {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  triggers.forEach((btn) => btn.addEventListener('click', openRegisterModal));
  closeBtn?.addEventListener('click', closeRegisterModal);
  backdrop?.addEventListener('click', closeRegisterModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) closeRegisterModal();
  });

  const pageParams = new URLSearchParams(window.location.search);
  const rawReturn = pageParams.get('return_to') || '';
  const targetReturn = (rawReturn.startsWith('/') && !rawReturn.startsWith('//')) ? rawReturn : '/dashboard';

  const SPINNER_SVG = `<svg class="nx-btn-spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;
  const ERROR_ICON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;

  function setAuthLoading(activeBtn, provider) {
    const allBtns = document.querySelectorAll('[data-home-oauth]');
    allBtns.forEach((b) => {
      b.disabled = true;
      b.classList.add('is-loading');
    });
    if (activeBtn) {
      if (!activeBtn.getAttribute('data-original-html')) {
        activeBtn.setAttribute('data-original-html', activeBtn.innerHTML);
      }
      const capProvider = provider === 'github' ? 'GitHub' : 'Google';
      activeBtn.innerHTML = `${SPINNER_SVG}<span>Connecting to ${capProvider}...</span>`;
    }
    if (statusEl) {
      statusEl.className = 'nx-reg-status is-loading';
      const capProvider = provider === 'github' ? 'GitHub' : 'Google';
      statusEl.innerHTML = `${SPINNER_SVG}<span>Contacting ${capProvider} authentication... please wait</span>`;
    }
  }

  function resetAuthLoading(errorMessage = '') {
    const allBtns = document.querySelectorAll('[data-home-oauth]');
    allBtns.forEach((b) => {
      b.disabled = false;
      b.classList.remove('is-loading');
      const orig = b.getAttribute('data-original-html');
      if (orig) {
        b.innerHTML = orig;
        b.removeAttribute('data-original-html');
      }
    });

    if (statusEl) {
      if (errorMessage) {
        statusEl.className = 'nx-reg-status has-error';
        statusEl.innerHTML = `${ERROR_ICON_SVG}<span>${errorMessage}</span>`;
      } else {
        statusEl.className = 'nx-reg-status';
        statusEl.innerHTML = '';
      }
    }
  }

  document.querySelectorAll('[data-home-oauth]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = btn.dataset.homeOauth;
      if (provider !== 'google' && provider !== 'github') return;

      // Start loading animation on clicked button
      setAuthLoading(btn, provider);

      try {
        await initClient();
        if (!sbClient) {
          resetAuthLoading('Authentication service is not configured yet. Please check your Supabase credentials.');
          return;
        }

        const { error } = await sbClient.auth.signInWithOAuth({
          provider,
          options: { redirectTo: window.location.origin + targetReturn }
        });

        if (error) {
          resetAuthLoading(`Sign-in error: ${error.message || 'Failed to initialize ' + provider + ' sign-in.'}`);
        } else {
          // Keep loading animation running while browser redirects to provider
          if (statusEl) {
            statusEl.className = 'nx-reg-status is-loading';
            const cap = provider === 'github' ? 'GitHub' : 'Google';
            statusEl.innerHTML = `${SPINNER_SVG}<span>Redirecting to ${cap}... You will return once authorized.</span>`;
          }
        }
      } catch (err) {
        console.error('[Supabase Auth] OAuth exception:', err);
        resetAuthLoading(`Sign-in could not be completed: ${err.message || 'Please check your internet connection and try again.'}`);
      }
    });
  });

  // Check if returning with OAuth error from Supabase in URL hash or search params
  function checkUrlForAuthErrors() {
    try {
      const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
      const search = window.location.search.startsWith('?') ? window.location.search.slice(1) : '';
      const params = new URLSearchParams(hash.includes('error=') ? hash : (search.includes('error=') ? search : ''));
      const errDesc = params.get('error_description');
      const errCode = params.get('error');

      if (errDesc || errCode) {
        const readable = decodeURIComponent((errDesc || errCode).replace(/\+/g, ' '));
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);

        // Open modal and show clear error message
        openRegisterModal();
        resetAuthLoading(`Authentication canceled or failed: ${readable}. Please click below to try again.`);
      }
    } catch (_) {}
  }
  checkUrlForAuthErrors();

  if (pageParams.get('auth') === 'signin') {
    pageParams.delete('auth');
    const cleanUrl = window.location.pathname + (pageParams.toString() ? '?' + pageParams.toString() : '') + window.location.hash;
    window.history.replaceState({}, '', cleanUrl);
    if (!document.body.classList.contains('is-logged-in')) {
      openRegisterModal();
    }
  }

  initClient();
})();

// ═══════════════════════════════════════════════════════════════
// ── NAVBAR AUTH STATE — Dashboard, Notifications & Profile Dropdowns ──
// ═══════════════════════════════════════════════════════════════
// ── NAVBAR AUTHENTICATION STATE & DROPDOWNS ──
// Before login: ONLY Register button is visible.
// After login: Register button disappears; Dashboard, Notifications, and Profile buttons appear.
// ═══════════════════════════════════════════════════════════════
(function initNavAuthState() {
  const regBtn          = document.getElementById('navRegisterBtn');
  const dashBtn         = document.getElementById('navDashBtn');
  const notifWrap       = document.getElementById('navNotifWrap');
  const profileWrap     = document.getElementById('navProfileWrap');
  const mobileRegLi     = document.getElementById('mobileRegisterLi');
  const mobileDashLi    = document.getElementById('mobileDashLi');
  const mobileNavRegBtn = document.getElementById('mobileNavRegBtn');
  const mobileDashBtn   = document.getElementById('mobileDashBtn');
  const mobileUserLinks = document.getElementById('mobileUserLinks');
  const mobileSignOut   = document.getElementById('mobileSignOutBtn');

  const notifBtn        = document.getElementById('navNotifBtn');
  const notifDropdown   = document.getElementById('notifDropdown');
  const profileBtn      = document.getElementById('navProfileBtn');
  const profileDropdown = document.getElementById('profileDropdown');
  const profileInit     = document.getElementById('navProfileInitials');
  const popoverAvatar   = document.getElementById('popoverAvatar');
  const popoverName     = document.getElementById('popoverName');
  const popoverEmail    = document.getElementById('popoverEmail');
  const popoverRole     = document.getElementById('popoverRole');
  const popoverCoins    = document.getElementById('popoverCoins');
  const popoverAdminLink = document.getElementById('popoverAdminLink');
  const popoverAuthBtn  = document.getElementById('popoverSignOutBtn');
  const popoverAuthText = document.getElementById('popoverAuthBtnText');
  const regModal        = document.getElementById('registerModal');

  // Toggle notification dropdown
  if (notifBtn && notifDropdown) {
    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (profileDropdown) profileDropdown.style.display = 'none';
      const isOpen = notifDropdown.style.display === 'block';
      notifDropdown.style.display = isOpen ? 'none' : 'block';
    });
  }

  // Toggle profile dropdown
  if (profileBtn && profileDropdown) {
    profileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (notifDropdown) notifDropdown.style.display = 'none';
      const isOpen = profileDropdown.style.display === 'block';
      profileDropdown.style.display = isOpen ? 'none' : 'block';
    });
  }

  // Close dropdowns on outside click
  document.addEventListener('click', (e) => {
    if (notifDropdown && !notifDropdown.contains(e.target) && e.target !== notifBtn) {
      notifDropdown.style.display = 'none';
    }
    if (profileDropdown && !profileDropdown.contains(e.target) && e.target !== profileBtn) {
      profileDropdown.style.display = 'none';
    }
  });

  let currentUser = null;
  let sbClient = null;

  async function performFullLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch (_) {}

    try {
      const cfgRes = await fetch('/api/auth/config').catch(() => null);
      if (cfgRes && cfgRes.ok) {
        const cfg = await cfgRes.json();
        if (cfg.configured && cfg.url && cfg.anonKey && window.supabase?.createClient) {
          const client = window.supabase.createClient(cfg.url, cfg.anonKey);
          await client.auth.signOut({ scope: 'global' });
        }
      }
    } catch (_) {}

    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('sb-') || k.includes('supabase') || k.includes('token') || k.includes('nx_') || k.includes('auth'))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(k => localStorage.removeItem(k));
      sessionStorage.clear();
      document.cookie = 'nx_session=; Max-Age=0; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
      document.cookie = 'nx_csrf=; Max-Age=0; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
    } catch (_) {}

    currentUser = null;
    setAuthStateUI(false);
    window.location.href = '/?logged_out=' + Date.now();
  }
  window.performFullLogout = performFullLogout;

  function setAuthStateUI(isLoggedIn) {
    document.body.classList.toggle('is-logged-in', Boolean(isLoggedIn));
    document.body.classList.toggle('is-guest', !isLoggedIn);

    // Transform ALL register buttons across the landing page to DASHBOARD when logged in
    const registerButtons = document.querySelectorAll('a[data-register-trigger], .hp-cta-row a.hp-btn-primary');
    registerButtons.forEach(btn => {
      // Do not alter specific nav buttons which have dedicated dashboard counterparts
      if (btn.id === 'navRegisterBtn' || btn.id === 'mobileNavRegBtn') return;

      if (isLoggedIn) {
        btn.textContent = 'DASHBOARD →';
        btn.href = '/dashboard';
        btn.setAttribute('data-auth-state', 'logged-in');
      } else {
        btn.textContent = 'REGISTER';
        btn.href = '#register';
        btn.removeAttribute('data-auth-state');
      }
    });

    if (isLoggedIn) {
      if (regModal && regModal.classList.contains('active')) {
        regModal.classList.remove('active');
        regModal.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
      }
      // User is authenticated:
      // Hide Register button completely
      if (regBtn) regBtn.style.setProperty('display', 'none', 'important');
      if (mobileRegLi) mobileRegLi.style.setProperty('display', 'none', 'important');
      if (mobileNavRegBtn) mobileNavRegBtn.style.setProperty('display', 'none', 'important');

      // Show Dashboard, Notification, and Profile buttons in nav-actions
      if (dashBtn) dashBtn.style.setProperty('display', 'inline-flex', 'important');
      if (notifWrap) notifWrap.style.setProperty('display', 'inline-flex', 'important');
      if (profileWrap) profileWrap.style.setProperty('display', 'inline-flex', 'important');
      if (mobileDashLi) {
        if (window.innerWidth <= 768) {
          mobileDashLi.style.setProperty('display', 'block');
        } else {
          mobileDashLi.style.setProperty('display', 'none', 'important');
        }
      }

      // Show mobile menu user links and dashboard CTA
      if (mobileDashBtn) mobileDashBtn.style.setProperty('display', 'flex', 'important');
      if (mobileUserLinks) mobileUserLinks.style.setProperty('display', 'flex', 'important');
      if (mobileSignOut) mobileSignOut.style.setProperty('display', 'flex', 'important');
    } else {
      // User is guest (before registration/login):
      // Show ONLY Register button
      if (regBtn) regBtn.style.setProperty('display', 'inline-flex', 'important');
      if (mobileRegLi) {
        if (window.innerWidth <= 768) {
          mobileRegLi.style.setProperty('display', 'block');
        } else {
          mobileRegLi.style.setProperty('display', 'none', 'important');
        }
      }
      if (mobileNavRegBtn) mobileNavRegBtn.style.setProperty('display', 'flex', 'important');

      // Hide Dashboard, Notification, and Profile buttons
      if (dashBtn) dashBtn.style.setProperty('display', 'none', 'important');
      if (notifWrap) notifWrap.style.setProperty('display', 'none', 'important');
      if (profileWrap) profileWrap.style.setProperty('display', 'none', 'important');
      if (mobileDashLi) mobileDashLi.style.setProperty('display', 'none', 'important');

      // Hide mobile menu user links and dashboard CTA
      if (mobileDashBtn) mobileDashBtn.style.setProperty('display', 'none', 'important');
      if (mobileUserLinks) mobileUserLinks.style.setProperty('display', 'none', 'important');
      if (mobileSignOut) mobileSignOut.style.setProperty('display', 'none', 'important');
    }
  }

  // Handle Mobile Sign Out button click
  if (mobileSignOut) {
    mobileSignOut.addEventListener('click', performFullLogout);
  }

  async function checkSession() {
    try {
      // 0. If user just triggered logout, do not attempt to auto-reconnect
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.has('logged_out')) {
        urlParams.delete('logged_out');
        const clean = window.location.pathname + (urlParams.toString() ? '?' + urlParams.toString() : '') + window.location.hash;
        window.history.replaceState({}, '', clean);
        currentUser = null;
        setAuthStateUI(false);
        return;
      }

      // 1. Try server-side session cookie first, with fallback to saved local token or Supabase JWT
      const localSessionTok = localStorage.getItem('nx_session_token');
      const localSbTok = localStorage.getItem('nx_supabase_token');
      if (localSessionTok && !document.cookie.includes('nx_session=')) {
        document.cookie = `nx_session=${encodeURIComponent(localSessionTok)}; path=/; max-age=604800; SameSite=Lax`;
      }
      const initialHeaders = {};
      if (localSbTok) {
        initialHeaders['Authorization'] = `Bearer ${localSbTok}`;
        initialHeaders['X-Supabase-Token'] = localSbTok;
      } else if (localSessionTok) {
        initialHeaders['Authorization'] = `Bearer ${localSessionTok}`;
      }
      let res = await fetch('/api/auth/me', { headers: initialHeaders, credentials: 'include' });
      let data = res.ok ? await res.json() : null;

      // 2. If cookie session not found or incomplete, check Supabase JS local session
      if (!data || !data.ok || !data.user || !data.user.email) {
        let cfg = null;
        try {
          const cfgRes = await fetch('/api/auth/config');
          if (cfgRes.ok) cfg = await cfgRes.json();
        } catch (_) {}
        const url = (cfg && cfg.url) || 'https://cjjpmhygaqqxsnwbwnhu.supabase.co';
        const anonKey = (cfg && cfg.anonKey) || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNqanBtaHlnYXFxeHNud2J3bmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4ODgwNjcsImV4cCI6MjExMTQ2NDA2N30.-ZaIPLvYVZG77CuforH7Pk5HErrAtoyweiJ_mpLGNts';

        if (url && anonKey && window.supabase?.createClient) {
          if (!sbClient) {
            sbClient = window.supabase.createClient(url, anonKey, {
              auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
            });
          }

          // If URL contains PKCE auth code, exchange it explicitly
          const urlCode = urlParams.get('code');
          if (urlCode) {
            try {
              await sbClient.auth.exchangeCodeForSession(urlCode);
              // Clean the code from URL after exchange
              urlParams.delete('code');
              const cleanUrl = window.location.pathname + (urlParams.toString() ? '?' + urlParams.toString() : '');
              window.history.replaceState({}, '', cleanUrl);
            } catch (errCode) {
              console.warn('[Navbar Auth] Code exchange notice:', errCode);
            }
          }

          let { data: sData } = await sbClient.auth.getSession();
          if (!sData?.session?.access_token) {
            await new Promise(r => setTimeout(r, 500));
            const retry = await sbClient.auth.getSession();
            sData = retry.data;
          }

          if (sData?.session?.access_token) {
            const supabaseJwt = sData.session.access_token;
            // Store Supabase JWT for future requests (dashboard, etc.)
            localStorage.setItem('nx_supabase_token', supabaseJwt);

            // Send Supabase JWT directly to api_me — this works even without DB!
            // The server verifies the JWT with Supabase REST API and returns user data
            res = await fetch('/api/auth/me', {
              headers: { 'Authorization': `Bearer ${supabaseJwt}` },
              credentials: 'include'
            });
            data = res.ok ? await res.json() : null;

            // Also try to establish a server cookie session (best-effort, may fail on Vercel)
            const u = sData.session.user;
            const meta = u?.user_metadata || {};
            fetch('/api/auth/oauth-callback', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                provider: u?.app_metadata?.provider || 'google',
                access_token: supabaseJwt
              })
            }).then(cbRes => {
              if (cbRes && cbRes.ok) return cbRes.json();
            }).then(cbData => {
              if (cbData?.session_token) {
                document.cookie = `nx_session=${encodeURIComponent(cbData.session_token)}; path=/; max-age=604800; SameSite=Lax`;
                localStorage.setItem('nx_session_token', cbData.session_token);
              }
              if (cbData?.csrf_token) {
                document.cookie = `nx_csrf=${encodeURIComponent(cbData.csrf_token)}; path=/; max-age=604800; SameSite=Lax`;
                localStorage.setItem('nx_csrf_token', cbData.csrf_token);
              }
            }).catch(() => {});

            // Ensure user object has complete identity from Supabase session
            if (u) {
              const uEmail = u.email || '';
              const uName = meta.full_name || meta.name || uEmail.split('@')[0] || 'Member';
              const uAvatar = meta.avatar_url || meta.picture || '';
              if (!data || !data.ok || !data.user || !data.user.email) {
                data = {
                  ok: true,
                  user: {
                    id: u.id,
                    email: uEmail,
                    full_name: uName,
                    avatar_url: uAvatar,
                    auth_provider: u?.app_metadata?.provider || 'google',
                    role: 'member',
                    email_verified: true,
                    nexcoin_balance: 0
                  }
                };
              } else {
                data.user.email = data.user.email || uEmail;
                data.user.full_name = data.user.full_name || uName;
                data.user.avatar_url = data.user.avatar_url || uAvatar;
              }
            }
          }
        }
      }

      if (data && data.ok) {
        currentUser = data.user || data;
        const name = currentUser.full_name || currentUser.name || currentUser.email || 'Member';
        const initials = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) || 'NX';
        const avatarUrl = currentUser.avatar_url || currentUser.picture || '';

        // Profile Button: show avatar photo if available, otherwise initials
        if (profileBtn) {
          if (avatarUrl) {
            profileBtn.innerHTML = `<img src="${avatarUrl}" alt="${name}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" onerror="this.outerHTML='<span id=\\'navProfileInitials\\'>${initials}</span>'">`;
          } else {
            profileBtn.innerHTML = `<span id="navProfileInitials">${initials}</span>`;
          }
        }

        // Popover Avatar: show avatar photo if available, otherwise initials
        if (popoverAvatar) {
          if (avatarUrl) {
            popoverAvatar.innerHTML = `<img src="${avatarUrl}" alt="${name}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" onerror="this.outerHTML='<span id=\\'popoverAvatarInitials\\'>${initials}</span>'">`;
          } else {
            popoverAvatar.innerHTML = `<span id="popoverAvatarInitials">${initials}</span>`;
          }
        }

        if (popoverName) popoverName.textContent = name;
        if (popoverEmail) popoverEmail.textContent = currentUser.email || '';
        if (popoverRole) popoverRole.textContent = (currentUser.role || 'VENTURE CELL').toUpperCase();
        if (popoverCoins) popoverCoins.textContent = (currentUser.nexcoin_balance || 0) + ' NX';
        if (popoverAuthText) popoverAuthText.textContent = 'Sign Out';

        const userRole = (currentUser.role || '').toLowerCase();
        const isAdminRole = ['admin', 'superadmin', 'reviewer', 'checkin'].includes(userRole);
        if (popoverAdminLink) popoverAdminLink.style.display = isAdminRole ? 'flex' : 'none';

        setAuthStateUI(true);
      } else {
        // Guest mode
        currentUser = null;
        if (profileInit) profileInit.textContent = 'NX';
        if (popoverAvatar) popoverAvatar.textContent = 'NX';
        if (popoverName) popoverName.textContent = 'Guest Member';
        if (popoverEmail) popoverEmail.textContent = 'Sign in to access your portal';
        if (popoverRole) popoverRole.textContent = 'EXPLORER';
        if (popoverCoins) popoverCoins.textContent = '0 NX';
        if (popoverAuthText) popoverAuthText.textContent = 'Sign In / Register';
        if (popoverAdminLink) popoverAdminLink.style.display = 'none';

        setAuthStateUI(false);
      }
    } catch (err) {
      console.warn('[Navbar] Auth check notice:', err);
      setAuthStateUI(false);
    }
  }

  // Handle Auth Button Click in popover (Sign Out if logged in, Open Register modal if guest)
  if (popoverAuthBtn) {
    popoverAuthBtn.addEventListener('click', async () => {
      if (currentUser) {
        await performFullLogout();
      } else {
        // Open registration/login modal
        if (profileDropdown) profileDropdown.style.display = 'none';
        if (regModal) {
          regModal.classList.add('active');
          regModal.setAttribute('aria-hidden', 'false');
          document.body.style.overflow = 'hidden';
        } else {
          window.location.href = '/?auth=signin&return_to=' + encodeURIComponent('/dashboard');
        }
      }
    });
  }

  // Initialize immediately to avoid layout flash
  setAuthStateUI(false);
  checkSession();
})();

// ═══════════════════════════════════════════════════════════════
// ── 900MS NEO-BRUTALIST CRIME SCENE BARRICADE INTRO (FORNEXCELL) ──
// ═══════════════════════════════════════════════════════════════
(function initNexCellCrimeTapeIntro() {
  const curtain = document.getElementById('nxIntroCurtain');
  if (!curtain) return;

  const giantName = document.getElementById('introGiantName');
  const skipBtn   = document.getElementById('nxIntroSkipBtn');

  // Exact angles and retraction trajectories from fornexcell
  const tapeConfigs = [
    { id: 'nxTape1', baseY: -65, angle: 6,    dirSign: -1 }, // Slanted +6deg  -> Retracts to Top-Left (-X, -Y)
    { id: 'nxTape2', baseY: 45,  angle: -7,   dirSign: -1 }, // Slanted -7deg  -> Retracts to Bottom-Left (-X, +Y)
    { id: 'nxTape3', baseY: -10, angle: 3.5,  dirSign: 1 },  // Slanted +3.5deg -> Retracts to Bottom-Right (+X, +Y)
    { id: 'nxTape4', baseY: 20,  angle: -4.5, dirSign: 1 },  // Slanted -4.5deg -> Retracts to Top-Right (+X, -Y)
    { id: 'nxTape5', baseY: 80,  angle: 8,    dirSign: -1 }  // Slanted +8deg  -> Retracts to Top-Left (-X, -Y)
  ];

  const tapes = tapeConfigs.map(cfg => {
    return { el: document.getElementById(cfg.id), cfg };
  }).filter(t => t.el);

  let isFinished = false;
  let timerHold = null;
  let timerRetract = null;
  let timerCleanup = null;

  function getTravelDistance() {
    return Math.max(window.innerWidth * 1.85, 2600);
  }

  function finishIntro(immediate) {
    if (isFinished) return;
    isFinished = true;
    clearTimeout(timerHold);
    clearTimeout(timerRetract);
    clearTimeout(timerCleanup);

    if (immediate) {
      curtain.classList.add('nx-intro-finished');
      document.body.style.overflow = '';
      return;
    }

    // Pull back tapes along their exact collinear angle vectors in opposite directions
    const travelDistance = getTravelDistance();
    tapes.forEach(({ el, cfg }) => {
      const rad = (cfg.angle * Math.PI) / 180;
      const move = cfg.dirSign * travelDistance;
      const x = move * Math.cos(rad);
      const y = cfg.baseY + (move * Math.sin(rad));
      el.style.transition = 'transform 0.48s cubic-bezier(0.7, 0, 0.84, 0), opacity 0.35s ease';
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${cfg.angle}deg)`;
      el.style.opacity = '0';
    });

    if (giantName) {
      giantName.style.transition = 'transform 0.5s ease-out, opacity 0.4s ease-out';
      giantName.style.transform = 'scale(1.06)';
      giantName.style.opacity = '0';
    }

    // Fade out curtain background
    timerRetract = setTimeout(() => {
      curtain.classList.add('nx-intro-exiting');
    }, 180);

    // Final removal after animation completes
    timerCleanup = setTimeout(() => {
      curtain.classList.add('nx-intro-finished');
      document.body.style.overflow = '';
    }, 550);
  }

  function startIntro() {
    // Lock scroll during intro
    document.body.style.overflow = 'hidden';

    const travelDistance = getTravelDistance();

    // 1. Position tapes at initial offscreen coordinates along angle
    tapes.forEach(({ el, cfg }) => {
      const rad = (cfg.angle * Math.PI) / 180;
      const startMove = -cfg.dirSign * travelDistance * 0.75;
      const startX = startMove * Math.cos(rad);
      const startY = cfg.baseY + (startMove * Math.sin(rad));
      el.style.transition = 'none';
      el.style.transform = `translate3d(${startX.toFixed(1)}px, ${startY.toFixed(1)}px, 0) rotate(${cfg.angle}deg)`;
      el.style.opacity = '0';
    });

    // 2. High-velocity entrance slam
    requestAnimationFrame(() => {
      tapes.forEach(({ el, cfg }, index) => {
        const delay = index * 28; // Rapid staggered slam
        setTimeout(() => {
          if (isFinished) return;
          el.style.transition = 'transform 0.38s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.22s ease';
          el.style.transform = `translate3d(0px, ${cfg.baseY}px, 0) rotate(${cfg.angle}deg)`;
          el.style.opacity = '1';
        }, delay);
      });
    });

    // 3. 900ms intro duration requested by user: hold for 900ms then trigger pull-back
    timerHold = setTimeout(() => {
      finishIntro(false);
    }, 900);
  }

  // Skip button click
  if (skipBtn) {
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      finishIntro(true);
    });
  }

  // Click on curtain to skip
  curtain.addEventListener('click', () => finishIntro(false));

  // Escape or Spacebar to fast-skip
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Escape' || e.key === ' ') && !isFinished) {
      finishIntro(true);
    }
  });

  // Start immediately
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startIntro);
  } else {
    startIntro();
  }
})();

// ═══════════════════════════════════════════════════════════════
// ── JUMPING CREATURE SPOTLIGHT INSPECTION (FISH & DOLPHINS) ──
// ═══════════════════════════════════════════════════════════════
(function initJumpingFishSpotlight() {
  const modal = document.getElementById('fishSpotlightModal');
  const backdrop = document.getElementById('fishSpotlightBackdrop');
  const closeBtn = document.getElementById('closeFishSpotlightBtn');
  const stage = document.getElementById('fishSpotlightStage');
  const tagEl = document.getElementById('fishSpotlightTag');
  const wordEl = document.getElementById('fishSpotlightWord');
  const headlineEl = document.getElementById('fishSpotlightHeadline');
  const descEl = document.getElementById('fishSpotlightDesc');

  let activeCreature = null;

  const CREATURE_VOCAB = {
    'IDEA': {
      headline: 'Audacious Founder Spark',
      desc: 'Every radical venture begins with an unfiltered insight. Question assumptions, identify underserved friction points, and dare to imagine new possibilities.'
    },
    'CODE': {
      headline: 'Architecting Scalable Systems',
      desc: 'Translating venture concepts into clean, resilient, and production-grade architectures. Writing software that scales reliably under real campus and market demand.'
    },
    'BUILD': {
      headline: 'Relentless Prototype Execution',
      desc: 'Moving from the sketchbook to a live, working prototype at maximum velocity. Iterating rapidly, testing continuously, and delivering tangible utility.'
    },
    'SHIP': {
      headline: 'Deploying Into The Real World',
      desc: 'A product only truly comes alive when real users hold it. We ship fearlessly to production, measure customer signal, and refine the loop.'
    },
    'INNOVATE': {
      headline: 'Defying The Status Quo',
      desc: 'Radical innovation happens at the intersection of disciplines. Connecting design, engineering, and venture thinking to solve stubborn campus problems.'
    },
    'VENTURE': {
      headline: 'Scaling Enduring Enterprises',
      desc: 'Nurturing student-founded projects into sustainable, fundable organizations with proven unit economics, mentorship networks, and ecosystem roots.'
    }
  };

  function buildEnlargedFishSvg(word) {
    return `
      <svg viewBox="-40 -25 90 50" width="310" height="155" class="enlarged-creature-svg" role="img" aria-label="Enlarged Jumping Fish with text ${word}">
        <defs>
          <linearGradient id="enlargedFishGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#143c8a"/>
            <stop offset="100%" stop-color="#0a1d44"/>
          </linearGradient>
        </defs>
        <!-- Fish Body -->
        <path d="M 38 0 C 25 -14, 10 -14, -20 -5 L -34 -15 L -26 0 L -34 15 L -20 5 C 10 14, 25 14, 38 0 Z" 
              fill="url(#enlargedFishGrad)" stroke="#f3f1e2" stroke-width="2" stroke-linejoin="round"/>
        <!-- Pencil Scales Detail -->
        <path d="M 8 -4 Q 13 0 8 4 M -2 -4 Q 3 0 -2 4 M -12 -4 Q -7 0 -12 4" fill="none" stroke="#7ca3e6" stroke-width="1.2" opacity="0.6"/>
        <!-- Dorsal Fin -->
        <path d="M 5 -12 Q -3 -22 -10 -5" fill="#081a42" stroke="#f3f1e2" stroke-width="1.8"/>
        <!-- Pelvic Fin -->
        <path d="M 9 7 Q 2 18 14 10" fill="#081a42" stroke="#800020" stroke-width="1.6"/>
        <!-- Eye -->
        <circle cx="27" cy="-3" r="2.8" fill="#800020" stroke="#061431" stroke-width="0.8"/>
        <circle cx="28" cy="-3.5" r="1" fill="#ffffff"/>
        <!-- Innovation Text Badge on Flank -->
        <rect x="-18" y="-9" width="36" height="18" rx="4" fill="#061431" stroke="#800020" stroke-width="1.5"/>
        <text x="0" y="4.5" font-family="'Courier New', monospace, sans-serif" font-size="10" font-weight="900" text-anchor="middle" fill="#f3f1e2" letter-spacing="1.2">${word}</text>
      </svg>
    `;
  }

  function buildEnlargedDolphinSvg(word) {
    return `
      <svg viewBox="-90 -35 150 70" width="345" height="160" class="enlarged-creature-svg" role="img" aria-label="Enlarged Leaping Dolphin with text ${word}">
        <defs>
          <linearGradient id="enlargedDolphinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#12377d"/>
            <stop offset="100%" stop-color="#07183d"/>
          </linearGradient>
        </defs>
        <!-- Dolphin Body -->
        <path d="M 52 2 C 42 -10, 18 -20, -10 -20 C -36 -20, -56 -10, -74 -2 L -88 -16 L -80 -2 L -88 12 L -74 2 C -56 12, -28 18, 2 15 C 26 13, 42 7, 52 2 Z"
              fill="url(#enlargedDolphinGrad)" stroke="#f3f1e2" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Underbelly curve -->
        <path d="M -42 1 C -18 7, 6 6, 24 3" fill="none" stroke="#7ca3e6" stroke-width="1" stroke-dasharray="3 2" opacity="0.7"/>
        <!-- Dorsal Fin -->
        <path d="M 6 -20 Q -5 -33 -16 -17 Z" fill="#061638" stroke="#f3f1e2" stroke-width="1.8"/>
        <!-- Pectoral Flipper -->
        <path d="M 14 9 Q 2 24 22 14 Z" fill="#061638" stroke="#f3f1e2" stroke-width="1.6"/>
        <!-- Eye & Beak -->
        <circle cx="38" cy="-2.5" r="2.8" fill="#800020" stroke="#061431" stroke-width="0.8"/>
        <circle cx="39" cy="-3" r="1" fill="#ffffff"/>
        <path d="M 52 2 L 40 2" fill="none" stroke="#f3f1e2" stroke-width="1.2"/>
        <!-- Innovation Text Badge on Flank -->
        <rect x="-30" y="-11" width="60" height="22" rx="4" fill="#061431" stroke="#800020" stroke-width="1.6"/>
        <text x="0" y="5" font-family="'Courier New', monospace, sans-serif" font-size="11" font-weight="900" text-anchor="middle" fill="#f3f1e2" letter-spacing="1.5">${word}</text>
      </svg>
    `;
  }

  function openSpotlight(creature) {
    if (!modal) return;
    activeCreature = creature;
    activeCreature.style.animationPlayState = 'paused';

    const textEl = creature.querySelector('text');
    const word = textEl ? textEl.textContent.trim().toUpperCase() : 'INNOVATE';
    const isDolphin = creature.classList.contains('creature-dolphin');

    const vocab = CREATURE_VOCAB[word] || {
      headline: 'Innovation Catalyst',
      desc: `The "${word}" badge symbolizes the creative ambition and relentless execution of our student cohort.`
    };

    if (stage) stage.innerHTML = isDolphin ? buildEnlargedDolphinSvg(word) : buildEnlargedFishSvg(word);
    if (tagEl) tagEl.textContent = isDolphin ? 'LEAPING VENTURE DOLPHIN' : 'JUMPING INNOVATION FISH';
    if (wordEl) wordEl.textContent = word;
    if (headlineEl) headlineEl.textContent = vocab.headline;
    if (descEl) descEl.textContent = vocab.desc;

    modal.classList.add('is-active');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeSpotlight() {
    if (!modal) return;
    modal.classList.remove('is-active');
    modal.setAttribute('aria-hidden', 'true');
    if (activeCreature) {
      activeCreature.style.animationPlayState = 'running';
      activeCreature = null;
    }
  }

  // Click on jumping creature - ONLY while it is jumping in the air
  document.addEventListener('click', (e) => {
    const creature = e.target.closest('.jumping-creature');
    if (!creature) return;

    // Check if creature is currently in the air (jumping phase)
    // In CSS keyframes, opacity is >= 0.85 during the jump, and 0 while resting underwater
    const style = window.getComputedStyle(creature);
    const opacity = parseFloat(style.opacity);
    if (isNaN(opacity) || opacity < 0.2) {
      // Underwater: do nothing
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    openSpotlight(creature);
  });

  if (closeBtn) closeBtn.addEventListener('click', closeSpotlight);
  if (backdrop) backdrop.addEventListener('click', closeSpotlight);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && modal.classList.contains('is-active')) {
      closeSpotlight();
    }
  });
})();

