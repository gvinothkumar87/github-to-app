import { supabase } from '@/integrations/supabase/client';

export const mamulReference = (loadId: string) => `github-to-app123:mamul:${loadId}`;

export function calculateMamul(rate: number | null | undefined, netKg: number) {
  const amount = (rate ?? 0) * netKg / 1000;
  if (!Number.isFinite(amount) || (rate ?? 0) < 0 || netKg < 0) {
    throw new Error('Mamul rate and net weight must be valid non-negative numbers.');
  }
  return Math.round(amount * 100) / 100;
}

export async function checkMamulReceipt(loadId: string, amount: number) {
  const { data, error } = await supabase.from('transactions')
    .select('id, amount, user_id, created_by, type, date')
    .eq('external_reference', mamulReference(loadId)).maybeSingle();
  if (error) throw new Error(error.message);
  if (data && Number(data.amount) !== amount) {
    throw new Error(`Mamul receipt already posted for ₹${data.amount}. This load calculates ₹${amount}. Reconcile the receipt in Cash Ledger.`);
  }
  return data;
}

export interface MamulReceipt {
  loadId: string;
  amount: number;
  userId: string;
  netKg: number;
}

export async function prepareMamulReceipt(loadId: string, itemId: string, netKg: number) {
  const { data: item, error } = await supabase.from('items').select('mamul').eq('id', itemId).single();
  if (error) throw new Error(error.message);
  const amount = calculateMamul(item.mamul, netKg);
  await checkMamulReceipt(loadId, amount);
  if (!amount) return null;
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('Sign in to record the Mamul receipt.');
  return { loadId, amount, userId: user.id, netKg };
}

export async function postMamulReceipt({ loadId, amount, userId, netKg }: MamulReceipt) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || user?.id !== userId) throw new Error('Sign in as the user who saved the load to retry its Mamul receipt.');

  const { data: load, error: loadError } = await supabase.from('outward_entries')
    .select('entry_date, serial_no, net_weight, is_completed').eq('id', loadId).maybeSingle();
  if (loadError) throw new Error(loadError.message);
  if (!load?.is_completed || load.net_weight == null || Math.abs(Number(load.net_weight) - netKg) > 0.005) {
    throw new Error('The saved load weight could not be confirmed in Supabase. Retry after the load syncs.');
  }

  const verifyReceipt = (receipt: { id?: string; amount?: number; user_id?: string; created_by?: string; type?: string; date?: string } | undefined) => {
    if (!receipt?.id) throw new Error('Cash Ledger did not return a transaction ID.');
    if (Number(receipt.amount) !== amount) {
      throw new Error(`Mamul receipt already posted for ₹${receipt.amount}. This load calculates ₹${amount}.`);
    }
    if (receipt.user_id !== userId || receipt.created_by !== userId || receipt.type !== 'income' || receipt.date !== load.entry_date) {
      throw new Error('The existing Mamul receipt has a different user, type, or date. Review it in Cash Ledger.');
    }
    return receipt.id;
  };

  const existing = await checkMamulReceipt(loadId, amount);
  if (existing) return verifyReceipt(existing);

  const [ledgers, admin, access] = await Promise.all([
    supabase.from('ledgers').select('id').ilike('name', 'Mamul').eq('is_archived', false),
    supabase.rpc('has_role', { _user_id: userId, _role: 'admin' }),
    supabase.from('user_ledger_access').select('ledger_id').eq('user_id', userId).eq('can_use_ledger', true),
  ]);
  const lookupError = ledgers.error ?? admin.error ?? (admin.data ? null : access.error);
  if (lookupError) throw new Error(lookupError.message);
  const permitted = ledgers.data?.filter(ledger => admin.data || access.data?.some(row => row.ledger_id === ledger.id)) ?? [];
  if (permitted.length === 0) throw new Error('No active Mamul ledger is available to this user in Cash Ledger.');
  if (permitted.length > 1) throw new Error('More than one active Mamul ledger is available to this user in Cash Ledger.');

  const { data, error } = await supabase.rpc('process_transaction', {
    p_amount: amount,
    p_description: `Mamul - Load ${load.serial_no || loadId}`,
    p_date: load.entry_date,
    p_user_id: userId,
    p_type: 'income',
    p_created_by: userId,
    p_ledger_id: permitted[0].id,
    p_attached_bill: null,
    p_transfer_to_user_id: null,
    p_source_ledger_id: null,
    p_external_reference: mamulReference(loadId),
  });
  if (error) {
    if (error.code === '23505') {
      const concurrent = await checkMamulReceipt(loadId, amount);
      if (concurrent) return verifyReceipt(concurrent);
    }
    throw new Error(error.message);
  }
  return verifyReceipt(Array.isArray(data) ? data[0] as Parameters<typeof verifyReceipt>[0] : undefined);
}
