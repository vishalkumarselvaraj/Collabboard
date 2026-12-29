import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { Activity, Board, Card, Comment, Notification, User } from './models.js';
import { TEMPLATES } from './lib/templates.js';
import { closeDb, connectDb } from './db.js';

const PEOPLE = [
  { demoKey: 'owner', name: 'Meera Iyer', color: 'marigold' },
  { demoKey: 'admin', name: 'Arjun Rao', color: 'sky' },
  { demoKey: 'member', name: 'Sara Khan', color: 'rose' },
  { demoKey: 'viewer', name: 'Dev Patel', color: 'leaf' },
];
const days = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

/** Adds the demo team and its sample boards. Does nothing if they are already there. */
export async function seedDemo({ reset = false } = {}) {
  const existing = await User.find({ demoKey: { $ne: null } });
  if (existing.length === PEOPLE.length && !reset) return;
  // The creator is always the first member, so this finds only boards that demo people own.
  const owners = existing.map((u) => u._id);
  const old = (await Board.find({ 'members.0.user': { $in: owners } })).map((b) => b._id);
  await Promise.all([Card, Comment, Activity, Notification].map((m) => m.deleteMany({ board: { $in: old } })));
  await Board.deleteMany({ _id: { $in: old } });
  await User.deleteMany({ _id: { $in: owners } });

  // Random passwords: demo people can only be entered with the demo buttons.
  const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
  const [meera, arjun, sara, dev] = await User.create(
    PEOPLE.map((p) => ({ ...p, email: `${p.demoKey}@demo.collabboard.test`, passwordHash })),
  );
  const members = [
    { user: meera, role: 'owner' },
    { user: arjun, role: 'admin' },
    { user: sara, role: 'member' },
    { user: dev, role: 'viewer' },
  ];
  const makeBoard = (data) => Board.create({ members, inviteCode: crypto.randomBytes(12).toString('base64url'), ...data });

  const app = await makeBoard({
    name: 'Tiffin delivery app',
    description: 'Version 1 of the lunch ordering app, launching in Pune.',
    cover: 'pine',
    starredBy: [meera, arjun, sara, dev],
    lists: TEMPLATES.sprint,
    labels: [
      { name: 'Bug', color: 'coral' },
      { name: 'Backend', color: 'sky' },
      { name: 'Design', color: 'lilac' },
      { name: 'Payments', color: 'marigold' },
      { name: 'Research', color: 'teal' },
    ],
  });
  const label = Object.fromEntries(app.labels.map((l) => [l.name, l._id]));
  const steps = (...items) => items.map(([text, done]) => ({ text, done: Boolean(done) }));
  const [backlog, sprint, doing, review, done] = app.lists.map((l) => l._id);
  const rows = [
    [backlog, 'Weekly meal plan subscriptions', { labels: ['Payments'], priority: 'medium', by: 9 }],
    [backlog, 'Interview five home cooks about packaging', { labels: ['Research'], who: [sara], due: 12 }],
    [backlog, 'Hindi and Marathi translations', { priority: 'low' }],
    [backlog, 'Rate a meal after delivery', { labels: ['Design'] }],
    [sprint, 'Let customers pause deliveries for a holiday', { labels: ['Backend'], who: [arjun], due: 5, priority: 'medium', steps: steps(['Pick start and end dates'], ['Skip billing for paused days'], ['Tell the cook the day before']) }],
    [sprint, 'Map pin drops in the wrong building', { labels: ['Bug'], who: [sara], due: 2, priority: 'high' }],
    [sprint, 'Empty state for a cook with no orders', { labels: ['Design'], who: [meera] }],
    [doing, 'UPI payment retry when the bank times out', { labels: ['Payments', 'Backend'], who: [arjun, meera], due: 1, priority: 'urgent', steps: steps(['Keep the order open for 10 minutes', 1], ['Verify the webhook signature', 1], ['Show a retry button'], ['Test with three failing banks']), description: 'About one in twenty UPI payments times out at lunch.\n\nThe order should stay open so the customer can try again without rebuilding the cart.', key: 'upi' }],
    [doing, 'Delivery tracking screen', { labels: ['Design'], who: [sara], due: 3, priority: 'high', steps: steps(['Map view', 1], ['Rider contact button', 1], ['Arrival time']) }],
    [review, 'Reduce menu photo size on slow networks', { labels: ['Backend'], who: [arjun], due: -1, priority: 'medium', key: 'photo' }],
    [review, 'New order sound for cooks', { labels: ['Design'], who: [meera] }],
    [done, 'Log in with a phone number', { labels: ['Backend'], who: [arjun], made: 13, did: 9 }],
    [done, 'Menu page layout', { labels: ['Design'], who: [sara], made: 12, did: 7 }],
    [done, 'Cook sign-up form', { labels: ['Design'], who: [meera], made: 11, did: 6 }],
    [done, 'Set up staging server', { labels: ['Backend'], who: [arjun], made: 8, did: 6 }],
    [done, 'Cart keeps items after refresh', { labels: ['Bug'], who: [sara], made: 6, did: 3 }],
    [done, 'Order confirmation message', { who: [meera], made: 5, did: 1 }],
  ];
  const saved = {};
  for (const [i, [list, title, o]] of rows.entries()) {
    const card = await Card.create({
      board: app, list, title, position: (i + 1) * 1024, createdBy: meera,
      description: o.description ?? '', priority: o.priority ?? 'none',
      labels: (o.labels ?? []).map((n) => label[n]), assignees: o.who ?? [],
      dueDate: o.due === undefined ? null : days(o.due), checklist: o.steps ?? [],
      createdAt: days(-(o.made ?? o.by ?? 4)), completedAt: o.did ? days(-o.did) : null,
      commentCount: { upi: 2, photo: 1 }[o.key] ?? 0,
    });
    if (o.key) saved[o.key] = card;
  }
  await Comment.create([
    { board: app, card: saved.upi, author: meera, text: 'Support had 14 tickets about this last week. @Arjun Rao can we ship it before Friday?' },
    { board: app, card: saved.upi, author: arjun, text: 'Yes. The webhook part is finished, only the retry button is left.' },
    { board: app, card: saved.photo, author: sara, text: 'Looks good on my phone. The thali photo is still a bit soft.' },
  ]);
  await Notification.create([
    { user: arjun, actor: meera, board: app, card: saved.upi, text: `mentioned you on ${saved.upi.title}` },
    { user: meera, actor: arjun, board: app, card: saved.upi, text: `commented on ${saved.upi.title}` },
  ]);
  for (const [actor, text, ago] of [
    [meera, 'created this board', 13],
    [sara, 'moved Cart keeps items after refresh to Done', 3],
    [meera, 'moved Order confirmation message to Done', 1],
    [arjun, `moved ${saved.photo.title} to In review`, 0.2],
  ]) await Activity.create({ board: app, actor, text, createdAt: days(-ago) });

  const fest = await makeBoard({
    name: 'College tech fest', description: 'Two days, six events, one very long to-do list.',
    cover: 'marigold', lists: TEMPLATES.blank, labels: [{ name: 'Venue', color: 'teal' }, { name: 'Sponsors', color: 'marigold' }],
  });
  for (const [i, [l, title, who]] of [
    [0, 'Confirm the auditorium for both days', [sara]], [0, 'Print volunteer badges', []],
    [1, 'Call last year\'s sponsors', [meera]], [2, 'Pick the hackathon theme', [arjun]],
  ].entries())
    await Card.create({ board: fest, list: fest.lists[l]._id, title, position: (i + 1) * 1024, assignees: who, createdBy: meera, completedAt: l === 2 ? days(-2) : null, dueDate: l === 0 ? days(8 + i) : null });
  console.log('Added the demo team and sample boards.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await connectDb();
  await seedDemo({ reset: process.argv.includes('--reset') });
  await closeDb();
}
