import { getSupabaseAdmin, getPublicSupabaseUrl } from './db.ts';

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_DOC_MIME = new Set([...ALLOWED_IMAGE_MIME, 'application/pdf']);

function extFromMime(mime: string, originalName = ''): string {
  const cleanExt = originalName.includes('.') ? originalName.split('.').pop()?.toLowerCase() : '';
  if (cleanExt && /^[a-z0-9]{2,5}$/.test(cleanExt)) return `.${cleanExt}`;
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'image/gif') return '.gif';
  if (mime === 'application/pdf') return '.pdf';
  return '.jpg';
}

export async function uploadPublicAsset(params: {
  bucket: 'property-assets' | 'chat-images' | 'withdrawal-proofs' | 'payment-qr-codes';
  file: File;
  prefix: string;
  exactFilename?: string;
  allowPdf?: boolean;
}) {
  const { bucket, file, prefix, exactFilename, allowPdf = false } = params;
  const mime = String(file.type || 'image/jpeg').toLowerCase();
  const allowed = allowPdf ? ALLOWED_DOC_MIME : ALLOWED_IMAGE_MIME;
  if (!allowed.has(mime)) {
    throw new Error(allowPdf ? 'Only JPG, PNG, WEBP, GIF, or PDF files are allowed.' : 'Only JPG, PNG, WEBP, or GIF images are allowed.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Uploaded file size cannot exceed 5 MB.');
  }

  const safeExact = exactFilename
    ? exactFilename.replace(/[^a-zA-Z0-9._-]/g, '_')
    : `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}${extFromMime(mime, file.name)}`;

  const buffer = await file.arrayBuffer();
  const sb = getSupabaseAdmin();
  const { error } = await sb.storage.from(bucket).upload(safeExact, buffer, {
    contentType: mime,
    upsert: Boolean(exactFilename),
  });
  if (error) {
    throw new Error(error.message || 'Storage upload failed.');
  }

  const url = `${getPublicSupabaseUrl()}/storage/v1/object/public/${bucket}/${encodeURIComponent(safeExact)}`;
  return {
    url,
    fileName: file.name || safeExact,
    storageKey: safeExact,
    mimeType: mime,
  };
}

export async function deleteStorageObjectsByUrls(urls: string[]) {
  const byBucket = new Map<string, string[]>();
  for (const rawUrl of urls || []) {
    const match = String(rawUrl || '').match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    if (!match) continue;
    const bucket = match[1];
    const key = decodeURIComponent(match[2]);
    if (!bucket || !key) continue;
    const arr = byBucket.get(bucket) || [];
    arr.push(key);
    byBucket.set(bucket, arr);
  }
  const sb = getSupabaseAdmin();
  for (const [bucket, keys] of byBucket.entries()) {
    if (keys.length > 0) {
      await sb.storage.from(bucket).remove(keys).catch(() => {});
    }
  }
}

export async function clearStorageBuckets(
  buckets: Array<'chat-images' | 'withdrawal-proofs' | 'payment-screenshots'>
) {
  const sb = getSupabaseAdmin();
  for (const bucket of buckets) {
    const { data: items } = await sb.storage.from(bucket).list('', { limit: 1000 });
    for (const item of items || []) {
      if (!item.name) continue;
      if (!item.id) {
        // Folder prefix inside payment-screenshots/<userId>/
        const { data: nested } = await sb.storage.from(bucket).list(item.name, { limit: 1000 });
        const nestedKeys = (nested || []).map((n: any) => `${item.name}/${n.name}`).filter(Boolean);
        if (nestedKeys.length > 0) {
          await sb.storage.from(bucket).remove(nestedKeys).catch(() => {});
        }
      } else {
        await sb.storage.from(bucket).remove([item.name]).catch(() => {});
      }
    }
  }
}

export function getPublicQrImageUrl(storagePath = ''): string {
  const clean = String(storagePath || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  return `${getPublicSupabaseUrl()}/storage/v1/object/public/payment-qr-codes/${encodeURIComponent(clean)}`;
}

export async function uploadPaymentQrCode(params: { file: File; slotNumber: number }) {
  const uploaded = await uploadPublicAsset({
    bucket: 'payment-qr-codes',
    file: params.file,
    prefix: `qr_bank_${params.slotNumber}`,
    allowPdf: false,
  });
  return {
    path: uploaded.storageKey,
    url: uploaded.url,
    fileName: uploaded.fileName,
  };
}

export async function deletePaymentQrCode(storagePath = '') {
  const clean = String(storagePath || '').trim();
  if (!clean || /^https?:\/\//i.test(clean)) return;
  const sb = getSupabaseAdmin();
  await sb.storage.from('payment-qr-codes').remove([clean]).catch(() => {});
}

export async function uploadPrivatePaymentScreenshot(params: {
  userId: number | string;
  file: File;
  prefix: string;
}) {
  const { userId, file, prefix } = params;
  const mime = String(file.type || 'image/jpeg').toLowerCase();
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowed.has(mime)) {
    throw new Error('Only JPG, PNG, or WEBP payment screenshots are allowed.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Payment screenshot size cannot exceed 5 MB.');
  }
  const cleanExt = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  const safePath = `${String(userId)}/${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}${cleanExt}`;
  const buffer = await file.arrayBuffer();
  const sb = getSupabaseAdmin();
  const { error } = await sb.storage.from('payment-screenshots').upload(safePath, buffer, {
    contentType: mime,
    upsert: false,
  });
  if (error) {
    throw new Error(error.message || 'Screenshot upload failed.');
  }
  return { path: safePath };
}

export async function deletePrivatePaymentScreenshot(storagePath = '') {
  const clean = String(storagePath || '').trim();
  if (!clean) return;
  const sb = getSupabaseAdmin();
  await sb.storage.from('payment-screenshots').remove([clean]).catch(() => {});
}

export async function createSignedScreenshotUrl(storagePath = '', expiresInSeconds = 3600): Promise<string> {
  const clean = String(storagePath || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.storage
    .from('payment-screenshots')
    .createSignedUrl(clean, expiresInSeconds);
  if (error || !data?.signedUrl) return '';
  return data.signedUrl;
}
