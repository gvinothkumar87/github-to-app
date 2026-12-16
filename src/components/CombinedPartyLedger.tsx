import { LedgerBillLink } from '@/components/LedgerBillLink';
import { ExcelButton } from '@/components/ExcelButton';
import { combinedReport } from '@/lib/exports/partyLedgerExcel';
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Input } from './ui/input';
import type { PartyRole } from './usePartyRole';

export type Statement = {
  customer: string; customer_code: string; supplier: string; supplier_code: string;
  opening: number; closing: number; debit: number; credit: number; count: number;
  rows: {
    id: string; source: string; transaction_date: string; transaction_type: string;
    description: string | null; debit_amount: number; credit_amount: number; balance: number;
  }[];
};
const money = (value: number) => Math.abs(value).toLocaleString('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const balance = (value: number) => money(value) + (value > 0 ? ' receivable' : value < 0 ? ' payable' : '');

export function CombinedPartyLedger({role, id, from = '', to = ''}: {
  role: PartyRole; id: string; from?: string; to?: string;
}) {
  const [open,setOpen] = useState(false);
  const [start,setStart] = useState(from);
  const [end,setEnd] = useState(to);
  const [offset,setOffset] = useState(0);
  const [statement,setStatement] = useState<Statement>();
  const [error,setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    setStatement(undefined);
    setError('');
    if (start && end && start > end) {
      setError('The start date must be on or before the end date.');
      return;
    }
    async function fetchStatement() {
      const result = await supabase.rpc('combined_party_statement',{
        p_role: role, p_id: id, p_from: start || null, p_to: end || null, p_offset: offset,
      });
      if (!active) return;
      if (result.error) setError(result.error.message);
      else if (!result.data) setError('This party has no linked record. Edit the ' + role + ' and select “Both customer and supplier” to link it.');
      else setStatement(result.data as unknown as Statement);
    }
    void fetchStatement();
    return () => { active=false; };
  },[role,id,open,start,end,offset]);
  return <Dialog open={open} onOpenChange={value => {
    if (value) { setStart(from); setEnd(to); setOffset(0); setStatement(undefined); setError(''); }
    setOpen(value);
  }}>
    <DialogTrigger asChild><Button variant="outline" className="mb-3">Combined ledger · Sales &amp; purchases</Button></DialogTrigger>
    <DialogContent className="max-h-[92vh] w-[96vw] max-w-5xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Combined party ledger</DialogTitle>
        <DialogDescription>Sales and payments increase the net balance. Purchases and receipts reduce it.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label>From<Input type="date" value={start} onChange={e => {setStart(e.target.value); setOffset(0);}} /></label>
        <label>To<Input type="date" value={end} onChange={e => {setEnd(e.target.value); setOffset(0);}} /></label>
        <Button variant="outline" onClick={() => {setStart(''); setEnd(''); setOffset(0);}}>All dates</Button>
      </div>
      {error ? <p role="alert">{error}</p> : !statement ? <p role="status">Loading statement…</p> : <>
        <ExcelButton title="Combined ledger" report={() => combinedReport(role, id, start, end, statement)} />
        <div className="text-sm">
          <p>Customer · {statement.customer} ({statement.customer_code})</p>
          <p>Supplier · {statement.supplier} ({statement.supplier_code})</p>
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted p-3 text-sm md:grid-cols-4">
          <div>Opening balance<strong className="block">{balance(statement.opening)}</strong></div>
          <div>Total debit<strong className="block">{money(statement.debit)}</strong></div>
          <div>Total credit<strong className="block">{money(statement.credit)}</strong></div>
          <div>Net balance<strong className="block">{balance(statement.closing)}</strong></div>
        </div>
        <div className="max-h-[45vh] overflow-auto rounded-lg border">
          <table className="w-full text-left text-sm [&_td]:p-2 [&_th]:p-2">
            <thead className="sticky top-0 bg-muted"><tr>
              <th>Date</th><th>Type</th><th>Details</th><th className="text-right">Debit</th>
              <th className="text-right">Credit</th><th className="text-right">Balance</th><th>Action</th>
            </tr></thead>
            <tbody>{statement.rows.map(r => <tr key={r.source+r.id} className="border-t">
              <td className="whitespace-nowrap">{r.transaction_date.split('-').reverse().join('/')}</td>
              <td className="capitalize">{r.transaction_type.replace(/_/g,' ')}<div className="text-xs text-muted-foreground">{r.source}</div></td>
              <td><LedgerBillLink entry={r} /></td>
              <td className="text-right">{r.debit_amount ? money(r.debit_amount) : '—'}</td>
              <td className="text-right">{r.credit_amount ? money(r.credit_amount) : '—'}</td>
              <td className="text-right">{balance(r.balance)}</td>
              <td><LedgerBillLink entry={r} print /></td>
            </tr>)}
            {!statement.count && <tr><td colSpan={7}>No transactions in this period.</td></tr>}</tbody>
          </table>
        </div>
        {statement.count > 50 && <div className="flex items-center justify-between text-sm">
          <Button disabled={!offset} variant="outline" onClick={() => setOffset(offset-50)}>Previous</Button>
          {offset+1}–{offset+statement.rows.length} of {statement.count}
          <Button disabled={offset+50>=statement.count} variant="outline" onClick={() => setOffset(offset+50)}>Next</Button>
        </div>}
      </>}
    </DialogContent>
  </Dialog>;
}
