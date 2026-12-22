export const kinds = [
  'Quality',
  'Weight',
  'Rate',
  'Unload & weighment',
  'Unloading',
  'Weighment',
  'Freight',
  'Loading',
  'Other',
] as const;
export const modes = { before: 'Before GST', after: 'After GST', payable: 'Existing supplier payable' };
export type Line = {
  kind: (typeof kinds)[number];
  mode: keyof typeof modes;
  amount: number;
  supplier?: string;
  memo?: string;
  unit?: string;
  unitRate?: string;
  bags?: string;
};
export type Settlement = {
  id: string;
  customer_id: string;
  bill: string;
  bill_date: string;
  mill: string;
  sale_ids: string[];
  date: string;
  reference: string;
  note_id: string | null;
  note_no: string | null;
  tds_date: string | null;
  tds_status: string;
  reversed_at: string | null;
  history: { action: string; remark: string; actor: string; at: string }[];
  detail: {
    statement?: { beforeTax: number; unloading: number; payable: number };
    gross: number;
    quantity: number;
    tax: number;
    taxMode: string;
    lines: Line[];
    base: number;
    note: number;
    after: number;
    tds: number;
    category: string;
    rate: number;
    tan: string;
    net: number;
    adjust: number;
    vehicle: string;
    item: string;
    customer: string;
    remarks: string;
    approved: boolean;
  };
};
export const paise = (value: number | string) =>
  Math.sign(Number(value)) * Math.round((Math.abs(Number(value)) + Number.EPSILON) * 100);
export const money = (value: number) =>
  (value / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });

// Printed statements use both Indian and international digit grouping.
export function statementPaise(text: string): number | null {
  const value = text.trim().replace(/^(?:₹|Rs\.?)\s*/i, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.replace(/,/g, '').split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}

// The debit note total already includes unloading. A negative residual is a premium.
export function statementLines(beforeTax: number, unloading: number): Line[] {
  const lines: Line[] = [
    { kind: 'Quality', mode: 'before', amount: beforeTax - unloading, memo: 'Quality / weight difference' },
    { kind: 'Unload & weighment', mode: 'before', amount: unloading },
  ];
  return lines.filter((line) => line.amount !== 0);
}
export function calculate(
  gross: number,
  tax: number,
  mode: string,
  lines: Line[],
  tds: number,
  rounding: boolean
) {
  const sum = (before: boolean) =>
    lines.reduce((n, l) => n + ((l.mode === 'before') === before ? l.amount : 0), 0);
  const base = sum(true),
    after = sum(false);
  const parts = mode === 'IGST' ? 1 : 2;
  // Match PostgreSQL's half-away-from-zero rounding for premiums too.
  const gst = Math.sign(base) * parts * Math.round((Math.abs(base) * Math.round(tax * 100)) / (10000 * parts));
  const note = base + gst;
  const raw = gross - note - after - tds;
  const net = rounding ? Math.round(raw / 100) * 100 : raw;
  const kind = base < 0 ? 'debit' as const : base > 0 ? 'credit' as const : null;
  return { base, after, gst, note, kind, net, adjust: raw - net };
}

export function taxPeriod(date: string) {
  const month = Number(date.slice(5, 7));
  const start = Number(date.slice(0, 4)) - (month < 4 ? 1 : 0);
  return {
    year: start + '-' + String(start + 1).slice(-2),
    quarter: 'Q' + (Math.floor(((month + 8) % 12) / 3) + 1),
  };
}
