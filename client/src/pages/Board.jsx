import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChartNoAxesColumn, Download, Ellipsis, History, Kanban as KanbanIcon, Search, Settings, SlidersHorizontal, Star, UserPlus, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useToast } from '../lib/toast.jsx';
import { useBoard } from '../lib/useBoard.js';
import { can, downloadCsv, dueInfo, PRIORITIES } from '../lib/util.js';
import { Avatar, Menu } from '../components/ui.jsx';
import TopBar from '../components/TopBar.jsx';
import Kanban from '../components/Kanban.jsx';
import CardModal from '../components/CardModal.jsx';
import Calendar from '../components/Calendar.jsx';
import Insights from '../components/Insights.jsx';
import { ActivityModal, PeopleModal, SettingsModal } from '../components/BoardPanels.jsx';

const VIEWS = [['board', 'Board', KanbanIcon], ['calendar', 'Calendar', CalendarDays], ['insights', 'Insights', ChartNoAxesColumn]];
const NO_FILTER = { person: '', label: '', priority: '', late: false };

export default function Board() {
  const { boardId } = useParams();
  const { user } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [panel, setPanel] = useState(null);
  const [text, setText] = useState('');
  const [filter, setFilter] = useState(NO_FILTER);
  const [addingTo, setAddingTo] = useState(null);
  const search = useRef(null);

  const onClosed = useCallback((reason) => { toast(reason); navigate('/boards'); }, [toast, navigate]);
  const state = useBoard(boardId, onClosed);
  const { board, setBoard, cards, presence, online, error, load, saveCard, removeCard } = state;

  const view = params.get('view') ?? 'board';
  const openCard = cards[params.get('card')];
  const setParam = useCallback((key, value) => setParams((p) => { value ? p.set(key, value) : p.delete(key); return p; }), [setParams]);
  const onOpen = useCallback((id) => setParam('card', id), [setParam]);

  useEffect(() => { document.title = board ? `${board.name} | CollabBoard` : 'CollabBoard'; return () => { document.title = 'CollabBoard'; }; }, [board?.name]);

  const visible = useMemo(() => {
    const words = text.trim().toLowerCase();
    return new Set(Object.values(cards).filter((c) =>
      (!words || `${c.title} ${c.description}`.toLowerCase().includes(words)) &&
      (!filter.person || c.assignees.includes(filter.person)) &&
      (!filter.label || c.labels.includes(filter.label)) &&
      (!filter.priority || c.priority === filter.priority) &&
      (!filter.late || dueInfo(c)?.state === 'late'),
    ).map((c) => c._id));
  }, [cards, text, filter]);
  const filters = Object.values(filter).filter(Boolean).length;

  const firstList = board?.lists[0]?._id;
  const canEdit = board && can(board.role, 'member');
  useEffect(() => {
    const key = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select, dialog')) return;
      if (e.key === '/') { e.preventDefault(); search.current?.focus(); }
      if (e.key === 'n' && canEdit && firstList) { e.preventDefault(); setParam('view', null); setAddingTo(firstList); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [firstList, canEdit, setParam]);

  /** Runs a board change, shows the result, and reports problems. Resolves to true when it worked. */
  const act = async (run, done) => {
    try {
      const next = await run();
      setBoard((b) => ({ ...b, ...next, members: next.members?.[0]?.user?._id ? next.members : b.members }));
      if (done) toast(done);
      return true;
    } catch (err) { toast(err); return false; }
  };

  if (error) return <><TopBar /><main className="center-page"><h1>Can't open this board</h1><p>{error}</p><Link className="btn primary" to="/boards">Go to your boards</Link></main></>;
  if (!board) return <><TopBar /><div className="loading" role="status">Loading board…</div></>;

  const here = new Set(presence.map((p) => p.user._id));
  const members = [...board.members].sort((a, b) => here.has(b.user._id) - here.has(a.user._id));
  const star = () => api.put(`/boards/${boardId}/star`, { starred: !board.starred }).then((r) => setBoard((b) => ({ ...b, ...r })), toast);

  return (
    <div className="board-page">
      <TopBar />
      <div className={`board-head c-${board.cover}`}>
        <div className="board-title">
          <h1>{board.name}</h1>
          <button className={`star${board.starred ? ' on' : ''}`} aria-pressed={board.starred} aria-label="Star this board" title="Star this board" onClick={star}><Star size={19} /></button>
        </div>
        <button className="people-btn" onClick={() => setPanel('people')} aria-label={`People: ${here.size} here now`}>
          <span className="stack-avatars">{members.slice(0, 5).map((m) => <Avatar key={m.user._id} user={m.user} size={32} active={here.has(m.user._id)} />)}</span>
          <span className="here-count">{here.size} here now</span>
        </button>
        {can(board.role, 'admin') && <button className="btn on-cover" onClick={() => setPanel('people')}><UserPlus size={17} /> Invite</button>}
        <Menu label="Board menu" className="icon-btn" trigger={<Ellipsis />}>
          <button className="menu-item" data-close onClick={() => setPanel('people')}><Users size={16} /> People</button>
          <button className="menu-item" data-close onClick={() => setPanel('activity')}><History size={16} /> Activity</button>
          <button className="menu-item" data-close onClick={() => downloadCsv(board, Object.values(cards))}><Download size={16} /> Download as CSV</button>
          {can(board.role, 'admin') && <button className="menu-item" data-close onClick={() => setPanel('settings')}><Settings size={16} /> Board settings</button>}
        </Menu>
        <nav className="tabs" aria-label="Views">
          {VIEWS.map(([id, name, Icon]) => <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => setParam('view', id === 'board' ? null : id)}><Icon size={17} />{name}</button>)}
        </nav>
        {view !== 'insights' && (
          <div className="finder">
            <label className="search"><Search size={17} /><input ref={search} type="search" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (setText(''), e.target.blur())} placeholder="Find a card" aria-label="Find a card" /><kbd>/</kbd></label>
            <Menu label="Filter cards" className={`btn on-cover${filters ? ' is-on' : ''}`} trigger={<><SlidersHorizontal size={16} /> Filter{filters > 0 && ` (${filters})`}</>}>
              <div className="stack tight">
                <label className="field">Person<select value={filter.person} onChange={(e) => setFilter({ ...filter, person: e.target.value })}><option value="">Anyone</option><option value={user._id}>Me</option>{board.members.filter((m) => m.user._id !== user._id).map((m) => <option key={m.user._id} value={m.user._id}>{m.user.name}</option>)}</select></label>
                <label className="field">Label<select value={filter.label} onChange={(e) => setFilter({ ...filter, label: e.target.value })}><option value="">Any label</option>{board.labels.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}</select></label>
                <label className="field">Priority<select value={filter.priority} onChange={(e) => setFilter({ ...filter, priority: e.target.value })}><option value="">Any priority</option>{Object.entries(PRIORITIES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={filter.late} onChange={(e) => setFilter({ ...filter, late: e.target.checked })} /> Overdue only</label>
                <button className="btn small" data-close onClick={() => setFilter(NO_FILTER)}>Clear filters</button>
              </div>
            </Menu>
          </div>
        )}
      </div>
      {!online && <p className="offline" role="alert">Connection lost. Reconnecting, and the board will catch up when it's back.</p>}
      {board.role === 'viewer' && <p className="view-only">You're viewing this board. Ask an admin if you need to edit it.</p>}

      <main className="board-main">
        {view === 'board' && <Kanban {...state} visible={visible} onOpen={onOpen} act={act} addingTo={addingTo} setAddingTo={setAddingTo} />}
        {view === 'calendar' && <Calendar cards={cards} visible={visible} onOpen={onOpen} />}
        {view === 'insights' && <Insights board={board} cards={cards} />}
      </main>

      {openCard && <CardModal key={openCard._id} card={openCard} board={board} presence={presence} saveCard={saveCard} removeCard={removeCard} onClose={() => setParam('card', null)} />}
      {panel === 'people' && <PeopleModal board={board} act={act} setBoard={setBoard} onClose={() => setPanel(null)} />}
      {panel === 'settings' && <SettingsModal board={board} act={act} onClose={() => setPanel(null)} />}
      {panel === 'activity' && <ActivityModal board={board} onClose={() => setPanel(null)} />}
    </div>
  );
}
