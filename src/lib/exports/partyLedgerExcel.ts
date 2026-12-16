import type { Statement } from '@/components/CombinedPartyLedger';
import { supabase } from '@/integrations/supabase/client';
import { combinedLedgerDetails } from '@/services/combinedLedgerDetails';
import { excelDate } from './reportExcel';

interface LedgerRow {
  transaction_date: string; transaction_type: string; description?: string | null;
  debit_amount: number; credit_amount: number; balance: number;
  entry_date?: string; quantity?: number; rate?: number; source?: string;
}

export function ledgerReport(entries: LedgerRow[], party: string, opening: number, from = '', to = '') {
  const closing = entries[entries.length - 1]?.balance ?? opening;
  return {
    rows: entries.map(entry => ({
      'Entry date': excelDate(entry.entry_date), 'Bill date': excelDate(entry.transaction_date),
      Ledger: entry.source ?? party, Type: entry.transaction_type.replace(/_/g, ' '),
      'Description / Bill': entry.description, 'Quantity (kg)': entry.quantity, 'Rate (₹)': entry.rate,
      'Debit (₹)': entry.debit_amount, 'Credit (₹)': entry.credit_amount,
      'Balance (₹)': Math.abs(entry.balance), 'Dr / Cr': entry.balance > 0 ? 'Dr' : entry.balance < 0 ? 'Cr' : '',
    })),
    summary: { Party: party, From: excelDate(from), To: excelDate(to), Entries: entries.length,
      'Opening (₹)': opening, 'Total debit (₹)': entries.reduce((sum,e) => sum + e.debit_amount,0),
      'Total credit (₹)': entries.reduce((sum,e) => sum + e.credit_amount,0),
      'Closing (₹)': closing, 'Balance type': closing > 0 ? 'Receivable' : closing < 0 ? 'Payable' : 'Settled' },
  };
}

export async function combinedReport(role: 'customer' | 'supplier', id: string, from: string, to: string, shown: Statement) {
  const entries: LedgerRow[] = [];
  const seen = new Set<string>();
  const changed = 'The statement changed. Refresh the ledger and export again.';
  do {
    const {data,error} = await supabase.rpc('combined_party_statement', {
      p_role: role, p_id: id, p_from: from || null, p_to: to || null, p_offset: entries.length,
    });
    if (error) throw new Error(error.message);
    const page = data as unknown as Statement;
    if (!page || page.count !== shown.count || page.opening !== shown.opening || page.closing !== shown.closing ||
        page.debit !== shown.debit || page.credit !== shown.credit || page.customer_code !== shown.customer_code ||
        page.supplier_code !== shown.supplier_code || (!page.rows.length && entries.length < shown.count)) throw new Error(changed);
    for (const row of page.rows) {
      const key = row.source + row.id;
      if (seen.has(key)) throw new Error(changed);
      seen.add(key);
    }
    entries.push(...await combinedLedgerDetails(page.rows));
  } while (entries.length < shown.count);
  if (entries.length !== shown.count) throw new Error(changed);
  return ledgerReport(entries, shown.customer + ' (' + shown.customer_code + ') / ' +
    shown.supplier + ' (' + shown.supplier_code + ')', shown.opening, from, to);
}
