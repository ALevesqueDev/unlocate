/**
 * A sample photo with a made-up location, so anyone can try Unlocate without their own pictures.
 * Drawn on a canvas, then tagged the way a phone would tag it.
 */
import { writeExif } from './exif.js';
import { insertSegment } from './scrub.js';

export async function samplePhoto() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 });
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, '#1d2b64');
  sky.addColorStop(0.6, '#f8786b');
  sky.addColorStop(1, '#fbc490');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1200, 800);
  ctx.fillStyle = '#fff2c9';
  ctx.beginPath();
  ctx.arc(820, 610, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1029'; // a tower and a skyline, in silhouette
  ctx.beginPath();
  ctx.moveTo(470, 800);
  ctx.quadraticCurveTo(585, 560, 596, 210);
  ctx.lineTo(604, 210);
  ctx.quadraticCurveTo(615, 560, 730, 800);
  ctx.fill();
  for (let x = 0; x < 1200; x += 70) ctx.fillRect(x, 800 - 60 - ((x * 7) % 90), 60, 200);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  const exif = writeExif({ make: 'Sample', model: 'Phone', date: '2026:06:21 19:42:07', location: { lat: 48.8584, lon: 2.2945 } });
  return new File([insertSegment(new Uint8Array(await blob.arrayBuffer()), exif)], 'sample-photo.jpg', { type: 'image/jpeg' });
}
