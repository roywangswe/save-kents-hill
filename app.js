// Save Kents Hill: site logic. Data lives in Google Firebase (Cloud Firestore).
// Security is enforced by firestore.rules, not by this file.
import { firebaseConfig } from './config.js';
import { NEWS_KINDS, STATIC_NEWS, fmtDate, today as isoToday, sortNews, slugify } from './news-format.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithPopup, GoogleAuthProvider, signOut, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, collection, query, orderBy, limit, startAfter, onSnapshot, getDocs, getCountFromServer, writeBatch, runTransaction, where, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + Math.round(n).toLocaleString('en-US');
const status = t => { const s = $('status'); s.textContent = t || ''; s.classList.toggle('on', !!t); };
const say = (el, t, err) => { el.textContent = t; el.className = 'msg' + (err ? ' err' : ''); };
const okImg = s => typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(s);
async function copy(text, btn) { const o = btn.textContent; try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; } catch { btn.textContent = 'Copy blocked: select and copy manually'; } setTimeout(() => btn.textContent = o, 1800); }

// Alphabetical so people can scan for their field; Other always last.
const AREAS = ['Business & strategy', 'Donor introductions', 'Education & admissions', 'Events', 'Finance & accounting', 'Fundraising', 'Government relations', 'Grant writing', 'Legal', 'Marketing & PR', 'Nonprofit boards & governance', 'Photography & video', 'Press & media contacts', 'Real estate & facilities', 'Social media', 'Website & tech', 'Other'];
$('areas').innerHTML = AREAS.map((a, i) => `<label><input type="checkbox" value="${esc(a)}" id="ar${i}">${esc(a)}</label>`).join('');
// Ticking "Other" opens a short box to say what.
const otherBox = $('areas').querySelector('input[value="Other"]');
otherBox.addEventListener('change', () => { $('hOtherWrap').hidden = !otherBox.checked; if (otherBox.checked) $('hOther').focus(); });

/* ---------- state ---------- */
let user = null, isAdmin = false, settings = {}, stats = {}, recent = [], pledgeCount = 0, countKnown = false;
let stories = [], lastStory = null, queue = [], signups = [], amounts = [], allPledges = [], contacts = [], confirmed = {}, notes = {};
const photoCache = new Map();
const adminUnsubs = [];

/* ---------- renderers ---------- */
// News & updates: latest three on the homepage; full list on /news; organizers post from Organizer tools.
// Organizers can hide any post (built-in or posted here) without deleting it; hidden IDs live in "newsHidden".
let news = [], newsEditing = null, hiddenNews = {}, hiddenKnown = false;
const editNewsId = new URLSearchParams(location.search).get('editnews');
function renderNews() {
  const all = sortNews(STATIC_NEWS.concat(news));
  if (hiddenKnown) $('latestList').innerHTML = all.filter(p => !hiddenNews[p.id]).slice(0, 3).map(p => `<li><a href="/news#${esc(p.id)}">${esc(p.title)}</a><small>${esc(fmtDate(p.date))} · ${esc(p.kind || 'Update')}</small></li>`).join('');
  if (!isAdmin) return;
  $('newsRows').innerHTML = all.map(p => {
    const hid = !!hiddenNews[p.id];
    return `<tr${hid ? ' class="nhidden"' : ''}><td>${esc(fmtDate(p.date))}</td><td><a href="/news#${esc(p.id)}" target="_blank" rel="noopener">${esc(p.title)}</a><br><span class="note">${esc(p.kind || 'Update')}${p.builtIn ? ' · Built into the site' : ''}${hid ? ' · <b>Hidden from visitors</b>' : ''}</span><div class="nact">${hid ? `<button type="button" class="btn alt sm" data-nshow="${esc(p.id)}">Unhide</button>` : `<button type="button" class="btn alt sm" data-nhide="${esc(p.id)}">Hide</button>`}${p.builtIn ? '' : ` <button type="button" class="btn alt sm" data-nedit="${esc(p.id)}">Edit</button> <button type="button" class="btn alt sm" data-ndel="${esc(p.id)}">Delete</button>`}</div></td></tr>`;
  }).join('');
  // Arriving from "Edit" on the News page (/?editnews=<id>#organizers): open that post in the form once.
  if (editNewsId && !newsEditing) { const p = news.find(x => x.id === editNewsId); if (p) { history.replaceState(null, '', location.pathname + '#organizers'); openNewsEdit(p); } }
}
function openNewsEdit(p) {
  newsForm(p); say($('nMsg'), '');
  $('newsPanel').hidden = false; $('newsToggle').setAttribute('aria-expanded', 'true');
  $('newsPanel').scrollIntoView({ block: 'start' }); $('nTitle').focus({ preventScroll: true });
}
async function setNewsHidden(id, hide) {
  if (hide) await setDoc(doc(db, 'newsHidden', id), { at: Date.now() });
  else await deleteDoc(doc(db, 'newsHidden', id));
}

