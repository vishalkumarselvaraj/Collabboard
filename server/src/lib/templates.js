export const DEFAULT_LABELS = [
  { name: 'Bug', color: 'coral' },
  { name: 'Feature', color: 'leaf' },
  { name: 'Design', color: 'lilac' },
  { name: 'Docs', color: 'sky' },
];

export const TEMPLATES = {
  blank: [{ title: 'To do' }, { title: 'In progress' }, { title: 'Done', isDone: true }],
  sprint: [
    { title: 'Backlog' },
    { title: 'This sprint' },
    { title: 'In progress', wipLimit: 3 },
    { title: 'In review', wipLimit: 2 },
    { title: 'Done', isDone: true },
  ],
  content: [
    { title: 'Ideas' },
    { title: 'Writing', wipLimit: 3 },
    { title: 'Editing' },
    { title: 'Published', isDone: true },
  ],
  study: [{ title: 'To learn' }, { title: 'This week' }, { title: 'Revising' }, { title: 'Finished', isDone: true }],
};
