/** Leave the playing iframe in its original document so entering and exiting
 * theater never reloads video, loses position or drops the provider's controls.
 * Rules are scoped to an existing player so a failed load remains recoverable. */
export const theaterCSS = `
html:has(body iframe#kino-player),
body:has(iframe#kino-player) {
  background: #000 !important;
  overflow: hidden !important;
  margin: 0 !important;
  padding: 0 !important;
  transform: none !important;
  filter: none !important;
  contain: none !important;
}
body:has(iframe#kino-player) {
  visibility: hidden !important;
}
body:has(iframe#kino-player) *:not(iframe#kino-player):not(:has(iframe#kino-player)) {
  display: none !important;
  pointer-events: none !important;
}
body:has(iframe#kino-player) *:has(iframe#kino-player) {
  display: contents !important;
  visibility: hidden !important;
  transform: none !important;
  clip-path: none !important;
  filter: none !important;
  contain: none !important;
  animation: none !important;
  transition: none !important;
}
html:has(body iframe#kino-player)::before,html:has(body iframe#kino-player)::after,
body:has(iframe#kino-player)::before,body:has(iframe#kino-player)::after,
body:has(iframe#kino-player) *::before,body:has(iframe#kino-player) *::after {
  content: none !important;
}
body iframe#kino-player {
  display: block !important;
  visibility: visible !important;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  max-width: none !important;
  max-height: none !important;
  min-width: 0 !important;
  min-height: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-sizing: border-box !important;
  margin: 0 !important;
  padding: 0 !important;
  transform: none !important;
  clip-path: none !important;
  pointer-events: auto !important;
  opacity: 1 !important;
  z-index: 2147483647 !important;
  background: #000 !important;
}
`;
