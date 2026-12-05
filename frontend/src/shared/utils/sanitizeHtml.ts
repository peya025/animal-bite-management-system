import DOMPurify from 'dompurify';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes untrusted text for safe interpolation into HTML templates so
 * markup such as `<img src=x onerror=alert(1)>` renders as literal text.
 */
export function escapeHtml(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Defense-in-depth HTML sanitizer for print preview modals and print windows.
 */
export function sanitizeReportHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
  });
}
