import { supabase } from '@/integrations/supabase/client';

export interface MobileReceiptInput {
  id: string;
  receipt_no: string;
  customer_id: string;
  amount: number;
  receipt_date: string;
  payment_method: string;
  remarks?: string;
  created_by: string;
}

export async function postMobileReceipt(input: MobileReceiptInput) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user || user.id !== input.created_by || !input.id) {
    throw new Error('Confirm the original receipt owner before syncing');
  }
  const { data, error } = await supabase.functions.invoke('create-customer-receipt', {
    body: {
      customer_id: input.customer_id,
      amount: Number(input.amount),
      receipt_date: input.receipt_date,
      payment_method: input.payment_method,
      remarks: input.remarks,
      request_id: 'sales-mobile:' + input.id,
      mobile_id: input.id.startsWith('offline-') ? null : input.id,
      mobile_number: input.receipt_no,
    },
  });
  if (error) throw error;
  if (!data?.success || !data.receipt?.id) throw new Error('Could not confirm receipt');
  return data.receipt;
}
