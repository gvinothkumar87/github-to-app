import { usePageAccessVersion } from './usePageAccessVersion';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminCheck } from '@/hooks/useAdminCheck';
import { supabase } from '@/integrations/supabase/client';

export interface AccessiblePage {
    page_id: string;
    page_name: string;
    page_route: string;
    description: string;
}

export const usePageAccess = () => {
    const { user } = useAuth();
    const { isAdmin, loading: checkingRole } = useAdminCheck();
    const userId = user?.id;
    const version = usePageAccessVersion(userId);
    const query = useQuery({
        queryKey: ['page-access', userId, isAdmin, version.data],
        enabled: !!userId && version.isSuccess,
        gcTime: 30 * 60_000,
        staleTime: Infinity,
        retry: 2,
        queryFn: async ({ signal }): Promise<AccessiblePage[]> => {
            const { data, error } = await supabase.rpc('get_user_accessible_pages', {
                _user_id: userId!
            }).abortSignal(signal);
            if (error) throw error;
            return data ?? [];
        },
    });
    const accessiblePages = version.isError || query.isError ? [] : query.data ?? [];
    const loading = !!userId && (checkingRole || version.isLoading || query.isLoading);

    const checkAccess = (path: string): boolean => {
        if (!userId || loading) return false;
        if (isAdmin) return true;

        // Normalize path to remove trailing slashes or handle sub-routes if necessary
        // For now, exact match or check if the page route is contained.

        // Check if any accessible page route matches the start of the path
        // e.g. /bills matches /bills/create
        const hasAccess = accessiblePages.some(page =>
            path === page.page_route || path.startsWith(`${page.page_route}/`)
        );

        return hasAccess;
    };

    return { accessiblePages, loading, checkAccess, isAdmin };
};
