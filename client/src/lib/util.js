export const COLORS = ['marigold', 'coral', 'sky', 'lilac', 'leaf', 'rose', 'teal', 'slate'];
export const COVERS = ['pine', 'marigold', 'coral', 'sky', 'lilac', 'rose'];
export const PRIORITIES = { none: 'No priority', low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
export const ROLES = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

const ORDER = ['viewer', 'member', 'admin', 'owner'];
export const can = (role, needed) => ORDER.indexOf(role) >= ORDER.indexOf(needed);

const DAY = 86400000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const dayKey = (value) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** A date input gives a plain day. It is stored as the end of that day in the user's own time zone. */
export const fromDateInput = (value) => (value ? new Date(`${value}T23:59:59`).toISOString() : null);

export function dueInfo(card) {
  if (!card.dueDate) return null;
  const due = new Date(card.dueDate);
  const days = Math.round((startOfDay(due) - startOfDay(new Date())) / DAY);
  const text =
    days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const state = card.completedAt ? 'done' : days < 0 ? 'late' : days <= 1 ? 'soon' : 'later';
  return { text, state };
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
export function ago(value) {
  const s = (new Date(value) - Date.now()) / 1000;
  if (s > -45) return 'just now';
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]])
    if (Math.abs(s) >= size) return relative.format(Math.round(s / size), unit);
  return relative.format(-1, 'minute');
}

export const byPosition = (a, b) => a.position - b.position || (a._id < b._id ? -1 : 1);

export function downloadCsv(board, cards) {
  const names = new Map(board.members.map((m) => [m.user._id, m.user.name]));
  const labels = new Map(board.labels.map((l) => [l._id, l.name]));
  // Cells that start like a formula get a quote, so spreadsheets show them as text.
  const cell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const rows = board.lists.flatMap((list) =>
    cards.filter((c) => c.list === list._id).sort(byPosition).map((c) => [
      c.title, list.title, PRIORITIES[c.priority], c.dueDate ? dayKey(c.dueDate) : '',
      c.assignees.map((a) => names.get(a)).filter(Boolean).join(', '),
      c.labels.map((l) => labels.get(l)).filter(Boolean).join(', '), c.description,
    ]),
  );
  const text = [['Title', 'List', 'Priority', 'Due', 'Assigned to', 'Labels', 'Description'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `${board.name}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
