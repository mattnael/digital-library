import path from 'node:path';
import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { config } from '../config.js';

// Uploads are always saved by the server as `<uuid>.pdf` or `<uuid>.epub`;
// nothing coming from the database is ever written to disk unvalidated.
const STORED_FILE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|epub)$/i;

// Serving is pinned to these content types later, so an uploaded file can
// never come back as text/html. The map also pins the stored extension.
export const ALLOWED_UPLOAD_TYPES = new Map([
  ['application/pdf', '.pdf'],
  ['application/epub+zip', '.epub'],
]);

export function isStoredFileName(value) {
  return STORED_FILE_PATTERN.test(value);
}

export function storageDriver() {
  return config.storage.driver;
}

function supabaseObjectUrl(storedName) {
  return `${config.storage.supabaseUrl}/storage/v1/object/${config.storage.bucket}/${storedName}`;
}

function supabaseHeaders(contentType) {
  return {
    Authorization: `Bearer ${config.storage.supabaseServiceKey}`,
    ...(contentType ? { 'Content-Type': contentType } : {}),
  };
}

// Nama acak dibuat di sini (bukan dari input klien) supaya satu-satunya nama
// yang pernah menyentuh disk/objek storage adalah nama yang lolos allowlist.
export async function saveUpload(buffer, contentType) {
  const storedName = randomUUID() + ALLOWED_UPLOAD_TYPES.get(contentType);
  if (config.storage.driver === 'supabase') {
    const response = await fetch(supabaseObjectUrl(storedName), {
      method: 'POST',
      headers: supabaseHeaders(contentType),
      body: buffer,
    });
    if (!response.ok) {
      throw new Error(`Supabase Storage menolak unggahan: HTTP ${response.status}`);
    }
    return { storedName, size: buffer.length };
  }

  await mkdir(config.upload.dir, { recursive: true });
  await writeFile(path.join(config.upload.dir, storedName), buffer);
  return { storedName, size: buffer.length };
}

// Delete a previously stored upload. The allowlist rejects any name that the
// server did not generate, and the containment check guarantees the resolved
// path stays inside the uploads directory.
export async function removeStoredFile(storedName) {
  if (!isStoredFileName(storedName)) {
    return false;
  }
  if (config.storage.driver === 'supabase') {
    const response = await fetch(supabaseObjectUrl(storedName), {
      method: 'DELETE',
      headers: supabaseHeaders(),
    }).catch(() => null);
    return response?.ok ?? false;
  }
  const uploadsRoot = path.resolve(config.upload.dir);
  const absolutePath = path.resolve(uploadsRoot, storedName);
  if (!absolutePath.startsWith(uploadsRoot + path.sep)) {
    return false;
  }
  await unlink(absolutePath).catch(() => false);
  return true;
}

// Baca berkas tersimpan sebagai stream untuk disajikan lewat endpoint
// auth-gated; null berarti nama tidak valid atau objek tidak ada.
export async function openStoredFile(storedName) {
  if (!isStoredFileName(storedName)) {
    return null;
  }
  if (config.storage.driver === 'supabase') {
    const response = await fetch(supabaseObjectUrl(storedName), {
      headers: supabaseHeaders(),
    });
    if (!response.ok) {
      return null;
    }
    return response.body ? Readable.fromWeb(response.body) : null;
  }
  const uploadsRoot = path.resolve(config.upload.dir);
  const absolutePath = path.resolve(uploadsRoot, storedName);
  if (!absolutePath.startsWith(uploadsRoot + path.sep)) {
    return null;
  }
  return createReadStream(absolutePath);
}
