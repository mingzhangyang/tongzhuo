import { svg } from './dom';

/** 雾里的信号站。`align` 决定放不下时先裁哪一头。 */
export function harborScene(align: 'YMid' | 'YMax' = 'YMid'): SVGSVGElement {
  return svg(`
<svg viewBox="0 0 400 260" preserveAspectRatio="xMid${align} slice" role="img" aria-label="夜里起雾的港口，山崖上有一座亮着灯的信号站">
  <defs>
    <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#101c26"/><stop offset=".65" stop-color="#29434e"/><stop offset="1" stop-color="#4d6c71"/>
    </linearGradient>
    <linearGradient id="hs-beam" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0" stop-color="#ffdf9a" stop-opacity=".75"/><stop offset="1" stop-color="#ffdf9a" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="400" height="260" fill="url(#hs-sky)"/>
  <circle cx="86" cy="52" r="17" fill="#e8dfc8" opacity=".8"/>
  <path d="M0 178 60 160l44 12 52-20 60 24 70-10 114 20v74H0Z" fill="#1f3641"/>
  <path class="harbor-beam" d="M286 84 40 40v78Z" fill="url(#hs-beam)"/>
  <path d="M228 260c6-46 22-74 52-88h52c30 12 52 44 68 88Z" fill="#0c161e"/>
  <g>
    <path d="M272 104h30l6 70h-42Z" fill="#d8d2c0"/><path d="M270 126h34l1.600 18h-37.200Z" fill="#b4513f"/>
    <rect x="270" y="78" width="34" height="26" rx="3" fill="#ffdf9a"/><path d="M266 104h42v6h-42zM268 78l19-16 19 16Z" fill="#22323c"/>
    <path d="M280 78v26M294 78v26" stroke="#22323c" stroke-width="2"/>
    <rect x="308" y="140" width="52" height="34" fill="#38505a"/><path d="M302 142l32-18 32 18Z" fill="#22323c"/>
    <rect x="318" y="150" width="12" height="12" fill="#ffcf73"/><rect x="338" y="150" width="12" height="12" fill="#ffcf73"/>
    <path d="M344 126V88m-10 8h20m-16-7h12" stroke="#22323c" stroke-width="2.500" fill="none"/>
  </g>
  <path d="M0 214c60-10 110 8 170 0s120-8 230 2v44H0Z" fill="#182b35"/>
  <path d="M60 222h44l-7 12H68zM80 222v-22l16 18z" fill="#0c161e"/>
  <g class="harbor-fog" fill="#a9bfbf">
    <ellipse cx="90" cy="186" rx="130" ry="13" opacity=".28"/><ellipse cx="300" cy="200" rx="150" ry="12" opacity=".3"/><ellipse cx="180" cy="232" rx="190" ry="14" opacity=".2"/>
  </g>
</svg>`);
}
