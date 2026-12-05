export const SKYLINE_ICON_ID = "skyline-board";

export const SKYLINE_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <defs>
    <mask id="skyline-gap" maskUnits="userSpaceOnUse">
      <rect x="4.5" y="3.5" width="7" height="17" rx="2" fill="white"/>
      <rect x="12.5" y="6.5" width="7" height="14" rx="2" fill="white"/>
      <rect x="8" y="9.5" width="10" height="11" rx="3" fill="black"/>
    </mask>
  </defs>
  <g mask="url(#skyline-gap)" fill="currentColor">
    <rect x="4.5" y="3.5" width="7" height="17" rx="2"/>
    <rect x="12.5" y="6.5" width="7" height="14" rx="2"/>
  </g>
  <path fill="currentColor" fill-rule="evenodd" d="M11 10.5H15A2 2 0 0 1 17 12.5V18.5A2 2 0 0 1 15 20.5H11A2 2 0 0 1 9 18.5V12.5A2 2 0 0 1 11 10.5ZM10.5 13H12.5V15H10.5ZM13.5 13H15.5V15H13.5ZM10.5 16H12.5V18H10.5ZM13.5 16H15.5V18H13.5Z"/>
</svg>`;
