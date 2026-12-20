/**
 * Central seasonal toggle for Vortex ID Punta Alta holiday edition (Christmas & New Year).
 * Set HOLIDAY_SEASON_ACTIVE = false (and restore original PNG icons from /public/assets/backup-icons/)
 * once the holidays end to return immediately to the classic logo and greeting.
 */
export const HOLIDAY_SEASON_ACTIVE = true;

export const HOLIDAY_GREETING_TITLE = '¡Felices Fiestas!';
export const HOLIDAY_GREETING_MESSAGE =
  'Desde Vortex ID · Punta Alta te deseamos una muy Feliz Navidad y un próspero Año Nuevo, lleno de salud, paz y encuentro junto a quienes más querés.';
export const HOLIDAY_VOICE_WISH = `${HOLIDAY_GREETING_TITLE} ${HOLIDAY_GREETING_MESSAGE.replace(/\s*·\s*/g, ', ')}`;
export const HOLIDAY_BANNER_URL = '/assets/vortex_fiestas_banner.jpg?v=1';
export const HOLIDAY_SOS_BG_URL = '/assets/sos_fiestas_bg.jpg?v=1';
