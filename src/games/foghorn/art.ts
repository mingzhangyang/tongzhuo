import { EMBLEMS, type Emblem } from '../../../shared/foghorn';
import { svg } from '../../dom';

/** 拉杆：手柄朝上是没拉，朝下是拉下了。颜色由 CSS 决定。 */
export function leverArt(): SVGSVGElement {
  return svg(`
<svg viewBox="0 0 64 120" aria-hidden="true">
  <rect x="17" y="18" width="30" height="84" rx="8" fill="#0b141a"/><rect x="20" y="21" width="24" height="78" rx="6" fill="#182832"/>
  <rect x="29" y="28" width="6" height="64" rx="3" fill="#060c10"/>
  <circle cx="32" cy="24" r="1.800" fill="#7b8d92"/><circle cx="32" cy="96" r="1.800" fill="#7b8d92"/>
  <g class="lever-arm"><rect x="28" y="22" width="8" height="38" rx="3" fill="#aebbbb"/><rect x="28" y="22" width="3" height="38" rx="1.500" fill="#dfe6e3"/>
  <circle class="lever-knob" cx="32" cy="20" r="15"/><circle cx="27" cy="15" r="4" fill="#fff" opacity=".35"/></g>
  <circle cx="32" cy="60" r="8" fill="#46565c"/><circle cx="32" cy="60" r="3" fill="#8b9a9c"/>
</svg>`);
}

/** 屋顶的灯。加上 `is-lit` 就亮。 */
export function lampArt(): SVGSVGElement {
  return svg(`
<svg class="lamp-art" viewBox="0 0 360 170" preserveAspectRatio="xMidYMax slice" role="img" aria-label="屋顶的信号灯，在按长短节奏闪">
  <defs>
    <radialGradient id="lamp-glow"><stop offset="0" stop-color="#ffe6ab" stop-opacity=".95"/><stop offset=".35" stop-color="#ffcf73" stop-opacity=".45"/><stop offset="1" stop-color="#ffcf73" stop-opacity="0"/></radialGradient>
    <linearGradient id="lamp-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14232e"/><stop offset="1" stop-color="#3a565f"/></linearGradient>
  </defs>
  <rect width="360" height="170" fill="url(#lamp-sky)"/>
  <ellipse cx="80" cy="128" rx="120" ry="12" fill="#a9bfbf" opacity=".16"/><ellipse cx="290" cy="112" rx="120" ry="10" opacity=".16" fill="#a9bfbf"/>
  <circle class="lamp-glow" cx="180" cy="74" r="120" fill="url(#lamp-glow)"/>
  <path d="M90 170l34-34h112l34 34Z" fill="#0c161e"/><path d="M172 136v-22h16v22Z" fill="#22323c"/>
  <rect x="152" y="108" width="56" height="8" rx="2" fill="#38505a"/>
  <rect class="lamp-glass" x="158" y="50" width="44" height="58" rx="10"/>
  <path d="M158 70h44M158 88h44M172 50v58M188 50v58" stroke="#22323c" stroke-width="2.500"/>
  <path d="M150 50h60l-14-16h-32Z" fill="#22323c"/><circle cx="180" cy="31" r="4" fill="#38505a"/>
</svg>`);
}

const EMBLEM_ART: Record<Emblem, string> = {
  anchor: '<circle cx="32" cy="12" r="5"/><path d="M32 17v37M21 25h22M12 38c1 11 9 16 20 16s19-5 20-16M12 38l-4 7M12 38l7 4M52 38l4 7M52 38l-7 4"/>',
  lighthouse: '<path d="M25 24h14l4 32H21ZM24 24v-8h16v8M22 16l10-8 10 8M24 36h16M22.500 46h19M46 18l10-4M46 22h11M18 18 8 14M18 22H7"/>',
  gull: '<path d="M6 28c9-9 18-8 25 5 6-13 16-15 27-7-10-1-17 3-21 12-2 6-9 8-13 4-3-8-9-13-18-14Z"/><path d="m24 42-5 6M31 44l-1 7"/>',
  wheel: '<circle cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="5"/><path d="M32 6v21M32 37v21M6 32h21M37 32h21M13.600 13.600l14.800 14.800M35.600 35.600l14.800 14.800M50.400 13.600 35.600 28.400M28.400 35.600 13.600 50.400"/>',
};

export function emblemArt(emblem: Emblem): SVGSVGElement {
  return svg(`<svg class="emblem" viewBox="0 0 64 64" role="img" aria-label="柜门上的徽记：${EMBLEMS[emblem]}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${EMBLEM_ART[emblem]}</svg>`);
}
