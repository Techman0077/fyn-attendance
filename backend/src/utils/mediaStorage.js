import crypto from 'node:crypto';
import { col, nowSqlDateTime } from '../db/connection.js';
import { uid } from './crypto.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i;

function getCloudinaryConfig() {
  const rawUrl = String(process.env.CLOUDINARY_URL || '').trim();
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'cloudinary:' && parsed.hostname && parsed.username && parsed.password) {
        return {
          cloudName: parsed.hostname,
          apiKey: decodeURIComponent(parsed.username),
          apiSecret: decodeURIComponent(parsed.password),
        };
      }
    } catch {
      // fall through to discrete env vars
    }
  }

  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim();
  if (cloudName && apiKey && apiSecret) {
    return { cloudName, apiKey, apiSecret };
  }
  return null;
}

export function getMediaStorageMode() {
  return getCloudinaryConfig() ? 'cloudinary' : 'mongodb';
}

export function isImageDataUrl(value) {
  return typeof value === 'string' && DATA_URL_RE.test(value.trim());
}

export function isTemporaryBlobUrl(value) {
  return typeof value === 'string' && value.trim().toLowerCase().startsWith('blob:');
}

async function uploadToCloudinary({ buffer, mimeType, folder, cloudinary }) {
  const timestamp = Math.floor(Date.now() / 1000);
  const safeFolder = `fynsea/${String(folder || 'uploads').replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads'}`;
  const toSign = `folder=${safeFolder}&timestamp=${timestamp}${cloudinary.apiSecret}`;
  const signature = crypto.createHash('sha1').update(toSign).digest('hex');

  const form = new FormData();
  form.append('file', `data:${mimeType};base64,${buffer.toString('base64')}`);
  form.append('api_key', cloudinary.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', safeFolder);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudinary.cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.secure_url) {
    throw new Error(json?.error?.message || `Cloudinary upload failed (${res.status}).`);
  }

  return {
    url: json.secure_url,
    public_id: json.public_id || '',
    storage: 'cloudinary',
  };
}

async function uploadToMongoMedia({ buffer, mimeType, ext, folder }) {
  const id = uid();
  const etag = `"${crypto.createHash('sha1').update(buffer).digest('hex')}"`;
  const safeFolder = String(folder || 'uploads').replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';

  await col('media_assets').insertOne({
    id,
    folder: safeFolder,
    content_type: mimeType,
    ext,
    size: buffer.length,
    etag,
    data: buffer,
    created_at: nowSqlDateTime(),
  });

  return {
    url: `/api/media/${id}`,
    public_id: id,
    storage: 'mongodb',
  };
}

export async function storeImageFromDataUrl(dataUrl, { folder = 'uploads' } = {}) {
  const match = DATA_URL_RE.exec(String(dataUrl || '').trim());
  if (!match) {
    throw new Error('Invalid image format. Only PNG, JPG, JPEG, and WEBP images are supported.');
  }

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  const buffer = Buffer.from(match[2], 'base64');

  if (!buffer.length) {
    throw new Error('Uploaded image file is empty.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image is too large. Please upload an image under 5 MB.');
  }

  const cloudinary = getCloudinaryConfig();
  if (cloudinary) {
    return uploadToCloudinary({ buffer, mimeType, folder, cloudinary });
  }
  return uploadToMongoMedia({ buffer, mimeType, ext, folder });
}
