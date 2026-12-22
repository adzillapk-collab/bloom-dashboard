/** Bloom's flower. It looks left and right now and then, and blinks (globals.css). The browser tab uses the still one, app/icon.svg: change both. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg className="logo" viewBox="351 201 498 498" width={size} height={size} aria-hidden>
      <defs>
      <linearGradient id="bloom-blue" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#3e78b4"/><stop offset="1" stopColor="#518bc5"/></linearGradient>
      <radialGradient id="bloom-cream" gradientUnits="userSpaceOnUse" cx="770" cy="720" r="290"><stop stopColor="#f3daba"/><stop offset=".34" stopColor="#eadfc3"/><stop offset=".58" stopColor="#d6d4bb" stopOpacity=".8"/><stop offset="1" stopColor="#abbdc1" stopOpacity="0"/></radialGradient>
      <radialGradient id="bloom-orange" gradientUnits="userSpaceOnUse" cx="815" cy="690" r="215"><stop stopColor="#f19e62"/><stop offset=".4" stopColor="#f1ad72"/><stop offset=".7" stopColor="#f4bd97" stopOpacity=".6"/><stop offset="1" stopColor="#f4bd97" stopOpacity="0"/></radialGradient>
      <radialGradient id="bloom-navy" gradientUnits="userSpaceOnUse" cx="430" cy="240" r="430"><stop stopColor="#172248"/><stop offset=".48" stopColor="#17254c"/><stop offset=".64" stopColor="#1c2d58" stopOpacity=".92"/><stop offset=".82" stopColor="#2a4e7d" stopOpacity=".55"/><stop offset="1" stopColor="#3e78b4" stopOpacity="0"/></radialGradient>
      <path id="bloom-flower" d="M473 328C474 262 540 209 606 209C640 209 668 224 681 249L716 323C788 320 843 375 843 441C843 474 830 503 808 525L819 548C826 563 827 577 825 592C818 646 760 691 692 691C648 691 616 670 603 634L570 667C556 681 540 687 521 687C458 687 396 622 396 556C396 546 397 538 400 530C374 510 357 478 357 441C357 378 408 328 473 328Z"/>
      </defs>
      <use href="#bloom-flower" fill="url(#bloom-blue)"/>
      <use href="#bloom-flower" fill="url(#bloom-cream)"/>
      <use href="#bloom-flower" fill="url(#bloom-orange)"/>
      <use href="#bloom-flower" fill="url(#bloom-navy)"/>
      <g className="logo-look">
        <g className="logo-blink" fill="#fffdf6">
          <ellipse cx="547.5" cy="460" rx="48" ry="62.5" transform="rotate(13 547.5 460)" />
          <ellipse cx="670" cy="460" rx="53" ry="66" transform="rotate(14 670 460)" />
        </g>
      </g>
    </svg>
  );
}
