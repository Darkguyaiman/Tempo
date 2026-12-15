import { checkTextEncoding } from './text-encoding.mjs';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import path from 'node:path';
import sharp from 'sharp';
await checkTextEncoding();
const out = path.resolve('public/assets'); await mkdir(out, { recursive: true });
const compiler = await compile(await readFile('src/styles/app.css', 'utf8'), { base: path.resolve('src/styles'), onDependency: () => {} });
const scanner = new Scanner({ sources: [{ base: path.resolve('src'), pattern: '**/*.{ejs,js}', negated: false }] });
await writeFile(path.join(out, 'app.css'), compiler.build(scanner.scan()));
await build({ entryPoints: ['src/client/app.js'], outfile: path.join(out, 'app.js'), bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true, legalComments: 'eof' });
await copyFile('src/client/sidebar-state.js', path.join(out, 'sidebar-state.js'));
await copyFile('src/client/theme-boot.js', path.join(out, 'theme-boot.js'));
await copyFile('src/styles/offline.css', path.join(out, 'offline.css'));
await copyFile('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', path.join(out, 'manrope.woff2'));
await copyFile('node_modules/@animateicons/vanilla/LICENSE', path.join(out, 'ANIMATEICONS-LICENSE.txt'));
await copyFile('node_modules/blobatar/LICENSE', path.join(out, 'BLOBATAR-LICENSE.txt'));
const tempoIcon = await sharp('src/assets/tempo-mark.png').resize(192, 192).png().toBuffer();
await writeFile(path.join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><image width="192" height="192" href="data:image/png;base64,${tempoIcon.toString('base64')}"/></svg>`);
await copyFile('src/assets/sign-in.svg', path.join(out, 'sign-in.svg'));
for (const asset of ['must-logo.png', 'login-illustration.png', 'tempo-mark.png', 'tempo-logo.png']) {
  await sharp(path.join('src/assets', asset)).resize({ width: asset === 'login-illustration.png' ? 1100 : asset === 'must-logo.png' ? 600 : 512, withoutEnlargement: true }).png().toFile(path.join(out, asset));
}
for (const [size, name] of [[32, 'favicon-32.png'], [192, 'favicon-192.png']]) {
  await sharp('src/assets/tempo-mark.png').resize(size, size).png().toFile(path.join(out, name));
}
// Installed-app icons. The mark's corners are transparent, which iOS fills with black, so the Home Screen
// and maskable icons sit on the mark's own brown and let the device apply its own corner shape.
const brandBrown = '#793d2e';
const onBrown = async (size, markSize) => sharp({ create: { width: size, height: size, channels: 4, background: brandBrown } })
  .composite([{ input: await sharp('src/assets/tempo-mark.png').resize(markSize, markSize).png().toBuffer(), gravity: 'centre' }]).flatten({ background: brandBrown }).png();
await (await onBrown(180, 180)).toFile(path.join(out, 'apple-touch-icon.png'));
for (const size of [192, 512]) await sharp('src/assets/tempo-mark.png').resize(size, size).png().toFile(path.join(out, `app-icon-${size}.png`));
await (await onBrown(512, 400)).toFile(path.join(out, 'app-icon-maskable.png'));
console.log('Built Tailwind CSS, browser bundle, Manrope font and icons.');
