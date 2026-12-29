# CollabBoard

A kanban board where a team can see each other working, live. Built with React, Node.js, Express, MongoDB and Socket.io.

![The board, with a teammate's card highlighted](docs/board.png)

## Run it

You need [Node.js](https://nodejs.org) 20.19 or newer. In this folder:

```bash
npm install
npm run dev
```

Open **http://localhost:5173** and pick a demo person, or create an account.

You don't have to install MongoDB. If `MONGO_URI` is empty, the first run downloads a private copy (several hundred MB, once) and keeps its data in `server/.data`. To use your own database, copy `server/.env.example` to `server/.env` and set `MONGO_URI`.

To see the live features, open a second browser (or a private window) as a different demo person.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the server and website, and reloads on changes |
| `npm test` | Runs the API and live-update tests |
| `npm run build` then `npm start` | Runs the finished version on http://localhost:4000 |
| `npm run seed` | Resets the demo team and boards (stop the server first) |
| `docker compose up --build` | Runs everything in Docker on http://localhost:4000 |

## Features

- **Live board:** card moves, edits, comments and checklists appear for everyone at once
- **Presence:** named cursors, who is online, which card they have open, and typing indicators
- **Roles:** owner, admin, member and viewer, checked on the server for every request
- **Safe editing:** if two people edit the same text, the second person sees both versions and chooses
- **Cards:** labels, priority, due dates, assignees, checklists, @mentions, delete with undo
- **Lists:** drag and drop (mouse, touch and keyboard), work-in-progress limits
- **Views:** board, calendar and insights (finished per day, open work per person, typical time to finish)
- **Also:** notifications, invite links, board templates, search and filters, activity history, CSV download, dark theme, phone layout

Shortcuts: `/` finds a card, `n` adds a card, `Space` picks up a focused card and the arrow keys move it.

## How it works

```mermaid
flowchart LR
  A[React website] -- "1. change (HTTP)" --> B[Express API]
  B -- "2. check role, save" --> C[(MongoDB)]
  B -- "3. broadcast" --> D[Socket.io room for the board]
  D -- "4. update" --> A
  A -. "cursor, typing, open card" .-> D
```

**Why changes go over HTTP and not sockets.** Every change passes through one place that checks the login, the role and the input. Sockets only carry the result, plus short-lived things like cursors that are never saved.

**Edit conflicts.** Each card has a `textVersion`. A save says which version it started from, and the update only matches if that is still current (`findOneAndUpdate({ _id, textVersion })`). A late save gets `409` with the newer card. Moves and labels don't touch the version, so they never cause false conflicts.

**Card order.** Each card has a numeric `position`. Dropping a card between two others gives it the midpoint, so a move usually writes one document. When a gap gets too small, that list is renumbered.

**Reconnecting.** After a drop, the browser joins the board's room first and then reloads it, so changes in between aren't missed. An older copy of a card never replaces a newer one.

**Security.** Passwords are hashed with bcrypt. Sessions are signed tokens in `httpOnly`, `SameSite=Lax` cookies. Input is validated with zod, login attempts are limited, and people who aren't on a board get `404`.

### Folders

```
server/src/routes    API endpoints
server/src/lib       roles, sessions, events, insights, templates
server/src/models.js database models
server/src/socket.js live connections and presence
server/test          tests
client/src/pages     landing, log in, dashboard, board, join
client/src/components board, card window, calendar, insights
client/src/lib       API calls, session, live board state
```

## Put it online

It runs as one web service plus a MongoDB database.

1. Create a database on [MongoDB Atlas](https://www.mongodb.com/atlas) and copy its connection address.
2. Push this folder to GitHub.
3. On a host that runs Node.js and supports WebSockets (Render or Railway, for example), create a web service from the repository.
4. Build command: `npm ci --include=dev && npm run build`. Start command: `npm start`.
5. Set `NODE_ENV=production`, `MONGO_URI`, and `JWT_SECRET` (`server/.env.example` shows how to make one).

The demo accounts are open to anyone who visits. That suits a portfolio; set `ENABLE_DEMO=false` to remove the option.

## Known limits

- It is meant for one server process. Running several needs the Socket.io Redis adapter, so that they share live updates.
- There is no email yet, so no password reset or email invites.
- Files can't be attached to cards.
