import { useEffect, useRef, useState } from 'react';
import { Link2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { OutwardEntry } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Textarea } from './ui/textarea';
import { usePartyVisibility } from './PartySelect';

interface Props {
  saleCustomers: ReadonlyMap<string, { is_active: boolean }>;
  entry: OutwardEntry;
  customer: string;
  item?: string;
  onLinked: (saleIds: string[]) => void;
}

interface DirectBill {
  id: string;
  bill_serial_no: string;
  sale_date: string;
  customer_id: string;
  customer: string;
  amount: number;
  versions: Record<string, string>;
  lines: { item: string; item_id: string; quantity: number; mill: string; vehicle: string | null }[];
}

function BillDetails({ bill }: { bill: DirectBill }) {
  return <span className="block text-sm">
    <strong>#{bill.bill_serial_no} · {bill.customer} · ₹{bill.amount.toLocaleString('en-IN')}</strong>
    <span className="block">{bill.sale_date}</span>
    {bill.lines.map((line, i) => <span key={i} className="block">
      {line.item} · {line.quantity} kg · {line.mill} · {line.vehicle || 'No vehicle'}
    </span>)}
  </span>;
}

const vehicle = (value?: string | null) => value?.toUpperCase().replace(/[\s-]/g, '');

async function reviewDispatch(entry: OutwardEntry) {
  // Use server timestamps for the confirmation, even when the list is offline-cached.
  const { data: row, error } = await supabase.from('outward_entries')
    .select('updated_at,serial_no,entry_date,customer_id,item_id,net_weight,loading_place,lorry_no,is_completed,is_posted,ledger_transaction_id')
    .eq('id', entry.id).single();
  if (error) throw error;
  if (!row.is_completed || !row.is_posted || !row.ledger_transaction_id ||
      row.customer_id !== entry.customer_id || row.item_id !== entry.item_id ||
      row.serial_no !== entry.serial_no || row.ledger_transaction_id !== entry.ledger_transaction_id) {
    throw new Error('Dispatch changed. Refresh Bills Management before continuing.');
  }
  return { row };
}

