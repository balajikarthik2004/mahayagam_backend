import { readFileSync } from 'fs';
import { join } from 'path';
import { renderAsync } from '@resvg/resvg-js';
import qrcode from 'qrcode-generator';
import { EVENT } from 'catalogue';
import type { Booking } from 'db';
import { passUrl, peopleText, rupees } from './whatsapp';

/**
 * The pass as a picture, in the website's colours: the top of the WhatsApp
 * message, and what the website shows after booking.
 *
 * It is laid out as SVG and drawn with resvg using the fonts in `./fonts` (SIL
 * Open Font License), so it looks the same on a laptop and in a container.
 *
 * - **The QR code holds a link, not the booking**, so a booking cancelled later
 *   shows as cancelled when it is scanned.
 * - **No name and no phone**: MSG91 fetches it from a public address.
 */

const WIDTH = 1080;
const HEIGHT = 1440;
const FONTS = ['Medium', 'SemiBold', 'Bold'].map((weight) =>
  join(__dirname, 'fonts', `Montserrat-${weight}.ttf`)
);
const header = readFileSync(join(__dirname, 'pass-header.jpg')).toString(
  'base64'
);

type PassDetails = Pick<
  Booking,
  'passName' | 'quantity' | 'total' | 'reference'
>;

const escapeXml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** The QR code as one SVG path in module units, and its size in modules. */
function qrPath(text: string): { path: string; size: number } {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (code.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`;
    }
  }
  return { path, size };
}

const fact = (x: number, y: number, label: string, value: string): string => `
  <text x="${x}" y="${y}" class="label">${escapeXml(label)}</text>
  <text x="${x}" y="${y + 46}" class="value">${escapeXml(value)}</text>`;

export function passSvg(booking: PassDetails): string {
  const qr = qrPath(passUrl(booking.reference));
  // A white border of four modules, which scanners need.
  const panel = 384;
  const scale = panel / (qr.size + 8);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="fade" x2="0" y2="1"><stop offset=".3" stop-color="#070b1a" stop-opacity="0"/><stop offset="1" stop-color="#070b1a"/></linearGradient>
    <linearGradient id="gold" x2="1" y2="1"><stop stop-color="#fbe9be"/><stop offset=".5" stop-color="#f2cd82"/><stop offset="1" stop-color="#d9a552"/></linearGradient>
    <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="540" cy="690" r="640"><stop stop-color="#1a2f6e" stop-opacity=".5"/><stop offset="1" stop-color="#070b1a" stop-opacity="0"/></radialGradient>
    <style>text{font-family:Montserrat;fill:#eef2f8}.label{font-weight:500;font-size:25px;fill:#a9b6cb}.value{font-weight:600;font-size:35px}</style>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#070b1a"/>
  <image width="${WIDTH}" height="560" preserveAspectRatio="xMidYMin slice" xlink:href="data:image/jpeg;base64,${header}"/>
  <rect width="${WIDTH}" height="561" fill="url(#fade)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glow)"/>
  <text x="72" y="500" font-size="78" font-weight="700" style="fill:url(#gold)">${escapeXml(EVENT.name)}</text>
  <text x="72" y="548" font-size="30" font-weight="500">${escapeXml(EVENT.occasion)}</text>
  <text x="72" y="652" font-size="56" font-weight="600" style="fill:url(#gold)">${escapeXml(booking.passName)} pass</text>
  ${fact(72, 716, 'Date', EVENT.day)}
  ${fact(690, 716, 'Time', EVENT.hours)}
  ${fact(72, 816, 'Venue', EVENT.venue)}
  ${fact(690, 816, 'Paid', rupees(booking.total))}
  <path d="M60 920h960" stroke="#f2cd82" stroke-opacity=".55" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 15"/>
  <circle cy="920" r="27" fill="#eef2f8"/><circle cx="${WIDTH}" cy="920" r="27" fill="#eef2f8"/>
  <rect x="72" y="972" width="${panel}" height="${panel}" rx="26" fill="#fff"/>
  <path transform="translate(${72 + scale * 4} ${972 + scale * 4}) scale(${scale})" d="${qr.path}" fill="#050812" shape-rendering="crispEdges"/>
  <text x="508" y="1022" class="label">Admits</text>
  <text x="508" y="1098" font-size="66" font-weight="700" style="fill:url(#gold)">${peopleText(booking.quantity)}</text>
  <text x="508" y="1176" font-size="31" font-weight="600">Show this code at the gate.</text>
  <text x="508" y="1256" class="label">Reference</text>
  <text x="508" y="1298" font-size="27" font-weight="500">${escapeXml(booking.reference.slice(0, 19))}</text>
  <text x="508" y="1334" font-size="27" font-weight="500">${escapeXml(booking.reference.slice(19))}</text>
  <rect x="3" y="3" width="${WIDTH - 6}" height="${HEIGHT - 6}" fill="none" stroke="#f2cd82" stroke-opacity=".5" stroke-width="3"/>
  </svg>`;
}

/** Draws the pass as a PNG, off the main thread so other requests keep moving. */
export async function passPng(booking: PassDetails): Promise<Buffer> {
  const image = await renderAsync(passSvg(booking), {
    font: {
      fontFiles: FONTS,
      loadSystemFonts: false,
      defaultFontFamily: 'Montserrat'
    }
  });
  return image.asPng();
}
