/**
 * Unlocate — page controller.
 * Everything happens on this device: the Content Security Policy in index.html sets
 * connect-src 'none', so the browser itself refuses any attempt to send data anywhere.
 */
import { scrub } from './scrub.js';
import { samplePhoto } from './sample.js';

const $ = (selector) => document.querySelector(selector);
const results = $('#results');
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const FIELDS = [['date', '📅', 'Taken'], ['device', '📱', 'Device'], ['lens', '🔭', 'Lens'], ['serial', '🔢', 'Serial number'], ['software', '🛠', 'Software']];

/** One list item per thing the photo reveals. Built with textContent only: file data is never parsed as HTML. */
function findings(found) {
  const item = (icon, label, value) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('span'), { textContent: `${icon} ${label}: ${value}` })); // the span gets struck through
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

async function clean(file) {
  const card = $('#card').content.firstElementChild.cloneNode(true);
  card.querySelector('h3').textContent = file.name;
  results.prepend(card);
  try {
    const { bytes, type, removed, found } = scrub(new Uint8Array(await file.arrayBuffer()));
    const url = URL.createObjectURL(new Blob([bytes], { type: `image/${type}` }));
    card.querySelector('img').src = url;
    Object.assign(card.querySelector('.download'), { href: url, download: file.name.replace(/(\.\w+)?$/, '-clean$1') });
    card.querySelector('.leaks').append(...findings(found));
    card.querySelector('.summary').textContent = removed.length
      ? `Removed: ${removed.join(', ')} · ${kb(file.size)} → ${kb(bytes.length)}`
      : 'No hidden data found. This photo was already clean.';
    card.classList.add('done');
  } catch (error) {
    card.classList.add('failed');
    card.querySelector('.summary').textContent = error.message;
  }
  $('#all').hidden = $('#clear').hidden = false;
}

const cleanAll = async (files) => { for (const file of files) await clean(file); };

$('#files').addEventListener('change', (event) => cleanAll([...event.target.files]).then(() => { event.target.value = ''; }));
$('#sample').addEventListener('click', async () => clean(await samplePhoto()));
addEventListener('dragover', (event) => { event.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (event) => { if (!event.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (event) => {
  event.preventDefault();
  document.body.classList.remove('dragging');
  cleanAll([...event.dataTransfer.files]);
});
addEventListener('paste', (event) => cleanAll([...event.clipboardData.files]));

$('#all').addEventListener('click', async () => {
  for (const link of results.querySelectorAll('.done .download')) {
    link.click();
    await new Promise((resolve) => setTimeout(resolve, 300)); // browsers ignore bursts of downloads
  }
});
$('#clear').addEventListener('click', () => {
  results.querySelectorAll('img[src^="blob:"]').forEach((img) => URL.revokeObjectURL(img.src));
  results.replaceChildren();
  $('#all').hidden = $('#clear').hidden = true;
});

navigator.serviceWorker?.register('sw.js').catch((error) => console.warn(`Offline mode unavailable: ${error.message}`));
