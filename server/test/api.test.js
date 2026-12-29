import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { io as connect } from 'socket.io-client';

process.env.NODE_ENV = 'test';
const { createApp } = await import('../src/app.js');
const { attachSockets } = await import('../src/socket.js');

let base, server, io, memory;
const people = {};
let board, card;

const call = (who) => async (method, path, data) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', cookie: people[who]?.cookie ?? '' },
    body: data && JSON.stringify(data),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null, cookie: res.headers.get('set-cookie')?.split(';')[0] };
};

async function socketFor(who) {
  const socket = connect(base, { extraHeaders: { cookie: people[who].cookie }, transports: ['websocket'] });
  const joined = await new Promise((resolve, reject) => {
    socket.on('connect_error', reject);
    socket.emit('board:join', board._id, resolve);
  });
  return { socket, joined, next: (event) => new Promise((r) => socket.once(event, r)) };
}

before(async () => {
  let uri = process.env.TEST_MONGO_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    memory = await MongoMemoryServer.create();
    uri = memory.getUri('collabboard_test');
  }
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  server = http.createServer(createApp());
  io = attachSockets(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  for (const who of ['owner', 'admin', 'member', 'viewer', 'stranger']) {
    const res = await call(who)('POST', '/api/auth/register', { name: `${who} person`, email: `${who}@example.com`, password: 'password123' });
    assert.equal(res.status, 201);
    people[who] = { cookie: res.cookie, id: res.data._id };
  }
  const made = await call('owner')('POST', '/api/boards', { name: 'Launch', template: 'sprint' });
  for (const role of ['admin', 'member', 'viewer'])
    assert.equal((await call('owner')('POST', `/api/boards/${made.data._id}/members`, { email: `${role}@example.com`, role })).status, 201);
  board = (await call('owner')('GET', `/api/boards/${made.data._id}`)).data.board;
  card = (await call('member')('POST', `/api/boards/${board._id}/cards`, { list: board.lists[0]._id, title: 'First card' })).data;
});

after(async () => {
  await io.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await memory?.stop();
});

test('login rejects a wrong password and operator injection', async () => {
  assert.equal((await call()('POST', '/api/auth/login', { email: 'owner@example.com', password: 'wrong' })).status, 401);
  assert.equal((await call()('POST', '/api/auth/login', { email: { $ne: null }, password: 'x' })).status, 400);
  assert.equal((await call()('POST', '/api/auth/login', { email: 'OWNER@example.com', password: 'password123' })).status, 200);
  assert.equal((await call()('GET', '/api/boards')).status, 401);
});

test('roles limit what each person can do', async () => {
  const path = `/api/boards/${board._id}`;
  const add = { list: board.lists[0]._id, title: 'Nope' };
  assert.equal((await call('stranger')('GET', path)).status, 404);
  assert.equal((await call('viewer')('GET', path)).status, 200);
  assert.equal((await call('viewer')('POST', `${path}/cards`, add)).status, 403);
  assert.equal((await call('member')('POST', `${path}/lists`, { title: 'Nope' })).status, 403);
  assert.equal((await call('admin')('DELETE', path)).status, 403);
  assert.equal((await call('admin')('PATCH', `${path}/members/${people.member.id}`, { role: 'admin' })).status, 403);
  assert.equal((await call('admin')('PATCH', `${path}/members/${people.owner.id}`, { role: 'viewer' })).status, 403);
  assert.equal((await call('member')('DELETE', `${path}/members/${people.viewer.id}`)).status, 403);
});

test('the owner can change a role, and it applies straight away', async () => {
  const path = `/api/boards/${board._id}`;
  const set = (role) => call('owner')('PATCH', `${path}/members/${people.viewer.id}`, { role });
  assert.equal((await set('member')).status, 200);
  assert.equal((await call('viewer')('GET', path)).data.board.role, 'member');
  assert.equal((await set('viewer')).status, 200);
  assert.equal((await call('viewer')('GET', path)).data.board.role, 'viewer');
});

test('list settings, labels and list order can be changed', async () => {
  const path = `/api/boards/${board._id}`;
  const made = await call('admin')('POST', `${path}/lists`, { title: 'Extra' });
  const extra = made.data.lists.at(-1)._id;
  const renamed = await call('admin')('PATCH', `${path}/lists/${extra}`, { title: 'Later', wipLimit: 2, isDone: true });
  assert.deepEqual([renamed.data.lists.at(-1).title, renamed.data.lists.at(-1).wipLimit], ['Later', 2]);
  const order = renamed.data.lists.map((l) => l._id).reverse();
  assert.deepEqual((await call('admin')('PUT', `${path}/lists/order`, { order })).data.lists.map((l) => l._id), order);
  await call('admin')('PUT', `${path}/lists/order`, { order: order.reverse() });
  assert.equal((await call('admin')('DELETE', `${path}/lists/${board.lists[0]._id}`)).status, 409);
  assert.equal((await call('admin')('DELETE', `${path}/lists/${extra}`)).status, 200);

  const label = (await call('admin')('POST', `${path}/labels`, { name: 'Temp', color: 'sky' })).data.labels.at(-1)._id;
  assert.deepEqual((await call('member')('PATCH', `${path}/cards/${card._id}`, { labels: [label] })).data.labels, [label]);
  assert.equal((await call('admin')('DELETE', `${path}/labels/${label}`)).status, 200);
  const { cards } = (await call('member')('GET', path)).data;
  assert.deepEqual(cards.find((c) => c._id === card._id).labels, []);
});

