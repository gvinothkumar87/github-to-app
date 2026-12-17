import type { Item } from '@/types';
import type { Statement } from '@/components/CombinedPartyLedger';
import { supabase } from '@/integrations/supabase/client';

export const defaultItem: Item = {
  id: '',
  name_english: 'Product',
  name_tamil: undefined,
  code: 'N/A',
  unit: 'KG',
  unit_weight: 1,
  hsn_no: '',
  gst_percentage: 18,
  description_english: undefined,
  description_tamil: undefined,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};

// The statement supplies period totals and running balances. Look up only
// the references and printable documents for the current 50-row page.
type LedgerRow = Statement['rows'][number] & { reference_id?: string };
export async function combinedLedgerDetails(rows: LedgerRow[]) {
  async function references(source: 'Customer' | 'Supplier') {
    const ids = rows.filter(row => row.source === source && !row.reference_id).map(row => row.id);
    if (!ids.length) return new Map<string, string>();
    const table = source === 'Customer' ? 'customer_ledger' : 'supplier_ledger';
    const { data, error } = await supabase.from(table).select('id,reference_id').in('id', ids);
    if (error) throw error;
    return new Map(data.map(row => [row.id, row.reference_id] as const));
  }
  const [customers, suppliers] = await Promise.all([references('Customer'), references('Supplier')]);
  const reference = (row: LedgerRow) => row.reference_id ??
    (row.source === 'Customer' ? customers : suppliers).get(row.id);

  async function documents<T extends { id: string }>(type: string,
    fetch: (ids: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
    const ids = rows.filter(row => row.transaction_type === type).map(reference).filter((id): id is string => !!id);
    if (!ids.length) return new Map<string, T>();
    const { data, error } = await fetch(ids);
    if (error) throw error;
    return new Map((data ?? []).map(doc => [doc.id, doc] as const));
  }
  const [sales, purchases, receipts, payments, debitNotes, creditNotes] = await Promise.all([
    documents('sale', ids => supabase.from('sales')
      .select('*,customers(*),items(*),outward_entries!sales_outward_entry_id_fkey(*)').in('id', ids)),
    documents('purchase', ids => supabase.from('purchases')
      .select('*,suppliers(*),items(*),inward_entries!purchases_inward_entry_id_fkey(*)').in('id', ids)),
    documents('receipt', ids => supabase.from('receipts').select('id,receipt_no').in('id', ids)),
    documents('payment', ids => supabase.from('supplier_payments').select('id,payment_no').in('id', ids)),
    documents('debit_note', ids => supabase.from('debit_notes').select('*,customers(*),suppliers(*),items(*)').in('id', ids)),
    documents('credit_note', ids => supabase.from('credit_notes').select('*,customers(*),suppliers(*),items(*)').in('id', ids)),
  ]);

  return rows.map(row => {
    const id = reference(row) ?? '';
    const sale = row.transaction_type === 'sale' ? sales.get(id) : undefined;
    const purchase = row.transaction_type === 'purchase' ? purchases.get(id) : undefined;
    const debitNote = row.transaction_type === 'debit_note' ? debitNotes.get(id) : undefined;
    const creditNote = row.transaction_type === 'credit_note' ? creditNotes.get(id) : undefined;
    const noteSupplier = (debitNote ?? creditNote)?.suppliers;
    const customerDoc = sale ?? debitNote ?? creditNote;
    const bill = sale ?? purchase;
    const entry = sale?.outward_entries ?? purchase?.inward_entries;
    const number = bill?.bill_serial_no ?? debitNote?.note_no ?? creditNote?.note_no ??
      (row.transaction_type === 'receipt' ? receipts.get(id)?.receipt_no : payments.get(id)?.payment_no);
    const vehicle = sale?.lorry_no || entry?.lorry_no;
    const detail = bill?.items?.name_english
      ? [bill.items.name_english, vehicle && '(' + vehicle + ')'].filter(Boolean).join(' ')
      : row.description;
    const description = number && !detail?.includes(number)
      ? [detail, 'Bill ' + number].filter(Boolean).join(' - ') : detail;
    return {
      ...row, description, entry_date: entry?.entry_date, quantity: bill?.quantity, rate: bill?.rate,
      fullData: purchase?.suppliers && purchase.items
        ? { purchase, supplier: purchase.suppliers, item: purchase.items, inwardEntry: purchase.inward_entries }
        : customerDoc?.customers || noteSupplier
          ? { sale, debitNote, creditNote, customer: customerDoc.customers, supplier: noteSupplier, item: customerDoc.items ?? defaultItem, outwardEntry: sale?.outward_entries }
          : undefined,
    };
  });
}
