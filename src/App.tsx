import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { Home as HomeIcon, PlusCircle, Heart, Sparkles, History as HistoryIcon, Users } from 'lucide-react';
import Matches from './pages/Matches';
import History from './pages/History';
import HomePage from './pages/Home';
import Submit from './pages/Submit';
import Rate from './pages/Rate';
import { CreateGroup, GroupSettings, JoinGroup } from './pages/Groups';
import { GroupApiContext } from './context/GroupContext';
import { createGroupApi, groupApi, type Group } from './lib/api';
import { auth, startSignIn } from './lib/auth';

const navItems = [
  { path: '/', label: 'Home', Icon: HomeIcon },
  { path: '/submit', label: 'Add a name', Icon: PlusCircle },
  { path: '/rate', label: 'Vote', Icon: Heart },
  { path: '/matches', label: 'Matches', Icon: Sparkles },
  { path: '/history', label: 'History', Icon: HistoryIcon },
  { path: '/groups', label: 'Groups', Icon: Users },
];

function Layout() {
  const session = auth.useSession();
  const { pathname, search } = useLocation();
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  async function logIn() {
    setSigningIn(true);
    setError('');
    try {
      const destination = new URL(window.location.href);
      destination.searchParams.delete('sign-in');
      const failure = new URL(destination);
      failure.searchParams.set('sign-in', 'failed');
      await startSignIn(destination.href, failure.href);
    } catch (error) {
      setError((error as Error).message);
      setSigningIn(false);
    }
  }

  return (
    <div className="nomen min-h-screen bg-canvas font-sans text-ink">
      <header className="sticky top-0 z-10 border-b border-line bg-surface px-4 py-3 shadow-sm">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3">
          <Link to="/" className="text-xl font-bold tracking-tight text-ink">Nomen</Link>
          {session.data && <nav aria-label="Main navigation" className="flex gap-1">
            {navItems.map(({ path, label, Icon }) => (
              <Link key={path} to={path} aria-label={label} aria-current={pathname === path ? 'page' : undefined}
                className="rounded-full p-2 text-muted hover:bg-hover hover:text-ink"><Icon size={22} /></Link>
            ))}
          </nav>}
        </div>
      </header>
      {session.isPending ? <p role="status" className="mx-auto max-w-md p-4 text-muted">Checking your session…</p>
        : session.data ? <SignedIn key={session.data.user.id} name={session.data.user.name} />
          : <main className="welcome mx-auto max-w-xl space-y-6 px-6">
            <h1 className="font-bold">Find the perfect name together.</h1>
            <p className="text-muted">{pathname === '/join' ? 'Log in to accept your group invitation.' : 'Vote on names and see which ones your group likes.'}</p>
            {(error || session.error || new URLSearchParams(search).has('sign-in')) &&
              <p role="alert" className="text-app-accent">{error || (session.error?.status === 503
                ? 'Sign-in is unavailable on this deployment.' : 'Could not sign in. Try again.')}</p>}
            <button type="button" onClick={logIn} disabled={signingIn || session.error?.status === 503}
              className="rounded-lg border border-control bg-app-brand px-6 py-3 font-semibold text-onbrand hover:bg-brandhover disabled:opacity-60">
              {signingIn ? 'Opening sign-in…' : 'Log in'}
            </button>
          </main>}
    </div>
  );
}

function SignedIn({ name }: { name: string }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [selectedId, setSelectedId] = useState(() => localStorage.getItem('nomen-group'));
  const [error, setError] = useState('');
  const group = groups?.find(({ id }) => id === selectedId) ?? groups?.[0];
  const groupId = group?.id;
  const api = useMemo(() => groupId ? createGroupApi(groupId) : null, [groupId]);

  useEffect(() => {
    let current = true;
    groupApi.list().then(
      (data) => { if (current) setGroups(data); },
      (error: Error) => { if (current) setError(error.message); },
    );
    return () => { current = false; };
  }, []);

  function selectGroup(id: string) {
    localStorage.setItem('nomen-group', id);
    setSelectedId(id);
  }

  async function logOut() {
    setError('');
    try {
      const { error } = await auth.signOut();
      if (error) throw new Error(error.message);
    } catch (error) {
      setError((error as Error).message);
    }
  }

  const settings = (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Your groups</h1>
      {group && <GroupSettings key={group.id} group={group} />}
      <CreateGroup onCreated={(created) => {
        setGroups((current) => [...(current ?? []), created]);
        selectGroup(created.id);
      }} />
    </div>
  );

  return (
    <main className="mx-auto max-w-md space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted">{name}</span>
        <button type="button" className="font-medium text-app-accent" onClick={logOut}>Log out</button>
      </div>
      {error && <p role="alert" className="text-sm text-app-accent">{error}</p>}
      {group && <label className="flex items-center gap-2 font-medium">
        Voting group
        <select value={group.id} onChange={(event) => selectGroup(event.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-control bg-surface px-2 py-1 text-ink">
          {groups?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      <GroupApiContext.Provider value={api} key={groupId}>
        <Routes>
          <Route path="/join" element={<JoinGroup onJoined={async (id) => {
            setGroups(await groupApi.list());
            selectGroup(id);
          }} />} />
          <Route path="/groups" element={groups ? settings : !error && <p role="status">Loading groups…</p>} />
          {api && <>
            <Route path="/" element={<HomePage />} />
            <Route path="/submit" element={<Submit />} />
            <Route path="/rate" element={<Rate />} />
            <Route path="/matches" element={<Matches />} />
            <Route path="/history" element={<History />} />
          </>}
          <Route path="*" element={groups ? settings : !error && <p role="status">Loading groups…</p>} />
        </Routes>
      </GroupApiContext.Provider>
    </main>
  );
}

export default function App() {
  return <BrowserRouter><Layout /></BrowserRouter>;
}
