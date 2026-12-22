import { Plus, Trash2 } from 'lucide-react';
import './settlement-entry.css';
import { customerOutstanding } from '@/services/customerOutstanding';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ExcelReport } from '@/lib/exports/reportExcel';
import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { reportPages } from '@/lib/exports/reportPages';
import {
  calculate,
  kinds,
  modes,
  money,
  paise,
  statementLines,
  statementPaise,
  taxPeriod,
  type Line,
  type Settlement,
} from '@/lib/settlement';
import { loadNoteNumber } from '@/hooks/useNoteNumber';
import { useAdminCheck } from '@/hooks/useAdminCheck';
import { validateBillSequence } from '@/utils/billValidation';
import { Button } from './ui/button';
import { ExcelButton } from './ExcelButton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

const today = () => format(new Date(), 'yyyy-MM-dd');
const field = 'block w-full rounded-md border bg-background p-2 text-sm font-normal min-w-0';
const panel = 'rounded-lg border bg-card p-4 space-y-3';
type EntryLine = Line & { input?: string; increase?: boolean };
const statuses = ['Pending', 'Matched', 'Mismatch', 'Not reflected', 'Claimed'];
const message = (error: unknown) => String((error as Error)?.message || error);
type Party = { id: string; name_english: string; code: string };
function Label({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium space-y-1 min-w-0">
      <span>{name}</span>
      {children}
    </label>
  );
}
function Summary({ rows }: { rows: Record<string, number> }) {
  return (
    <dl className="divide-y tabular-nums text-sm">
      {Object.entries(rows).map(([key, value]) => (
        <div key={key} className="flex justify-between gap-3 py-2 last:font-bold last:text-primary">
          <dt>{key}</dt>
          <dd>{money(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
async function fetchBills(customer: string) {
  const result = await reportPages(
    supabase
      .from('sales')
      .select(
        'id,customer_id,sale_date,bill_serial_no,loading_place,quantity,base_amount,gst_amount,total_amount,lorry_no,updated_at,items(name_english,gst_percentage),outward_entries!sales_outward_entry_id_fkey(lorry_no)'
      )
      .eq('customer_id', customer)
      .not('bill_serial_no', 'is', null)
      .order('sale_date', { ascending: false })
      .order('id')
  );
  if (result.error) throw result.error;
  return result.data!;
}
type Sale = Awaited<ReturnType<typeof fetchBills>>[number];

export function SettlementTabs({ children }: { children: ReactNode }) {
  const { isAdmin } = useAdminCheck();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.has('sale') ? 'new' : 'normal');
  const register = useQuery({
    queryKey: ['sales-settlements'],
    enabled: isAdmin && tab !== 'normal',
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const result = await reportPages(
        supabase.from('sales_settlements').select('*').order('created_at', { ascending: false }).order('id')
      );
      if (result.error) throw result.error;
      return result.data!;
    },
  });
  if (!isAdmin) return <>{children}</>;
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="flex h-auto flex-wrap justify-start">
        <TabsTrigger value="normal">Credit note</TabsTrigger>
        <TabsTrigger value="new">Sales settlement</TabsTrigger>
        <TabsTrigger value="register">Settlements</TabsTrigger>
        <TabsTrigger value="expenses">Expenses</TabsTrigger>
        <TabsTrigger value="tds">TDS receivable</TabsTrigger>
      </TabsList>
      <TabsContent value="normal">{children}</TabsContent>
      {tab !== 'normal' && (
        <div className="my-2 space-y-2">
          {register.error ? (
            <div role="alert">
              Settlement service unavailable. {message(register.error)}{' '}
              <Button onClick={() => register.refetch()}>Retry</Button>
            </div>
          ) : !register.data ? (
            'Loading settlements…'
          ) : tab === 'new' ? (
            <NewSettlement
              rows={register.data}
              params={params}
              saved={() => {
                register.refetch();
                setTab('register');
              }}
            />
          ) : (
            <Register key={tab} tab={tab} rows={register.data} refresh={() => register.refetch()} />
          )}
        </div>
      )}
    </Tabs>
  );
}

function NewSettlement({
  params,
  rows,
  saved,
}: {
  params: URLSearchParams;
  rows: Settlement[];
  saved: () => void;
}) {
  const [customer, setCustomer] = useState(params.get('customer') || '');
  const [sale, setSale] = useState(params.get('sale') || '');
  const parties = useQuery({
    queryKey: ['settlement-parties'],
    queryFn: async () => {
      const [c, s] = await Promise.all([
        reportPages<Party>(
          supabase.from('customers').select('id,name_english,code').order('name_english').order('id')
        ),
        reportPages<Party>(
          supabase
            .from('suppliers')
            .select('id,name_english,code')
            .eq('is_active', true)
            .order('name_english')
            .order('id')
        ),
      ]);
      if (c.error || s.error) throw c.error || s.error;
      return { customers: c.data!, suppliers: s.data! };
    },
  });
  const bills = useQuery({
    queryKey: ['settlement-bills', customer],
    enabled: !!customer,
    queryFn: () => fetchBills(customer),
  });
  const selected = bills.data?.find((b) => b.id === sale);
  const group =
    bills.data?.filter(
      (b) => b.sale_date === selected?.sale_date && b.bill_serial_no === selected?.bill_serial_no
    ) || [];
  const previous = rows.find((r) => !r.reversed_at && r.customer_id === customer);
  const existing = rows.find((r) => !r.reversed_at && r.sale_ids.includes(sale));
  const party = parties.data?.customers.find((c) => c.id === customer);
  return (
    <>
      <section className="settlement-entry">
        <div className="bill-select">
          <Label name="Customer">
            <select
              className={field}
              value={customer}
              onChange={(e) => {
                setCustomer(e.target.value);
                setSale('');
              }}
            >
              <option value="">Choose customer</option>
              {parties.data?.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_english} · {c.code}
                </option>
              ))}
            </select>
          </Label>
          <Label name="Bill no. · date · item">
            <select
              className={field}
              disabled={!customer}
              value={sale}
              onChange={(e) => setSale(e.target.value)}
            >
              <option value="">{bills.isFetching ? 'Loading…' : 'Choose bill'}</option>
              {bills.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bill_serial_no} · {b.sale_date} · {b.items?.name_english}
                </option>
              ))}
            </select>
          </Label>
        </div>
        {(parties.error || bills.error) && <p role="alert">{message(parties.error || bills.error)}</p>}
        {existing && <p>Already settled under {existing.reference}. See Settlements to review or reverse.</p>}
      </section>
      {selected && party && !existing && (
        <Editor
          key={sale}
          a={selected}
          group={group}
          customer={party.name_english}
          suppliers={parties.data!.suppliers}
          previous={previous}
          saved={saved}
        />
      )}
    </>
  );
}

