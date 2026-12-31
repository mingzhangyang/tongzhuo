import { EMBLEMS, SEALS, type Emblem, type MechanismId, type Seal } from '../../../shared/foghorn';
import { svg } from '../../dom';

/** 拉杆：手柄朝上是没拉，朝下是拉下了。颜色由 CSS 决定。 */
export function leverArt(): SVGSVGElement {
  return svg(`
<svg viewBox="0 0 64 124" aria-hidden="true">
  <defs>
    <linearGradient id="lv-plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a5f68"/><stop offset=".5" stop-color="#2a3b43"/><stop offset="1" stop-color="#1a272e"/></linearGradient>
    <linearGradient id="lv-shaft" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6f8086"/><stop offset=".35" stop-color="#eef2ee"/><stop offset="1" stop-color="#5a6a70"/></linearGradient>
    <radialGradient id="lv-shine" cx=".35" cy=".28" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".35" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
  </defs>
  <rect x="12" y="8" width="40" height="108" rx="9" fill="url(#lv-plate)" stroke="#070d12" stroke-width="1.500"/>
  <g fill="#0b1419"><circle cx="18" cy="14" r="1.800"/><circle cx="46" cy="14" r="1.800"/><circle cx="18" cy="110" r="1.800"/><circle cx="46" cy="110" r="1.800"/></g>
  <rect x="26" y="20" width="12" height="84" rx="6" fill="#04080b"/><rect x="26.500" y="20.500" width="11" height="83" rx="5.500" fill="none" stroke="#5b7078" stroke-opacity=".5"/>
  <circle class="lever-led" cx="32" cy="110" r="3.200"/>
  <g class="lever-arm"><rect x="28.500" y="24" width="7" height="38" rx="3.500" fill="url(#lv-shaft)"/>
  <circle class="lever-knob" cx="32" cy="23" r="15"/><circle cx="32" cy="23" r="15" fill="url(#lv-shine)"/></g>
  <circle cx="32" cy="62" r="8.500" fill="#33454d" stroke="#0b1419"/><path d="M27.500 62h9" stroke="#0b1419" stroke-width="2"/>
</svg>`);
}

