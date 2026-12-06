import { getLiveReadClient, useLiveRevision } from '@/integrations/powersync/runtime';
import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { CompanySetting, COMPANY_SETTINGS_PUBLIC_COLUMNS } from '@/types/company';

export const useLocations = () => {
    const liveRevision = useLiveRevision(['company_settings']);
    const [locations, setLocations] = useState<CompanySetting[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        const fetchLocations = async () => {
            try {
                const { data, error } = await getLiveReadClient()
                    .from('company_settings')
                    .select(COMPANY_SETTINGS_PUBLIC_COLUMNS)
                    .eq('is_active', true)
                    .order('location_name');

                if (error) throw error;

                setLocations(data as CompanySetting[]);
            } catch (err: any) {
                console.error('Error fetching locations:', err);
                setError(err);
            } finally {
                setLoading(false);
            }
        };

        fetchLocations();
    }, [liveRevision]);

    return { locations, loading, error };
};
