import { supabase } from '@/integrations/supabase/client';
import { COMPANY_SETTINGS_PUBLIC_COLUMNS } from '@/types/company';

// Only invoice rendering and the settings editor need the image payload.
const withLogo = `${COMPANY_SETTINGS_PUBLIC_COLUMNS},invoice_logo` as const;

export async function invoiceLocations(location?: string) {
  const read = async <T extends typeof withLogo | typeof COMPANY_SETTINGS_PUBLIC_COLUMNS>(columns: T) => {
    let query = supabase.from('company_settings').select(columns);
    if (location) query = query.eq('location_code', location).eq('is_active', true);
    return query.order('location_name');
  };
  const result = await read(withLogo);
  if (result.error && ['42703', 'PGRST204'].includes(result.error.code) &&
      result.error.message.includes('invoice_logo')) {
    // Older databases can still print and edit existing fields before rollout.
    return read(COMPANY_SETTINGS_PUBLIC_COLUMNS);
  }
  return result;
}