/** 屋顶的灯。加上 `is-lit` 就亮。 */
export function lampArt(): SVGSVGElement {
  const rays = [-152, -118, -62, -28, 12, 168].map((degrees) => {
    const edge = (offset: number) => {
      const angle = ((degrees + offset) * Math.PI) / 180;
      return `${(180 + 260 * Math.cos(angle)).toFixed(0)} ${(80 + 260 * Math.sin(angle)).toFixed(0)}`;
    };
    return `<path d="M180 80 ${edge(-5)} ${edge(5)}Z"/>`;
  }).join('');
  return svg(`
<svg class="lamp-art" viewBox="0 0 360 170" preserveAspectRatio="xMidYMax slice" role="img" aria-label="屋顶的信号灯，在按长短节奏闪">
  <defs>
    <radialGradient id="lamp-glow"><stop offset="0" stop-color="#fff3cf"/><stop offset=".28" stop-color="#ffcf73" stop-opacity=".5"/><stop offset="1" stop-color="#ffcf73" stop-opacity="0"/></radialGradient>
    <radialGradient id="lamp-ray" gradientUnits="userSpaceOnUse" cx="180" cy="80" r="200"><stop offset="0" stop-color="#ffe6ab" stop-opacity=".5"/><stop offset="1" stop-color="#ffe6ab" stop-opacity="0"/></radialGradient>
    <linearGradient id="lamp-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08131d"/><stop offset=".7" stop-color="#1f3d49"/><stop offset="1" stop-color="#3d6069"/></linearGradient>
    <linearGradient id="lamp-brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6d4a1d"/><stop offset=".4" stop-color="#e9bf74"/><stop offset="1" stop-color="#5d3e17"/></linearGradient>
    <radialGradient id="lamp-mist"><stop offset="0" stop-color="#b4c9c8" stop-opacity=".4"/><stop offset="1" stop-color="#b4c9c8" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="360" height="170" fill="url(#lamp-sky)"/>
  <g fill="#eef3e6" opacity=".7"><circle cx="38" cy="26" r="1"/><circle cx="82" cy="52" r=".8"/><circle cx="110" cy="18" r="1.100"/><circle cx="262" cy="24" r=".9"/><circle cx="300" cy="50" r="1.100"/><circle cx="334" cy="20" r=".8"/></g>
  <g class="lamp-glow" fill="url(#lamp-ray)">${rays}</g>
  <circle class="lamp-glow" cx="180" cy="80" r="130" fill="url(#lamp-glow)"/>
  <ellipse cx="70" cy="136" rx="150" ry="22" fill="url(#lamp-mist)"/><ellipse cx="300" cy="122" rx="140" ry="18" fill="url(#lamp-mist)"/>
  <path d="M84 170l38-32h116l38 32Z" fill="#0a141b"/><path d="M122 138h116l5 4H117Z" fill="#33495a"/><path d="M110 149h140M97 160h166" stroke="#1b2d37" stroke-width="1.500"/>
  <path d="M170 138v-22h20v22Z" fill="url(#lamp-brass)"/><rect x="148" y="109" width="64" height="8" rx="3" fill="url(#lamp-brass)"/>
  <rect class="lamp-glass" x="157" y="50" width="46" height="59" rx="11"/>
  <g class="lamp-glow"><rect x="171" y="62" width="18" height="36" rx="9" fill="#fff"/></g>
  <path d="M157 70h46M157 89h46M171.500 50v59M188.500 50v59" stroke="#1c2b34" stroke-width="2.500"/><rect x="157" y="50" width="46" height="59" rx="11" fill="none" stroke="url(#lamp-brass)" stroke-width="3"/>
  <path d="M148 51c4-13 18-20 32-21 14 1 28 8 32 21Z" fill="url(#lamp-brass)"/><path d="M180 30v-6" stroke="#8a5c22" stroke-width="3"/><circle cx="180" cy="22" r="4" fill="#e9bf74"/>
</svg>`);
}

const EMBLEM_ART: Record<Emblem, string> = {
  anchor: '<circle cx="32" cy="12" r="5"/><path d="M32 17v37M21 25h22M12 38c1 11 9 16 20 16s19-5 20-16M12 38l-4 7M12 38l7 4M52 38l4 7M52 38l-7 4"/>',
  lighthouse: '<path d="M25 24h14l4 32H21ZM24 24v-8h16v8M22 16l10-8 10 8M24 36h16M22.500 46h19M46 18l10-4M46 22h11M18 18 8 14M18 22H7"/>',
  gull: '<path d="M6 28c9-9 18-8 25 5 6-13 16-15 27-7-10-1-17 3-21 12-2 6-9 8-13 4-3-8-9-13-18-14Z"/><path d="m24 42-5 6M31 44l-1 7"/>',
  wheel: '<circle cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="5"/><path d="M32 6v21M32 37v21M6 32h21M37 32h21M13.600 13.600l14.800 14.800M35.600 35.600l14.800 14.800M50.400 13.600 35.600 28.400M28.400 35.600 13.600 50.400"/>',
};

const engraved = (className: string, label: string, marks: string) => svg(
  `<svg class="${className}" viewBox="0 0 64 64" role="img" aria-label="${label}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${marks}</svg>`,
);

export function emblemArt(emblem: Emblem): SVGSVGElement {
  return engraved('emblem', `柜门上的徽记：${EMBLEMS[emblem]}`, EMBLEM_ART[emblem]);
}

const dot = (x: number, y: number, r = 2.2) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const star = (x: number, y: number, r: number) => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = (Math.PI * i) / 5 - Math.PI / 2;
    const radius = i % 2 ? r * 0.45 : r;
    return `${(x + radius * Math.cos(angle)).toFixed(1)} ${(y + radius * Math.sin(angle)).toFixed(1)}`;
  });
  return `<path d="M${points.join('L')}Z" fill="currentColor" stroke-width="1.500"/>`;
};
const tentacle = (x: number) => `M${x} 34c-4 5 4 9 0 14s2 6 0 9`;
const wave = (y: number) => `M14 ${y}c4-5 8-5 12 0s8 5 12 0 8-5 12 0`;

