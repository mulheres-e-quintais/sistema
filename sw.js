/* Guarda o sistema no aparelho para abrir e preencher fichas sem internet.
   Os dados vão para o servidor pela fila do próprio app quando a conexão volta. */
const VERSAO = 'mq-v533';
const ARQUIVOS = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/tudo.js', 'js/vendor/supabase-2.117.2.js', 'js/montado/resto.js',
  'assets/logo-claro.svg', 'assets/isotipo.svg', 'assets/fontes/libertinus-sans-marca-700.woff2', 'assets/fontes/source-sans-3-latin-400-normal.woff2', 'assets/fontes/source-sans-3-latin-600-normal.woff2', 'assets/fontes/source-sans-3-latin-700-normal.woff2', 'assets/fontes/plus-jakarta-sans-latin-wght-normal.woff2', 'assets/fontes/cormorant-garamond-latin-700-normal.woff2', 'assets/icon-192.png', 'assets/apple-touch-icon.png', 'assets/geo/pontos.json', 'manifest.webmanifest'];
const EXTERNOS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
// cada versão nova confere cada arquivo com o servidor ("no-cache": pergunta se mudou; se não mudou, não baixa de novo).
// 13/10/2026: era "reload", que baixava tudo de novo logo no primeiro acesso (cerca de 600 KB a mais no 3G). Continua sem
// o risco de guardar arquivo velho do cache do navegador, porque "no-cache" sempre confirma com o servidor.
// 08/12/2026 (auditoria): as duas partes (tudo.js e resto.js) precisam ser da mesma montagem. Se a publicação ainda estava no meio
// (o servidor entregou uma parte velha), baixa as duas de novo; se continuar misturado, esta versão não se instala agora e o
// aparelho segue com a anterior, inteira, até a próxima tentativa (antes, ficava sem sistema até sair outra versão).
const selo = t => { const m = /MQ\.PACOTE\s*(?:=|!==)\s*"([^"]+)"/.exec(t || ''); return m ? m[1] : ''; };
const coerente = c => Promise.all(['js/tudo.js', 'js/montado/resto.js'].map(u => c.match(u).then(r => r ? r.text() : ''))).then(([a, b]) => selo(a) === selo(b));
const instalar = (c, n) => coerente(c).then(ok => ok ? null : n > 0
  ? Promise.all(['js/tudo.js', 'js/montado/resto.js'].map(u => fetch(new Request(u, { cache: 'reload' })).then(r => { if (!r.ok) throw new Error(u); return c.put(u, r); }))).then(() => instalar(c, n - 1))
  : Promise.reject(new Error('as duas partes do sistema vieram de versões diferentes')));
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO)
  .then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'no-cache' }))).then(() => instalar(c, 2))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())
  // 80 (auditoria F5-10): o gerador de PDF (420 KB) fica guardado no aparelho logo depois de instalar, sem atrasar a abertura:
  // "Compartilhar PDF" passa a funcionar no campo sem sinal mesmo para quem nunca gerou PDF com internet
  .then(() => { caches.open(VERSAO).then(c => c.match('js/vendor/jspdf-4.2.1.umd.min.js').then(r => r || c.add(new Request('js/vendor/jspdf-4.2.1.umd.min.js', { cache: 'no-cache' })))).catch(() => {}); })));
/* 130 (auditoria de 21/12/2026): procura só no pacote DESTA versão. O caches.match geral achava também o pacote de uma versão nova
   que não terminou de instalar (sinal que caiu no meio), e o aparelho ficava com arquivos de duas versões misturados. */
const doPacote = (req, op) => caches.open(VERSAO).then(c => c.match(req, op));
const guardar = (req, r) => { if (r && (r.ok || r.type === 'opaque')) { const c = r.clone(); caches.open(VERSAO).then(x => x.put(req, c)); } return r; };
// internet com prazo: se não responder em ms milissegundos, usa a cópia do aparelho (se houver)
/* 130: a página conferida por trás NÃO é gravada (semGuardar): a página nova só entra no aparelho junto com o código e o estilo dela,
   pela instalação da versão nova (antes, o service worker antigo gravava a página nova no pacote antigo, com o código velho) */
const comPrazo = (req, ms, semGuardar) => new Promise((ok, falha) => {
  let feito = false; const t = setTimeout(() => doPacote(req, { ignoreSearch: true }).then(r => { if (r && !feito) { feito = true; ok(r); } }), ms);
  fetch(req).then(r => { clearTimeout(t); if (!semGuardar) guardar(req, r); if (!feito) { feito = true; ok(r); } })
    .catch(() => { clearTimeout(t); doPacote(req, { ignoreSearch: true }).then(r => { if (!feito) { feito = true; r ? ok(r) : falha(); } }); });
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  const proprio = u.origin === location.origin;
  if (!proprio && !EXTERNOS.includes(u.hostname)) return;   // API do Supabase passa direto
  if (proprio && u.pathname.includes('/manuais/')) return;   // manuais em PDF: direto da internet, sem guardar no aparelho (são grandes)
  /* a página: 23/10/2026 (teste de desempenho) abre NA HORA com a cópia do aparelho e confere a internet por trás.
     Antes esperava a internet até 3 s a cada abertura: no sinal fraco do campo, toda abertura demorava. A página guardada
     não fica velha: versão nova do sistema chega por este arquivo (VERSAO), que guarda tudo de novo e mostra
     "Há uma versão nova. Toque para atualizar". Página que não está guardada (simulação, primeira visita) vem da internet. */
  /* v415 (21/11/2026, "Não abriu" — simulação de 20.000): a página da simulação não é usada no campo; vem sempre da internet (a cópia
     guardada só sem sinal), senão quem já tinha aberto via a versão anterior, sem a escala */
  if (e.request.mode === 'navigate' && /(simulacao|divulgacao|aplicativo)\.html$/.test(u.pathname)) {   /* 14/12/2026: divulgação e aplicativo também vêm da internet primeiro */
    e.respondWith(fetch(e.request).catch(() => doPacote(e.request, { ignoreSearch: true })));
    return;
  }
  if (e.request.mode === 'navigate') {
    const rede = comPrazo(e.request, 3000, true);
    e.respondWith(doPacote(e.request, { ignoreSearch: true }).then(r => { if (r) { rede.catch(() => {}); return r; } return rede; })
      .catch(() => doPacote('index.html')));
    e.waitUntil(rede.catch(() => {}));
    return;
  }
  // arquivos do sistema, biblioteca e fontes: abre do aparelho na hora; o que não estiver guardado vem da internet
  e.respondWith(doPacote(e.request).then(r => r || fetch(e.request).then(x => guardar(e.request, x)))
    .catch(() => proprio ? doPacote(e.request) : Response.error()));
});

/* v327: avisos no celular. O servidor manda só { titulo, corpo, tag } (sem nome, CPF nem valor). Tocar no aviso abre o sistema. */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { corpo: e.data ? e.data.text() : '' }; }
  const op = { body: String(d.corpo || '').slice(0, 200), icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', data: { url: './' }, lang: 'pt-BR' };
  if (d.tag) { op.tag = String(d.tag).slice(0, 60); op.renotify = true; }   // o mesmo assunto troca o aviso anterior em vez de empilhar
  e.waitUntil(self.registration.showNotification(String(d.titulo || 'Mulheres & Quintais').slice(0, 60), op));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const j = l.find(c => c.url.startsWith(self.registration.scope)); if (j) return j.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
