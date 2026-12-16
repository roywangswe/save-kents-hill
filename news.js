// News & updates page: built-in posts (in news.html) plus organizer posts from Firestore, newest first.
// Posts an organizer has hidden (collection "newsHidden") are left out for visitors. Signed-in organizers
// still see them, marked as hidden, with Hide/Unhide, Edit and Delete controls on each post.
import { firebaseConfig } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getFirestore, connectFirestoreEmulator, collection, doc, getDoc, onSnapshot, setDoc, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { getAuth, onAuthStateChanged, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { STATIC_NEWS, esc, fmtDate, sortNews, renderBody } from './news-format.js';

const posts = document.getElementById('posts'), toc = document.getElementById('toc');
const builtIn = new Map([...posts.querySelectorAll('article.post')].map(a => [a.id, a]));
let dbPosts = [], hidden = {}, hiddenKnown = false, isAdmin = false, db = null, scrolled = false;

function article(p) {
  const a = document.createElement('article');
  a.className = 'post'; a.id = p.id;
  a.innerHTML = `<div class="meta"><span class="kind">${esc(p.kind || 'Update')}</span><time datetime="${esc(p.date)}">${esc(fmtDate(p.date))}</time></div><h2>${esc(p.title)}</h2><div class="paper">${renderBody(p.body)}</div>`;
  return a;
}
function linkButton(a) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'linkbtn', textContent: 'Copy link to this post' });
  b.onclick = async () => { const u = location.origin + '/news#' + a.id; try { await navigator.clipboard.writeText(u); b.textContent = 'Link copied'; } catch { b.textContent = u; } setTimeout(() => b.textContent = 'Copy link to this post', 2500); };
  return b;
}
// Organizer-only controls, rebuilt on every render so they always match the current state.
function orgBar(p, isHidden) {
  const bar = document.createElement('div');
  bar.className = 'orgbar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Organizer controls for this post');
  bar.innerHTML = `<span class="orglabel">${isHidden ? 'Hidden from visitors.' : 'Organizer:'}</span>`
    + (isHidden ? `<button type="button" class="btn alt sm" data-show>Unhide</button>` : `<button type="button" class="btn alt sm" data-hide>Hide</button>`)
    + (p.builtIn ? '<span class="orgnote">Built into the site: to change its wording, ask the website team.</span>'
      : `<a class="btn alt sm" href="/?editnews=${encodeURIComponent(p.id)}#organizers">Edit</a><button type="button" class="btn alt sm" data-del>Delete</button>`)
    + '<span class="orgmsg" role="status"></span>';
  const msg = bar.querySelector('.orgmsg'), fail = (b, e) => { console.warn(e); b.disabled = false; msg.textContent = 'Could not save. Please try again.'; };
  bar.querySelector('[data-hide]')?.addEventListener('click', async e => {
    if (!confirm(`Hide “${p.title}”?\n\nIt disappears from this page and the homepage for visitors. Organizers still see it, and you can unhide it at any time.`)) return;
    e.currentTarget.disabled = true; try { await setDoc(doc(db, 'newsHidden', p.id), { at: Date.now() }); } catch (err) { fail(e.currentTarget, err); }
  });
  bar.querySelector('[data-show]')?.addEventListener('click', async e => {
    e.currentTarget.disabled = true; try { await deleteDoc(doc(db, 'newsHidden', p.id)); } catch (err) { fail(e.currentTarget, err); }
  });
  bar.querySelector('[data-del]')?.addEventListener('click', async e => {
    if (!confirm(`Delete “${p.title}” permanently?\n\nTo take it down but keep a copy, click Cancel and use Hide instead.`)) return;
    const b = e.currentTarget; b.disabled = true;
    try { await deleteDoc(doc(db, 'news', p.id)); if (hidden[p.id]) await deleteDoc(doc(db, 'newsHidden', p.id)).catch(() => {}); dbPosts = dbPosts.filter(x => x.id !== p.id); render(); }
    catch (err) { fail(b, err); }
  });
  return bar;
}

function render() {
  const all = sortNews(STATIC_NEWS.concat(dbPosts.filter(p => !builtIn.has(p.id))));
  const shown = isAdmin ? all : all.filter(p => !hidden[p.id]);
  posts.replaceChildren(...shown.map(p => {
    const a = builtIn.get(p.id) || article(p), isHidden = !!hidden[p.id];
    if (!a.querySelector('.linkbtn')) a.querySelector('.meta').append(linkButton(a));
    a.querySelector('.orgbar')?.remove();
    a.classList.toggle('ishidden', isAdmin && isHidden);
    if (isAdmin) a.querySelector('.meta').after(orgBar(p, isHidden));
    return a;
  }));
  toc.innerHTML = shown.map(p => `<li><a href="#${esc(p.id)}">${esc(p.title)}<small>${esc(fmtDate(p.date))} · ${esc(p.kind || 'Update')}${hidden[p.id] ? ' · Hidden' : ''}</small></a></li>`).join('');
  // Until we know which posts are hidden, the list stays invisible so a hidden post never flashes up.
  if (hiddenKnown) posts.removeAttribute('aria-busy');
  // A shared link like /news#2026-12-07-open-letter lands on that post once it has been placed.
  const id = decodeURIComponent(location.hash.slice(1));
  if (hiddenKnown && !scrolled && id && document.getElementById(id)) { scrolled = true; requestAnimationFrame(() => document.getElementById(id).scrollIntoView()); }
}

const live = firebaseConfig?.apiKey && !/PASTE/.test(firebaseConfig.apiKey);
if (!live) { hiddenKnown = true; render(); }
else {
  const app = initializeApp(firebaseConfig), auth = getAuth(app);
  db = getFirestore(app);
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emulator')) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  render();
  // If the hidden list is slow or fails, show the posts anyway rather than a blank page.
  const giveUp = setTimeout(() => { if (!hiddenKnown) { hiddenKnown = true; render(); } }, 4000);
  onSnapshot(collection(db, 'newsHidden'), s => { clearTimeout(giveUp); hidden = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); hiddenKnown = true; render(); },
    e => { console.warn(e); clearTimeout(giveUp); hiddenKnown = true; render(); });
  onSnapshot(collection(db, 'news'), s => { dbPosts = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, e => console.warn(e));
  // Organizers who signed in on the homepage stay signed in here. Visitors are never signed in by this page.
  onAuthStateChanged(auth, async u => {
    let admin = false;
    if (u && !u.isAnonymous && u.email) { try { admin = (await getDoc(doc(db, 'admins', u.email.toLowerCase()))).exists(); } catch { admin = false; } }
    if (admin !== isAdmin) { isAdmin = admin; render(); }
  });
}
