// Fides Money — service worker só da casca (D2 / Phase 24).
// Regra: NUNCA guardar dados nem telas com saldo. Só a página "Sem conexão"
// fica em cache; todo o resto vai direto para a rede, como sem o service worker.
const VERSAO = 'fides-casca-v1';
const OFFLINE = '/offline.html';
const CASCA = [OFFLINE];   // página única, com o ícone embutido

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Só a navegação (abrir o app ou trocar de página) passa por aqui. Com
// internet, a resposta vem da rede, sempre nova. Sem internet, mostra a
// página honesta de "Sem conexão" — nunca uma tela antiga com saldo velho.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return;
  e.respondWith(
    fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || new Response('Sem conexão.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })))
  );
});
