// 自绘斜切字标。采用 SVG 保持不同设备上的标题轮廓一致。
export const title = `
<svg viewBox="0 0 482 119" aria-hidden="true" class="sr-wordmark">
  <defs>
    <g id="sr-glyphs" fill-rule="evenodd" transform="translate(40 1) skewX(-12)">
      <path d="M38 4H58L65 19H45ZM5 24H99V42H30V78H93V96H11V42H5Z"/>
      <path transform="translate(105)" d="M43 3H58Q74 19 100 30L89 45L74 37V47H27V37L9 46L1 31Q24 21 43 3ZM32 33H68L50 19ZM11 53H48V91H33V86H25V91H11ZM25 67V73H34V67ZM54 53H92V79Q92 91 80 91H74L70 76H76V68H68V99H54Z"/>
      <path transform="translate(208)" d="M32 4H52L44 19H96V35H36L28 51H50V40H67V51H92V65H67V75H100V91H67V100H50V91H2V75H50V65H9V52L18 35H6V19H25Z"/>
      <path transform="translate(313)" d="M8 15Q54 14 86 4L97 20Q78 26 61 28V41H92V57H61V68H100V85H61V88Q61 102 44 102H30L24 86H40Q44 86 44 84H0V68H44V57H10V41H44V30L14 33Z"/>
    </g>
  </defs>
  <defs><linearGradient id="sr-letter-fill" x2="0" y2="1">
    <stop offset="0" stop-color="#fffef4"/><stop offset="1" stop-color="#ffe3bb"/>
  </linearGradient></defs>
  <g fill="#ff572c">
    <path d="M4 67H44L42 72H1ZM12 80H40L37 84H9ZM0 92H24L22 95H0ZM447 11H481L477 16H444ZM449 25H470L467 28H448Z"/>
    <use href="#sr-glyphs" transform="translate(0 8)"/>
  </g>
  <use href="#sr-glyphs" fill="url(#sr-letter-fill)"/>
  <path d="M10 111L432 107L428 112L6 118Z" fill="#ff572c"/>
</svg>`

export const badge = `
<svg aria-hidden="true" viewBox="0 0 72 42" fill="currentColor">
  <path fill="#ff572c" d="M12 21a22 22 0 0 1 44 0H12Z"/>
  <path d="M6 24H32L20 29H3ZM36 24H61L65 29H47ZM3 32H17L8 39H0ZM51 32H66L72 39H61ZM34 25L24 39H15ZM35 25L42 39H54Z"/>
</svg>`

const icon = (shape: string) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`
export const flag = icon('<path d="M4 21V4c6-4 10 4 17 0v10c-7 4-11-4-17 0"/><path d="M5 4v5l5-1V3M10 8v5l5 2v-5M15 5v5l5-1V5" fill="currentColor" stroke="none"/>')
export const bike = icon('<circle cx="5.2" cy="16.5" r="3.9"/><circle cx="18.8" cy="16.5" r="3.9"/><path d="M18.8 16.5 14 4h-3M16 9h-5l-3.5 2H4L1.5 9M5 16.5h6L16 10"/>')
export const bars = icon('<path d="M5 19v-5M12 19V9M19 19V4" stroke-width="4"/>')
export const infinity = icon('<path d="M12 12c-2-3-4-5.5-6.1-5.5C-.4 6.5-.4 17.5 5.9 17.5c4.2 0 8-11 12.2-11 6.3 0 6.3 11 0 11-2.1 0-4.1-2.5-6.1-5.5Z" stroke-width="2.7"/>')
export const trophy = icon('<path d="M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3q0 7 4 7m10-7h4q0 7-4 7m-5 3v6m-4 0h8"/>')
export const speaker = icon('<path d="M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14"/>')
export const sliders = icon('<path d="M3 7h8m6 0h4M3 17h4m6 0h8"/><circle cx="14" cy="7" r="3"/><circle cx="10" cy="17" r="3"/>')
export const arrow = icon('<path stroke-width="3.8" stroke-linecap="butt" stroke-linejoin="miter" d="m3 3 8 9-8 9M13 3l8 9-8 9"/>')
export const heart = icon('<path d="M12 21 4 13C-3 6 6 0 12 6c6-6 15 0 8 7Z" fill="currentColor" stroke="none"/>')
export const bolt = icon('<path d="M14 2 4 14h7l-1 8 10-12h-7z" fill="currentColor"/>')
export const shield = icon('<path d="M12 2 3 5v6q0 7 9 11 9-4 9-11V5Z"/><path d="m8 12 3 3 5-6"/>')
export const star = icon('<path d="m12 2 3 6.4 7 .95-5.12 4.93L18.1 21 12 17.6 5.9 21l1.22-6.72L2 9.35l7-.95Z"/>')
export const siren = icon('<path d="M6 18v-5a6 6 0 0 1 12 0v5M3 19h18v2H3zM12 1v2M3 5l2 2M21 5l-2 2M9 13a3 3 0 0 1 3-3"/>')
export const keys = icon('<rect x="1" y="6" width="10" height="12" rx="2"/><rect x="13" y="6" width="10" height="12" rx="2"/><path d="m7 10-2 2 2 2m10-4 2 2-2 2"/>')
export const stick = icon('<rect x="1" y="6" width="22" height="12" rx="6"/><path d="M6 12h5"/><circle cx="15.5" cy="12" r="3" fill="currentColor"/>')
export const items = {
  bat: icon('<path d="M7 15 16 3a3.5 3.5 0 1 1 5 5L9 17l-4 4-2-2Z" fill="currentColor"/><path d="m2 18 4 4"/>'),
  baton: icon('<path d="M3 18 18 3l3 3L6 21ZM8 13l-5-5M5 6 1 10M9 12l3 3"/>'),
  chain: icon('<path d="m9 10 6-6a4 4 0 1 1 5 6l-4 4q-3 3-6 0M15 14l-6 6a4 4 0 1 1-5-6l4-4q3-3 6 0"/>')
}
