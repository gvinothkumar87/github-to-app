import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { reportPages } from '@/lib/exports/reportPages';
import { buildFYPrefix } from '@/utils/financialYear';

type NoteKind = 'debit' | 'credit';
type History = { note_no: string | null };

// Number uniqueness spans parties and mills. The history views also reserve cancelled numbers.
export async function loadNoteNumber(kind: NoteKind, mill: string, date: Date) {
  if (!mill) throw new Error('Select a mill');
  const { data: settings, error } = await supabase.from('company_settings')
    .select('start_debit_note_no,debit_note_prefix,debit_note_digits,debit_note_financial_year_in_serial,start_credit_note_no,credit_note_prefix,credit_note_digits,credit_note_financial_year_in_serial')
    .eq('location_code', mill).eq('is_active', true).single();
  if (error) throw error;

  const base = settings[`${kind}_note_prefix`] || '';
  const prefix = settings[`${kind}_note_financial_year_in_serial`]
    ? buildFYPrefix(base, date) + '-' : base;
  const digits = settings[`${kind}_note_digits`] || 3;
  let next = settings[`start_${kind}_note_no`] || 1;
  let query = supabase.from(`${kind}_note_numbers` as const).select('note_no');
  if (prefix) query = query.ilike('note_no', prefix + '%');
  const history = await reportPages<History>(query.order('note_no'));
  if (history.error) throw history.error;

  // SQL LIKE does not support digit classes. Match the entire suffix here,
  // so plain numbers, prefixed series and financial years stay separate.
  const normalized = prefix.toLowerCase();
  for (const { note_no } of history.data) {
    if (!note_no?.toLowerCase().startsWith(normalized)) continue;
    const suffix = note_no.slice(prefix.length);
    if (/^\d+$/.test(suffix)) next = Math.max(next, Number(suffix) + 1);
  }
  return prefix ? prefix + String(next).padStart(digits, '0') : String(next);
}

export function useNoteNumber(kind: NoteKind, mill: string, date: Date) {
  const query = useQuery({
    queryKey: ['note-number', kind, mill, date.toDateString()],
    enabled: !!mill,
    queryFn: () => loadNoteNumber(kind, mill, date),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: 1,
  });
  return {
    previewNoteNo: query.isError ? 'Number unavailable' : query.data ?? '',
    refreshNumber: query.refetch,
  };
}
