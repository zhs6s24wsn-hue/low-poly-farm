// Мягкий тактильный отклик. Всё завёрнуто в try/catch: если вибрации нет
// (браузер, Telegram или устройство без неё), игра просто работает молча.

let on = true;

export function setHaptics(value) {
  on = Boolean(value);
}

export function hapticsOn() {
  return on;
}

// type: 'light' — короткий импульс, 'medium' — двойной, для наград и уровней.
export function triggerHaptic(type = 'light') {
  if (!on) return;
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav || typeof nav.vibrate !== 'function') return;
    if (type === 'medium') nav.vibrate([15, 30, 15]);
    else nav.vibrate(12);
  } catch (e) {
    // вибрация недоступна — молчим
  }
}
