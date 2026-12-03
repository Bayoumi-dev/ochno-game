import { randomUUID } from 'node:crypto';

import { PHOTO_MAX_BYTES } from '@ochno/protocol';

import { supabaseHeaders } from './supabase';

/** The public Supabase Storage bucket profile photos live in (see the migrations). */
export const AVATAR_BUCKET = 'avatars';

/** Where profile photos are kept. Production uses Supabase Storage; tests swap in a fake. */
export interface PhotoStorage {
  /** Stores a JPEG as a new file for the player and returns its public URL. */
  upload(userId: string, jpeg: Uint8Array): Promise<string>;
  /** Deletes a photo this storage handed out; any other URL is ignored. */
  remove(url: string): Promise<void>;
}

export type ParsedPhoto =
  { ok: true; jpeg: Buffer } | { ok: false; error: 'invalid' | 'tooLarge' | 'notJpeg' };

/**
 * Checks an uploaded photo: base64 (raw, or a data URL), at most PHOTO_MAX_BYTES once
 * decoded, and really a JPEG (it starts with the JPEG marker FF D8 FF, whatever it claims).
 */
export function parseJpeg(image: string): ParsedPhoto {
  const data = image.trim().replace(/^data:[^;,]*;base64,/i, '');
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(data)) return { ok: false, error: 'invalid' };
  const jpeg = Buffer.from(data, 'base64');
  if (jpeg.length > PHOTO_MAX_BYTES) return { ok: false, error: 'tooLarge' };
  if (jpeg.length < 3 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) {
    return { ok: false, error: 'notJpeg' };
  }
  return { ok: true, jpeg };
}

/**
 * Supabase Storage, through its REST API with the service role key: only the server writes
 * to the bucket. Every upload is a new file (`<userId>/<random>.jpg`), so URLs can be cached
 * forever and a new photo shows up everywhere at once.
 */
export function supabasePhotoStorage(url: string, serviceRoleKey: string): PhotoStorage {
  const objects = `${url}/storage/v1/object`;
  const publicPrefix = `${objects}/public/${AVATAR_BUCKET}/`;
  const headers = supabaseHeaders(serviceRoleKey);
  return {
    async upload(userId, jpeg) {
      const path = `${userId}/${randomUUID()}.jpg`;
      const res = await fetch(`${objects}/${AVATAR_BUCKET}/${path}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000' },
        body: new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }),
      });
      if (!res.ok) throw new Error(`Supabase Storage refused the photo (${res.status})`);
      return publicPrefix + path;
    },
    async remove(photoUrl) {
      if (!photoUrl.startsWith(publicPrefix)) return;
      const path = photoUrl.slice(publicPrefix.length);
      const res = await fetch(`${objects}/${AVATAR_BUCKET}/${path}`, { method: 'DELETE', headers });
      // Already gone is fine.
      if (!res.ok && res.status !== 404 && res.status !== 400) {
        throw new Error(`Supabase Storage refused to delete a photo (${res.status})`);
      }
    },
  };
}

/** Supabase Storage when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set; else none. */
export function photoStorageFromEnv(env: NodeJS.ProcessEnv): PhotoStorage | null {
  const url = env.SUPABASE_URL?.replace(/\/$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? supabasePhotoStorage(url, key) : null;
}

let current: PhotoStorage | null | undefined;

/** The photo storage for this process; null when photos can't be stored (development). */
export function getPhotoStorage(): PhotoStorage | null {
  if (current === undefined) current = photoStorageFromEnv(process.env);
  return current;
}

/** Tests swap in their own storage. */
export function setPhotoStorage(storage: PhotoStorage | null): void {
  current = storage;
}
