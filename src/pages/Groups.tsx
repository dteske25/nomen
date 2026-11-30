import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { createGroupApi, groupApi, type Group } from '../lib/api';

const fieldClass = 'w-full rounded-lg border border-control bg-canvas px-3 py-2 text-ink';
const buttonClass = 'rounded-lg border border-control bg-app-brand px-4 py-2 font-semibold text-onbrand hover:bg-brandhover disabled:opacity-60';

export function GroupSettings({ group }: { group: Group }) {
  const [members, setMembers] = useState<Group[] | null>(null);
  const [inviteUrl, setInviteUrl] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    createGroupApi(group.id).getMembers().then(
      (people) => { if (current) setMembers(people); },
      (error: Error) => { if (current) setError(error.message); },
    );
    return () => { current = false; };
  }, [group.id]);

  async function createInvite() {
    setCreating(true);
    setError('');
    setCopyStatus('');
    try {
      const { token } = await createGroupApi(group.id).invite();
      setInviteUrl(new URL(`/join#${token}`, window.location.origin).href);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopyStatus('Link copied.');
    } catch {
      setCopyStatus('Select the link to copy it manually.');
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <h2 className="text-xl font-semibold">{group.name}</h2>
      <h3 className="font-medium">Members</h3>
      {members && <ul className="space-y-1 text-muted">
        {members.map((member) => <li key={member.id}>{member.name}{member.role === 'owner' && ' (owner)'}</li>)}
      </ul>}
      {group.role === 'owner' && <>
        <p className="text-sm text-muted">Anyone with the link can join after signing in. Each link works once and expires in 7 days.</p>
        <button type="button" className={buttonClass} onClick={createInvite} disabled={creating}>
          {creating ? 'Creating link…' : inviteUrl ? 'Create another link' : 'Create invite link'}
        </button>
        {inviteUrl && <div className="space-y-2">
          <input className={fieldClass} aria-label="Invite link" readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} />
          <button type="button" className="font-medium text-app-accent" onClick={copyInvite}>Copy link</button>
          {copyStatus && <p role="status" className="text-sm text-muted">{copyStatus}</p>}
        </div>}
      </>}
      {error && <p role="alert" className="text-sm text-app-accent">{error}</p>}
    </section>
  );
}

export function CreateGroup({ onCreated }: { onCreated: (group: Group) => void }) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const group = await groupApi.create(name);
      setName('');
      onCreated(group);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={create} className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <h2 className="text-xl font-semibold">Create a group</h2>
      <label htmlFor="new-group" className="block font-medium">Group name</label>
      <input id="new-group" className={fieldClass} value={name} maxLength={80} required
        onChange={(event) => setName(event.target.value)} />
      <button className={buttonClass} disabled={saving || !name.trim()}>
        {saving ? 'Creating group…' : 'Create group'}
      </button>
      {error && <p role="alert" className="text-sm text-app-accent">{error}</p>}
    </form>
  );
}

export function JoinGroup({ onJoined }: { onJoined: (id: string) => Promise<void> }) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const token = hash.slice(1);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  async function join() {
    setJoining(true);
    setError('');
    try {
      const { groupId } = await groupApi.join(token);
      await onJoined(groupId);
      navigate('/', { replace: true });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setJoining(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <h1 className="text-2xl font-bold">Join a group</h1>
      {/^[a-f0-9]{64}$/.test(token) ? <button className={buttonClass} onClick={join} disabled={joining}>
        {joining ? 'Joining…' : 'Accept invitation'}
      </button> : <p role="alert">This invitation link is incomplete.</p>}
      {error && <p role="alert" className="text-sm text-app-accent">{error}</p>}
    </section>
  );
}