const JELLY = `<path d="M11 33a21 23 0 0 1 42 0c-3.500 3.500-7 3.500-10.500 0-3.500 3.500-7 3.500-10.500 0-3.500 3.500-7 3.500-10.500 0-3.500 3.500-7 3.500-10.500 0Z"/>${dot(25, 23)}${dot(39, 23)}`;
const MOON = '<path d="M40 7a26 26 0 1 0 0 50 27 27 0 0 1 0-50Z"/>';
const EYE = (y: number) => `<path d="M7 ${y}c11-16 39-16 50 0-11 16-39 16-50 0Z"/><circle cx="32" cy="${y}" r="6.500"/>${dot(32, y)}`;
const SPIRAL = (x: number, y: number) => `<path d="M${x} ${y}a4 4 0 0 1 8 0 8 8 0 0 1-16 0 12 12 0 0 1 24 0 16 16 0 0 1-32 0 19 19 0 0 1 36-7"/>`;
const HOOK = '<circle cx="42" cy="9" r="4"/><path d="M42 13v27a13 13 0 0 1-26 0v-8M16 32l8 7"/>';
const FISHTAIL = 'M32 40v5c-3 7-9 11-16 11 2-4 3-7 2-10 5 0 10-1 14-5 4 4 9 5 14 5-1 3 0 6 2 10-7 0-13-4-16-11';

/** 图案要让人一眼看得出和「孪生」的那个差在哪，又不好用一个词说清楚。 */
const SEAL_ART: Record<Seal, string> = {
  'jelly-three': `${JELLY}<path d="${tentacle(21)}${tentacle(32)}${tentacle(43)}"/>`,
  'jelly-five': `${JELLY}<path d="${[16, 24, 32, 40, 48].map(tentacle).join('')}"/>`,
  'fish-bones': `<path d="M7 32c4-10 10-13 17-13v26c-7 0-13-3-17-13Z"/>${dot(17, 28)}<path d="M24 32h24M31 22v20M38 24v16M44 27v10M48 32l10-9v18Z"/>`,
  'fish-crown': `<path d="M5 41c9-15 30-17 41 0-11 17-32 15-41 0ZM46 41l12-10v20Z"/>${dot(17, 38)}<path d="M27 36c3 3 3 7 0 10M16 24 13 9l7 6 6-9 6 9 7-6-3 15Z"/>`,
  'waves-two': `<circle cx="32" cy="32" r="25"/><path d="${wave(26)}${wave(39)}"/>`,
  'waves-three': `<circle cx="32" cy="32" r="25"/><path d="${wave(21)}${wave(32)}${wave(43)}"/>`,
  'moon-star': `${MOON}${star(44, 32, 10)}`,
  'moon-drop': `${MOON}<path d="M44 20c5 7 8 11 8 15a8 8 0 0 1-16 0c0-4 3-8 8-15Z"/>`,
  'eye-tear': `${EYE(24)}<path d="M32 43c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11Z"/>`,
  'eye-rays': `${EYE(41)}<path d="M32 18V6M16 22 9 12M48 22l7-10"/>`,
  'shell-empty': `${SPIRAL(29, 33)}<path d="M49 26c6 6 7 14 3 24H22"/>`,
  'shell-snail': `${SPIRAL(23, 30)}<path d="M43 25c2 9 1 15-3 21M9 56h36c9 0 13-6 13-14v-6M9 56c0-5 4-8 9-9M58 36l-5-10M58 36l4-11"/>${dot(53, 24)}${dot(62, 23)}`,
  'hook-star': `${HOOK}${star(16, 21, 10)}`,
  'hook-heart': `${HOOK}<path d="M16 29C9 24 5 20 7 15c2-4 7-4 9 0 2-4 7-4 9 0 2 5-2 9-9 14Z" fill="currentColor" stroke-width="1.500"/>`,
  'tail-key': `<circle cx="32" cy="13" r="8"/><path d="M32 21v19M32 27h9M32 34h7"/><path d="${FISHTAIL}"/>`,
  'tail-fork': `<path d="M20 6v9a12 12 0 0 0 24 0V6M32 5v35"/><path d="${FISHTAIL}"/>`,
};

