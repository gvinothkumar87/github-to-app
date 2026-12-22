import { splitNoteTotal } from '@/utils/notePrintTemplate';

type Props = {
  note?: { amount: number; gst_percentage?: number | null; settlement_base?: number | null };
  amount?: string;
  rate?: string;
  tamil?: boolean;
};

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function NoteBreakdown({ note, amount, rate, tamil }: Props) {
  if (!note && (!amount || !rate)) return null;
  const total = Number(note ? note.amount : amount);
  const percent = Number(note ? note.gst_percentage ?? 18 : rate);
  if (!Number.isFinite(total) || !Number.isFinite(percent) || percent < 0) return null;

  const taxable = note?.settlement_base ?? splitNoteTotal(total, percent).taxable;
  const included = total - taxable;
  return (
    <div className={note ? 'mt-1 text-xs text-muted-foreground' : 'flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-3 text-sm tabular-nums'}>
      <span>{tamil ? 'வரி விதிக்கப்படும் தொகை' : 'Taxable'} {money.format(taxable)}</span>
      {note && ' · '}
      <span>{tamil ? 'உள்ளடங்கிய GST' : 'Included GST'} ({percent}%) {money.format(included)}</span>
      {!note && <strong>{tamil ? 'மொத்தம்' : 'Total'} {money.format(total)}</strong>}
    </div>
  );
}
