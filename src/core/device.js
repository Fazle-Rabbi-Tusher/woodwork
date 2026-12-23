// What is the game being played on? Decides the first picture setting, a few words, and whether to fill the screen.
export const phone = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
/** Played with fingers, whatever the device. */
export const finger = () => document.documentElement.classList.contains('touch') || phone();
export const android = () => /Android/i.test(navigator.userAgent);

const D = document, page = D.documentElement;
export const canFill = () => !!(D.fullscreenEnabled || D.webkitFullscreenEnabled);
export const filled = () => !!(D.fullscreenElement || D.webkitFullscreenElement);
/** Fill the whole screen, sideways where the browser can turn it. Only works straight after a tap or a key. */
export async function fill(on) {
  try { if (!on) return void (await (D.exitFullscreen || D.webkitExitFullscreen).call(D)); await (page.requestFullscreen || page.webkitRequestFullscreen).call(page, { navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* the browser said no: play on in the page */ }
}
