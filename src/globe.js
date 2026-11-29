/**
 * A wireframe globe that points at the photo's location.
 * Drawn locally on a canvas, on purpose: loading map tiles would send the location over the network.
 */
const RAD = Math.PI / 180;

/**
 * @param {HTMLCanvasElement} canvas - square canvas, sized by CSS
 * @param {{ lat: number, lon: number }} location
 * @returns {{ x: number, y: number }} where the pin goes, as a fraction of the canvas size
 */
export function drawGlobe(canvas, { lat, lon }) {
  const size = canvas.clientWidth || 150;
  canvas.width = canvas.height = size * devicePixelRatio;
  const ctx = canvas.getContext('2d');
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const css = getComputedStyle(canvas);
  const color = (name) => css.getPropertyValue(name).trim();
  const r = size * 0.45;
  const c = size / 2;
  const tilt = lat * 0.75 * RAD; // view slightly off the point, so the pin sits on the curve of the Earth
  const turn = (lon - 25) * RAD;

  // Orthographic projection: [x, y, faces the viewer]
  const project = (la, lo) => {
    const [phi, lambda] = [la * RAD, lo * RAD - turn];
    return [
      c + r * Math.cos(phi) * Math.sin(lambda),
      c - r * (Math.cos(tilt) * Math.sin(phi) - Math.sin(tilt) * Math.cos(phi) * Math.cos(lambda)),
      Math.sin(tilt) * Math.sin(phi) + Math.cos(tilt) * Math.cos(phi) * Math.cos(lambda) >= 0,
    ];
  };
  const line = (points, stroke, width = 1) => {
    ctx.beginPath();
    points.forEach(([x, y, front], i) => {
      if (!front) return; // the far side of the globe is hidden
      if (i > 0 && points[i - 1][2]) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const meridian = (lo) => Array.from({ length: 61 }, (_, i) => project(-90 + i * 3, lo));
  const parallel = (la) => Array.from({ length: 121 }, (_, i) => project(la, -180 + i * 3));

  ctx.fillStyle = color('--globe');
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  for (let lo = -180; lo < 180; lo += 20) line(meridian(lo), color('--grid'));
  for (let la = -80; la <= 80; la += 20) line(parallel(la), color('--grid'));
  line(meridian(lon), color('--leak'), 1.5); // crosshair through the photo's location
  line(parallel(lat), color('--leak'), 1.5);
  const [x, y] = project(lat, lon);
  return { x: x / size, y: y / size };
}
