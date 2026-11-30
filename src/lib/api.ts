export type Group = { id: string; name: string; role: 'owner' | 'member' };
type Vote = 'like' | 'dislike' | 'maybe';

async function request<T = unknown>(path: string, body?: object): Promise<T> {
  const response = await fetch(path, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(result?.error ?? 'Request failed. Try again.');
  }
  return response.json();
}

export const groupApi = {
  list: () => request<Group[]>('/api/groups'),
  create: (name: string) => request<Group>('/api/groups', { name }),
  join: (token: string) => request<{ groupId: string }>('/api/invites/accept', { token }),
};

export function createGroupApi(groupId: string) {
  const base = `/api/groups/${encodeURIComponent(groupId)}`;
  return {
    getMembers: () => request<Group[]>(`${base}/members`),
    invite: () => request<{ token: string }>(`${base}/invites`, {}),
    getNames: () => request(`${base}/names`),
    submitName: (name: string, gender: string) => request(`${base}/names`, { name, gender }),
    seed: () => request(`${base}/seed`, {}),
    vote: (nameId: string, vote: Vote) => request(`${base}/vote`, { nameId, vote }),
    getMatches: () => request(`${base}/matches`),
    getAlternatives: (name: string, gender: string) => request(`${base}/ai/alternatives`, { name, gender }),
    getVotes: () => request(`${base}/votes`),
    getSimilarVibes: (name: string, gender: string) => request(`${base}/ai/similar-vibes`, { name, gender }),
  };
}
