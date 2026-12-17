function parseCookies(header = '') {
  return Object.fromEntries(String(header).split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const separator = part.indexOf('=');
    if (separator < 0) return ['', ''];
    const key = part.slice(0, separator);
    try { return [key, decodeURIComponent(part.slice(separator + 1))]; } catch { return [key, '']; }
  }).filter(([key]) => key));
}

module.exports = parseCookies;