// "Who we are": committee list and Facebook link, both edited under Site settings.
function renderWho() {
  const rows = String(settings.committee || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 40).map(l => { const m = l.split(/\s+[—–-]\s+|\s*\|\s*/); return [m[0], m.slice(1).join(' · ')]; });
  $('members').hidden = !rows.length;
  $('members').innerHTML = rows.map(([n, r]) => `<li><b>${esc(n)}</b>${r ? `<span>${esc(r)}</span>` : ''}</li>`).join('');
  // The committee's Facebook group (from Davyd); Site settings can replace it.
  const fb = /^https:\/\/(www\.|m\.)?(facebook|fb)\.com\/[^\s<>"']+$/i.test(settings.facebook || '') ? settings.facebook : 'https://www.facebook.com/share/g/1HZCp2mmCM/';
  for (const id of ['fbLink', 'fbFoot']) { $(id).hidden = !fb; if (fb) $(id).href = fb; }
  $('fbFootSep').hidden = !fb;
}
function renderPledges() {
  const total = +stats.pledgeTotal || 0;
  // The running count kept in site/stats is the main source; the count request and the listed names are fallbacks.
  const shown = Math.max(+stats.signers || 0, pledgeCount, recent.length), known = 'signers' in stats || countKnown || recent.length > 0;
  $('pCount').textContent = $('heroCount').textContent = known ? shown.toLocaleString() : '…'; $('pTotal').textContent = money(total);
  const goal = +settings.goal || 0; $('goalWrap').hidden = !goal;
  if (goal) { $('goalBar').style.width = Math.min(100, total / goal * 100) + '%'; $('goalNote').textContent = money(total) + ' of ' + money(goal) + ' goal'; }
  $('signers').innerHTML = recent.length ? recent.slice(0, SHOWN).map(signerLi).join('') : '<li class="note">Be the first to sign.</li>';
  const more = shown > SHOWN;
  $('allSBtn').hidden = !more; $('allSBtn').textContent = 'See all ' + shown.toLocaleString() + ' signers';
}
const SHOWN = 8, PAGE = 50;
const signerLi = p => `<li><span><b>${esc(p.name)}</b>${p.year ? ' ’' + esc(String(p.year).slice(-2)) : ''}<br><small>${esc(p.rel || '')}${p.town ? ' · ' + esc(p.town) : ''}</small></span><small>${p.at ? new Date(p.at).toLocaleDateString() : ''}</small></li>`;
// Full list in a dialog, newest first, loaded 50 at a time so a big list stays fast and cheap.
let allCursor = null;
async function loadAllSigners(first) {
  const more = $('allSMore'); more.disabled = true;
  if (first) { $('allSList').innerHTML = '<li class="note">Loading signers…</li>'; $('allSNote').textContent = ''; allCursor = null; }
  try {
    const base = [collection(db, 'pledges'), orderBy('at', 'desc')];
    const s = await getDocs(first || !allCursor ? query(...base, limit(PAGE)) : query(...base, startAfter(allCursor), limit(PAGE)));
    if (first) $('allSList').innerHTML = '';
    $('allSList').insertAdjacentHTML('beforeend', s.docs.map(d => signerLi(d.data())).join(''));
    allCursor = s.docs[s.docs.length - 1] || allCursor;
    const shown = $('allSList').children.length;
    more.hidden = s.docs.length < PAGE; $('allSNote').textContent = 'Showing ' + shown.toLocaleString() + ' of ' + Math.max(+stats.signers || 0, pledgeCount, shown).toLocaleString();
  } catch { $('allSNote').textContent = 'Could not load the list. Please try again.'; }
  more.disabled = false;
}
$('allSBtn').onclick = () => { const d = $('allS'); d.showModal ? d.showModal() : d.setAttribute('open', ''); loadAllSigners(true); };
$('allSMore').onclick = () => loadAllSigners(false);
$('allS').querySelector('.x').onclick = () => $('allS').close();
$('allS').addEventListener('click', e => { if (e.target === $('allS')) $('allS').close(); });
// iPhone fallback: a drag on the pop-up's title or footer would otherwise move the page behind it.
$('allS').addEventListener('touchmove', e => { if (!e.target.closest('#allSList')) e.preventDefault(); }, { passive: false });
// The signature count. Until it arrives the page shows "…" rather than a misleading 0; if the count
// request fails (some privacy browsers block it) it retries, and never shows fewer than the names listed.
let countTimer = null, countTries = 0;
async function refreshCount() {
  clearTimeout(countTimer);
  try { pledgeCount = (await getCountFromServer(collection(db, 'pledges'))).data().count; countKnown = true; countTries = 0; renderPledges(); }
  catch (e) { console.warn(e); if (++countTries < 5) countTimer = setTimeout(refreshCount, 3000 * countTries); }
}

const io = new IntersectionObserver(entries => { for (const en of entries) if (en.isIntersecting) { io.unobserve(en.target); loadPhoto(en.target); } }, { root: null, rootMargin: '200px' });
// A story's photos live in photos/<story id>: { list: [...] } (older stories: { data: '...' }).
async function loadPhoto(fig) {
  const id = fig.dataset.photo; if (!id) return;
  try {
    if (!photoCache.has(id)) { const s = await getDoc(doc(db, 'photos', id)); const d = s.exists() ? s.data() : {}; photoCache.set(id, (Array.isArray(d.list) ? d.list : d.data ? [d.data] : []).filter(okImg)); }
    const list = photoCache.get(id); if (!list.length) { fig.remove(); return; }
    const main = fig.querySelector('.stage>img'), stage = main.parentElement;
    // A blurred, dimmed copy of the photo fills the space beside it, instead of flat bars.
    const show = src => { main.src = src; stage.style.setProperty('--ph', 'url("' + src + '")'); };
    show(list[0]);
    if (list.length > 1) {
      const strip = document.createElement('div'); strip.className = 'thumbs';
      list.forEach((src, i) => { const t = document.createElement('button'); t.type = 'button'; t.className = 'thumb' + (i ? '' : ' on'); t.setAttribute('aria-label', 'Show photo ' + (i + 1) + ' of ' + list.length); const im = document.createElement('img'); im.src = src; im.alt = ''; t.appendChild(im); t.onclick = () => { show(src); strip.querySelectorAll('.thumb').forEach(x => x.classList.toggle('on', x === t)); }; strip.appendChild(t); });
      fig.appendChild(strip);
    }
  } catch (e) { fig.remove(); }
}
const photoCount = s => s.photoCount || (s.hasPhoto ? 1 : 0);
const albumLink = s => /^https:\/\/[^\s<>"']+$/.test(s.album || '') ? `<a class="albumbtn" href="${esc(s.album)}" target="_blank" rel="noopener nofollow ugc">View the full album <span aria-hidden="true">↗</span></a>` : '';
// Stories can be up to 10,000 characters (about 1,600 words). The count appears as people get close,
// and nothing is ever cut off silently.
// Reads a dollar amount the way people actually type it: "3000", "$3,000", "3,000.00", "3000,00",
// "3.000,00", "3k", "1.5M". Cents are dropped. Returns NaN for anything it can't read confidently.
function parseAmount(raw) {
  let v = String(raw).trim().toLowerCase().replace(/[$\s]|usd|dollars?/g, '');
  if (!v) return 0;
  let mult = 1;
  if (/[km]$/.test(v)) { mult = v.endsWith('k') ? 1e3 : 1e6; v = v.slice(0, -1); }
  if (!/^[\d.,]+$/.test(v)) return NaN;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(v)) v = v.replace(/\./g, '').replace(',', '.');      // 3.000,00
  else if (/^\d[\d,]*,\d{1,2}$/.test(v) && !v.includes('.')) v = v.replace(/,(?=\d{3}(\D|,|$))/g, '').replace(/,(\d{1,2})$/, '.$1'); // 3000,00 or 3,000,00
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v) || /^\d+(\.\d+)?$/.test(v)) v = v.replace(/,/g, '');  // 3,000.00 or 3000.5
  else return NaN;
  const n = parseFloat(v) * mult;
  return Number.isFinite(n) ? Math.floor(n + 1e-9) : NaN;
}
// Live check under the amount box, so a slip like an extra zero is caught before signing.
function amountPreview() {
  const n = parseAmount($('pAmt').value), el = $('pAmtPreview');
  el.textContent = !$('pAmt').value.trim() ? '' : Number.isNaN(n) ? 'Please enter a number of dollars, for example 3000.' : n ? 'You are pledging ' + money(n) + (n >= LARGE ? ' (our fundraising team will confirm it with you personally, and it joins the public total once confirmed)' : '') : '';
  el.classList.toggle('over', Number.isNaN(n));
}
const STORY_MAX = 10000;
const PLEDGE_MAX = 10000000;
// Pledges of $25,000 or more are confirmed personally before they join the public total.
// Pledges under LARGE count toward the public total as soon as they're signed. Larger ones count only once an
// organizer has confirmed that exact amount with the donor (collection "confirmed"); the rules enforce the same.
const LARGE = 25000, counted = x => (+x || 0) < LARGE ? (+x || 0) : 0;
function storyCount() {
  const n = $('sBody').value.trim().length, c = $('sBodyCount');
  c.textContent = n > STORY_MAX * 0.8 ? `${n.toLocaleString()} of ${STORY_MAX.toLocaleString()} characters` + (n > STORY_MAX ? ', please shorten' : '') : '';
  c.classList.toggle('over', n > STORY_MAX);
}
$('sBody').addEventListener('input', storyCount);
$('pAmt').addEventListener('input', amountPreview);
// Adds "Read the full story" under any clamped text that is actually cut off.
function fitClamps(root) {
  root.querySelectorAll('p.clamp').forEach(p => {
    if (p.dataset.fit || !p.clientHeight) return; p.dataset.fit = '1';
    if (p.scrollHeight <= p.clientHeight + 4) return;
    p.classList.add('long');
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'morebtn', textContent: 'Read the full story' });
    b.setAttribute('aria-expanded', 'false');
    b.onclick = () => { const open = p.classList.toggle('open'); b.textContent = open ? 'Show less' : 'Read the full story'; b.setAttribute('aria-expanded', String(open)); };
    p.after(b);
  });
}
function renderStories() {
  $('car').innerHTML = stories.length ? stories.map(s => `<article class="slide${photoCount(s) ? '' : ' np'}">${photoCount(s) ? `<figure class="pics" data-photo="${esc(s.id)}"><div class="stage"><img alt="${esc(s.title || 'Photo from ' + s.name)}"></div></figure>` : ''}<div class="tx"><h3>${esc(s.title || 'A memory from the Hill')}</h3><div class="by">${esc(s.name)}${s.year ? ' · ' + esc(s.year) : ''}</div><p class="clamp">${esc(s.body)}</p>${albumLink(s)}${isAdmin ? `<div class="orgonly"><span>Organizer:</span><button type="button" class="del" data-del="${esc(s.id)}">Delete this story</button></div>` : ''}</div></article>`).join('') : '<div class="empty" style="flex:1">No stories yet. Yours could be the first.</div>';
  $('car').querySelectorAll('[data-photo]').forEach(i => io.observe(i));
  $('moreS').style.display = lastStory ? '' : 'none';
  $('prevS').style.display = $('nextS').style.display = stories.length > 1 ? '' : 'none';
  carPos(); fitClamps($('car'));
}
// "Story 2 of 5" under the slideshow, and Prev/Next greyed out at the ends.
function carPos() {
  const c = $('car'), n = stories.length;
  if (!n) { $('sCount').textContent = ''; return; }
  const w = (c.firstElementChild?.getBoundingClientRect().width || c.clientWidth) + 16, i = Math.min(n - 1, Math.round(c.scrollLeft / w));
  $('sCount').textContent = n === 1 ? '1 story' : `Story ${i + 1} of ${n}${lastStory ? '+' : ''}`;
  $('prevS').disabled = i === 0; $('nextS').disabled = i === n - 1;
}
const STORY_PAGE = 100, SHORT_NOTE = 200;
const isShortNote = s => !photoCount(s) && !s.album && (s.body || '').trim().length < SHORT_NOTE;
const byWeight = list => list.filter(s => !isShortNote(s)).concat(list.filter(isShortNote));
async function loadStories(more) {
  if (more && !lastStory) return;
  try {
    const q = more && lastStory ? query(collection(db, 'stories'), orderBy('at', 'desc'), startAfter(lastStory), limit(STORY_PAGE)) : query(collection(db, 'stories'), orderBy('at', 'desc'), limit(STORY_PAGE));
    const snap = await getDocs(q);
    const got = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    // Short notes with no photos ("Please save this school.") go after the full stories, so the
    // slideshow opens on stories with substance; newest first within each group.
    stories = more ? stories.concat(byWeight(got)) : byWeight(got);
    lastStory = snap.docs.length === STORY_PAGE ? snap.docs[snap.docs.length - 1] : null;
    renderStories();
  } catch (e) { console.warn(e); $('car').innerHTML = '<div class="empty" style="flex:1">Stories could not be loaded right now.</div>'; }
}
function renderLetter() {
  const t = (settings.letter || '').trim();
  if (t) $('letterBody').innerHTML = t.split(/\n\s*\n/).map(p => `<p>${esc(p.trim())}</p>`).join('');
}
const shareUrl = () => /^https:\/\//.test(settings.url || '') ? settings.url : location.origin + '/';
const mailText = () => `Subject: Kents Hill is closing. Help us save it.\n\nHi,\n\nYou may have heard that Kents Hill School plans to close on June 30, 2027, after more than 200 years. Many of us believe there may still be a way forward, and we want to help find it.\n\nA group of alumni, parents and students has written an open letter asking the Board of Trustees to work with us on that. We are gathering signatures, skills and pledges to show there is a real community ready to help.\n\nPlease take two minutes to sign the pledge, tell us how you can help, and share a memory:\n${shareUrl()}\n\nThen forward this to everyone you know from the Hill.\n\nThank you,`;
const postText = () => `Kents Hill School is set to close June 30, 2027. We’re organizing to save it. Sign the pledge, offer your skills and share your Kents Hill story: ${shareUrl()} #SaveKentsHill`;
function renderShare() {
  const u = shareUrl(), e = encodeURIComponent;
  const subj = 'Kents Hill is closing. Help us save it.', body = mailText().replace(/^Subject:.*\n\n/, '');
  $('mailText').textContent = mailText(); $('postText').textContent = postText();
  const social = [['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + e(u)], ['X / Twitter', 'https://twitter.com/intent/tweet?text=' + e(postText())], ['LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + e(u)]];
  // Email opens a menu: a plain mailto link does nothing for people who use webmail with no mail app set up.
  const mail = [['Gmail', 'https://mail.google.com/mail/?view=cm&fs=1&su=' + e(subj) + '&body=' + e(body)], ['Outlook', 'https://outlook.live.com/mail/0/deeplink/compose?subject=' + e(subj) + '&body=' + e(body)], ['Yahoo Mail', 'https://compose.mail.yahoo.com/?subject=' + e(subj) + '&body=' + e(body)], ['Mail app on this device', 'mailto:?subject=' + e(subj) + '&body=' + e(body)]];
  $('sbtns').innerHTML = social.map(([n, h]) => `<a class="btn${n === 'Facebook' ? '' : ' alt'}" href="${esc(h)}" target="_blank" rel="noopener">${n}</a>`).join('')
    + `<div class="emenu"><button type="button" class="btn alt" id="emailBtn" aria-haspopup="true" aria-expanded="false" aria-controls="emailMenu">Email ▾</button><div class="menu" id="emailMenu" hidden>${mail.map(([n, h]) => `<a href="${esc(h)}"${h.startsWith('mailto:') ? '' : ' target="_blank" rel="noopener"'}>${n}</a>`).join('')}<hr><button type="button" id="emailCopy">Copy the email text</button></div></div>`
    + '<button class="btn alt" id="copyLink">Copy link</button>';
  $('shareNote').textContent = 'Link: ' + u;
  $('copyLink').onclick = ev => copy(u, ev.currentTarget);
  const menu = $('emailMenu'), btn = $('emailBtn');
  const setOpen = open => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open) menu.querySelector('a').focus(); };
  btn.onclick = () => setOpen(menu.hidden);
  menu.addEventListener('click', ev => { if (ev.target.closest('a')) setOpen(false); });
  // A mailto link fails silently when no mail app is set up (common on Macs where Apple Mail has no account).
  // If the browser keeps focus for 2 seconds after the click, assume nothing opened and say what to do instead.
  const mailtoLink = menu.querySelector('a[href^="mailto:"]');
  mailtoLink.addEventListener('click', () => {
    const hint = $('mailHint'); hint.hidden = true;
    let left = false; const away = () => { left = true; };
    window.addEventListener('blur', away, { once: true }); document.addEventListener('visibilitychange', away, { once: true });
    setTimeout(() => {
      window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', away);
      if (left || !document.hasFocus()) return;
      hint.innerHTML = 'Nothing opened? This device may not have a mail app set up. Choose <b>Gmail</b>, <b>Outlook</b> or <b>Yahoo Mail</b> from the Email menu instead, or <button type="button" class="linkbtn" id="hintCopy">copy the email text</button> and paste it into any email.';
      hint.hidden = false;
      $('hintCopy').onclick = ev => copy(mailText(), ev.currentTarget);
    }, 2000);
  });
  $('emailCopy').onclick = ev => { copy(mailText(), ev.currentTarget); setTimeout(() => setOpen(false), 900); };
  const ce = settings.email && /^[^\s<>@]+@[^\s<>@]+$/.test(settings.email) ? settings.email : '';
  const to = ce || 'info@savekentshill.org';
  $('contact').href = 'mailto:' + to; $('contact').textContent = to;
}
// Public total = pledges under LARGE plus large pledges confirmed at their current amount. Recomputed by any
// organizer page once both lists have loaded, so it's never written from half the data.
// Organizer writes stamp countedV2 (the counting method above). The rules refuse writes that don't, so an
// organizer page left open from before this change can't put back a total counted the old way.
let amountsLoaded = false, confirmedLoaded = false;
const countsNow = a => { const v = +a.amount || 0; return v < LARGE || confirmed[a.id] === v; };
function syncTotal() {
  if (!amountsLoaded || !confirmedLoaded) return;
  const total = amounts.reduce((t, a) => t + (countsNow(a) ? +a.amount || 0 : 0), 0);
  if (total !== (+stats.pledgeTotal || 0)) setDoc(doc(db, 'site', 'stats'), { pledgeTotal: total, updatedAt: Date.now(), countedV2: Date.now() }, { merge: true }).catch(() => {});
}
function renderOrg() {
  const amt = new Map(amounts.map(a => [a.id, a.amount])), em = new Map(contacts.map(c => [c.id, c.email]));
  const editBtn = p => `<button type="button" class="linkbtn" data-edamt="${esc(p.id)}">Edit</button>`;
  const amtCell = p => { const v = amt.get(p.id); if (!v) return '— ' + editBtn(p); if (v < LARGE) return money(v) + ' ' + editBtn(p);
    return confirmed[p.id] === v ? money(v) + ' ' + editBtn(p) + '<br><span class="ok">✓ Confirmed</span>' : money(v) + ' ' + editBtn(p) + `<br><span class="warn">Awaiting confirmation · not in the total yet</span><br><button type="button" class="btn alt sm" data-cfm="${esc(p.id)}">Confirm</button>`; };
  const waitingList = allPledges.filter(p => (amt.get(p.id) || 0) >= LARGE && confirmed[p.id] !== amt.get(p.id)), waiting = waitingList.length;
  const waitingSum = waitingList.reduce((t, p) => t + (amt.get(p.id) || 0), 0);
  $('vCount').textContent = signups.length ? '(' + signups.length + ')' : '';
  $('vRows').innerHTML = signups.length ? [...signups].sort((a, b) => (b.at || 0) - (a.at || 0)).map(s => `<tr><td><b>${esc(s.name)}</b><br><span class="note">${esc(s.rel || '')}${s.year ? ' ’' + esc(String(s.year).slice(-2)) : ''}${s.job ? ' · ' + esc(s.job) : ''}</span></td><td>${esc(s.email)}${s.phone ? '<br>' + esc(s.phone) : ''}</td><td>${esc((s.areas || []).join(', '))}${s.note ? '<br><span class="note">' + esc(s.note) + '</span>' : ''}</td><td>${esc(s.gift || '—')}<br><span class="note">${esc(s.hours || '')}</span></td><td><button class="rm" data-rmv="${esc(s.id)}" aria-label="Remove ${esc(s.name)}’s sign-up" title="Remove">×</button></td></tr>`).join('') : '<tr><td colspan="5" class="note">No sign-ups yet.</td></tr>';
  $('plCount').textContent = allPledges.length ? '(' + allPledges.length + (waiting ? ' · ' + waiting + ' of ' + money(LARGE) + '+ awaiting confirmation (' + money(waitingSum) + ', not yet in the public total)' : '') + ')' : '';
  $('plRows').innerHTML = allPledges.length ? [...allPledges].sort((a, b) => (b.at || 0) - (a.at || 0)).map(p => `<tr><td><b>${esc(p.name)}</b>${p.id.startsWith('org_') ? '<br><span class="note">Added by organizer' + (notes[p.id]?.permission ? ': ' + esc(notes[p.id].permission) : '') + '</span>' : ''}</td><td><span class="note">${esc(p.rel || '')}${p.year ? ' ’' + esc(String(p.year).slice(-2)) : ''}${p.town ? ' · ' + esc(p.town) : ''}</span></td><td>${em.get(p.id) ? `<a href="mailto:${esc(em.get(p.id))}">${esc(em.get(p.id))}</a>` : '<span class="note">—</span>'}</td><td>${amtCell(p)}</td><td>${p.at ? esc(new Date(p.at).toLocaleDateString()) : ''}</td><td><button class="rm" data-rmp="${esc(p.id)}" aria-label="Remove ${esc(p.name)}’s pledge" title="Remove">×</button></td></tr>`).join('') : '<tr><td colspan="6" class="note">No pledges yet.</td></tr>';
}
// Organizer deletes, each confirmed first. Removing a pledge also removes its private amount;
// the public total then recalculates from the remaining amounts (organizer view does this).
$('vRows').addEventListener('click', async e => {
  const b = e.target.closest('[data-rmv]'); if (!b || !isAdmin) return; const s = signups.find(x => x.id === b.dataset.rmv); if (!s) return;
  if (!confirm('Delete ' + (s.name || 'this person') + '’s volunteer sign-up?\n\nThis can’t be undone.')) return;
  b.disabled = true; try { await deleteDoc(doc(db, 'signups', s.id)); } catch (err) { console.warn(err); b.disabled = false; alert('Could not delete. Please try again.'); }
});
// Organizers add a pledge for someone who gave permission (e.g. by replying yes to our email).
// The public entry looks like any other signature; who added it and how permission was given stay
// private in pledgeNotes. Totals and the signature count update through the organizer listeners.
const normName = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
$('addPToggle').onclick = () => { const open = $('addPPanel').hidden; $('addPPanel').hidden = !open; $('addPToggle').setAttribute('aria-expanded', String(open)); if (open) $('aName').focus(); };
$('addPForm').onsubmit = async e => {
  e.preventDefault(); if (!isAdmin) return; say($('aMsg'), '');
  const name = $('aName').value.trim().replace(/\s+/g, ' '), email = $('aEmail').value.trim().toLowerCase(), perm = $('aPerm').value.trim();
  const year = $('aYear').value.trim(), town = $('aTown').value.trim(), raw = $('aAmt').value.trim();
  const amt = raw ? parseAmount(raw) : 0;
  if (!name) return say($('aMsg'), 'Please enter their name.', true);
  if (email && !/^[^ @<>]+@[^ @<>]+[.][^ @<>]+$/.test(email)) return say($('aMsg'), 'That email doesn’t look right.', true);
  if (year && !/^\d{2,4}$/.test(year)) return say($('aMsg'), 'Class year should be a number, like 1998.', true);
  if (Number.isNaN(amt) || amt > PLEDGE_MAX) return say($('aMsg'), `Please enter an amount in dollars up to ${money(PLEDGE_MAX)}.`, true);
  if (!perm) return say($('aMsg'), 'Please note how they gave permission.', true);
  if (!$('aOk').checked) return say($('aMsg'), 'Please tick the box to confirm they gave permission.', true);
  const em = new Map(contacts.map(c => [c.id, (c.email || '').toLowerCase()]));
  const dup = allPledges.find(p => normName(p.name) === normName(name) || (email && em.get(p.id) === email));
  if (dup && !confirm(`${dup.name} has already signed the website${em.get(dup.id) ? ' (' + em.get(dup.id) + ')' : ''}.\n\nTo change their amount, use Edit on their existing entry instead. Add a separate pledge anyway?`)) return;
  if (!confirm(`Add ${name}${amt ? ' with a pledge of ' + money(amt) : ''} to the pledge list?`)) return;
  const id = 'org_' + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => (b % 36).toString(36)).join('');
  const now = Date.now(), by = (user?.email || '').toLowerCase();
  const ok = await save($('aSave'), $('aMsg'), async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'pledges', id), { name: name.slice(0, 100), rel: $('aRel').value, year: year.slice(0, 4), town: town.slice(0, 80), at: now,
      esig: { signature: name.slice(0, 100), consent: true, consentText: ORG_CONSENT, pledgeText: $('pledgeText').textContent.trim().slice(0, 2000), signedAt: new Date(now).toISOString() } });
    batch.set(doc(db, 'pledgeAmounts', id), { amount: amt, at: now, editedAt: now });
    if (amt >= LARGE) batch.set(doc(db, 'confirmed', id), { amount: amt, at: now });
    if (email) batch.set(doc(db, 'pledgeContacts', id), { email, at: now });
    batch.set(doc(db, 'pledgeNotes', id), { by, permission: perm.slice(0, 300), at: now });
    await batch.commit();
  }, `${name} added. They now appear on the pledge list${amt ? ', and the total includes their ' + money(amt) : ''}.`);
  if (ok) { $('addPForm').reset(); refreshCount(); }
};
$('plRows').addEventListener('click', async e => {
  // Organizers can correct an amount (a typo, or the figure agreed with the donor). An amount set by an
  // organizer counts as confirmed, so large ones join the public total straight away.
  const ed = e.target.closest('[data-edamt]');
  if (ed && isAdmin) {
    const p = allPledges.find(x => x.id === ed.dataset.edamt), cur = amounts.find(x => x.id === ed.dataset.edamt); if (!p) return;
    const raw = prompt(`New pledge amount for ${p.name}, in whole dollars (0 for none):`, cur?.amount ? String(cur.amount) : ''); if (raw === null) return;
    const v = parseAmount(raw);
    if (Number.isNaN(v) || v > PLEDGE_MAX) { alert(`Please enter a number of dollars up to ${money(PLEDGE_MAX)}.`); return; }
    if (v >= LARGE && !confirm(`Set ${p.name}’s pledge to ${money(v)} and mark it confirmed?`)) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'pledgeAmounts', p.id), { amount: v, at: cur?.at || Date.now(), editedAt: Date.now() });
      if (v >= LARGE) batch.set(doc(db, 'confirmed', p.id), { amount: v, at: Date.now() }); else batch.delete(doc(db, 'confirmed', p.id));
      await batch.commit();
    } catch (err) { console.warn(err); alert('Could not save the new amount. Please try again.'); }
    return;
  }
  const c = e.target.closest('[data-cfm]');
  if (c && isAdmin) {
    const p = allPledges.find(x => x.id === c.dataset.cfm), v = amounts.find(x => x.id === c.dataset.cfm)?.amount; if (!p || !v) return;
    if (!confirm(`Confirm ${p.name}’s pledge of ${money(v)}?\n\nOnly do this after someone on the committee has spoken with them.`)) return;
    c.disabled = true; try { await setDoc(doc(db, 'confirmed', p.id), { amount: v, at: Date.now() }); } catch (err) { console.warn(err); c.disabled = false; alert('Could not confirm. Please try again.'); }
    return;
  }
  const b = e.target.closest('[data-rmp]'); if (!b || !isAdmin) return; const p = allPledges.find(x => x.id === b.dataset.rmp); if (!p) return;
  if (!confirm('Delete ' + (p.name || 'this person') + '’s pledge and signature?\n\nThis removes them from the public signer list and the total. It can’t be undone.')) return;
  b.disabled = true;
  try { const batch = writeBatch(db); batch.delete(doc(db, 'pledges', p.id)); batch.delete(doc(db, 'pledgeAmounts', p.id)); batch.delete(doc(db, 'pledgeContacts', p.id)); batch.delete(doc(db, 'confirmed', p.id)); if (p.id.startsWith('org_')) batch.delete(doc(db, 'pledgeNotes', p.id)); await batch.commit(); refreshCount(); }
  catch (err) { console.warn(err); b.disabled = false; alert('Could not delete. Please try again.'); }
});
// Full-size photo viewer for the review queue and the slideshow.
function zoom(src) { if (!src) return; const lb = $('lb'); lb.querySelector('img').src = src; if (lb.showModal) lb.showModal(); else lb.setAttribute('open', ''); }
$('lb').addEventListener('click', e => { if (e.target.closest('.x') || e.target === $('lb')) $('lb').close(); });
$('queue').addEventListener('click', e => { const z = e.target.closest('[data-zoom]'); if (z) zoom(z.querySelector('img').src); });
$('car').addEventListener('click', e => { if (e.target.matches('.stage>img')) zoom(e.target.src); });
const subPhotos = s => (Array.isArray(s.photos) ? s.photos : s.photo ? [s.photo] : []).filter(okImg);
const edits = {};
function renderQueue() {
  const list = [...queue].sort((a, b) => (a.at || 0) - (b.at || 0));
  $('qCount').textContent = list.length ? '(' + list.length + ')' : ''; $('navQ').textContent = list.length ? ' (' + list.length + ' to review)' : '';
  $('queue').innerHTML = list.length ? list.map(s => { const ph = subPhotos(s); return `<div class="qi"><h3>${s.title ? esc(s.title) : '<span class="meta">No title</span>'}</h3><div class="meta">From ${esc(s.name)}${s.year ? ' · ' + esc(s.year) : ''} · submitted ${s.at ? esc(new Date(s.at).toLocaleString()) : ''}</div>${s.id in edits ? `<label class="meta" for="ed-${esc(s.id)}">Edited text (only the published copy changes; Approve publishes this version)</label><textarea class="qedit" id="ed-${esc(s.id)}" data-ed="${esc(s.id)}" rows="12">${esc(edits[s.id])}</textarea>` : `<p class="clamp">${esc(s.body)}</p>`}${s.album ? `<div class="qalbum">Album link: ${albumLink(s) ? `<a href="${esc(s.album)}" target="_blank" rel="noopener nofollow ugc">${esc(s.album)} ↗</a> <span class="meta">(check it before approving)</span>` : esc(s.album) + ' <span class="meta">(not a valid link, so it won’t be shown)</span>'}</div>` : ''}${ph.length ? `<div class="qpics">${ph.map((src, i) => `<button type="button" data-zoom aria-label="Enlarge photo ${i + 1} of ${ph.length}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>` : ''}<div class="acts"><button class="btn" data-ok="${esc(s.id)}">Approve</button><button class="btn alt" data-no="${esc(s.id)}">Reject</button><button class="btn alt" data-edit="${esc(s.id)}"${s.id in edits ? ' hidden' : ''}>Edit text before approving</button></div></div>`; }).join('') : '<div class="empty">No stories waiting for review.</div>';
  requestAnimationFrame(() => fitClamps($('queue')));
}

/* ---------- static buttons ---------- */
// Visitors type these values, so a cell starting with = + - @ is prefixed with ' to stop a spreadsheet running it as a formula.
const csv = (rows, cols) => [cols.join(',')].concat(rows.map(r => cols.map(c => { let v = r[c]; if (Array.isArray(v)) v = v.join('; '); if (c === 'at' && v) v = new Date(v).toLocaleString(); v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','))).join('\n');
$('csvV').onclick = e => copy(csv(signups, ['name', 'email', 'phone', 'rel', 'year', 'job', 'areas', 'gift', 'hours', 'note', 'at']), e.currentTarget);
$('csvP').onclick = async e => {
  const btn = e.currentTarget; btn.textContent = 'Preparing…';
  try {
    const all = (await getDocs(collection(db, 'pledges'))).docs.map(d => ({ id: d.id, ...d.data() }));
    const amt = new Map(amounts.map(a => [a.id, a.amount])), em = new Map(contacts.map(c => [c.id, c.email]));
    btn.textContent = 'Copy as CSV';
    copy(csv(all.map(p => ({ ...p, email: em.get(p.id) || '', amount: amt.get(p.id) || 0, status: (amt.get(p.id) || 0) < LARGE ? '' : confirmed[p.id] === amt.get(p.id) ? 'confirmed' : 'awaiting confirmation', signature: p.esig?.signature || '', consent: p.esig?.consent ? 'yes' : '', signedAt: p.esig?.signedAt || '' })), ['name', 'rel', 'year', 'town', 'email', 'amount', 'status', 'signature', 'consent', 'signedAt']), btn);
  } catch { btn.textContent = 'Could not load pledges'; setTimeout(() => btn.textContent = 'Copy as CSV', 2500); }
};
$('copyMail').onclick = e => copy(mailText(), e.currentTarget);
document.addEventListener('click', e => { const m = $('emailMenu'); if (m && !m.hidden && !e.target.closest('.emenu')) { m.hidden = true; $('emailBtn').setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { const m = $('emailMenu'); if (e.key === 'Escape' && m && !m.hidden) { m.hidden = true; $('emailBtn').setAttribute('aria-expanded', 'false'); $('emailBtn').focus(); } });
$('copyPost').onclick = e => copy(postText(), e.currentTarget);
// Clean plain text for pasting into an email or document: date, title, paragraphs with a blank line
// between them, and the requests numbered (innerText would drop the numbers).
const letterPlain = () => [...$('letterBody').children].map(el => {
  if (el.matches('.draftnote')) return el.textContent.replace(/^Dated\s+/, '');
  if (el.matches('ol')) return [...el.children].map((li, i) => `${i + 1}. ${li.textContent.replace(/\s+/g, ' ').trim()}`).join('\n\n');
  return el.innerText.replace(/[ \t]+\n/g, '\n').trim();
}).filter(Boolean).join('\n\n');
$('copyLetter').onclick = e => copy(settings.letter || letterPlain(), e.currentTarget);
const step = d => { const c = $('car'), w = c.firstElementChild?.getBoundingClientRect().width || c.clientWidth; c.scrollBy({ left: d * (w + 16), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); };
$('car').addEventListener('scroll', () => requestAnimationFrame(carPos), { passive: true }); addEventListener('resize', carPos);
$('prevS').onclick = () => step(-1); $('nextS').onclick = () => step(1); $('moreS').onclick = () => loadStories(true);
$('car').addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); });

/* ---------- typed e-signature ---------- */
const norm = s => s.trim().replace(/\s+/g, ' ').toLowerCase();
const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
$('pSig').addEventListener('input', () => { const v = $('pSig').value.trim(); $('sigLine').textContent = v; $('sigDate').textContent = v ? 'Signed electronically · ' + today() : ''; });

/* ---------- word filter (first line of defence; organizer review is the real gate) ---------- */
// STEMS are caught anywhere inside a word. WEAK roots also appear inside real surnames
// (Matsushita, Slutsky, Wankel, Dikshit), so they only count as a whole word or with an English ending.
const STEMS = ['fuck', 'bitch', 'whore', 'pussy', 'blowjob', 'handjob', 'dildo', 'cumshot', 'jizz', 'motherf', 'asshole', 'tranny', 'xxx', 'onlyfans', 'viagra', 'pornhub', 'pornstar', 'bullshit', 'horseshit', 'dipshit', 'chickenshit', 'shitshow', 'nigg'];
// Real names that contain a stem above (Nigg, Niggemann, Niggli, Niggl) are let through.
const ALLOW_RE = /^nigg(s|e|el|l|li|emann?)?$/;
const WEAK = ['shit', 'cunt', 'slut', 'wank', 'twat', 'porn'];
const WEAK_RE = new RegExp('^(' + WEAK.join('|') + ')(s|es|y|ty|ed|ted|er|ers|ter|ters|ing|ings|ting|o|os|ography|ographic|head|heads|hole|holes|face|bag|bags)?$');
const EXACT = ['ass', 'arse', 'cock', 'tits', 'tit', 'piss', 'fag', 'faggot', 'nigger', 'nigga', 'niggaz', 'nude', 'nudes', 'boobs', 'kkk', 'retard', 'retarded', 'kike', 'spic', 'chink', 'penis', 'vagina'];
const LEET = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '+': 't' };
// Returns the word (or short phrase) that was caught, so the visitor can see what to change, or '' if the text is fine.
function blocked(text) {
  const raw = String(text);
  for (const orig of raw.split(/\s+/)) {
    // Digits are read as letters only inside words ("a55"), never in plain numbers ("Room 455", "1955").
    const lw = orig.toLowerCase(), w = (/[a-z]/.test(lw) ? lw.replace(/[01!|3458@$7+]/g, c => LEET[c]) : lw).replace(/[^a-z]/g, '');
    if (!w) continue;
    if (EXACT.includes(w) || EXACT.includes(w.replace(/s$/, '')) || WEAK_RE.test(w) || (!ALLOW_RE.test(w) && STEMS.some(s => w.includes(s)))) return orig.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || orig;
  }
  const t = raw.toLowerCase().split(/\s+/).map(w => /[a-z]/.test(w) ? w.replace(/[01!|3458@$7+]/g, c => LEET[c]) : w).join(' ');
  // Letters spaced out to dodge the filter ("f u c k").
  const spacedHit = (t.match(/(\b[a-z]\b[\s.\-_*]*){3,}/g) || []).find(m => STEMS.concat(EXACT, WEAK).includes(m.replace(/[^a-z]/g, '')));
  if (spacedHit) return spacedHit.trim();
  if (/https?:\/\/|www\./.test(t) && /\b(click|free|win|buy|deal|promo|bonus)\b/.test(t)) return 'an advertising link';
  return '';
}
// The visitor-facing message: names the field and the word, and offers a way out if it's a real name flagged by mistake.
function blockedMsg(fields) {
  for (const [label, value] of fields) {
    const hit = blocked(value);
    if (!hit) continue;
    const what = hit === 'an advertising link' ? 'what looks like an advertising link' : '“' + hit + '”';
    const ce = settings.email && /^[^\s<>@]+@[^\s<>@]+$/.test(settings.email) ? settings.email : '';
    return `${label} contains ${what}, which isn’t allowed on this site. Please change it and try again.` + (ce ? ` If it’s a real name or word that was flagged by mistake, email ${ce} and we’ll fix it.` : '');
  }
  return '';
}

/* ---------- photo downscale (kept small: photos live in the free database) ---------- */
// 5 photos × at most 160,000 characters each stays well inside Firestore's 1 MB per-document limit.
const MAX_PHOTOS = 5, MAX_WAITING = 5;
// Accepts "photos.app.goo.gl/abc", "www…" or "http(s)://…"; returns an https link, '' for blank, or null if it isn't a web address.
function fixLink(v) {
  v = v.trim(); if (!v) return '';
  v = v.replace(/^http:\/\//i, 'https://'); if (!/^https:\/\//i.test(v)) v = 'https://' + v;
  return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s<>"']*)?$/i.test(v) && v.length <= 300 ? v : null;
}
let photoData = [];
async function shrink(f) {
  const img = await createImageBitmap(f); let max = 1000, q = .74, out = '';
  for (let i = 0; i < 8; i++) { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); out = c.toDataURL('image/jpeg', q); if (out.length < 160000) break; max *= .85; q = Math.max(.5, q - .05); }
  return out;
}
// Photos are added to the ones already chosen (never replaced); each preview has an ✕ to remove it.
function showPreviews() {
  $('sPrev').innerHTML = photoData.map((src, i) => `<div class="tile"><img src="${src}" alt="Photo ${i + 1} of ${photoData.length}"><button type="button" class="x" data-rm="${i}" aria-label="Remove photo ${i + 1}">×</button></div>`).join('');
  const left = MAX_PHOTOS - photoData.length;
  $('sAdd').style.display = left <= 0 ? 'none' : '';
  $('sAdd').textContent = photoData.length ? '+ Add another photo' : '+ Add photos';
  $('sPhNote').textContent = left <= 0 ? 'That’s the maximum of ' + MAX_PHOTOS + ' photos. Remove one to add a different photo, or add an album link below.' : 'JPEG or PNG. Photos are resized for the web.';
}
$('sAdd').onclick = () => $('sPhoto').click();
$('sPrev').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (!b) return; photoData.splice(+b.dataset.rm, 1); showPreviews(); $('sAdd').focus(); });
$('sPhoto').onchange = async () => {
  const files = [...$('sPhoto').files]; $('sPhoto').value = ''; if (!files.length) return;
  const room = MAX_PHOTOS - photoData.length, use = files.slice(0, Math.max(0, room));
  $('sAdd').disabled = true;
  try { for (const f of use) photoData.push(await shrink(f)); say($('sMsg'), files.length > room ? 'Only ' + MAX_PHOTOS + ' photos fit in one story, so ' + (files.length - room) + (files.length - room === 1 ? ' wasn’t' : ' weren’t') + ' added. You can add the rest as another story or in an album link.' : ''); }
  catch { say($('sMsg'), 'One of those images could not be read. Try JPEG or PNG files.', true); }
  finally { $('sAdd').disabled = false; showPreviews(); }
};
// Each person can have up to MAX_WAITING stories in the review queue: submissions/<uid>_1 … <uid>_5.
async function myWaiting() { return (await getDocs(query(collection(db, 'submissions'), where('by', '==', user.uid)))).docs.map(d => d.id); }

/* ---------- saving ---------- */
async function save(btn, msgEl, fn, ok) {
  if (!user) { say(msgEl, 'Still connecting. Please try again in a moment.', true); return false; }
  btn.disabled = true;
  try { await fn(); say(msgEl, ok); return true; }
  catch (e) { console.warn(e); say(msgEl, e?.code === 'permission-denied' ? 'That entry was refused. Please check every field and try again.' : 'Something went wrong. Please check your connection and try again.', true); return false; }
  finally { btn.disabled = false; }
}
const PLEDGE_CONSENT = 'I agree that typing my name above is my electronic signature on this pledge.';
const ORG_CONSENT = 'Added by the organizing committee with this person’s permission.';
$('pledgeForm').onsubmit = async e => {
  e.preventDefault(); const m = $('pMsg'), name = $('pName').value.trim().replace(/\s+/g, ' ');
  const sig = $('pSig').value.trim().replace(/\s+/g, ' ');
  if (!name) return say(m, 'Please enter your name.', true);
  if (!sig) return say(m, 'Please type your full name as your signature.', true);
  if (norm(sig) !== norm(name)) return say(m, 'Your signature should match the full name you entered above.', true);
  if (!$('pConsent').checked) return say(m, 'Please tick the box to confirm your electronic signature.', true);
  { const bm = blockedMsg([['Your name', name], ['Town and state', $('pTown').value]]); if (bm) return say(m, bm, true); }
  if (!user) return say(m, 'Still connecting. Please try again in a moment.', true);
  // Pledges are capped at $10 million (anything larger goes to the fundraising team personally), and large
  // amounts get a confirmation so an extra zero or a joke doesn't distort the public total.
  const email = $('pEmail').value.trim();
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return say(m, 'Please check your email address, or leave it blank.', true);
  const amt = parseAmount($('pAmt').value);
  if (Number.isNaN(amt)) return say(m, 'Please enter the pledge amount as a number of dollars, for example 3000, or leave it blank.', true);
  if (amt > PLEDGE_MAX) return say(m, `Thank you! For pledges over ${money(PLEDGE_MAX)}, please email fundraising@savekentshill.org so a member of the committee can speak with you personally. You can still sign with a smaller amount, or leave the amount blank.`, true);
  if (amt >= LARGE && !email) return say(m, `For pledges of ${money(LARGE)} or more, please add your email so a member of our fundraising team can confirm it with you personally.`, true);
  if (amt >= LARGE && !confirm(`Please confirm your pledge amount: ${money(amt)}.\n\nThis is a statement of intent, not a charge. Pledges of ${money(LARGE)} or more are confirmed personally by our fundraising team and added to the public total once confirmed.\n\nClick Cancel to change it.`)) return;
  const now = Date.now();
  const pledge = { name: name.slice(0, 100), rel: $('pRel').value, year: $('pYear').value.replace(/\D/g, '').slice(0, 4), town: $('pTown').value.trim().slice(0, 80), at: now,
    esig: { signature: sig.slice(0, 100), consent: true, consentText: PLEDGE_CONSENT, pledgeText: $('pledgeText').textContent.trim().slice(0, 2000), signedAt: new Date(now).toISOString() } };
  const wasNew = !(await getDoc(doc(db, 'pledges', user.uid)).catch(() => null))?.exists();
  // One transaction saves the signature, the private amount and the public running total together.
  // The database rules only accept a total that changes by exactly this person's own change in amount.
  const ok = await save($('pSubmit'), m, () => runTransaction(db, async tx => {
    const amtRef = doc(db, 'pledgeAmounts', user.uid), statsRef = doc(db, 'site', 'stats');
    const pRef = doc(db, 'pledges', user.uid);
    const [a, st, pd] = [await tx.get(amtRef), await tx.get(statsRef), await tx.get(pRef)];
    const old = a.exists() ? (a.data().amount || 0) : 0;
    const base = st.exists() ? (st.data().pledgeTotal || 0) : 0;
    const signers = (st.exists() ? (st.data().signers || 0) : 0) + (pd.exists() ? 0 : 1);
    tx.set(pRef, pledge);
    tx.set(amtRef, { amount: amt, at: now });
    tx.set(statsRef, { pledgeTotal: base + counted(amt) - counted(old), signers, updatedAt: now });
  }), 'Thank you, ' + name + '. Your signature is on the pledge' + (amt ? ' with a pledge of ' + money(amt) : '') + '.' + (amt >= LARGE ? ' A member of our fundraising team will email you to confirm it personally; it joins the public total once confirmed.' : '') + ' Signing again from this device updates your entry.');
  // The email is kept apart from the public signature, readable only by the signer and organizers.
  if (ok && email) setDoc(doc(db, 'pledgeContacts', user.uid), { email: email.slice(0, 200), at: Date.now() }).catch(err => console.warn(err));
  if (ok && wasNew) refreshCount();
};
$('helpForm').onsubmit = async e => {
  e.preventDefault(); const m = $('hMsg'), name = $('hName').value.trim(), email = $('hEmail').value.trim();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say(m, 'Please enter your name and a valid email.', true);
  const d = { name: name.slice(0, 100), email: email.slice(0, 200), phone: $('hPhone').value.trim().slice(0, 40), rel: $('hRel').value, year: $('hYear').value.replace(/\D/g, '').slice(0, 4), job: $('hJob').value.trim().slice(0, 150), areas: [...document.querySelectorAll('#areas input:checked')].map(i => i.value === 'Other' && $('hOther').value.trim() ? 'Other: ' + $('hOther').value.trim().slice(0, 100) : i.value), gift: $('hGift').value, hours: $('hHours').value, note: $('hNote').value.trim().slice(0, 3000), at: Date.now() };
  await save($('hSubmit'), m, () => setDoc(doc(db, 'signups', user.uid), d), 'Thank you, ' + name + '. The committee will be in touch. Sending again from this device updates your details.');
};
$('storyForm').onsubmit = async e => {
  e.preventDefault(); const m = $('sMsg'), name = $('sName').value.trim(), body = $('sBody').value.trim();
  if (!name || !body) return say(m, 'Please add your name and your story.', true);
  if (body.length > STORY_MAX) return say(m, `Your story is ${(body.length - STORY_MAX).toLocaleString()} characters over the ${STORY_MAX.toLocaleString()}-character limit. Please shorten it a little and try again.`, true);
  if (!user) return say(m, 'Still connecting. Please try again in a moment.', true);
  const d = { name: name.slice(0, 100), year: $('sYear').value.trim().slice(0, 80), title: $('sTitle').value.trim().slice(0, 120), body: body, photos: photoData.slice(0, MAX_PHOTOS), album: fixLink($('sAlbum').value), by: user.uid, at: Date.now() };
  if (d.album === null) return say(m, 'That album link doesn’t look like a web address. Copy the share link from your photo app, or leave it blank.', true);
  { const bm = blockedMsg([['Your name', d.name], ['Class year or role', d.year], ['The title', d.title], ['Your story', d.body]]); if (bm) return say(m, bm, true); }
  let slot = 0;
  try { const used = await myWaiting(); for (let i = 1; i <= MAX_WAITING; i++) if (!used.includes(user.uid + '_' + i)) { slot = i; break; } } catch (err) { console.warn(err); }
  if (!slot) return say(m, 'You already have ' + MAX_WAITING + ' stories waiting for review. Please submit more once an organizer has reviewed them.', true);
  if (await save($('sSubmit'), m, () => setDoc(doc(db, 'submissions', user.uid + '_' + slot), d), 'Thank you! Your story has been sent to the organizers and will appear in the slideshow once it’s approved. You can submit another.')) { $('storyForm').reset(); photoData = []; showPreviews(); }
};
$('setForm').onsubmit = async e => {
  e.preventDefault();
  const d = { email: $('cEmail').value.trim().slice(0, 200), url: $('cUrl').value.trim().slice(0, 300), goal: Math.max(0, parseFloat($('cGoal').value.replace(/[^0-9.]/g, '')) || 0), letter: $('cLetter').value.slice(0, 20000), facebook: $('cFacebook').value.trim().replace(/^(?!https?:\/\/)(?=\S)/, 'https://').slice(0, 300), committee: $('cCommittee').value.slice(0, 4000) };
  await save($('cSave'), $('cMsg'), () => setDoc(doc(db, 'site', 'settings'), d), 'Settings saved.');
};

/* ---------- full backup (free plan has no automatic backups) ---------- */
// Everything an organizer can read, as one JSON file. Keep it somewhere private: it holds contact details.
const BACKUP_KEY = 'skh-last-backup';
function backupNote() {
  let last = null; try { last = localStorage.getItem(BACKUP_KEY); } catch {}
  const days = last ? Math.floor((Date.now() - +last) / 864e5) : null;
  $('backupNote').textContent = last ? `Last backup from this browser: ${new Date(+last).toLocaleDateString()}${days >= 7 ? ', over a week ago. Please download a new one.' : '.'}` : 'No backup downloaded from this browser yet. The free database plan has no automatic backups, so download one each week and keep it somewhere private.';
}
$('backupBtn').onclick = async e => {
  const btn = e.currentTarget, label = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    const out = { exportedAt: new Date().toISOString(), site: 'savekentshill.org' };
    for (const c of ['pledges', 'pledgeAmounts', 'pledgeContacts', 'pledgeNotes', 'confirmed', 'signups', 'submissions', 'stories', 'photos', 'news', 'newsHidden', 'site'])
      out[c] = Object.fromEntries((await getDocs(collection(db, c))).docs.map(d => [d.id, d.data()]));
    const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `save-kents-hill-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    try { localStorage.setItem(BACKUP_KEY, String(Date.now())); } catch {}
    backupNote(); btn.textContent = 'Downloaded';
  } catch (err) { console.warn(err); btn.textContent = 'Backup failed. Try again'; }
  setTimeout(() => { btn.textContent = label; btn.disabled = false; }, 2500);
};

/* ---------- organizer actions ---------- */
// Organizers can trim or tidy a story's text before approving (for example a story cut off mid-sentence).
// The visitor's submission is not changed; only the published copy uses the edited text.
$('queue').addEventListener('input', e => { const t = e.target.closest('textarea[data-ed]'); if (t) edits[t.dataset.ed] = t.value; });
$('queue').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !isAdmin) return;
  if (b.dataset.edit) { const s = queue.find(q => q.id === b.dataset.edit); if (s) { edits[s.id] = s.body; renderQueue(); $('ed-' + s.id)?.focus(); } return; } const id = b.dataset.ok || b.dataset.no; const s = queue.find(q => q.id === id); if (!s) return;
  if (b.dataset.no && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to delete'; return; }
  b.disabled = true;
  try {
    const batch = writeBatch(db);
    if (b.dataset.ok) {
      const ref = doc(collection(db, 'stories')), ph = subPhotos(s);
      const body = id in edits ? edits[id].trim() : s.body;
      if (!body || body.length > 10000) { b.disabled = false; b.textContent = body ? 'Text is over 10,000 characters' : 'Text can’t be empty'; setTimeout(() => b.textContent = 'Approve', 2500); return; }
      batch.set(ref, { name: s.name, year: s.year || '', title: s.title || '', body, at: s.at || Date.now(), approvedAt: Date.now(), hasPhoto: ph.length > 0, photoCount: ph.length, album: /^https:\/\/[^\s<>"']+$/.test(s.album || '') ? s.album : '' });
      if (ph.length) batch.set(doc(db, 'photos', ref.id), { list: ph });
    }
    batch.delete(doc(db, 'submissions', id));
    await batch.commit(); delete edits[id];
    if (b.dataset.ok) loadStories(false);
  } catch (err) { console.warn(err); b.disabled = false; b.textContent = 'Failed, try again'; }
});
$('car').addEventListener('click', async e => {
  const b = e.target.closest('[data-del]'); if (!b || !isAdmin) return; const s = stories.find(x => x.id === b.dataset.del); if (!s) return;
  if (!confirm('Delete the story “' + (s.title || 'Untitled') + '” from ' + (s.name || 'this person') + '?\n\nIt will be removed from the slideshow with its photos. This can’t be undone.')) return;
  b.disabled = true;
  try { const batch = writeBatch(db); batch.delete(doc(db, 'stories', s.id)); batch.delete(doc(db, 'photos', s.id)); await batch.commit(); stories = stories.filter(x => x.id !== s.id); renderStories(); }
  catch (err) { console.warn(err); b.disabled = false; alert('Could not delete. Please try again.'); }
});
$('orgBtn').onclick = async () => {
  if (!auth || (user && !user.isAnonymous)) return;
  try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { $('orgMsg').textContent = e?.code === 'auth/popup-blocked' ? 'Allow pop-ups for this site, then try again.' : e?.code === 'auth/unauthorized-domain' ? 'Add this domain under Firebase Authentication → Settings → Authorized domains.' : ''; }
};
$('signOut').onclick = () => signOut(auth);
$('nKind').innerHTML = NEWS_KINDS.map(k => `<option>${esc(k)}</option>`).join('');
function newsForm(p) {
  newsEditing = p ? p.id : null;
  $('nDate').value = p ? p.date : isoToday(); $('nKind').value = p ? p.kind : 'Update'; $('nTitle').value = p ? p.title : ''; $('nBody').value = p ? p.body : '';
  $('newsFormH').textContent = p ? 'Edit post' : 'Post to News & updates'; $('nSave').textContent = p ? 'Save changes' : 'Publish'; $('nCancel').hidden = !p;
}
$('newsToggle').onclick = () => { const open = $('newsPanel').hidden; $('newsPanel').hidden = !open; $('newsToggle').setAttribute('aria-expanded', String(open)); if (open) { if (!newsEditing && !$('nTitle').value) newsForm(null); $('nTitle').focus(); } };
$('nCancel').onclick = () => { newsForm(null); say($('nMsg'), ''); };
$('newsForm').onsubmit = async e => {
  e.preventDefault(); if (!isAdmin) return;
  const date = $('nDate').value, title = $('nTitle').value.trim(), body = $('nBody').value.replace(/\s+$/, '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title || !body.trim()) return say($('nMsg'), 'Please fill in the date, title and text.', true);
  const old = newsEditing && news.find(p => p.id === newsEditing);
  let id = newsEditing;
  if (!id) { const base = slugify(date, title) || date; id = base; for (let i = 2; news.some(p => p.id === id) || STATIC_NEWS.some(p => p.id === id); i++) id = base + '-' + i; }
  const d = { date, kind: $('nKind').value, title: title.slice(0, 200), body: body.slice(0, 50000), at: old?.at || Date.now() };
  if (old) d.editedAt = Date.now();
  if (await save($('nSave'), $('nMsg'), () => setDoc(doc(db, 'news', id), d), old ? 'Changes saved. They are live now.' : 'Published. It is live on the News & updates page now.')) newsForm(null);
};
$('newsRows').addEventListener('click', async e => {
  const ed = e.target.closest('[data-nedit]'), del = e.target.closest('[data-ndel]'), hide = e.target.closest('[data-nhide]'), show = e.target.closest('[data-nshow]');
  if (!isAdmin) return;
  if (ed) { const p = news.find(x => x.id === ed.dataset.nedit); if (p) openNewsEdit(p); }
  if (hide || show) {
    const b = hide || show, id = b.dataset.nhide || b.dataset.nshow, p = STATIC_NEWS.concat(news).find(x => x.id === id); if (!p) return;
    if (hide && !confirm(`Hide “${p.title}”?\n\nIt disappears from the News & updates page and the homepage for visitors. Organizers still see it, and you can unhide it at any time.`)) return;
    b.disabled = true; try { await setNewsHidden(id, !!hide); } catch (err) { console.warn(err); b.disabled = false; alert('Could not save. Please try again.'); }
  }
  if (del) {
    const p = news.find(x => x.id === del.dataset.ndel); if (!p || !confirm(`Delete “${p.title}” permanently?\n\nTo take it down but keep a copy, click Cancel and use Hide instead.`)) return;
    del.disabled = true; try { await deleteDoc(doc(db, 'news', p.id)); if (hiddenNews[p.id]) await deleteDoc(doc(db, 'newsHidden', p.id)).catch(() => {}); if (newsEditing === p.id) newsForm(null); } catch (err) { console.warn(err); del.disabled = false; alert('Could not delete. Please try again.'); }
  }
});
$('setToggle').onclick = () => { const open = $('setPanel').hidden; $('setPanel').hidden = !open; $('setToggle').setAttribute('aria-expanded', String(open)); $('setToggle').textContent = open ? '⚙ Hide site settings' : '⚙ Site settings'; if (open) $('cEmail').focus(); };

/* ---------- start ---------- */
renderPledges(); renderLetter(); renderShare();
let app, auth, db;
if (!firebaseConfig || !firebaseConfig.apiKey || /PASTE/.test(firebaseConfig.apiKey)) {
  status('Preview only: the pledge, sign-up and story forms are not live yet.');
} else {
  app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app);
  // Test mode for developers: http://localhost:<port>/?emulator uses the local Firebase emulators (see tests/README.md), never the real data.
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emulator')) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080);
    status('Test mode: using the local test database, not the real one.');
  }
  const slow = setTimeout(() => status('Still connecting to the campaign data…'), 10000);
  const done = () => { clearTimeout(slow); if ($('status').textContent.startsWith('Still')) status(''); };

  onSnapshot(doc(db, 'site', 'settings'), s => { done(); settings = s.exists() ? s.data() : {}; renderPledges(); renderLetter(); renderShare(); renderWho(); if (isAdmin) fillSettings(); }, () => done());
  onSnapshot(doc(db, 'site', 'stats'), s => { stats = s.exists() ? s.data() : {}; renderPledges(); }, () => {});
  onSnapshot(query(collection(db, 'pledges'), orderBy('at', 'desc'), limit(SHOWN)), s => { done(); const first = !recent.length; recent = s.docs.map(d => d.data()); renderPledges(); if (!first) refreshCount(); }, () => {});
  onSnapshot(collection(db, 'news'), s => { news = s.docs.map(d => ({ id: d.id, ...d.data() })); renderNews(); }, e => console.warn(e));
  onSnapshot(collection(db, 'newsHidden'), s => { hiddenNews = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); hiddenKnown = true; renderNews(); }, e => { console.warn(e); hiddenKnown = true; renderNews(); });
  refreshCount(); loadStories(false);

  onAuthStateChanged(auth, async u => {
    if (!u) { user = null; setAdmin(false); signInAnonymously(auth).catch(e => { console.warn(e); status('Could not connect. Check that Anonymous sign-in is enabled in Firebase (setup guide step 4).'); }); return; }
    user = u;
    $('orgBtn').textContent = u.isAnonymous ? 'Organizer sign in' : 'Signed in as ' + (u.email || 'organizer');
    let admin = false;
    if (!u.isAnonymous && u.email) { try { admin = (await getDoc(doc(db, 'admins', u.email.toLowerCase()))).exists(); } catch { admin = false; } }
    $('orgMsg').textContent = !u.isAnonymous && !admin ? 'This account is not on the organizer list. ' : '';
    if (!u.isAnonymous && !admin) $('orgMsg').insertAdjacentHTML('beforeend', '<button id="so2" style="background:none;border:0;color:#fff;text-decoration:underline;cursor:pointer;font:inherit">Sign out</button>'), $('so2').onclick = () => signOut(auth);
    setAdmin(admin);
    prefill();
  });
}
function fillSettings() { if (document.activeElement?.closest('#setForm')) return; $('cEmail').value = settings.email || ''; $('cUrl').value = settings.url || ''; $('cGoal').value = settings.goal || ''; $('cLetter').value = settings.letter || ''; $('cFacebook').value = settings.facebook || ''; $('cCommittee').value = settings.committee || ''; }
function setAdmin(on) {
  if (on === isAdmin) return; isAdmin = on;
  $('organizers').hidden = !on; $('navOrg').hidden = !on; if (on) { backupNote(); requestAnimationFrame(() => fitClamps($('queue'))); }
  while (adminUnsubs.length) adminUnsubs.pop()();
  renderStories(); renderNews();
  if (!on) return;
  fillSettings();
  adminUnsubs.push(onSnapshot(collection(db, 'signups'), s => { signups = s.docs.map(d => ({ id: d.id, ...d.data() })); renderOrg(); }, () => {}));
  adminUnsubs.push(onSnapshot(collection(db, 'submissions'), s => { queue = s.docs.map(d => ({ id: d.id, ...d.data() })); renderQueue(); }, () => {}));
  // The public counts are only ever rewritten from complete, server-confirmed lists. A listener's first answer can
  // come from the local cache holding just the few pledges the public page loaded; writing from that once made the
  // public count and total drop until another organizer page corrected them.
  adminUnsubs.push(onSnapshot(collection(db, 'pledges'), { includeMetadataChanges: true }, s => {
    allPledges = s.docs.map(d => ({ id: d.id, ...d.data() })); renderOrg();
    if (s.metadata.fromCache || s.metadata.hasPendingWrites) return;
    if (s.size !== (+stats.signers || 0)) setDoc(doc(db, 'site', 'stats'), { signers: s.size, updatedAt: Date.now(), countedV2: Date.now() }, { merge: true }).catch(() => {});
  }, () => {}));
  adminUnsubs.push(onSnapshot(collection(db, 'pledgeNotes'), s => { notes = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); renderOrg(); }, () => {}));
  adminUnsubs.push(onSnapshot(collection(db, 'pledgeContacts'), s => { contacts = s.docs.map(d => ({ id: d.id, ...d.data() })); renderOrg(); }, () => {}));
  adminUnsubs.push(onSnapshot(collection(db, 'pledgeAmounts'), { includeMetadataChanges: true }, s => {
    amounts = s.docs.map(d => ({ id: d.id, ...d.data() })); amountsLoaded = !s.metadata.fromCache && !s.metadata.hasPendingWrites; renderOrg(); syncTotal();
  }, () => {}));
  adminUnsubs.push(onSnapshot(collection(db, 'confirmed'), { includeMetadataChanges: true }, s => {
    confirmed = Object.fromEntries(s.docs.map(d => [d.id, d.data().amount])); confirmedLoaded = !s.metadata.fromCache && !s.metadata.hasPendingWrites; renderOrg(); syncTotal();
  }, () => {}));
}
async function prefill() {
  if (!user) return;
  try {
    const [p, a] = await Promise.all([getDoc(doc(db, 'pledges', user.uid)), getDoc(doc(db, 'pledgeAmounts', user.uid))]);
    getDoc(doc(db, 'pledgeContacts', user.uid)).then(c => { if (c.exists()) $('pEmail').value = c.data().email || ''; }).catch(() => {});
    if (p.exists()) { const d = p.data(); $('pName').value = d.name || ''; $('pRel').value = d.rel || 'Alum'; $('pYear').value = d.year || ''; $('pTown').value = d.town || ''; $('pSig').value = d.esig?.signature || ''; $('pSig').dispatchEvent(new Event('input')); $('pConsent').checked = d.esig?.consent === true; if (a.exists()) $('pAmt').value = a.data().amount || ''; say($('pMsg'), 'You’ve already signed. Thank you! Submitting again updates your entry.'); }
    if (!isAdmin) { const n = (await myWaiting()).length; if (n) say($('sMsg'), n === 1 ? 'You have 1 story waiting for an organizer’s review. You can submit another.' : 'You have ' + n + ' stories waiting for an organizer’s review.'); }
  } catch (e) { console.warn(e); }
}
