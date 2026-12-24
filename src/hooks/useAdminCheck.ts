import { usePageAccessVersion } from './usePageAccessVersion';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

export const useAdminCheck = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const version = usePageAccessVersion(userId);
  const query = useQuery({
    queryKey: ['sales-admin', userId, version.data],
    enabled: !!userId && version.isSuccess,
    gcTime: 30 * 60_000,
    staleTime: Infinity,
    retry: 2,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from('user_roles')
        .select('role').eq('user_id', userId!).eq('role', 'admin')
        .abortSignal(signal).maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });
  return { isAdmin: !version.isError && !query.isError && query.data === true, loading: !!userId && (version.isLoading || query.isLoading) };
};
