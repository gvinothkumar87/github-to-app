import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { usePageAccess } from '@/hooks/usePageAccess';
import { supabase } from '@/integrations/supabase/client';
import { combinedLedgerDetails } from '@/services/combinedLedgerDetails';
import { InvoiceGenerator } from './InvoiceGenerator';
import { PurchaseInvoiceGenerator } from './PurchaseInvoiceGenerator';
import { DebitNoteInvoiceGenerator } from './DebitNoteInvoiceGenerator';
import { CreditNoteInvoiceGenerator } from './CreditNoteInvoiceGenerator';

async function loadBill(source: string, id: string, directAccess: boolean) {
  const customer = source === 'customer';
  const table = customer ? 'customer_ledger' : 'supplier_ledger';
  const { data: row, error } = await supabase.from(table).select('*').eq('id', id).single();
  if (error || !row?.reference_id) throw new Error('Entry unavailable');

  // Cross-ledger previews are available only for parties in a combined statement.
  if (!directAccess) {
    const column = 'customer_id' in row ? 'customer_id' : 'supplier_id';
    const party = 'customer_id' in row ? row.customer_id : row.supplier_id;
    const link = await supabase.from('customer_supplier_links').select('customer_id')
      .eq(column, party).maybeSingle();
    if (link.error || !link.data) throw new Error('Linked party unavailable');
  }
  const [entry] = await combinedLedgerDetails([{ ...row, source: customer ? 'Customer' : 'Supplier' }]);
  const bill = entry.fullData;
  if (!bill || ('customer_id' in row
    ? bill.customer?.id !== row.customer_id
    : bill.supplier?.id !== row.supplier_id)) throw new Error('Bill unavailable');
  return bill;
}

const closeTab = () => window.close();

export function LedgerBillPreview() {
  const { source, id } = useParams();
  const { user, loading } = useAuth();
  const { checkAccess, loading: checking } = usePageAccess();
  const customer = checkAccess('index:customer-ledger');
  const supplier = checkAccess('index:purchase-supplier-ledger') || checkAccess('/supplier-ledger');
  const direct = source === 'customer' ? customer : supplier;
  const allowed = !!user && (customer || supplier) && (source === 'customer' || source === 'supplier');
  const { data, isPending } = useQuery({
    queryKey: ['ledger-bill', user?.id, source, id, direct],
    enabled: !loading && !checking && allowed,
    queryFn: () => loadBill(source, id, direct),
    retry: false,
  });

  if (loading || checking || (allowed && isPending)) return <p className="p-6">Loading bill…</p>;
  if (!allowed || !data) return <p role="alert" className="p-6">Bill unavailable. Check your connection and ledger access, then refresh this tab.</p>;
  const common = { item: data.item, onClose: closeTab };
  if (data.purchase) return <PurchaseInvoiceGenerator {...common} purchase={data.purchase}
    supplier={data.supplier} inwardEntry={data.inwardEntry} />;
  if (data.sale) return <InvoiceGenerator {...common} sale={data.sale}
    customer={data.customer} outwardEntry={data.outwardEntry} />;
  if (data.debitNote) return <DebitNoteInvoiceGenerator {...common} debitNote={data.debitNote} customer={data.customer ?? data.supplier} />;
  return <CreditNoteInvoiceGenerator {...common} creditNote={data.creditNote} customer={data.customer ?? data.supplier} />;
}
