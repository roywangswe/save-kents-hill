// Checks setup/firestore.rules against the local Firestore emulator. See tests/README.md.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs, query, where, writeBatch } from 'firebase/firestore';

const ADMIN_EMAIL = 'organizer@example.com';
let env;
const anon = uid => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const admin = () => env.authenticatedContext('org1', { email: ADMIN_EMAIL, email_verified: true }).firestore();
const unverified = () => env.authenticatedContext('org2', { email: ADMIN_EMAIL, email_verified: false }).firestore();
const nobody = () => env.unauthenticatedContext().firestore();

const now = Date.now();
const pledge = (o = {}) => ({ name: 'Jane Doe', rel: 'Alum', year: '1998', town: 'Readfield, ME', at: now,
  esig: { signature: 'Jane Doe', consent: true, consentText: 'I agree that typing my name above is my electronic signature on this pledge.', pledgeText: 'I pledge my support.', signedAt: new Date(now).toISOString() }, ...o });
const signup = (o = {}) => ({ name: 'Jane Doe', email: 'jane@example.com', phone: '', rel: 'Alum', year: '', job: '', areas: ['Legal'], gift: '', hours: '', note: '', at: now, ...o });
const story = (uid, o = {}) => ({ name: 'Jane', year: '', title: '', body: 'A memory', photos: [], album: '', by: uid, at: now, ...o });
const IMG = 'data:image/jpeg;base64,AAAA';

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'save-kents-hill', firestore: { rules: readFileSync(new URL('../setup/firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'admins', ADMIN_EMAIL), { role: 'organizer' }); });
});

/* ---------- pledges ---------- */
test('a visitor can sign their own pledge and anyone can read it', async () => {
  await assertSucceeds(setDoc(doc(anon('u1'), 'pledges', 'u1'), pledge()));
  await assertSucceeds(getDoc(doc(nobody(), 'pledges', 'u1')));
});
test('a visitor cannot sign or change someone else\'s pledge', async () => {
  await assertFails(setDoc(doc(anon('u1'), 'pledges', 'u2'), pledge()));
  await assertFails(setDoc(doc(nobody(), 'pledges', 'u1'), pledge()));
});
test('a pledge needs a name, a signature and consent, and no extra fields', async () => {
  const db = anon('u1'), ref = doc(db, 'pledges', 'u1');
  await assertFails(setDoc(ref, pledge({ name: '' })));
  await assertFails(setDoc(ref, pledge({ esig: { ...pledge().esig, consent: false } })));
  await assertFails(setDoc(ref, pledge({ esig: { ...pledge().esig, signature: '' } })));
  await assertFails(setDoc(ref, pledge({ amount: 500 })));
  await assertFails(setDoc(ref, pledge({ name: 'x'.repeat(101) })));
});
test('only organizers can delete a pledge', async () => {
  await assertSucceeds(setDoc(doc(anon('u1'), 'pledges', 'u1'), pledge()));
  await assertFails(deleteDoc(doc(anon('u1'), 'pledges', 'u1')));
  await assertFails(deleteDoc(doc(unverified(), 'pledges', 'u1')));
  await assertSucceeds(deleteDoc(doc(admin(), 'pledges', 'u1')));
});

/* ---------- pledge amounts and the public total ---------- */
const sign = (db, uid, amount, total) => { const b = writeBatch(db); b.set(doc(db, 'pledges', uid), pledge()); b.set(doc(db, 'pledgeAmounts', uid), { amount, at: now }); b.set(doc(db, 'site', 'stats'), { pledgeTotal: total, updatedAt: now }); return b.commit(); };
test('amounts are private to the signer and organizers', async () => {
  await assertSucceeds(sign(anon('u1'), 'u1', 250, 250));
  await assertSucceeds(getDoc(doc(anon('u1'), 'pledgeAmounts', 'u1')));
  await assertFails(getDoc(doc(anon('u2'), 'pledgeAmounts', 'u1')));
  await assertFails(getDoc(doc(nobody(), 'pledgeAmounts', 'u1')));
  await assertSucceeds(getDoc(doc(admin(), 'pledgeAmounts', 'u1')));
});
test('amounts must be whole dollars from 0 to 100,000,000', async () => {
  for (const amount of [-1, 12.5, 100000001, '50']) await assertFails(sign(anon('u1'), 'u1', amount, 0));
  await assertSucceeds(sign(anon('u1'), 'u1', 0, 0));
});
test('the public total can only move by the signer\'s own change in amount', async () => {
  await assertSucceeds(sign(anon('u1'), 'u1', 100, 100));
  await assertFails(sign(anon('u2'), 'u2', 50, 1000150));          // inflating the total
  await assertSucceeds(sign(anon('u2'), 'u2', 50, 150));
  await assertSucceeds(sign(anon('u1'), 'u1', 300, 350));          // u1 raises 100 -> 300
  await assertFails(setDoc(doc(anon('u3'), 'site', 'stats'), { pledgeTotal: 0, updatedAt: now })); // no amount of their own
  let t; await env.withSecurityRulesDisabled(async c => { t = (await getDoc(doc(c.firestore(), 'site', 'stats'))).data(); });
  if (t.pledgeTotal !== 350) throw new Error('total is ' + t.pledgeTotal);
});

/* ---------- volunteer sign-ups ---------- */
test('sign-ups are private to the person and organizers', async () => {
  await assertSucceeds(setDoc(doc(anon('u1'), 'signups', 'u1'), signup()));
  await assertSucceeds(getDoc(doc(anon('u1'), 'signups', 'u1')));
  await assertFails(getDoc(doc(anon('u2'), 'signups', 'u1')));
  await assertFails(getDocs(collection(anon('u2'), 'signups')));
  await assertSucceeds(getDocs(collection(admin(), 'signups')));
  await assertFails(setDoc(doc(anon('u2'), 'signups', 'u1'), signup()));
  await assertFails(setDoc(doc(anon('u1'), 'signups', 'u1'), signup({ email: '' })));
  await assertFails(deleteDoc(doc(anon('u1'), 'signups', 'u1')));
  await assertSucceeds(deleteDoc(doc(admin(), 'signups', 'u1')));
});

/* ---------- stories waiting for review ---------- */
test('a visitor can have up to 5 stories waiting, each with up to 3 photos', async () => {
  const db = anon('u1');
  for (let i = 1; i <= 5; i++) await assertSucceeds(setDoc(doc(db, 'submissions', 'u1_' + i), story('u1', { photos: [IMG, IMG, IMG] })));
  await assertFails(setDoc(doc(db, 'submissions', 'u1_6'), story('u1')));
  await assertFails(setDoc(doc(db, 'submissions', 'u1_1'), story('u1', { photos: [IMG, IMG, IMG, IMG] })));
  await assertFails(setDoc(doc(db, 'submissions', 'u1_1'), story('u1', { photos: ['javascript:alert(1)'] })));
  await assertFails(setDoc(doc(db, 'submissions', 'u2_1'), story('u2')));
  await assertFails(setDoc(doc(db, 'submissions', 'u1_1'), story('u2')));
  await assertFails(setDoc(doc(db, 'submissions', 'u1_1'), story('u1', { body: '' })));
});
test('album links must be https', async () => {
  const ref = doc(anon('u1'), 'submissions', 'u1_1');
  await assertSucceeds(setDoc(ref, story('u1', { album: 'https://photos.app.goo.gl/abc' })));
  await assertFails(setDoc(ref, story('u1', { album: 'javascript:alert(1)' })));
  await assertFails(setDoc(ref, story('u1', { album: 'http://example.com' })));
});
test('waiting stories are seen only by their writer and organizers', async () => {
  await assertSucceeds(setDoc(doc(anon('u1'), 'submissions', 'u1_1'), story('u1')));
  await assertSucceeds(getDocs(query(collection(anon('u1'), 'submissions'), where('by', '==', 'u1'))));
  await assertFails(getDoc(doc(anon('u2'), 'submissions', 'u1_1')));
  await assertFails(getDocs(collection(anon('u2'), 'submissions')));
  await assertSucceeds(getDocs(collection(admin(), 'submissions')));
});

/* ---------- published stories, photos, settings, organizer list ---------- */
test('only organizers publish stories and photos; anyone can read them', async () => {
  await assertFails(setDoc(doc(anon('u1'), 'stories', 's1'), { name: 'x', body: 'y' }));
  await assertFails(setDoc(doc(anon('u1'), 'photos', 's1'), { list: [IMG] }));
  await assertSucceeds(setDoc(doc(admin(), 'stories', 's1'), { name: 'x', body: 'y' }));
  await assertSucceeds(setDoc(doc(admin(), 'photos', 's1'), { list: [IMG] }));
  await assertSucceeds(getDoc(doc(nobody(), 'stories', 's1')));
  await assertSucceeds(getDoc(doc(nobody(), 'photos', 's1')));
});
test('only organizers with a verified email change site settings', async () => {
  await assertFails(setDoc(doc(anon('u1'), 'site', 'settings'), { email: 'x@y.z' }));
  await assertFails(setDoc(doc(unverified(), 'site', 'settings'), { email: 'x@y.z' }));
  await assertSucceeds(setDoc(doc(admin(), 'site', 'settings'), { email: 'x@y.z' }));
  await assertSucceeds(getDoc(doc(nobody(), 'site', 'settings')));
});
test('nobody can add themselves as an organizer', async () => {
  await assertFails(setDoc(doc(anon('u1'), 'admins', 'me@example.com'), { role: 'organizer' }));
  await assertFails(setDoc(doc(admin(), 'admins', 'friend@example.com'), { role: 'organizer' }));
  await assertFails(getDocs(collection(anon('u1'), 'admins')));
});

/* ---------- news ---------- */
const post = (o = {}) => ({ date: '2026-12-08', kind: 'Letter', title: 'Second letter', body: 'Text', at: now, ...o });
test('anyone can read news; only organizers can post, edit or delete it', async () => {
  await assertSucceeds(setDoc(doc(admin(), 'news', '2026-12-08-second-letter'), post()));
  await assertSucceeds(getDoc(doc(nobody(), 'news', '2026-12-08-second-letter')));
  await assertFails(setDoc(doc(anon('u1'), 'news', '2026-12-08-x'), post()));
  await assertFails(setDoc(doc(unverified(), 'news', '2026-12-08-x'), post()));
  await assertFails(deleteDoc(doc(anon('u1'), 'news', '2026-12-08-second-letter')));
  await assertSucceeds(setDoc(doc(admin(), 'news', '2026-12-08-second-letter'), post({ title: 'Edited', editedAt: now })));
  await assertSucceeds(deleteDoc(doc(admin(), 'news', '2026-12-08-second-letter')));
});
test('a news post needs a valid date, type, title and text, and no extra fields', async () => {
  const db = admin(), ref = doc(db, 'news', 'p1');
  await assertFails(setDoc(ref, post({ date: 'Dec 8' })));
  await assertFails(setDoc(ref, post({ kind: 'Gossip' })));
  await assertFails(setDoc(ref, post({ title: '' })));
  await assertFails(setDoc(ref, post({ body: '' })));
  await assertFails(setDoc(ref, post({ extra: 1 })));
  await assertFails(setDoc(doc(db, 'news', 'Bad ID'), post()));
});
