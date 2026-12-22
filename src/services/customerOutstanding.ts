import { supabase } from '@/integrations/supabase/client';
import { reportPages } from '@/lib/exports/reportPages';

// Same opening balance and legacy reference deduplication as Customer Ledger.
export async function customerOutstanding(customerId: string) {
  const [customer, entries] = await Promise.all([
    supabase.from('customers').select('opening_balance').eq('id', customerId).single(),
    reportPages(supabase.from('customer_ledger')
      .select('reference_id,transaction_type,debit_amount,credit_amount')
      .eq('customer_id', customerId).order('created_at').order('id')),
  ]);
  if (customer.error || entries.error) throw customer.error || entries.error;
  const seen = new Set<string>();
  let balance = Number(customer.data.opening_balance || 0);
  for (const entry of entries.data) {
    const key = entry.transaction_type + ':' + entry.reference_id;
    if (entry.reference_id && seen.has(key)) continue;
    seen.add(key);
    balance += Number(entry.debit_amount) - Number(entry.credit_amount);
  }
  return balance;
}
