export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token: string | null = null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data as T;
}

export const MAX_ITEM_PHOTOS = 4;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw phone photo limit before resize
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024; // 5 MB server limit
const TARGET_MAX_DIMENSION = 1600;
const COMPRESS_THRESHOLD_BYTES = 1.5 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The selected file is not a valid image.'));
    img.src = src;
  });
}

export function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  const b64 = dataUrl.slice(comma + 1);
  return Math.floor((b64.length * 3) / 4);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function fileToValidatedDataUrl(file: File): Promise<string> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const allowedExts = ['png', 'jpg', 'jpeg', 'webp'];

  if (
    (file.type && !allowedTypes.includes(file.type)) ||
    (!file.type && !allowedExts.includes(ext))
  ) {
    throw new Error('Only PNG, JPG, and WEBP images are allowed.');
  }

  if (file.size === 0) {
    throw new Error('The selected image file is empty.');
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image is larger than 15 MB. Please choose a smaller photo.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const fallbackMime = `image/${ext === 'jpg' || ext === 'jpeg' ? 'jpeg' : ext}`;
  const normalizedDataUrl = rawDataUrl.startsWith('data:image/')
    ? rawDataUrl
    : rawDataUrl.replace(/^data:[^;]*;base64,/, `data:${fallbackMime};base64,`);

  const isPng = file.type === 'image/png' || ext === 'png';
  const img = await loadImageElement(normalizedDataUrl);
  const needsResize =
    Math.max(img.width, img.height) > TARGET_MAX_DIMENSION ||
    file.size > COMPRESS_THRESHOLD_BYTES;

  if (!needsResize && estimateBase64Bytes(normalizedDataUrl) <= MAX_OUTPUT_BYTES) {
    return normalizedDataUrl;
  }

  const scale = Math.min(1, TARGET_MAX_DIMENSION / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    if (estimateBase64Bytes(normalizedDataUrl) <= MAX_OUTPUT_BYTES) {
      return normalizedDataUrl;
    }
    throw new Error('Image exceeds the 5 MB maximum file size.');
  }

  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Use WebP/JPEG compression so large phone photos shrink cleanly
  const outMime = isPng ? 'image/webp' : 'image/jpeg';
  let quality = 0.86;
  let output = canvas.toDataURL(outMime, quality);

  while (estimateBase64Bytes(output) > MAX_OUTPUT_BYTES && quality > 0.45) {
    quality -= 0.12;
    output = canvas.toDataURL('image/jpeg', quality);
  }

  if (estimateBase64Bytes(output) > MAX_OUTPUT_BYTES) {
    throw new Error('Image could not be compressed under 5 MB. Please choose a smaller photo.');
  }

  return output;
}
