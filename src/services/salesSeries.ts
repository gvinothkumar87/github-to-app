import { supabase } from '@/integrations/supabase/client';
import { reportPages } from '@/lib/exports/reportPages';
import { nextSalesSerial, type BillRecord } from '@/utils/billValidation';

export async function salesForValidation(serial: string) {
  const prefix = serial.match(/^(.*?)(\d+)$/)?.[1];
  let query = supabase.from('sales').select('bill_serial_no, sale_date, loading_place');
  if (prefix) query = query.like('bill_serial_no', prefix + '%');
  const { data, error } = await reportPages(query.order('id'));
  if (error) throw error;
  return data;
}

export async function generateSalesSerial(
  place: string, prefix: string, start: number, digits: number, offlineSales?: BillRecord[]
) {
  if (offlineSales && !navigator.onLine) {
    return nextSalesSerial(offlineSales, place, prefix, start, digits);
  }
  if (prefix) {
    const history = await reportPages(supabase.from('sales_bill_numbers')
      .select('bill_serial_no').like('bill_serial_no', prefix + '-%').order('bill_serial_no'));
    if (history.error) throw history.error;
    return nextSalesSerial([...history.data, ...(offlineSales ?? [])], place, prefix, start, digits);
  }

  // The combined numbers view omits location. Read only the location from cancellation snapshots.
  const [sales, cancelled] = await Promise.all([
    salesForValidation(''),
    reportPages(supabase.from('cancelled_bills')
      .select<string, Pick<BillRecord, 'bill_serial_no' | 'loading_place'>>(
        'bill_serial_no:bill_no,loading_place:snapshot->records->0->>loading_place'
      )
      .eq('bill_type', 'sale').order('id')),
  ]);
  if (cancelled.error) throw cancelled.error;
  return nextSalesSerial([...sales, ...cancelled.data, ...(offlineSales ?? [])], place, prefix, start, digits);
}
