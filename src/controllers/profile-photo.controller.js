import { currentPhoto, savePhoto, removePhoto } from '../services/profile-photo.service.js';

export async function image(req, res) {
  const photo = await currentPhoto(req.user.id);
  res.set('Cache-Control', 'private, no-store').type(photo.mime).send(photo.bytes);
}
export async function upload(req, res) {
  await savePhoto(req.user.id, req.file);
  req.session.flash = { message: 'Profile picture updated.' };
  res.redirect(303, '/account');
}
export async function remove(req, res) {
  await removePhoto(req.user.id);
  req.session.flash = { message: 'Profile picture removed. Your Blobatar is back.' };
  res.redirect(303, '/account');
}
