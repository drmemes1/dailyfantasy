// Tiny drawings for the on-demand chest layer. Only fixed artwork can enter the SVG.
// Item names from the library are always displayed separately through textContent.
const star = '<path fill="#ffcf49" d="M50 5 64 34 96 39 73 62 79 94 50 79 21 94 27 62 4 39 36 34Z"/>';
const drawings = new Map<string, string>([
  ['guardian', `<path fill="#4d9073" d="M5 10L40 30H60L95 10L81 54L91 78L50 95L9 78L19 54Z"/><path fill="#efbb76" d="M22 40Q50 25 78 40L70 72L50 83L30 72Z"/><path d="M33 52h6m22 0h6M43 65q7 8 14 0" fill="none"/>`],
  ['mystery', `<path fill="#ffe699" d="M7 18L33 7L65 21L93 11V81L65 94L33 80L7 91Z"/><path stroke="#dc6446" stroke-dasharray="5 9" d="M21 63Q60 95 64 41" fill="none"/><path d="M57 32l20 20m-20 0l20-20"/>`],
  ['twenty', `<circle fill="#92dae3" cx="50" cy="50" r="43"/><path fill="none" stroke-width="10" d="M32 37Q35 17 56 23Q81 34 52 51L50 59M50 74v1"/>`],
  ['finish', `<path fill="#ffdd8e" d="M6 18Q32 13 50 28Q68 13 94 18V80Q72 75 50 90Q28 75 6 80Z"/><path d="M50 28V90M18 40L35 43M18 54L35 57M66 43L82 40M66 57L82 54"/>`],
  ['invent', `<path fill="#ffd477" d="M36 73C36 58 14 58 16 34Q20 5 50 5Q80 5 84 34C86 58 64 58 64 73Z"/><path fill="none" d="M50 72V48L36 36M50 48L64 36M37 82H63M42 92H58"/>`],
  ['box', `<path fill="#f08b59" d="M11 34L49 14L89 34V74L50 94L11 74Z"/><path fill="#ffca59" d="M11 34L50 52L89 34V74L50 94L11 74Z"/><path fill="#ffc487" d="M11 34L3 51L38 68L50 52L63 68L97 51L89 34L50 52Z"/><path fill="none" stroke="#7451ea" stroke-width="10" d="M37 19C36 1 69 4 62 19Q58 25 51 27V29M51 42v1"/>`],
  ['sound', `<path fill="none" stroke-width="11" d="M12 63V47A38 38 0 0 1 88 47V63"/><g fill="#30c8bd"><rect x="5" y="48" width="24" height="38" rx="10"/><rect x="71" y="48" width="24" height="38" rx="10"/></g><path stroke="#fe8064" stroke-width="7" d="M40 52V67M50 40V79M60 52V67"/>`],
  ['fact', `<path stroke-width="16" d="M62 64L86 88"/><path stroke="#ff9072" stroke-width="9" d="M62 64L86 88"/><circle cx="42" cy="41" r="34" fill="#ffcc55"/><circle cx="42" cy="41" r="26" fill="#c2f8ff" stroke-width="3"/><path stroke="#218778" stroke-width="8" fill="none" d="M28 42L39 52L56 30"/>`],
  ['teams', `<path fill="none" stroke-width="8" d="M34 25H7Q7 51 35 51M66 25H93Q93 51 65 51"/><path fill="#ffca3e" d="M24 12H76Q77 55 56 60V73H66V84H34V73H44V60Q23 55 24 12Z"/><rect x="23" y="80" width="54" height="13" fill="#7661bd" rx="5"/><path fill="#fff5b4" stroke="none" d="M50 19L56 31L68 32L59 41L61 53L50 47L39 53L41 41L32 32L44 31Z"/>`],
  ['rather', `<circle cx="50" cy="50" r="34" fill="#9372e7"/><path fill="#ffd357" d="M17 47C-32 98 54 48 80 36C101 24 84 23 75 26C112 18 97 40 61 60C13 85-12 78 17 47Z"/><circle fill="#fff7ba" cx="42" cy="33" r="7" stroke="none"/><path fill="#ffa255" d="M81 3L85 12L95 15L85 19L81 29L77 19L67 15L77 12Z"/>`],
  ['bingo', `<rect x="8" y="8" width="84" height="84" rx="13" fill="#fff9d9"/><path d="M36 9V91M64 9V91M9 36H91M9 64H91" stroke-width="3"/><g fill="#ff9066"><circle cx="22" cy="78" r="9"/><circle cx="50" cy="50" r="9"/><circle cx="78" cy="22" r="9"/></g><path fill="none" stroke="#47bbb0" stroke-width="7" d="M15 21L21 27L29 16M70 77L76 83L85 72"/>`],
  ['alien', `<path fill="none" d="M50 13V33"/><circle cx="50" cy="12" r="8" fill="#ffbd49"/><path fill="#7ce8b1" d="M9 56C9 15 91 15 91 56Q91 82 50 94Q9 82 9 56Z"/><g fill="#392f54"><ellipse cx="30" cy="55" rx="9" ry="13"/><ellipse cx="70" cy="55" rx="9" ry="13"/></g><g fill="#fff" stroke="none"><circle cx="27" cy="50" r="4"/><circle cx="67" cy="50" r="4"/></g><path fill="none" d="M42 72Q50 82 58 72"/>`],
  ['egg', `<path fill="#68dfce" d="M50 5C23 5 2 61 23 83Q50 107 77 83C98 61 77 5 50 5Z"/>
    <path fill="#15a8ae" stroke="none" d="M71 24C84 68 62 97 21 76Q39 104 73 83Q94 66 71 24Z"/>
    <g fill="#fff4af" stroke="none"><circle cx="39" cy="34" r="9"/><circle cx="66" cy="53" r="7"/><circle cx="37" cy="68" r="6"/></g>
    <path fill="none" stroke="#fff" d="M29 47Q27 50 27 56"/>`],
  ['dice', `<path fill="#fff9df" d="M8 28 52 6 92 25 90 73 49 95 8 73Z"/>
    <path fill="#f77771" d="M8 28 49 49V95L8 73Z"/><path fill="#ca4847" d="M49 49 92 25 90 73 49 95Z"/>
    <ellipse cx="50" cy="27" rx="9" ry="5" fill="#372858" stroke="none"/>
    <g fill="white" stroke="none"><circle cx="20" cy="46" r="5"/><circle cx="37" cy="74" r="5"/><circle cx="80" cy="44" r="5"/><circle cx="69" cy="60" r="5"/><circle cx="58" cy="76" r="5"/></g>`],
  ['riddle', `<rect x="24" y="8" width="52" height="65" rx="26" fill="#b3c5e6"/><rect x="37" y="21" width="26" height="42" rx="13" fill="#fff"/>
    <rect x="12" y="42" width="76" height="50" rx="12" fill="#ffbe3b"/><path fill="#362851" d="M45 76 47 67A7 7 0 1 1 53 67L55 76Z"/>`],
  ['compass', `<circle cx="50" cy="13" r="10" fill="#ffe08a"/><circle cx="50" cy="55" r="40" fill="#ffce5a"/><circle cx="50" cy="55" r="31" fill="#caf7f4"/>
    <path fill="#fa6267" d="M68 30 61 63 39 47Z"/><path fill="white" d="M32 80 61 63 39 47Z"/>`],
  ['potion', `<g transform="rotate(18 50 50)"><path fill="#c6f8ff" d="M34 15H66V28H61V57A28 28 0 1 1 39 57V28H34Z" transform="translate(0 -4) scale(1 .93)"/>
    <path fill="#b079ff" d="M32 60Q40 55 50 60T68 60A21 21 0 1 1 32 60Z" stroke="none"/>
    <path stroke="white" d="M39 69V74"/><circle cx="53" cy="47" r="4" fill="#955edb" stroke="none"/></g>`],
  ['tune', `<path fill="#996bf2" d="M27 25 83 6V66C83 84 54 89 54 72Q54 60 71 60V30L39 40V79C39 96 9 102 9 84Q9 71 27 71Z"/>`],
  ['scrap', `<path fill="#ffe498" d="M7 18 37 6 65 18 93 6V82L65 94 37 82 7 94Z"/>
    <path stroke="#d89244" stroke-width="3" d="M37 13V77M65 24V87"/><path stroke-dasharray="4 9" fill="none" d="M19 72Q23 44 44 54T72 41"/>
    <path stroke="#cf3d45" stroke-width="8" d="M60 21 81 40M61 40 81 21"/>`],
  ['story', `<path fill="#a79cea" d="M5 59 20 23 50 10 82 24 95 66 71 88H26Z"/><path d="M22 34 46 23" stroke="white"/>
    <g transform="translate(25 28) scale(.5)">${star}</g>`],
  ['echo', `<path fill="#ff9a93" d="M39 89Q-4 55 9 37Q8 19 27 21Q33 4 50 13Q67 4 73 21Q92 19 91 37Q104 55 61 89Z"/>
    <path stroke="#fff3d6" d="M23 40 41 69M50 26V66M77 40 59 69"/><path fill="#ffcd6a" d="M34 77H66V92H34Z"/>`],
  ['hands', `<path fill="#ffc961" d="M28 55L14 24Q9 9 22 9Q29 9 42 40L49 13Q54 0 64 9Q69 12 61 41Q80 35 81 56C92 96 33 111 20 72Q9 48 28 55Z"/><path fill="none" d="M28 55Q62 48 51 66L37 70M61 41L58 56M72 42L69 55"/>`],
  ['chat', `<path fill="#8bd7ff" d="M8 34Q8 8 49 8T92 40Q94 70 54 71L27 92L28 68Q8 61 8 34Z"/><path fill="none" stroke-width="9" d="M29 40h1M49 40h1M69 40h1"/>`],
  ['chicken', `<path fill="#f45954" d="M27 31Q12 14 34 15Q43 -5 54 15Q75 13 60 32Z"/>
    <path fill="#ffda51" d="M18 92Q34 67 24 60C0 38 31 14 54 23Q80 33 65 56Q53 72 73 92Z"/>
    <path fill="#ff853e" d="M61 41 92 53 61 62Z"/><circle fill="#24204a" cx="46" cy="40" r="4"/>`],
]);

