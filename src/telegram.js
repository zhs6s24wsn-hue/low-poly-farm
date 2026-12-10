// Telegram Mini App bridge. Outside Telegram there is no WebApp object, so the
// game simply runs as a web page; inside it, the game takes the whole screen.
export function initTelegram() {
  const tg = window.Telegram?.WebApp;
  if (!tg) return null;
  try {
    tg.ready();
    tg.expand();
    // Fullscreen hides Telegram's own header; the content safe area it sets (CSS
    // variables read by --safe-top) keeps the HUD clear of its buttons.
    if (tg.isVersionAtLeast('8.0')) tg.requestFullscreen();
    // A drag on the map must not minimise or close the app.
    if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes();
    tg.setHeaderColor('#8fd0e3');
  } catch (e) {
    // An older Telegram without one of these calls keeps the rest working.
  }
  const user = tg.initDataUnsafe?.user;
  if (!user) return null;
  return {
    name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || 'Фермер',
    photo: user.photo_url || null,
  };
}
