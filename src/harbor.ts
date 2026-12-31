import { svg } from './dom';

/** foggy：起雾，等人来救。clear：雾散了，船靠岸。lost：灯灭了，雾吞没一切。 */
export type Mood = 'foggy' | 'clear' | 'lost';

const LABELS: Record<Mood, string> = {
  foggy: '夜里起雾的港口，山崖上有一座亮着灯的信号站',
  clear: '雾散了，一条船亮着灯开进港口',
  lost: '信号站的灯灭了，雾盖住了港口',
};

const STARS = [
  [24, 30, 1.1], [62, 18, 0.8], [118, 44, 0.9], [150, 16, 1.2], [188, 58, 0.8], [206, 26, 1], [236, 12, 0.8],
  [252, 46, 1.1], [330, 22, 1.2], [352, 56, 0.8], [378, 34, 1], [140, 78, 0.7], [44, 88, 0.8], [368, 92, 0.7],
];

/** 放不下时先裁哪一头。page 裁天空，strip 两头都裁，window 裁海面，灯总看得见。 */
const FRAMES = {
  page: 'viewBox="0 0 400 260" preserveAspectRatio="xMidYMax slice"',
  strip: 'viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice"',
  window: 'viewBox="0 46 400 190" preserveAspectRatio="xMidYMin slice"',
};

