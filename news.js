// News & updates page: built-in posts (in news.html) plus organizer posts from Firestore, newest first.
import { firebaseConfig } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getFirestore, connectFirestoreEmulator, collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { STATIC_NEWS, esc, fmtDate, sortNews, renderBody } from './news-format.js';

const posts = document.getElementById('posts'), toc = document.getElementById('toc');
const builtIn = new Map([...posts.querySelectorAll('article.post')].map(a => [a.id, a]));

function article(p) {
  const a = document.createElement('article');
  a.className = 'post'; a.id = p.id;
  a.innerHTML = `<div class="meta"><span class="kind">${esc(p.kind || 'Update')}</span><time datetime="${esc(p.date)}">${esc(fmtDate(p.date))}</time></div><h2>${esc(p.title)}</h2><div class="paper">${renderBody(p.body)}</div>`;
  return a;
}
function render(list) {
  const all = sortNews(STATIC_NEWS.concat(list.filter(p => !builtIn.has(p.id))));
  posts.replaceChildren(...all.map(p => {
    const a = builtIn.get(p.id) || article(p);
    if (!a.querySelector('.linkbtn')) {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'linkbtn', textContent: 'Copy link to this post' });
      b.onclick = async () => { const u = location.origin + '/news#' + a.id; try { await navigator.clipboard.writeText(u); b.textContent = 'Link copied'; } catch { b.textContent = u; } setTimeout(() => b.textContent = 'Copy link to this post', 2500); };
      a.querySelector('.meta').append(b);
    }
    return a;
  }));
  toc.innerHTML = all.map(p => `<li><a href="#${esc(p.id)}">${esc(p.title)}<small>${esc(fmtDate(p.date))} · ${esc(p.kind || 'Update')}</small></a></li>`).join('');
  // A shared link like /news#2026-12-07-open-letter lands on that post once it has been placed.
  const id = decodeURIComponent(location.hash.slice(1));
  if (id && document.getElementById(id)) requestAnimationFrame(() => document.getElementById(id).scrollIntoView());
}

render([]);
if (firebaseConfig?.apiKey && !/PASTE/.test(firebaseConfig.apiKey)) {
  const db = getFirestore(initializeApp(firebaseConfig));
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emulator')) connectFirestoreEmulator(db, '127.0.0.1', 8080);
  getDocs(collection(db, 'news')).then(s => render(s.docs.map(d => ({ id: d.id, ...d.data() })))).catch(e => console.warn(e));
}
