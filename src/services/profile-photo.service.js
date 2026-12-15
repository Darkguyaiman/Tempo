import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import sharp from 'sharp';
import { blobatar } from 'blobatar';
import { findPhoto, replacePhoto } from '../models/profile-photo.model.js';
import { ensure } from '../lib/errors.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const root = path.resolve(process.env.PROFILE_PHOTO_ROOT || '.local/uploads/profile-photos');

function photoPath(userId, filename) {
  ensure(/^[1-9]\d*$/.test(String(userId)), 'Invalid profile.', 400);
  ensure(/^[a-f0-9-]{36}\.webp$/.test(filename), 'Invalid profile picture.', 404);
  return path.join(root, String(userId), filename);
}

async function discard(userId, filename) {
  if (filename) await unlink(photoPath(userId, filename)).catch(error => { if (error.code !== 'ENOENT') console.error('Profile photo cleanup failed:', error.code); });
}

// Each account gets the same Blobatar every time, generated from its id.
export const defaultAvatar = userId => blobatar(`tempo-user-${userId}`, { size: 128 });

export async function hasPhoto(userId) { return Boolean(await findPhoto(userId)); }

export async function currentPhoto(userId) {
  const photo = await findPhoto(userId);
  if (photo) {
    try { return { mime: 'image/webp', bytes: await readFile(photoPath(userId, photo.filename)) }; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return { mime: 'image/svg+xml', bytes: Buffer.from(defaultAvatar(userId)) };
}

export async function savePhoto(userId, file) {
  ensure(file?.buffer?.length, 'Choose a JPG, PNG or WebP profile picture.');
  ensure(file.buffer.length <= MAX_PHOTO_BYTES, 'Choose a profile picture up to 5 MB.', 413);
  let output;
  try {
    const image = sharp(file.buffer, { limitInputPixels: 25_000_000, failOn: 'warning' });
    const metadata = await image.metadata();
    ensure(['jpeg', 'png', 'webp'].includes(metadata.format) && (metadata.pages || 1) === 1, 'Choose a non-animated JPG, PNG or WebP picture.');
    // Re-encoding strips metadata (including location) and anything that is not an image.
    output = await image.rotate().resize(512, 512, { fit: 'cover' }).webp({ quality: 85 }).toBuffer();
  } catch {
    ensure(false, 'Choose a valid, non-animated JPG, PNG or WebP picture under 5 MB and 25 megapixels.');
  }
  const filename = `${randomUUID()}.webp`;
  const destination = photoPath(userId, filename);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, output, { flag: 'wx' });
  let previous;
  try { previous = await replacePhoto(userId, filename); }
  catch (error) { await discard(userId, filename); throw error; }
  await discard(userId, previous);
}

export async function removePhoto(userId) { await discard(userId, await replacePhoto(userId, null)); }
