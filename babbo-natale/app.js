'use strict';
const $ = id => document.getElementById(id);
const MAX_BUDGET = 20;
const KEY = 'babbo.profilo';

/* ---- codifica link (UTF-8 sicuro, nessun server) ---- */
const enc = o => { const b = new TextEncoder().encode(JSON.stringify(o)); let s = '';
  b.forEach(c => s += String.fromCharCode(c));
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const dec = t => { t = t.replace(/-/g,'+').replace(/_/g,'/'); while (t.length % 4) t += '=';
  const s = atob(t), b = Uint8Array.from(s, c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(b)); };
const base = () => location.href.split('#')[0].split('?')[0];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---- profilo ---- */
function pulisci(p) {
  return { n: String(p.n||'').trim().slice(0,40), i: String(p.i||'').trim().slice(0,400),
    w: (Array.isArray(p.w) ? p.w : []).map(x => String(x).trim()).filter(Boolean).slice(0,5),
    b: Math.min(MAX_BUDGET, Math.max(1, Number(p.b)||MAX_BUDGET)), e: String(p.e||'').trim().slice(0,120) };
}
function profiloHtml(p) {
  return `<h3>${esc(p.n)}</h3>
    <p><b>Interessi:</b> ${esc(p.i)||'—'}</p>
    <p><b>Wishlist:</b></p><ul>${p.w.map(x=>`<li>${esc(x)}</li>`).join('')||'<li>—</li>'}</ul>
    <p><b>Budget:</b> max ${p.b} €</p>${p.e?`<p><b>Da evitare:</b> ${esc(p.e)}</p>`:''}`;
}
function caricaProfilo() {
  try { const p = JSON.parse(localStorage.getItem(KEY)); if (!p) return;
    $('nome').value = p.n; $('interessi').value = p.i; $('wishlist').value = p.w.join('\n');
    $('budget').value = p.b; $('evita').value = p.e||''; $('bval').textContent = p.b;
    mostraCondividi(p); } catch {}
}
function mostraCondividi(p) { $('condividi').hidden = false; $('condividi').dataset.url = base() + '#p=' + enc(p); }
$('budget').oninput = e => $('bval').textContent = e.target.value;
$('form').onsubmit = e => {
  e.preventDefault();
  const p = pulisci({ n:$('nome').value, i:$('interessi').value, w:$('wishlist').value.split('\n'), b:$('budget').value, e:$('evita').value });
  localStorage.setItem(KEY, JSON.stringify(p));
  mostraCondividi(p); $('saved').hidden = false; setTimeout(() => $('saved').hidden = true, 3000);
};
$('share').onclick = async () => {
  const url = $('condividi').dataset.url;
  if (navigator.share) { try { await navigator.share({ title:'Il mio profilo – Babbo Natale Segreto', text:'Ecco il mio profilo:', url }); return; } catch(e){ if (e.name==='AbortError') return; } }
  $('copy').click();
};
$('copy').onclick = async () => {
  const url = $('condividi').dataset.url;
  try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Copiato ✔'; }
  catch { prompt('Copia questo link:', url); }
  setTimeout(() => $('copy').textContent = 'Copia link', 2000);
};

/* ---- tab ---- */
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  ['profilo','gruppo'].forEach(id => $(id).hidden = id !== b.dataset.tab);
});

/* ---- organizzatore ---- */
let gruppo = [];
const estrai = t => { const m = t.match(/#p=([A-Za-z0-9_-]+)/); try { return m ? pulisci(dec(m[1])) : null; } catch { return null; } };
function disegnaLista() {
  $('lista').innerHTML = gruppo.map((p,i) => `<li>${esc(p.n)} <button data-r="${i}" aria-label="Rimuovi">✕</button></li>`).join('');
  $('lista').querySelectorAll('button').forEach(b => b.onclick = () => { gruppo.splice(+b.dataset.r,1); disegnaLista(); });
  $('sorteggia').hidden = gruppo.length < 3; $('risultati').innerHTML = '';
}
$('aggiungi').onclick = () => {
  let scartati = 0;
  $('links').value.split(/\s+/).filter(Boolean).forEach(t => { const p = estrai(t);
    if (!p || !p.n) scartati++; else if (!gruppo.some(g => g.n.toLowerCase() === p.n.toLowerCase())) gruppo.push(p); });
  $('links').value = scartati ? `(${scartati} link non validi ignorati)` : ''; disegnaLista();
};
function sorteggio(n) { // permutazione senza punti fissi
  for (;;) { const a = [...Array(n).keys()];
    for (let i = n-1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i+1); [a[i],a[j]] = [a[j],a[i]]; }
    if (a.every((v,i) => v !== i)) return a; }
}
$('sorteggia').onclick = () => {
  const perm = sorteggio(gruppo.length);
  $('risultati').innerHTML = '<p><b>Manda a ciascuno SOLO il proprio link</b> (non guardare gli abbinamenti!):</p>' +
    gruppo.map((p,i) => {
      const url = base() + '#d=' + enc({ da: p.n, a: gruppo[perm[i]] });
      return `<div class="card"><h3>${esc(p.n)}</h3><button data-u="${esc(url)}">Condividi / copia link</button></div>`; }).join('');
  $('risultati').querySelectorAll('button').forEach(b => b.onclick = async () => {
    const url = b.dataset.u;
    if (navigator.share) { try { await navigator.share({ title:'Il tuo Babbo Natale Segreto', url }); return; } catch(e){ if (e.name==='AbortError') return; } }
    try { await navigator.clipboard.writeText(url); b.textContent = 'Copiato ✔'; } catch { prompt('Copia:', url); } });
};

/* ---- ricezione di un abbinamento / di un profilo ---- */
function gestisciHash() {
  const h = location.hash;
  const box = $('ricevuto');
  if (h.startsWith('#d=')) {
    try { const d = dec(h.slice(3)); const a = pulisci(d.a);
      box.innerHTML = `<div class="reveal"><p>Ciao <b>${esc(d.da)}</b>! Il tuo Babbo Natale segreto è pronto.</p>
        <button id="rivela">🎁 Scopri a chi fai il regalo</button><div id="dest" hidden class="card" style="color:#1d1d1b">${profiloHtml(a)}</div></div>`;
      box.hidden = false; $('rivela').onclick = () => { $('dest').hidden = false; $('rivela').hidden = true; };
    } catch { box.innerHTML = '<p>Link non valido.</p>'; box.hidden = false; }
  } else if (h.startsWith('#p=')) {
    const p = estrai(h);
    if (p) { box.innerHTML = `<div class="card"><p>Profilo ricevuto:</p>${profiloHtml(p)}
      <button id="addp" class="primary">Aggiungi al gruppo</button></div>`; box.hidden = false;
      $('addp').onclick = () => { if (!gruppo.some(g=>g.n===p.n)) gruppo.push(p); disegnaLista(); $('addp').textContent='Aggiunto ✔'; }; }
  }
}
window.addEventListener('hashchange', gestisciHash);

/* ---- installazione ---- */
let evt;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (!standalone) {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios) { $('installbox').hidden = false;
    $('installtxt').textContent = 'Per installarla su iPhone: tocca Condividi (⬆︎) in Safari e poi "Aggiungi alla schermata Home".'; }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); evt = e;
    $('installbox').hidden = false; $('installbtn').hidden = false;
    $('installtxt').textContent = 'Installa l\'app sul telefono:'; });
  $('installbtn').onclick = async () => { if (!evt) return; evt.prompt(); await evt.userChoice; evt = null; $('installbox').hidden = true; };
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

caricaProfilo(); gestisciHash();
