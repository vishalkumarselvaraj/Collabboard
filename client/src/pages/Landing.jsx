import { Link } from 'react-router-dom';
import { CalendarDays, ChartNoAxesColumn, Check, Kanban, Minus } from 'lucide-react';
import { useSession } from '../lib/session.jsx';
import { Avatar, Logo } from '../components/ui.jsx';
import DemoButtons from '../components/DemoButtons.jsx';
import HeroBoard from '../components/HeroBoard.jsx';

const RIGHTS = [
  ['See the board and its activity', 1, 1, 1, 1],
  ['Add, edit and move cards', 1, 1, 1, 0],
  ['Comment and mention people', 1, 1, 1, 0],
  ['Change lists, labels and limits', 1, 1, 0, 0],
  ['Invite and remove people', 1, 1, 0, 0],
  ['Choose admins, delete the board', 1, 0, 0, 0],
];
const TEAM = [
  ['Owner', { name: 'Meera Iyer', color: 'marigold' }],
  ['Admin', { name: 'Arjun Rao', color: 'sky' }],
  ['Member', { name: 'Sara Khan', color: 'rose' }],
  ['Viewer', { name: 'Dev Patel', color: 'leaf' }],
];

export default function Landing() {
  const { user } = useSession();
  return (
    <div className="landing">
      <div className="hero">
        <header className="site-head">
          <Logo />
          <nav>
            {user ? <Link className="btn accent" to="/boards">Your boards</Link> : (
              <><Link className="link-light" to="/login">Log in</Link><Link className="btn accent" to="/register">Create account</Link></>
            )}
          </nav>
        </header>
        <div className="hero-copy">
          <h1>Watch the work move while you talk about it</h1>
          <div>
            <p>CollabBoard is a kanban board for small teams. You see who is here, which card they have open, and every change as it happens.</p>
            <Link className="btn accent large" to={user ? '/boards' : '/register'}>{user ? 'Open your boards' : 'Create a free board'}</Link>
          </div>
        </div>
        <div className="hero-stage"><HeroBoard /></div>
      </div>

      <main>
        <section className="try" id="demo">
          <div>
            <h2>Try it as someone on the team</h2>
            <p>Pick a person to open their sample board. Use a second browser as someone else to see both cursors.</p>
          </div>
          <DemoButtons />
        </section>

        <section className="split">
          <div className="split-copy">
            <h2>Two people can edit the same card safely</h2>
            <p>If a teammate saves first, you see their text next to yours and choose which to keep. Nothing gets overwritten without you knowing.</p>
          </div>
          <div className="merge-demo" aria-hidden="true">
            <div className="ring c-sky"><Avatar user={TEAM[1][1]} /><p>Keep the order open for <mark>10 minutes</mark> after a timeout.</p></div>
            <div className="ring c-rose"><Avatar user={TEAM[2][1]} /><p>Keep the order open for <mark>an hour</mark> after a timeout.</p></div>
          </div>
        </section>

        <section className="views">
          <h2>One set of cards, three ways to look at them</h2>
          <ul>
            <li><Kanban /><h3>Board</h3><p>Drag cards between lists. Set a limit on a list and it tells you when too much is in progress.</p></li>
            <li><CalendarDays /><h3>Calendar</h3><p>Due dates by month, with late cards marked, so you can spot a crowded week early.</p></li>
            <li><ChartNoAxesColumn /><h3>Insights</h3><p>What got finished each day, who has the most open work, and how long a card usually takes.</p></li>
          </ul>
        </section>

        <section className="rights">
          <h2>Everyone gets the right amount of access</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th scope="col">What they can do</th>{TEAM.map(([role, u]) => <th scope="col" key={role}><Avatar user={u} />{role}</th>)}</tr></thead>
              <tbody>
                {RIGHTS.map(([what, ...cells]) => (
                  <tr key={what}><th scope="row">{what}</th>{cells.map((yes, i) => (
                    <td key={TEAM[i][0]}>{yes ? <Check aria-label="Yes" /> : <Minus className="no" aria-label="No" />}</td>
                  ))}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="site-foot">
        <h2>Start with a blank board or a template</h2>
        <Link className="btn accent large" to={user ? '/boards' : '/register'}>{user ? 'Open your boards' : 'Create a free board'}</Link>
      </footer>
    </div>
  );
}
