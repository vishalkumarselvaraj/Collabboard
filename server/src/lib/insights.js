const DAY = 24 * 60 * 60 * 1000;

export function insightsFor(board, cards, now = new Date()) {
  const open = cards.filter((c) => !c.completedAt);
  const done = cards.filter((c) => c.completedAt);
  const cycle = done.map((c) => (c.completedAt - c.createdAt) / DAY).filter((d) => d >= 0).sort((a, b) => a - b);
  const mid = Math.floor(cycle.length / 2);
  const median = cycle.length ? (cycle.length % 2 ? cycle[mid] : (cycle[mid - 1] + cycle[mid]) / 2) : null;

  // Dates are sent raw so that the browser can group them by the viewer's own day.
  return {
    total: cards.length,
    open: open.length,
    done: done.length,
    overdue: open.filter((c) => c.dueDate && c.dueDate < now).length,
    medianDays: median === null ? null : Math.round(median * 10) / 10,
    perList: board.lists.map((l) => ({
      _id: l._id,
      title: l.title,
      wipLimit: l.wipLimit,
      count: cards.filter((c) => String(c.list) === String(l._id)).length,
    })),
    perMember: board.members.map((m) => ({
      user: m.user,
      open: open.filter((c) => c.assignees.some((a) => String(a) === String(m.user))).length,
    })),
    completedAt: done.map((c) => c.completedAt).filter((d) => now - d < 15 * DAY),
  };
}
