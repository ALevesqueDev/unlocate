/**
 * Unlocate — page controller.
 * Everything happens on this device: the Content Security Policy in index.html sets
 * connect-src 'none', so the browser itself refuses any attempt to send data anywhere.
 */
import { scrub } from './scrub.js';
import { samplePhoto } from './sample.js';
import { drawGlobe } from './globe.js';
import { zip } from './zip.js';

const $ = (selector, root = document) => root.querySelector(selector);
const results = $('#results');
const cleaned = new Map(); // card → { file, name, bytes, type, url }
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const FIELDS = [['date', '📅', 'Taken'], ['device', '📱', 'Device'], ['lens', '🔭', 'Lens'], ['serial', '🔢', 'Serial number'], ['software', '🛠', 'Software']];
const KEPT = { date: 'date', make: 'camera', model: 'camera', location: 'location rounded to ~1 km' };
const RISK = {
  high: 'High risk · reveals where it was taken',
  medium: 'Medium risk · reveals when, or with what',
  low: 'Low risk · hidden data removed',
  none: 'Already clean · nothing hidden',
};

const settings = () => ({ mode: $('[name=mode]:checked').value, rename: $('#rename').checked });

/** One list item per thing the photo reveals. Built with textContent only: file data is never parsed as HTML. */
function findings(found) {
  const item = (icon, label, value) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('span'), { textContent: `${icon} ${label}: ${value}` })); // the span gets redacted
    return li;
  };
  const items = FIELDS.filter(([key]) => found[key]).map(([key, icon, label]) =>
    item(icon, label, key === 'date' ? found.date.replace(/^(\d{4}):(\d\d):(\d\d)/, '$1-$2-$3').slice(0, 16) : found[key]));
  if (found.location) {
    const [lat, lon] = [found.location.lat.toFixed(5), found.location.lon.toFixed(5)];
    const place = item('📍', 'Location', `${lat}, ${lon}`);
    place.append(' ', Object.assign(document.createElement('a'), {
      href: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,
      textContent: 'see it on a map', target: '_blank', rel: 'noopener noreferrer',
    }));
    items.unshift(place);
  }
  return items;
}

/** Clean (or re-clean, when an option changes) one photo and fill its card. */
async function process(card, file) {
  const { mode, rename } = settings();
  URL.revokeObjectURL(cleaned.get(card)?.url);
  try {
    const { bytes, type, removed, kept, found } = scrub(new Uint8Array(await file.arrayBuffer()), { mode });
    const extension = type === 'jpeg' ? 'jpg' : type;
    const name = rename ? `photo-${crypto.randomUUID().slice(0, 8)}.${extension}` : file.name.replace(/(\.\w+)?$/, '-clean$1');
    const url = URL.createObjectURL(new Blob([bytes], { type: `image/${type}` }));
    cleaned.set(card, { file, name, bytes, type, url });

    $('img', card).src = url;
    Object.assign($('.download', card), { href: url, download: name });
    $('.leaks', card).replaceChildren(...findings(found));
    card.dataset.risk = found.location ? 'high' : found.date || found.device || found.serial ? 'medium' : removed.length ? 'low' : 'none';
    $('.risk', card).textContent = RISK[card.dataset.risk];
    const keptText = [...new Set(kept.map((key) => KEPT[key]))].join(', ');
    $('.summary', card).textContent = removed.length
      ? `Removed: ${removed.join(', ')}${keptText ? ` · Kept: ${keptText}` : ''} · ${kb(file.size)} → ${kb(bytes.length)}`
      : 'Nothing to remove. This photo was already clean.';

    card.classList.toggle('located', Boolean(found.location));
    if (found.location) {
      const pin = drawGlobe($('canvas', card), found.location);
      $('.pin', card).style.left = `${pin.x * 100}%`; // CSSOM styles are allowed by the CSP, inline attributes are not
      $('.pin', card).style.top = `${pin.y * 100}%`;
    }
    const shareable = new File([bytes], name, { type: `image/${type}` });
    $('.share', card).hidden = !navigator.canShare?.({ files: [shareable] });
    $('.share', card).onclick = () => navigator.share({ files: [shareable] }).catch((error) => console.warn(`Share cancelled: ${error.message}`));
    card.classList.add('done');
  } catch (error) {
    card.classList.add('failed');
    $('.summary', card).textContent = error.message;
  }
  updateStats();
}

function add(file, { example = false } = {}) {
  const card = $('#card').content.firstElementChild.cloneNode(true);
  $('h3', card).textContent = example ? `${file.name} · example` : file.name;
  results.prepend(card);
  return process(card, file);
}

function updateStats() {
  const done = [...cleaned.keys()];
  const located = done.filter((card) => card.dataset.risk === 'high').length;
  $('#stats').textContent = done.length ? `${done.length} photo${done.length > 1 ? 's' : ''} checked · ${located} revealed a location` : '';
  $('#all').hidden = $('#clear').hidden = done.length === 0;
}

const addAll = async (files) => { for (const file of files) await add(file); };

$('#files').addEventListener('change', (event) => addAll([...event.target.files]).then(() => { event.target.value = ''; }));
$('#sample').addEventListener('click', async () => add(await samplePhoto(), { example: true }));
addEventListener('dragover', (event) => { event.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (event) => { if (!event.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (event) => {
  event.preventDefault();
  document.body.classList.remove('dragging');
  addAll([...event.dataTransfer.files]);
});
addEventListener('paste', (event) => addAll([...event.clipboardData.files]));

// Options: remembered on this device, and applied again to every photo already on the page.
$('#options').addEventListener('change', () => {
  try { localStorage.setItem('unlocate:options', JSON.stringify(settings())); } catch (error) { console.warn(`Options not saved: ${error.message}`); }
  for (const [card, { file }] of cleaned) process(card, file);
});
try {
  const saved = JSON.parse(localStorage.getItem('unlocate:options'));
  if (saved) {
    $(`[name=mode][value=${saved.mode === 'location' || saved.mode === 'blur' ? saved.mode : 'everything'}]`).checked = true;
    $('#rename').checked = saved.rename === true;
  }
} catch (error) {
  console.warn(`Options not restored: ${error.message}`);
}

$('#all').addEventListener('click', () => {
  const used = new Set();
  const files = [...cleaned.values()].map(({ name, bytes }) => {
    const unique = used.has(name) ? name.replace(/(\.\w+)$/, `-${used.size}$1`) : name; // two photos with the same name
    used.add(unique);
    return { name: unique, bytes };
  });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([zip(files)], { type: 'application/zip' })), download: 'clean-photos.zip' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
});
$('#clear').addEventListener('click', () => {
  for (const { url } of cleaned.values()) URL.revokeObjectURL(url);
  cleaned.clear();
  results.replaceChildren();
  updateStats();
});

navigator.serviceWorker?.register('sw.js').catch((error) => console.warn(`Offline mode unavailable: ${error.message}`));
// Never show an empty page: a sample photo is checked on arrival.
samplePhoto().then((file) => {
  if (results.childElementCount === 0) add(file, { example: true });
});
