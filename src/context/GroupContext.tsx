import { createContext, useContext } from 'react';
import type { createGroupApi } from '../lib/api';

type GroupApi = ReturnType<typeof createGroupApi>;
export const GroupApiContext = createContext<GroupApi | null>(null);

export function useGroupApi() {
  const api = useContext(GroupApiContext);
  if (!api) throw new Error('A voting group is required.');
  return api;
}
