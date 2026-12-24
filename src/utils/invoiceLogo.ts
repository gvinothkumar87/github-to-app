import type { CompanySetting } from '@/types/company';

const MAX_LOGO_LENGTH = 196608;

export function validLogo(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_LOGO_LENGTH &&
    /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function invoiceLocation(saleLocation?: string | null, outwardLocation?: string | null) {
  return (saleLocation?.trim() || outwardLocation?.trim() || '').toUpperCase();
}

export function locationLogo(
  settings: Pick<CompanySetting, 'location_code' | 'invoice_logo'> | null | undefined,
  location: string,
) {
  if (!location || !settings || invoiceLocation(settings.location_code) !== location) return null;
  return validLogo(settings.invoice_logo) ? settings.invoice_logo : null;
}

export function companyInitials(name?: string | null) {
  const words = name?.normalize().toUpperCase().match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  if (words.length === 1 && words[0].length <= 4) return words[0];
  return words.slice(0, 5).map(word => word.match(/^[\p{L}\p{N}]\p{M}*/u)?.[0]).join('');
}

// A self-contained vector mark keeps the same styling in print, offline PDFs and settings.
export function companyMonogram(name?: string | null) {
  const initials = companyInitials(name);
  if (!initials) return null;
  const length = initials.match(/[\p{L}\p{N}]/gu)?.length ?? 1;
  const size = [0, 62, 53, 44, 34, 27][length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
    <g stroke="#19395b" fill="none" stroke-width="2.5">
      <path d="M13 51 Q72 -4 131 51 M13 99 Q72 148 131 99"/>
    </g>
    <g fill="#a56c16">
      <path d="M72 49 Q59 38 72 28 Q85 38 72 49 M68 51 Q54 52 51 39 Q65 39 68 51 M76 51 Q90 52 93 39 Q79 39 76 51"/>
      <path d="M28 99 Q72 90 116 99 Q72 97 28 104 Z M72 105 l5 5 -5 5 -5 -5Z"/>
    </g>
    <text x="70" y="${74 + size * 0.34}" text-anchor="middle" fill="#153556"
      font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="bold"
      font-size="${size}" letter-spacing="-1">${initials}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Re-encode uploaded raster files to a bounded, transparent PNG for offline PDF rendering.
export async function prepareInvoiceLogo(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG or WebP file up to 5 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing unavailable.');
    for (const size of [384, 288, 192, 144]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/png');
      if (validLogo(result)) return result;
    }
    throw new Error('Unable to reduce logo size.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