export function prizeArt(game?: string) {
  return `<svg viewBox="0 0 100 100" aria-hidden="true" stroke="#392f54" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${drawings.get(game ?? '') ?? star}</svg>`;
}

// Separate lid and base so the hinge can open without obscuring the prize.
export const chestArt = `<svg viewBox="0 0 160 128" aria-hidden="true" fill="var(--wood)" stroke="#463045" stroke-width="5" stroke-linejoin="round">
  <ellipse cx="80" cy="117" rx="73" ry="8" stroke="none" fill="#1f2440" opacity=".16"/>
  <g class="lid">
    <path fill="var(--lid)" d="M9 62V48Q9 19 35 19H125Q151 19 151 48V62Z"/>
    <path fill="var(--band)" d="M28 62V38Q28 22 38 19H57Q47 29 47 41V62ZM132 62V38Q132 22 122 19H103Q113 29 113 41V62Z"/>
    <path stroke="#fff2b9" stroke-linecap="round" d="M59 30H95"/>
  </g>
  <path d="M10 61H150V105Q150 116 139 116H21Q10 116 10 105Z"/>
  <path stroke-width="3" opacity=".6" d="M13 89H147"/>
  <path fill="var(--band)" d="M28 63H47V116H28ZM113 63H132V116H113Z"/>
  <path fill="#ffe18c" d="M5 57H155V68H5Z"/>
  <path fill="#ffbc40" d="M63 56H97V80L80 90 63 80Z"/>
  <path stroke-linecap="round" stroke-width="8" d="M80 68V75"/>
  <g fill="#fff2b9" stroke="none"><circle cx="38" cy="103" r="4"/><circle cx="122" cy="103" r="4"/></g>
</svg>`;
