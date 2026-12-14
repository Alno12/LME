// Service worker: permite instalar o app (Chrome) e abrir sem internet.
// Estratégia "rede primeiro": sempre busca a versão mais nova; se estiver offline, usa a cópia guardada.
const CACHE = 'lme-cache-v11';
const ESSENCIAIS = ['./', 'index.html', 'meds.js', 'cids.js', 'sesa.js', 'ter/ters.js', 'nucleo.js', 'novo/', 'novo/index.html', 'lme-2026.pdf', 'lme-prsdor.pdf', 'manifest.webmanifest',
  'icons/icon-192.png', 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'ter/dislipidemia.pdf', 'ter/dm2.pdf', 'ter/ic.pdf', 'ter/drc.pdf', 'ter/clopidogrel.pdf', 'ter/asma.pdf', 'ter/prsdor.pdf', 'ter/rel_dm2.pdf', 'ter/alzheimer.pdf', 'ter/oxibutinina.pdf', 'ter/epilepsia.pdf', 'ter/fraldas.pdf', 'ter/crie.pdf', 'ter/rel_alzheimer.pdf', 'ter/meem.pdf', 'ter/cdr.pdf'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ESSENCIAIS.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin && u.hostname !== 'cdnjs.cloudflare.com') return; // não intercepta SESA e outros sites
  e.respondWith(fetch(r).then(resp => {
    if (resp && (resp.ok || resp.type === 'opaque')) { const cp = resp.clone(); caches.open(CACHE).then(c => c.put(r, cp)); }
    return resp;
  }).catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