function Editor({
  a,
  group,
  customer,
  suppliers,
  previous,
  saved,
}: {
  a: Sale;
  group: Sale[];
  customer: string;
  suppliers: Party[];
  previous?: Settlement;
  saved: () => void;
}) {
  const balance = useQuery({
    queryKey: ['settlement-outstanding', a.customer_id],
    queryFn: () => customerOutstanding(a.customer_id),
    staleTime: 0,
  });
  const gross = paise(group.reduce((n, x) => n + Number(x.total_amount), 0));
  const quantity = group.reduce((n, x) => n + Number(x.quantity), 0);
  const vehicle = a.lorry_no || a.outward_entries?.lorry_no || '';
  const tax =
    a.base_amount && a.gst_amount != null
      ? Math.round((a.gst_amount * 10000) / a.base_amount) / 100
      : Number(a.items?.gst_percentage || 0);
  const [taxMode, setMode] = useState('CGST + SGST');
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [approved, setApproved] = useState(false);
  const [rounding, setRound] = useState(true);
  const [rate, setRate] = useState(String(previous?.detail.rate ?? 0.1));
  const [tdsDate, setTdsDate] = useState('');
  const [tan, setTan] = useState(previous?.detail.tan || '');
  const [category, setCategory] = useState(previous?.detail.category || 'Purchase of goods');
  const [tdsText, setTds] = useState('');
  const [busy, setBusy] = useState(false);
  const [direct, setDirect] = useState(true);
  const [printed, setPrinted] = useState({ beforeTax: '', unloading: '', tds: '', payable: '' });
  const beforeTax = statementPaise(printed.beforeTax);
  const unloading = statementPaise(printed.unloading);
  const printedTds = statementPaise(printed.tds);
  const payable = statementPaise(printed.payable);
  const splitReady = beforeTax !== null && unloading !== null;
  const ready = splitReady && printedTds !== null && payable !== null;
  const quality = splitReady ? beforeTax - unloading : 0;
  const [lines, setLines] = useState<EntryLine[]>([
    { kind: 'Quality', mode: 'before', amount: 0 },
    { kind: 'Unload & weighment', mode: 'after', amount: 0 },
  ]);
  const actual = direct
    ? splitReady
      ? statementLines(beforeTax, unloading)
      : []
    : lines
        .filter((l) => l.amount !== 0)
        .map((l) => {
          const line = { ...l };
          delete line.input;
          delete line.increase;
          return line;
        });
  const tds = direct ? printedTds ?? 0 : paise(tdsText);
  const totals = calculate(gross, tax, taxMode, actual, tds, rounding);
  const { base, after, gst, note, kind, net, adjust } = totals;
  const mismatch = direct && ready && payable !== net;
  const incomplete = direct && !ready;
  const documentLabel = kind === 'debit' ? 'Debit note' : kind === 'credit' ? 'Credit note' : 'No note';
  const suggested = Math.round(((gross - note - after) * Number(rate)) / 100);
  const needsApproval = actual.some((l) => l.mode === 'before' && !kinds.slice(0, 3).includes(l.kind));
  function update(i: number, change: Partial<EntryLine>) {
    setApproved(false);
    setLines(
      lines.map((l, j) => {
        if (i !== j) return l;
        const next = { ...l, ...change };
        if (next.unit && next.unit !== 'Fixed') {
          const units =
            next.unit === 'MT'
              ? quantity / 1000
              : next.unit === 'KG'
              ? quantity
              : next.unit === 'bag'
              ? Number(next.bags || 0)
              : 1;
          next.amount = paise(units * Number(next.unitRate || 0));
        }
        return next;
      })
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (incomplete || mismatch) return toast.error('Check the printed amounts and net payable.');
    if (net + adjust < 0 || Math.abs(note) + after + tds <= 0)
      return toast.error('Check adjustments against invoice total.');
    if (
      !window.confirm(
        'Post ' +
          reference +
          ' for ' +
          a.bill_serial_no +
          '? ' +
          (kind ? documentLabel + ' ' + money(Math.abs(note)) : 'No note') +
          '. Expected payment ' +
          money(net) +
          '. No bank receipt will be created.'
      )
    )
      return;
    setBusy(true);
    try {
      let noteNo: string | null = null;
      if (kind) {
        noteNo = await loadNoteNumber(kind, a.loading_place, parseISO(date));
        const history = await reportPages(
          supabase
            .from(kind === 'debit' ? 'debit_notes' : 'credit_notes')
            .select('note_no,note_date')
            .order('id')
        );
        if (history.error) throw history.error;
        const check = validateBillSequence(
          noteNo,
          date,
          history.data!.map((x) => ({ bill_serial_no: x.note_no, sale_date: x.note_date }))
        );
        if (!check.isValid) throw new Error(check.errorEn || check.error);
      }
      const { error } = await supabase.rpc('post_sales_settlement', {
        p: {
          sale: a.id,
          version: group
            .map((x) => x.updated_at)
            .sort()
            .pop(),
          gross,
          quantity,
          customer,
          vehicle,
          item: a.items?.name_english || '',
          date,
          reference,
          remarks,
          lines: actual,
          ...(direct ? { statement: { beforeTax, unloading, payable } } : {}),
          taxMode,
          tax,
          approved,
          rounding,
          tds,
          rate: Number(rate),
          tdsDate: tdsDate || date,
          category,
          tan,
          noteNo,
          note,
          net,
        },
      });
      if (error) throw error;
      toast.success(noteNo ? documentLabel + ' ' + noteNo + ' and settlement posted' : 'Settlement posted');
      saved();
    } catch (error) {
      toast.error(message(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="settlement-entry">
      <fieldset disabled={busy} className="min-w-0">
        <div className="bill-strip">
          <strong>{a.loading_place}</strong>
          <span>{vehicle || 'No vehicle'}</span>
          <span>{quantity} kg</span>
          <span>GST {tax}%</span>
          <span className="ml-auto">
            Customer balance{' '}
            {balance.data != null ? money(paise(balance.data)) : balance.error ? 'Unavailable' : '…'}
          </span>
          <strong>Bill {money(gross)}</strong>
        </div>
        {group.length > 1 && <p>Whole bill total. The note applies to the selected item only.</p>}
        <div className="entry-meta">
          <Label name="Settlement reference">
            <input
              required
              maxLength={80}
              placeholder="Customer note / reference no."
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Label>
          <Label name="Date">
            <input
              type="date"
              required
              min={a.sale_date}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Label>
          <Label name="GST">
            <select
              value={taxMode}
              onChange={(e) => {
                setMode(e.target.value);
                setApproved(false);
              }}
            >
              <option>CGST + SGST</option>
              <option>IGST</option>
            </select>
          </Label>
          <Label name="Remarks">
            <input placeholder="Optional" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </Label>
        </div>
        <div className="entry-tools" role="group" aria-label="Entry method">
          <h3>Settlement entry</h3>
          {['From statement', 'Manual adjustments'].map((label, i) => (
            <Button
              key={label}
              type="button"
              variant="outline"
              aria-pressed={direct === (i === 0)}
              onClick={() => {
                setDirect(i === 0);
                setApproved(false);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        {direct ? (
          <section className="statement-fields">
            <p>
              Copy the customer’s debit note total before tax, including unloading. Enter 0 for any missing
              charge.
            </p>
            <div className="statement-amounts">
              {(
                [
                  ['beforeTax', 'Debit Note Total Amount Before Tax'],
                  ['unloading', 'Unload & Weighment'],
                  ['tds', 'Less TDS Amount'],
                  ['payable', 'Net Payable'],
                ] as const
              ).map(([key, label]) => (
                <Label key={key} name={label + ' ₹'}>
                  <input
                    required
                    inputMode="decimal"
                    placeholder="0.00"
                    value={printed[key]}
                    aria-invalid={!!printed[key] && statementPaise(printed[key]) === null}
                    onChange={(e) => {
                      setPrinted({ ...printed, [key]: e.target.value });
                      if (key === 'beforeTax' || key === 'unloading') setApproved(false);
                    }}
                  />
                  {!!printed[key] && statementPaise(printed[key]) === null && (
                    <small className="block text-red-700">
                      Enter a positive amount or zero, up to 2 decimals.
                    </small>
                  )}
                </Label>
              ))}
            </div>
            {splitReady && (
              <div className="statement-result" aria-live="polite">
                <span>
                  Quality / weight {quality < 0 ? 'premium' : 'deduction'}{' '}
                  <strong>{money(Math.abs(quality))}</strong>
                </span>
                <span>
                  Unloading included <strong>{money(unloading)}</strong>
                </span>
                {a.base_amount != null && (
                  <span>
                    Bran amount <strong>{money(paise(a.base_amount) - quality)}</strong>
                  </span>
                )}
              </div>
            )}
            {ready &&
              (mismatch ? (
                <p role="alert" className="text-red-700">
                  Net payable differs by {money(Math.abs(net - payable))}. Check the bill, figures and
                  rounding. Use manual adjustments for other charges.
                </p>
              ) : (
                <p className="font-medium text-emerald-700">Net payable matches the statement.</p>
              ))}
          </section>
        ) : (
          <>
            <div className="entry-tools">
              <h3>Adjustments</h3>
              {previous && (
                <Button
                  variant="ghost"
                  title="Replace current rows with the last categories and per-weight rates"
                  type="button"
                  onClick={() => {
                    setLines(
                      previous.detail.lines.map((l) => {
                        const unit = l.unit === 'MT' || l.unit === 'KG' ? l.unit : 'Fixed';
                        return {
                          kind: l.kind,
                          mode: l.mode,
                          unit,
                          unitRate: l.unitRate,
                          amount:
                            unit === 'Fixed'
                              ? 0
                              : paise((Number(l.unitRate) * quantity) / (unit === 'MT' ? 1000 : 1)),
                        };
                      })
                    );
                    setApproved(false);
                    setMode(previous.detail.taxMode);
                  }}
                >
                  Reuse last rates
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => setLines([...lines, { kind: 'Freight', mode: 'after', amount: 0 }])}
              >
                <Plus size={15} /> Add row
              </Button>
            </div>
            <div className="adjustments">
              <div className="adjust-row adjust-head" aria-hidden="true">
                <span>Particulars</span>
                <span>Adjustment</span>
                <span>Basis</span>
                <span>Amount / rate ₹</span>
                <span>Voucher / remarks</span>
                <span className="text-right">Total ₹</span>
                <span />
              </div>
              {lines.map((l, i) => {
                const price = kinds.slice(0, 3).includes(l.kind);
                const byRate = !!l.unit && l.unit !== 'Fixed';
                const input = byRate ? l.unitRate || '' : l.input ?? (l.amount / 100 || '').toString();
                const add = price && (l.increase ?? Number(input) < 0);
                const changeValue = (value: string, increase: boolean) => {
                  const magnitude = value.replace(/^-/, '');
                  const signed = increase && magnitude ? '-' + magnitude : magnitude;
                  update(
                    i,
                    byRate
                      ? { unitRate: signed, increase }
                      : { input: signed, amount: paise(signed), increase }
                  );
                };
                return (
                  <div className="adjust-row" role="group" aria-label={'Adjustment ' + (i + 1)} key={i}>
                    <Label name="Particulars">
                      <select
                        value={l.kind}
                        onChange={(e) => {
                          const kind = e.target.value as Line['kind'];
                          update(i, {
                            kind,
                            mode: kinds.slice(0, 3).includes(kind) ? 'before' : 'after',
                            supplier: undefined,
                            unit: 'Fixed',
                            unitRate: undefined,
                            bags: undefined,
                            input: '',
                            increase: false,
                            amount: 0,
                          });
                        }}
                      >
                        {kinds.map((k) => (
                          <option key={k} value={k}>
                            {k === 'Freight' ? 'Lorry rent / freight' : k}
                          </option>
                        ))}
                      </select>
                    </Label>
                    <Label name="Adjustment">
                      {price ? (
                        <select
                          value={add ? 'add' : 'deduct'}
                          onChange={(e) => changeValue(input, e.target.value === 'add')}
                        >
                          <option value="deduct">Deduct</option>
                          <option value="add">Add</option>
                        </select>
                      ) : (
                        <select
                          value={l.mode}
                          onChange={(e) =>
                            update(i, { mode: e.target.value as Line['mode'], supplier: undefined })
                          }
                        >
                          {Object.entries(modes).map(([key, value]) => (
                            <option key={key} value={key}>
                              {key === 'payable' ? 'Payable' : value}
                            </option>
                          ))}
                        </select>
                      )}
                    </Label>
                    <div className="entry-pair">
                      <Label name="Basis">
                        <select
                          value={l.unit || 'Fixed'}
                          onChange={(e) =>
                            update(i, { unit: e.target.value, input: '', unitRate: '', bags: '', amount: 0 })
                          }
                        >
                          {['Fixed', 'MT', 'KG', 'bag', 'vehicle'].map((k) => (
                            <option key={k} value={k}>
                              {k === 'Fixed' ? k : 'Per ' + k}
                            </option>
                          ))}
                        </select>
                      </Label>
                      {l.unit === 'bag' && (
                        <input
                          type="number"
                          required
                          min="1"
                          placeholder="Bags"
                          aria-label="Bag count"
                          value={l.bags || ''}
                          onChange={(e) => update(i, { bags: e.target.value })}
                        />
                      )}
                    </div>
                    <Label name={byRate ? '₹ per ' + l.unit : 'Amount ₹'}>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step={byRate ? '0.0001' : '.01'}
                        required={byRate}
                        value={input.replace(/^-/, '')}
                        placeholder="0.00"
                        onChange={(e) =>
                          changeValue(e.target.value, add || (price && e.target.value.startsWith('-')))
                        }
                      />
                    </Label>
                    <div className="entry-pair entry-memo">
                      {l.mode === 'payable' && (
                        <select
                          required
                          aria-label="Transporter / supplier"
                          value={l.supplier || ''}
                          onChange={(e) => update(i, { supplier: e.target.value })}
                        >
                          <option value="">Supplier</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name_english} · {s.code}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        aria-label="Voucher / remarks"
                        required={l.kind === 'Other' || l.mode === 'payable'}
                        value={l.memo || ''}
                        placeholder={
                          l.mode === 'payable'
                            ? 'Voucher no.'
                            : l.kind === 'Other'
                            ? 'Description'
                            : 'Remarks'
                        }
                        onChange={(e) => update(i, { memo: e.target.value })}
                      />
                    </div>
                    <strong className={l.amount < 0 ? 'text-emerald-700' : 'text-foreground'}>
                      {l.amount < 0 ? '+' : l.amount > 0 ? '−' : ''}
                      {money(Math.abs(l.amount))}
                    </strong>
                    <button
                      type="button"
                      className="entry-delete"
                      title="Remove row"
                      aria-label={'Remove ' + l.kind}
                      onClick={() => {
                        setLines(lines.filter((_, j) => j !== i));
                        setApproved(false);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="entry-hint">
              Enter each charge once. If unloading is listed separately, exclude it from Quality.
            </p>
          </>
        )}
        {needsApproval && (
          <label className="block text-sm rounded-md bg-amber-50 text-amber-950 p-3">
            <input
              type="checkbox"
              required
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />{' '}
            I have confirmed the GST treatment of these expenses. They will not be posted again as separate
            expenses.
          </label>
        )}

        <details key={direct ? 'printed' : 'manual'} open={!direct} className="tds-options">
          <summary>
            {direct ? 'TDS details · ' + (tdsDate || date) + ' · ' + rate + '%' : 'TDS receivable'}
          </summary>
          <div className="entry-tds">
            <Label name="TDS %">
              <input
                type="number"
                min="0"
                max="100"
                step="0.001"
                required={tds > 0}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
            </Label>
            {!direct && (
              <>
                <Label name="TDS deducted ₹">
                  <input
                    type="number"
                    min="0"
                    step=".01"
                    placeholder="0.00"
                    value={tdsText}
                    onChange={(e) => setTds(e.target.value)}
                  />
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  disabled={suggested <= 0}
                  onClick={() => setTds((suggested / 100).toFixed(2))}
                >
                  Use {money(suggested)}
                </Button>
              </>
            )}
            <Label name="Deduction date">
              <input
                type="date"
                required
                value={tdsDate || date}
                onChange={(e) => setTdsDate(e.target.value)}
              />
            </Label>
            <Label name="Customer TAN">
              <input
                value={tan}
                placeholder="Optional"
                onChange={(e) => setTan(e.target.value.toUpperCase())}
              />
            </Label>
            <Label name="TDS category">
              <input required={tds > 0} value={category} onChange={(e) => setCategory(e.target.value)} />
            </Label>
          </div>
        </details>
        {tds > 0 && tds !== suggested && (
          <p className="entry-hint">
            TDS differs from the estimate by {money(tds - suggested)}. Check the statement.
          </p>
        )}
        <div className="entry-totals">
          <div>
            <span>{base < 0 ? 'Increase' : 'Reduction'} before GST</span>
            <strong>{money(Math.abs(base))}</strong>
          </div>
          <div>
            <span>{base < 0 ? 'GST added' : 'GST reduction'}</span>
            <strong>{money(Math.abs(gst))}</strong>
          </div>
          <div>
            <span>{kind ? documentLabel + ' incl. GST' : 'No note'}</span>
            <strong>{money(Math.abs(note))}</strong>
          </div>
          <div>
            <span>After GST</span>
            <strong>{money(after)}</strong>
          </div>
          <div>
            <span>TDS</span>
            <strong>{money(tds)}</strong>
          </div>
          <label>
            <span>
              <input type="checkbox" checked={rounding} onChange={(e) => setRound(e.target.checked)} /> Round
              off
            </span>
            <strong>{money(adjust)}</strong>
          </label>
        </div>
        <div className="entry-footer">
          <div>
            <span>Expected payment</span>
            <strong aria-live="polite">
              {direct && (!splitReady || printedTds === null) ? '—' : money(net)}
            </strong>
          </div>
          <small>Before advances and receipts</small>
          <Button
            disabled={
              busy || incomplete || mismatch || net + adjust < 0 || Math.abs(note) + after + tds === 0
            }
          >
            {busy ? 'Saving…' : 'Post settlement'}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

function Register({ rows, tab, refresh }: { rows: Settlement[]; tab: string; refresh: () => void }) {
  const [search, setSearch] = useState('');
  const [year, setYear] = useState('');
  const [quarter, setQuarter] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const tds = tab === 'tds',
    expenses = tab === 'expenses';
  const period = (r: Settlement) => taxPeriod(tds && r.tds_date ? r.tds_date : r.date);
  const charges = (r: Settlement) => r.detail.lines.filter((l) => !kinds.slice(0, 3).includes(l.kind));
  const filtered = rows.filter((r) => {
    if (status === 'Reversed' ? !r.reversed_at : r.reversed_at || (status && r.tds_status !== status))
      return false;
    if ((tds && !r.tds_date) || (expenses && !charges(r).length)) return false;
    return (
      (!year || period(r).year === year) &&
      (!quarter || period(r).quarter === quarter) &&
      [
        r.bill,
        r.reference,
        r.mill,
        r.detail.customer,
        r.detail.vehicle,
        r.detail.tan,
        r.detail.category,
        r.note_no,
        ...r.detail.lines.map((l) => l.kind),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    );
  });
  const total = (fn: (r: Settlement) => number) => filtered.reduce((n, r) => n + fn(r), 0);
  const title = tds ? 'TDS receivable' : expenses ? 'Customer-paid charges' : 'Sales settlements';
  async function review(r: Settlement, action: string) {
    const remark = window.prompt(
      action === 'Reverse'
        ? 'Reverse settlement, linked note and all non-cash postings? Enter reason (1–50 characters).'
        : 'Mark ' + action + ' · Enter statement or ITR reference / remarks'
    );
    if (remark === null) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('review_sales_settlement', {
        p_id: r.id,
        p_action: action,
        p_remark: remark,
        p_version: r.history.length,
      });
      if (error) throw error;
      await refresh();
      toast.success('Review saved');
    } catch (error) {
      toast.error(message(error));
    } finally {
      setBusy(false);
    }
  }
  function report() {
    return {
      rows: filtered.flatMap<ExcelReport['rows'][number]>((r) => {
        const d = r.detail;
        const common = {
          Customer: d.customer,
          Mill: r.mill,
          Bill: r.bill,
          'Bill date': r.bill_date,
          Vehicle: d.vehicle,
          Reference: r.reference,
          Date: r.date,
          'Tax year': period(r).year,
          Quarter: period(r).quarter,
          'Credit note': d.note > 0 ? r.note_no : null,
          'Debit note': d.note < 0 ? r.note_no : null,
          Reversed: r.reversed_at,
        };
        if (expenses)
          return charges(r).map((l) => ({
            ...common,
            Category: l.kind,
            Treatment: modes[l.mode],
            'Amount ₹': l.amount / 100,
            'Supplier ID': l.supplier,
            Remarks: l.memo,
          }));
        return [
          {
            ...common,
            'Invoice ₹': d.gross / 100,
            'Before GST ₹': d.base / 100,
            'Credit note ₹': Math.max(0, d.note) / 100,
            'Debit note ₹': Math.max(0, -d.note) / 100,
            'After GST ₹': d.after / 100,
            'Deduction date': r.tds_date,
            TAN: d.tan,
            Category: d.category,
            'Rate %': d.rate,
            'TDS ₹': d.tds / 100,
            Status: r.tds_date ? r.tds_status : '',
            'Round off ₹': d.adjust / 100,
            'Expected ₹': d.net / 100,
            Remarks: d.remarks,
            History: r.history.map((h) => h.action + ' ' + h.at + ' ' + h.remark).join(' / '),
          },
        ];
      }),
    };
  }
  return (
    <section className={panel}>
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="font-semibold">
          {title} · {filtered.length} bills
        </h2>
        <ExcelButton title={title} disabled={!filtered.length} report={report} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input
          className={field}
          aria-label="Find bills"
          placeholder="Customer, bill, mill, TAN, vehicle…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className={field}
          aria-label="Tax year"
          value={year}
          onChange={(e) => setYear(e.target.value)}
        >
          <option value="">All years</option>
          {[...new Set(rows.map((r) => period(r).year))]
            .sort()
            .reverse()
            .map((y) => (
              <option key={y}>{y}</option>
            ))}
        </select>
        <select
          className={field}
          aria-label="Quarter"
          value={quarter}
          onChange={(e) => setQuarter(e.target.value)}
        >
          <option value="">All quarters</option>
          {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => (
            <option key={q}>{q}</option>
          ))}
        </select>
        <select
          className={field}
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Active records</option>
          {tds && statuses.map((s) => <option key={s}>{s}</option>)}
          <option>Reversed</option>
        </select>
      </div>
      <Summary
        rows={
          tds
            ? {
                'Pending or unresolved': total((r) =>
                  ['Matched', 'Claimed'].includes(r.tds_status) ? 0 : r.detail.tds
                ),
                'Matched, unclaimed': total((r) => (r.tds_status === 'Matched' ? r.detail.tds : 0)),
                Claimed: total((r) => (r.tds_status === 'Claimed' ? r.detail.tds : 0)),
                'TDS deducted': total((r) => r.detail.tds),
              }
            : expenses
            ? Object.fromEntries(
                Object.entries(modes).map(([key, name]) => [
                  name,
                  total((r) =>
                    charges(r)
                      .filter((l) => l.mode === key)
                      .reduce((n, l) => n + l.amount, 0)
                  ),
                ])
              )
            : {
                'Credit notes': total((r) => Math.max(0, r.detail.note)),
                'Debit notes': total((r) => Math.max(0, -r.detail.note)),
                TDS: total((r) => r.detail.tds),
                'Expected before receipts': total((r) => r.detail.net),
              }
        }
      />
      {filtered.length === 0 && <p>No matching settlements.</p>}
      {filtered.map((r) => {
        const d = r.detail;
        return (
          <details key={r.id} className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer">
              {r.bill} · {d.customer} · {tds ? r.tds_date : r.date} ·{' '}
              <strong>
                {tds
                  ? money(d.tds) + ' · ' + r.tds_status
                  : expenses
                  ? money(charges(r).reduce((n, l) => n + l.amount, 0))
                  : money(d.net)}
              </strong>
            </summary>
            <div className="mt-3 space-y-3">
              <p>
                {r.reference} · {r.mill} · {d.vehicle} · {d.item} · {d.quantity} kg ·{' '}
                {r.note_no ? (d.note < 0 ? 'Debit note ' : 'Credit note ') + r.note_no : 'No note'}
              </p>
              <p>{d.remarks}</p>
              {d.statement && (
                <p>
                  Customer debit note before tax {money(d.statement.beforeTax)} · Printed net payable{' '}
                  {money(d.statement.payable)}
                </p>
              )}
              {(expenses ? charges(r) : d.lines).map((l, i) => (
                <p key={i}>
                  {l.kind} · {modes[l.mode]} · {money(l.amount)} {l.memo} {l.supplier}
                </p>
              ))}
              {!expenses && (
                <Summary
                  rows={{
                    Invoice: d.gross,
                    [d.note < 0 ? 'Debit note incl. GST' : d.note > 0 ? 'Credit note incl. GST' : 'No note']:
                      Math.abs(d.note),
                    'After GST': d.after,
                    TDS: d.tds,
                    'Round off': d.adjust,
                    'Expected before receipts': d.net,
                  }}
                />
              )}
              {r.tds_date && (
                <p>
                  {d.category} · {d.rate}% · TAN {d.tan || '—'} · {r.tds_date} · {r.tds_status}
                </p>
              )}
              {r.history.map((h, i) => (
                <p key={i}>
                  {h.at} · {h.action} · {h.remark}
                </p>
              ))}
              {!r.reversed_at && tds && (
                <Label name="Reconcile against tax statement">
                  <select
                    className={field}
                    disabled={busy}
                    value={r.tds_status}
                    onChange={(e) => review(r, e.target.value)}
                  >
                    {statuses.map((s) => (
                      <option
                        key={s}
                        disabled={s === 'Claimed' && !['Matched', 'Claimed'].includes(r.tds_status)}
                      >
                        {s}
                      </option>
                    ))}
                  </select>
                </Label>
              )}
              {!r.reversed_at && tab === 'register' && (
                <Button variant="destructive" disabled={busy} onClick={() => review(r, 'Reverse')}>
                  Reverse settlement
                </Button>
              )}
            </div>
          </details>
        );
      })}
    </section>
  );
}
