// News & updates: shared by the homepage (app.js) and the news page (news.js).
// Posts live in Firestore (collection "news"), written by organizers from Organizer tools.

export const NEWS_KINDS = ['Update', 'Letter', 'Communication to the Board', 'Statement', 'Press release'];

// Posts built into the site's code rather than the database. Their full text is in news.html.
export const STATIC_NEWS = [
  { id: '2026-12-14-letter-to-students-and-families', date: '2026-12-14', kind: 'Letter', title: 'A Letter to Kents Hill Students and Families', at: 0, builtIn: true },
  { id: '2026-12-10-replies-from-kents-hill-school', date: '2026-12-10', kind: 'Reply from the school', title: 'Replies from Kents Hill School to Save Kents Hill', at: 1, builtIn: true },
  { id: '2026-12-11-community-town-hall', date: '2026-12-11', kind: 'Update', title: 'Community Town Hall: Friday, December 11 at 6 PM Eastern', at: 0, builtIn: true },
  { id: '2026-12-10-statement-information-session', date: '2026-12-10', kind: 'Statement', title: "Statement on the Board's Information Session", at: 0, builtIn: true },
  { id: '2026-12-08-open-letter-questions', date: '2026-12-08', kind: 'Letter', title: 'An Open Letter to Dr. Molly MacKean and the Kents Hill School Board of Trustees', at: 0, builtIn: true },
  { id: '2026-12-07-open-letter', date: '2026-12-07', kind: 'Letter', title: 'An Open Letter to the Kents Hill School Board of Trustees and School Leadership', at: 0, builtIn: true },
];

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "2026-12-07" → "December 7, 2026", read as a calendar date so it never shifts a day by time zone.
export function fmtDate(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); if (!m) return '';
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Newest first by the date shown on the post; same-day posts newest-published first.
export const sortNews = list => [...list].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));

export const slugify = (date, title) => (date + '-' + String(title).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)).replace(/-+$/, '');

// Plain text → safe HTML. Blank line = new paragraph. A block whose lines all start "1." is a numbered
// list, "- " or "• " a bulleted list. **text** is bold, and https:// addresses become links.
function inline(t) {
  return esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/https:\/\/[^\s<>"']+[^\s<>"'.,;:!?)]/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`)
    .replace(/\n/g, '<br>');
}
export function renderBody(text) {
  return String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map(b => {
    const lines = b.split('\n').map(l => l.trim());
    if (lines.every(l => /^\d+[.)]\s+/.test(l))) return '<ol>' + lines.map(l => `<li>${inline(l.replace(/^\d+[.)]\s+/, ''))}</li>`).join('') + '</ol>';
    if (lines.every(l => /^[-•*]\s+/.test(l))) return '<ul>' + lines.map(l => `<li>${inline(l.replace(/^[-•*]\s+/, ''))}</li>`).join('') + '</ul>';
    return `<p>${inline(b)}</p>`;
  }).join('');
}