export function LinkDirectBill({ entry, customer, item, onLinked, saleCustomers }: Props) {
  const visibility = usePartyVisibility('customer');
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Awaited<ReturnType<typeof reviewDispatch>>>();
  const [sale, setSale] = useState<DirectBill>();
  const [bills, setBills] = useState<DirectBill[]>();
  const page = bills?.slice(0, 20).filter(b => visibility.includes(saleCustomers.get(b.customer_id)));
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const { toast } = useToast();
  const row = review?.row;
  const differences = sale && row ? [
    sale.customer_id !== row.customer_id && 'customer',
    sale.sale_date !== row.entry_date && 'date',
    sale.lines.some(l => l.item_id !== row.item_id) && 'item',
    sale.lines.some(l => l.mill !== row.loading_place) && 'loading place',
    sale.lines.some(l => vehicle(l.vehicle) !== vehicle(row.lorry_no)) && 'vehicle',
    sale.lines.reduce((sum, l) => sum + l.quantity, 0) !== row.net_weight && 'quantity',
  ].filter(Boolean) : [];

  useEffect(() => {
    if (!open || !review || sale) return;
    let active = true;
    setBills(undefined);
    setError('');
    const timer = setTimeout(async () => {
      const result = await supabase.rpc('list_direct_bills_for_link', { p_search: search, p_offset: offset });
      if (!active) return;
      if (result.error) {
        setError(result.error.code === 'PGRST202' ? 'The direct bill update is pending on this database.' : result.error.message);
      } else {
        setBills(result.data as unknown as DirectBill[]);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [open, review, sale, search, offset]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setReview(undefined);
    setSale(undefined);
    setBills(undefined);
    setSearch('');
    setOffset(0);
    setReason('');
    setError('');
    reviewDispatch(entry).then(result => {
      if (active) setReview(result);
    }).catch(err => {
      if (active) setError(err.message || 'Could not load bills. Check your connection.');
    });
    return () => { active = false; };
  }, [open, entry]);

  async function link() {
    if (!review || !sale || !reason.trim() || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await supabase.rpc('link_posted_outward_to_direct_bill', {
        p_outward_id: entry.id, p_sale_id: sale.id, p_reason: reason.trim(),
        p_outward_updated_at: review.row.updated_at, p_versions: sale.versions,
      });
      if (result.error) throw result.error;
      setOpen(false);
      toast({ title: 'Outward #' + entry.serial_no + ' linked to bill ' + sale.bill_serial_no,
        description: 'Kooli remains posted. The original dispatch is retained.' });
      onLinked(Object.keys(sale.versions));
    } catch (err) {
      setError(err instanceof Object && 'message' in err ? String(err.message) : 'Check your connection and refresh before retrying.');
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return <Dialog open={open} onOpenChange={value => { if (!lock.current) setOpen(value); }}>
    <DialogTrigger asChild>
      <Button size="sm" variant="outline"><Link2 className="mr-1 h-4 w-4" />Link direct bill</Button>
    </DialogTrigger>
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Link Outward #{entry.serial_no} to a direct bill</DialogTitle>
        <DialogDescription>This permanent link removes the dispatch from pending sales. Kooli stays posted and the bill amount stays the same.</DialogDescription>
      </DialogHeader>
      {!review && !error && <p role="status">Checking current records…</p>}
      {review && <>
        <div className="rounded-md bg-muted p-3 text-sm">
          <strong>{customer} · {item}</strong>
          <p>{review.row.entry_date} · {review.row.loading_place}</p>
          <p>{review.row.lorry_no} · {review.row.net_weight} kg</p>
        </div>
        {!sale ? <>
          <input className="w-full rounded-md border bg-background px-3 py-2 text-sm" type="search"
            aria-label="Search all direct bills" placeholder="Search bill number, customer, vehicle or mill"
            value={search} onChange={e => { setSearch(e.target.value); setOffset(0); }} />
          {visibility.checkbox}
          {!bills && !error && <p role="status">Loading direct bills…</p>}
          {bills && <>
            {!page?.length && <p>No matching direct bills on this page.</p>}
            <div className="max-h-[35vh] space-y-2 overflow-y-auto">
              {page?.map(bill => <button type="button" key={bill.id}
                className="w-full rounded-md border p-3 text-left hover:bg-muted"
                onClick={() => setSale(bill)}><BillDetails bill={bill} />{visibility.suffix(saleCustomers.get(bill.customer_id))}</button>)}
            </div>
            {(offset > 0 || bills.length > 20) && <div className="flex items-center justify-between">
              <Button size="sm" variant="outline" disabled={!offset} onClick={() => setOffset(offset - 20)}>Previous</Button>
              <span>Page {offset / 20 + 1}</span>
              <Button size="sm" variant="outline" disabled={bills.length <= 20} onClick={() => setOffset(offset + 20)}>Next</Button>
            </div>}
          </>}
        </> : <>
            <div className="rounded-md border p-3">
              <BillDetails bill={sale} />
              <Button variant="link" disabled={saving} className="h-auto p-0" onClick={() => {
                setSale(undefined); setReason(''); setError('');
              }}>Choose another bill</Button>
            </div>
            {differences.length > 0 && <p className="rounded-md border border-amber-500 p-3 text-sm" role="status">
              Review differences in {differences.join(', ')}. Both records will keep their original details.
            </p>}
            <label className="text-sm font-medium">Reason for correction
              <Textarea required maxLength={500} disabled={saving} value={reason} onChange={e => setReason(e.target.value)} />
            </label>
          </>}
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={!sale || !reason.trim() || saving} onClick={link}>
          {saving ? 'Linking…' : sale ? 'Confirm link to bill ' + sale.bill_serial_no : 'Confirm link'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
