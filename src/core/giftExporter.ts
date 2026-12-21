import type { GiftConfig } from '../types';

const MARKER = ['<!--', 'NOEL_GIFT_DATA', '-->'].join('');

export async function exportGiftHtml(config: GiftConfig): Promise<void> {
  const templateUrl = `${import.meta.env.BASE_URL}gift-template.html`;
  const res = await fetch(templateUrl);
  if (!res.ok) {
    throw new Error('Chưa có template hộp quà (cần chạy npm run build:gift khi đóng gói).');
  }

  let html = await res.text();
  // Safe inline JSON (escapes closing script tags if user enters them in message).
  const safeJson = JSON.stringify(config).replace(/</g, '\\u003c');
  const injection = `<script>window.__NOEL_GIFT_DATA__ = ${safeJson};</script>`;

  if (html.includes(MARKER)) {
    html = html.replace(MARKER, injection);
  } else {
    html = html.replace('</head>', `${injection}</head>`);
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'noel-orb-gift.html';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
