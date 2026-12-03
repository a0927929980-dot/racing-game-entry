export function formatMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '–:––.––';
  const hundredths = Math.floor(ms / 10);
  const pair = n => String(n).padStart(2, '0');
  return pair(Math.floor(hundredths / 6000)) + ':' + pair(Math.floor(hundredths / 100) % 60) + '.' + pair(hundredths % 100);
}

export function ordinal(place) {
  return String(place) + (['ST', 'ND', 'RD'][place - 1] || 'TH');
}
