// Juniper's headphones. Decorative artwork only, with no interactive controls.
export const headphones = `<svg aria-hidden="true" viewBox="0 0 96 96">
<circle cx="48" cy="48" r="47" fill="#e4f1ed"/>
<path d="M16 55V44C16 0 80 0 80 44V55" stroke="#263554" stroke-width="8" fill="none"/>
<path d="M18 39C23 9 73 9 78 39" stroke="#6e7599" stroke-width="3" fill="none"/>
<path d="M18 57L22 23Q23 18 28 22L40 33Q48 30 56 33L68 22Q73 18 74 23L78 57Q76 72 48 83Q20 72 18 57" fill="#e87e39"/>
<path d="M27 41L26 28L37 37M69 41L70 28L59 37" fill="#923f34"/>
<path d="M18 56Q36 54 48 68Q60 54 78 56Q76 72 48 83Q20 72 18 56" fill="#fff5dd"/>
<path d="M30 51q4-6 9 0m18 0q5-6 9 0M44 69q4 6 8 0" stroke="#242c46" stroke-width="3.5" stroke-linecap="round" fill="none"/>
<path d="M42 62Q48 59 54 62Q48 72 42 62" fill="#242c46"/>
<g fill="#263554" stroke="#304260" stroke-width="3"><rect x="10" y="43" width="14" height="25" rx="6"/><rect x="72" y="43" width="14" height="25" rx="6"/></g>
<path d="M13 49v12M83 49v12" stroke="#67cbbb" stroke-width="5" stroke-linecap="round"/></svg>`;

export const soundStyle=`
#beat.on[data-sound]{width:min(410px,calc(100% - 36px));padding:12px 18px;gap:14px;bottom:142px;border-radius:24px;box-shadow:0 6px 20px #22384b22}
#beat[data-sound] .art{display:grid;width:64px;height:64px}
#beat[data-sound] .art svg{width:100%}
#beat[data-sound] .txt{font-size:clamp(18px,2.5vw,24px)}
#beat[data-sound] .chip{padding:0;background:none!important;margin-bottom:5px;color:#15655f!important;font-size:12px}
#game:not(.parked) #beat.on[data-sound]{bottom:32px}
#game:has(#beat.on[data-sound]):not(.parked) #next{opacity:0}
@media(max-width:760px){#game #beat.on[data-sound]{bottom:32px}#game:has(#beat.on[data-sound]) #next{opacity:0}}
`;