/** 雾里的信号站。 */
export function harborScene(frame: keyof typeof FRAMES, mood: Mood = 'foggy'): SVGSVGElement {
  return svg(`
<svg class="harbor is-${mood}" ${FRAMES[frame]} role="img" aria-label="${LABELS[mood]}">
  <defs>
    <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#08131d"/><stop offset=".45" stop-color="#16303d"/><stop offset=".75" stop-color="#3d6069"/>
    </linearGradient>
    <linearGradient id="hs-sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b4a55"/><stop offset=".4" stop-color="#152c38"/><stop offset="1" stop-color="#08131b"/>
    </linearGradient>
    <linearGradient id="hs-beam" gradientUnits="userSpaceOnUse" x1="287" y1="88" x2="-20" y2="88">
      <stop offset="0" stop-color="#fff0c4" stop-opacity=".9"/><stop offset=".25" stop-color="#ffdf9a" stop-opacity=".4"/><stop offset="1" stop-color="#ffdf9a" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="hs-back" gradientUnits="userSpaceOnUse" x1="287" y1="88" x2="480" y2="88">
      <stop offset="0" stop-color="#ffdf9a" stop-opacity=".5"/><stop offset="1" stop-color="#ffdf9a" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="hs-tower" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#f3ecd9"/><stop offset=".55" stop-color="#cfc6af"/><stop offset="1" stop-color="#7f8077"/>
    </linearGradient>
    <linearGradient id="hs-cliff" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2c35"/><stop offset="1" stop-color="#060d13"/></linearGradient>
    <radialGradient id="hs-moon"><stop offset="0" stop-color="#f2ead2" stop-opacity=".55"/><stop offset="1" stop-color="#f2ead2" stop-opacity="0"/></radialGradient>
    <radialGradient id="hs-lamp"><stop offset="0" stop-color="#fff3cf"/><stop offset=".3" stop-color="#ffcf73" stop-opacity=".6"/><stop offset="1" stop-color="#ffcf73" stop-opacity="0"/></radialGradient>
    <radialGradient id="hs-fog"><stop offset="0" stop-color="#c3d5d3" stop-opacity=".62"/><stop offset=".6" stop-color="#b4c9c8" stop-opacity=".28"/><stop offset="1" stop-color="#a9bfbf" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="400" height="260" fill="url(#hs-sky)"/>
  <g fill="#eef3e6">${STARS.map(([x, y, r], i) => `<circle class="harbor-star star-${i % 3}" cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
  <circle cx="86" cy="54" r="52" fill="url(#hs-moon)"/>
  <circle cx="86" cy="54" r="16" fill="#f2ead2"/><circle cx="81" cy="50" r="3" fill="#d6cdb2" opacity=".7"/><circle cx="91" cy="59" r="2.200" fill="#d6cdb2" opacity=".7"/><circle cx="90" cy="47" r="1.500" fill="#d6cdb2" opacity=".6"/>
  <path d="M0 172 48 152l38 14 50-24 58 26 66-12 70-16 70 18v40H0Z" fill="#274551" opacity=".75"/>
  <path d="M0 184 40 170l60 12 70-14 90 14 140-10v30H0Z" fill="#1c3541"/>
  <rect y="184" width="400" height="76" fill="url(#hs-sea)"/>
  <g class="harbor-glitter" stroke="#f2ead2" stroke-linecap="round" stroke-width="1.600">
    <path d="M74 190h24" opacity=".7"/><path d="M80 197h20" opacity=".5"/><path d="M68 204h22M96 204h8" opacity=".45"/><path d="M78 212h26" opacity=".32"/><path d="M70 221h16M94 221h14" opacity=".24"/>
  </g>
  <g class="harbor-ship"><path d="M96 208h74l-9 17h-55Z" fill="#0a141b"/><path d="M112 208v-13h40v13Z" fill="#1b2d37"/><path d="M138 195v-13h10v13Z" fill="#b4513f"/><path d="M122 195v-24M122 173l-14 20M122 173l14 20" stroke="#0a141b" stroke-width="1.600"/>
    <g fill="#ffcf73"><rect x="116" y="199" width="5" height="5"/><rect x="125" y="199" width="5" height="5"/><rect x="134" y="199" width="5" height="5"/><circle cx="122" cy="171" r="2.400"/></g><path d="M100 230h62M112 235h36" stroke="#ffcf73" stroke-opacity=".35" stroke-width="1.600" stroke-linecap="round"/></g>
  <g class="harbor-boat"><path d="M40 216h34l-5 9H46Z" fill="#0a141b"/><path d="M56 216v-19l13 15Z" fill="#24404b"/><path d="M55 216v-21" stroke="#0a141b" stroke-width="1.500"/><circle cx="44" cy="213" r="1.700" fill="#ffcf73"/></g>
  <g class="harbor-beam"><path d="M287 84v8L-20 142V24Z" fill="url(#hs-beam)"/><path d="M287 85v6l193 24V62Z" fill="url(#hs-back)"/></g>
  <path d="M218 260c5-40 20-62 44-76l12-8h58c34 10 56 42 76 84Z" fill="url(#hs-cliff)"/>
  <path d="M238 222l18-20 10 6-14 22ZM330 188l22 10 12 20-20-8Z" fill="#2a414b" opacity=".6"/>
  <g>
    <circle class="harbor-halo" cx="287" cy="88" r="46" fill="url(#hs-lamp)"/>
    <path d="M273 106h28l7 72h-42Z" fill="url(#hs-tower)"/>
    <path d="M271.500 122h31l1.700 17h-34.400Z" fill="#b4513f"/><path d="M268.300 155h37.400l1.700 17h-40.800Z" fill="#b4513f"/>
    <path d="M273 106h28l7 72h-10l-8-72Z" fill="#0b141a" opacity=".22"/>
    <path d="M283 178v-12a4 4 0 0 1 8 0v12Z" fill="#22323c"/><rect x="284" y="144" width="6" height="7" rx="1" fill="#ffcf73" class="harbor-window"/>
    <path d="M266 102h42v5h-42Z" fill="#22323c"/><path d="M268 96v6M275 96v6M299 96v6M306 96v6M266 96h42" stroke="#22323c" stroke-width="1.500"/>
    <rect class="harbor-lantern" x="276" y="78" width="22" height="24" rx="2"/><path d="M283 78v24M291 78v24" stroke="#22323c" stroke-width="1.500"/>
    <path d="M273 78c2-9 8-14 14-15 6 1 12 6 14 15Z" fill="#22323c"/><path d="M287 63v-9" stroke="#22323c" stroke-width="2"/><circle cx="287" cy="53" r="2" fill="#22323c"/>
    <path d="M312 148h48v30h-48Z" fill="#344b55"/><path d="M306 150l30-17 30 17Z" fill="#1c2b34"/>
    <g class="harbor-window" fill="#ffcf73"><rect x="319" y="157" width="11" height="11" rx="1"/><rect x="341" y="157" width="11" height="11" rx="1"/></g><path d="M324.500 157v11M319 162.500h11M346.500 157v11M341 162.500h11" stroke="#344b55" stroke-width="1.200"/>
    <path d="M352 142v-42m-9 9h18m-15-8h12" stroke="#22323c" stroke-width="2" fill="none"/><circle class="harbor-beacon" cx="352" cy="99" r="2.400" fill="#e8664f"/>
  </g>
  <path d="M0 236c40-8 70 6 120-1s80 4 130-1 90 5 150-2v28H0Z" fill="#060d13"/>
  <g class="harbor-fog">
    <ellipse class="fog-a" cx="80" cy="184" rx="190" ry="26" fill="url(#hs-fog)"/><ellipse class="fog-b" cx="320" cy="206" rx="210" ry="26" fill="url(#hs-fog)"/><ellipse class="fog-a" cx="190" cy="238" rx="250" ry="28" fill="url(#hs-fog)"/><ellipse class="fog-b" cx="150" cy="150" rx="150" ry="14" fill="url(#hs-fog)" opacity=".6"/>
  </g>
</svg>`);
}
