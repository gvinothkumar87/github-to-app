import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

// One channel for all mounted menus, route guards and action checks in this app.
const watchers = new Map<string, { count: number; close: () => void }>();

export function usePageAccessVersion(userId?: string) {
  const client = useQueryClient();
  const version = useQuery({
    queryKey: ['page-access-version', userId],
    enabled: !!userId,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    retry: 2,
    queryFn: async ({ signal }) => {
      // The marker is absent until this account's first permission change.
      const { data, error } = await (supabase as SupabaseClient)
        .from('page_access_versions').select('version').eq('user_id', userId!)
        .abortSignal(signal).maybeSingle();
      if (error) throw error;
      return String(data?.version ?? 'initial');
    },
  });

  useEffect(() => {
    if (!userId) return;
    let watcher = watchers.get(userId);
    if (!watcher) {
      let active = true;
      let pending = false;
      let running = false;
      const queryKey = ['page-access-version', userId];
      const check = async () => {
        pending = true;
        if (running || !active) return;
        running = true;
        try {
          while (active && pending) {
            pending = false;
            // An initial read already in flight may predate this notification.
            const initialRead = client.isFetching({ queryKey }) && client.getQueryData(queryKey) === undefined;
            await client.refetchQueries({ queryKey, type: 'active' });
            if (initialRead) pending = true;
          }
        } finally {
          running = false;
        }
      };
      const channel = supabase.channel('page-version-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', {
          event: '*', schema: 'public', table: 'page_access_versions', filter: 'user_id=eq.' + userId,
        }, check)
        .subscribe(status => { if (status === 'SUBSCRIBED') void check(); });
      watcher = { count: 0, close: () => { active = false; void supabase.removeChannel(channel); } };
      watchers.set(userId, watcher);
    }
    watcher.count++;
    return () => {
      if (--watcher.count === 0) {
        watchers.delete(userId);
        watcher.close();
      }
    };
  }, [client, userId]);
  return version;
}
