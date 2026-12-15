import { query, transaction } from '../config/database.js';
import { audit } from './audit.model.js';
import { ensure } from '../lib/errors.js';

export async function findPhoto(userId) {
  const [row] = await query('SELECT filename FROM profile_photos WHERE user_id = ?', [userId]);
  return row || null;
}

// Stores the new filename (or removes the row when filename is null) and returns the previous one.
export function replacePhoto(userId, filename) {
  return transaction(async connection => {
    const [user] = await query('SELECT id FROM users WHERE id = ? AND active = TRUE FOR UPDATE', [userId], connection);
    ensure(user, 'Your account is no longer active.', 401);
    const [previous] = await query('SELECT filename FROM profile_photos WHERE user_id = ?', [userId], connection);
    if (filename) await query('INSERT INTO profile_photos (user_id, filename) VALUES (?, ?) ON DUPLICATE KEY UPDATE filename = VALUES(filename)', [userId, filename], connection);
    else await query('DELETE FROM profile_photos WHERE user_id = ?', [userId], connection);
    await audit(connection, userId, filename ? 'profile_photo_uploaded' : 'profile_photo_removed', 'user', userId, {});
    return previous?.filename || null;
  });
}
