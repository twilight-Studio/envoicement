import type { Locale } from './i18n';

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export function isSupportedLogoFile(file: File): boolean {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (type === 'image/svg+xml' || name.endsWith('.svg')) return false;
  if (type === 'image/png' || type === 'image/jpeg') return true;
  if (!type && /\.(png|jpe?g)$/.test(name)) return true;
  return false;
}

export function readLogoFile(file: File, locale: Locale): Promise<string> {
  const isDe = locale === 'de';
  if (!isSupportedLogoFile(file)) {
    return Promise.reject(
      new Error(
        isDe
          ? 'Nur PNG- oder JPEG-Bilder sind als Logo erlaubt (kein SVG).'
          : 'Only PNG or JPEG images are allowed for the logo (SVG is not supported).'
      )
    );
  }
  if (file.size > MAX_LOGO_BYTES) {
    return Promise.reject(
      new Error(
        isDe
          ? 'Das Logo darf maximal 2 MB groß sein.'
          : 'The logo image must be 2 MB or smaller.'
      )
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error(isDe ? 'Logo konnte nicht gelesen werden.' : 'Could not read logo file.'));
        return;
      }
      const comma = reader.result.indexOf(',');
      resolve(comma >= 0 ? reader.result.slice(comma + 1) : reader.result);
    };
    reader.onerror = () => {
      reject(new Error(isDe ? 'Logo konnte nicht gelesen werden.' : 'Could not read logo file.'));
    };
    reader.readAsDataURL(file);
  });
}

export function logoPreviewSrc(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('data:')) return value;
  const mime = value.startsWith('/9j/') ? 'image/jpeg' : 'image/png';
  return `data:${mime};base64,${value}`;
}