test('people can tick different checklist steps at the same moment', async () => {
  const path = `/api/boards/${board._id}/cards/${card._id}/checklist`;
  await call('member')('POST', path, { text: 'one' });
  const [one, two] = (await call('member')('POST', path, { text: 'two' })).data.checklist;
  const done = await Promise.all([
    call('member')('PATCH', `${path}/${one._id}`, { done: true }),
    call('admin')('PATCH', `${path}/${two._id}`, { done: true }),
  ]);
  assert.deepEqual(done.map((r) => r.status), [200, 200]);
  const { checklist } = (await call('member')('DELETE', `${path}/${one._id}`)).data;
  assert.deepEqual(checklist.map((s) => [s.text, s.done]), [['two', true]]);
});

test('only the owner can delete a board', async () => {
  const mine = (await call('owner')('POST', '/api/boards', { name: 'Short-lived' })).data._id;
  assert.equal((await call('owner')('DELETE', `/api/boards/${mine}`)).status, 204);
  assert.equal((await call('owner')('GET', `/api/boards/${mine}`)).status, 404);
});

test('only admins see the invite code', async () => {
  const seen = async (who) => (await call(who)('GET', `/api/boards/${board._id}`)).data.board.inviteCode;
  assert.ok(await seen('admin'));
  assert.equal(await seen('member'), undefined);
});

test('a card id from another board is refused', async () => {
  const other = (await call('stranger')('POST', '/api/boards', { name: 'Other' })).data;
  assert.equal((await call('stranger')('PATCH', `/api/boards/${other._id}/cards/${card._id}`, { priority: 'high' })).status, 404);
});

test('two people editing the same text: the second gets a conflict, not a silent overwrite', async () => {
  const path = `/api/boards/${board._id}/cards/${card._id}`;
  const version = card.textVersion;
  const results = await Promise.all([
    call('member')('PATCH', path, { description: 'from member', textVersion: version }),
    call('admin')('PATCH', path, { description: 'from admin', textVersion: version }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = results.find((r) => r.status === 200).data;
  const loser = results.find((r) => r.status === 409).data;
  assert.equal(loser.card.description, winner.description);
});

test('cards keep their order through many moves', async () => {
  const [, list, , , done] = board.lists;
  const path = `/api/boards/${board._id}/cards`;
  const ids = [];
  for (const title of ['A', 'B', 'C']) ids.push((await call('member')('POST', path, { list: list._id, title })).data._id);
  // Always inserting at index 1 halves the gap each time, which forces a renumber.
  let expected = [...ids];
  for (let i = 0; i < 60; i++) {
    const moving = expected[2];
    assert.equal((await call('member')('POST', `${path}/${moving}/move`, { list: list._id, index: 1 })).status, 200);
    expected = [expected[0], moving, expected[1]];
  }
  const { cards } = (await call('member')('GET', `/api/boards/${board._id}`)).data;
  assert.deepEqual(cards.filter((c) => c.list === list._id).map((c) => c._id), expected);

  const moved = await call('member')('POST', `${path}/${ids[0]}/move`, { list: done._id, index: 0 });
  assert.ok(moved.data.completedAt, 'moving to Done completes the card');
});

test('changes reach other people live, and outsiders cannot listen', async () => {
  const viewer = await socketFor('viewer');
  const stranger = await socketFor('stranger');
  assert.equal(viewer.joined.ok, true);
  assert.equal(stranger.joined.ok, false);
  let leaked = false;
  stranger.socket.on('card:saved', () => (leaked = true));

  const heard = viewer.next('card:saved');
  await call('member')('PATCH', `/api/boards/${board._id}/cards/${card._id}`, { priority: 'urgent' });
  assert.equal((await heard).priority, 'urgent');
  assert.equal(leaked, false);

  const closed = viewer.next('board:closed');
  await call('owner')('DELETE', `/api/boards/${board._id}/members/${people.viewer.id}`);
  assert.equal((await closed).board, board._id);
  let after = false;
  viewer.socket.on('card:saved', () => (after = true));
  await call('member')('PATCH', `/api/boards/${board._id}/cards/${card._id}`, { priority: 'low' });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(after, false, 'removed people stop receiving updates');
  viewer.socket.close();
  stranger.socket.close();
});

test('mentions and assignments notify the right person once', async () => {
  const path = `/api/boards/${board._id}/cards/${card._id}`;
  await call('member')('PATCH', path, { assignees: [people.admin.id] });
  await call('member')('POST', `${path}/comments`, { text: 'Hi @admin person, please check' });
  const notes = (await call('admin')('GET', '/api/me/notifications')).data.map((n) => n.text);
  assert.equal(notes.filter((t) => t.startsWith('assigned')).length, 1);
  assert.equal(notes.filter((t) => t.startsWith('mentioned')).length, 1);
  assert.equal(notes.filter((t) => t.startsWith('commented')).length, 0);
});

test('invite links work until they are replaced', async () => {
  const { inviteCode } = (await call('owner')('GET', `/api/boards/${board._id}`)).data.board;
  assert.equal((await call('stranger')('POST', `/api/invites/${inviteCode}`)).status, 200);
  assert.equal((await call('stranger')('GET', `/api/boards/${board._id}`)).data.board.role, 'member');
  await call('owner')('POST', `/api/boards/${board._id}/invite`);
  assert.equal((await call('viewer')('GET', `/api/invites/${inviteCode}`)).status, 404);
});
