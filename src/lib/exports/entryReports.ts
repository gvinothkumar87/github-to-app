import type { InwardEntry, OutwardEntry, Receipt, LanguageContextType } from '@/types';
import { excelDate } from './reportExcel';

export function entryReport(entries: (InwardEntry | OutwardEntry)[], name: LanguageContextType['getDisplayName']) {
  return { rows: entries.map(e => {
    const party = 'supplier_id' in e ? e.suppliers : e.customers;
    return { Date: excelDate(e.entry_date), Entry: e.serial_no, Party: party && name(party),
      Item: e.items && name(e.items), 'Lorry no': e.lorry_no, Mill: e.loading_place,
      'Full kg': 'full_weight' in e ? e.full_weight : e.load_weight,
      'Empty kg': e.empty_weight, 'Net kg': e.net_weight, Status: e.is_completed ? 'Completed' : 'Pending' };
  }) };
}

export function receiptReport(entries: Pick<Receipt, 'receipt_date'|'receipt_no'|'customer_id'|'amount'|'payment_method'|'remarks'>[], name: (id: string) => string) {
  return { rows: entries.map(r => ({ Date: excelDate(r.receipt_date), 'Receipt no': r.receipt_no,
    Customer: name(r.customer_id), 'Amount (₹)': r.amount, Method: r.payment_method, Remarks: r.remarks })) };
}