export function sealArt(seal: Seal): SVGSVGElement {
  return engraved('seal-art', SEALS[seal], SEAL_ART[seal]);
}

/** 铺在桌上的旧海图。 */
export function chartPaper(): SVGSVGElement {
  const lines = Array.from({ length: 9 }, (_, i) => `M${i * 50} 0v300M0 ${i * 50}h400`).join('');
  const rose = Array.from({ length: 8 }, (_, i) =>
    `<path d="M0 0 ${i % 2 ? '3 -9 0 -20 -3 -9' : '5 -12 0 -36 -5 -12'}Z" transform="rotate(${i * 45})"/>`).join('');
  return svg(`
<svg class="chart-paper" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <path d="${lines}" stroke="#7a5c33" stroke-opacity=".22" fill="none"/>
  <path d="M0 40c40 6 52 34 90 30s44-34 86-36 30-34 60-34H0ZM400 190c-34 4-40 30-76 34s-40 40-84 42-40 34-60 34h220Z" fill="#a98a55" fill-opacity=".3" stroke="#7a5c33" stroke-opacity=".5"/>
  <path d="M0 52c40 6 56 34 94 30s46-34 90-36 34-40 60-46M400 178c-34 4-44 30-80 34s-40 40-84 42-46 34-66 46" fill="none" stroke="#7a5c33" stroke-opacity=".22"/>
  <path d="M60 250c50-20 60-80 130-90s90-50 140-90" fill="none" stroke="#9c3d2c" stroke-opacity=".5" stroke-width="2" stroke-dasharray="7 7"/>
  <g transform="translate(332 62)" fill="#7a5c33" fill-opacity=".45"><circle r="25" fill="none" stroke="#7a5c33" stroke-opacity=".45"/>${rose}</g>
</svg>`);
}

const ICONS: Record<MechanismId, string> = {
  levers: '<path d="M5 20h14M12 20v-9M12 11l4-6"/><circle cx="16.500" cy="4.500" r="2.500"/>',
  lamp: '<path d="M8 9h8v8H8ZM7 20h10M9 17v3M15 17v3M9 9l3-5 3 5M4 11 2 10M4 15l-2 1M20 11l2-1M20 15l2 1"/>',
  chart: '<circle cx="12" cy="12" r="9"/><path d="m15.500 8.500-2 5-5 2 2-5Z"/>',
  safe: '<rect x="3.500" y="4" width="17" height="15" rx="2"/><circle cx="12" cy="11.500" r="3.500"/><path d="M12 8V6.500M12 15v1.500M7 19v2M17 19v2"/>',
};

export function mechanismIcon(id: MechanismId): SVGSVGElement {
  return svg(`<svg class="mechanism-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg>`);
}

/** 评分用的小灯塔。点亮了就是得到了。 */
export function beaconArt(): SVGSVGElement {
  return svg(`
<svg class="beacon-art" viewBox="0 0 48 56" aria-hidden="true">
  <g class="beacon-light"><path d="M24 15 0 6v18ZM24 15 48 6v18Z" fill="#ffcf73" opacity=".5"/><circle cx="24" cy="15" r="11" fill="#ffcf73" opacity=".45"/></g>
  <path d="M19 22h10l4 30H15Z" class="beacon-body"/><path d="M18 32h12l1 8H17Z" class="beacon-band"/><path d="M16 20h16v3H16ZM17 10c2-5 5-6 7-7 2 1 5 2 7 7Z" class="beacon-cap"/><rect x="19" y="10" width="10" height="10" class="beacon-glass"/>
</svg>`);
}
