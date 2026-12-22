import { NoteBreakdown } from '@/components/NoteBreakdown';
import { PartySelect, PartyOption } from '@/components/PartySelect';
import { LedgerBillLink } from '@/components/LedgerBillLink';
import { ExcelButton } from '@/components/ExcelButton';
import { ledgerReport } from '@/lib/exports/partyLedgerExcel';
import { combinedReport } from '@/lib/exports/partyLedgerExcel';
import { reportPages } from '@/lib/exports/reportPages';
import { useState, useEffect, useRef } from 'react';
import type { Statement } from './CombinedPartyLedger';
import { combinedLedgerDetails, defaultItem } from '@/services/combinedLedgerDetails';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SelectContent, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/contexts/LanguageContext';
import { Customer } from '@/types';
import { format } from 'date-fns';

const side = (value: number) => value > 0 ? 'Dr' : value < 0 ? 'Cr' : '';
const balanceLabel = (value: number, english: boolean) => {
  if (value === 0) return english ? 'Settled' : 'நிலுவை இல்லை';
  if (value > 0) return english ? 'Net receivable' : 'பெற வேண்டிய தொகை';
  return english ? 'Net payable' : 'செலுத்த வேண்டிய தொகை';
};
const canPrint = (data?: Record<string, unknown>) =>
  Boolean(data && (data.purchase || data.sale || data.debitNote || data.creditNote));

export const CustomerLedgerView = () => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [combined, setCombined] = useState(true);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [offset, setOffset] = useState(0);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const request = useRef(0);
  const { toast } = useToast();
  const { language, getDisplayName } = useLanguage();

  useEffect(() => {
    fetchCustomers();
  }, []);

  useEffect(() => {
    if (selectedCustomerId) {
      fetchLedgerEntries();
    }
    return () => { request.current++; };
  }, [selectedCustomerId, dateFrom, dateTo, combined, offset]);

  const fetchCustomers = async () => {
    const { data, error } = await reportPages(supabase
      .from('customers')
      .select('*')
      .order('name_english', { ascending: true }).order('id'));

    if (error) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: language === 'english' ? 'Failed to fetch customers' : 'வாடிக்கையாளர்களை பெறுவதில் தோல்வி',
        variant: 'destructive',
      });
      return;
    }

    setCustomers(data || []);
  };

  const fetchLedgerEntries = async () => {
    if (!selectedCustomerId) return;
    const current = ++request.current;
    setLoading(true);
    setLoadError('');
    setNotice('');
    setLedgerEntries([]);
    setStatement(null);
    try {
      if (dateFrom && dateTo && dateFrom > dateTo) {
        throw new Error('From Date must be on or before To Date.');
      }
      if (combined) {
        const result = await supabase.rpc('combined_party_statement', {
          p_role: 'customer', p_id: selectedCustomerId, p_from: dateFrom || null,
          p_to: dateTo || null, p_offset: offset,
        });
        if (current !== request.current) return;
        if (result.error && result.error.code !== 'PGRST202') throw result.error;
        if (result.data) {
          const summary = result.data as unknown as Statement;
          const rows = await combinedLedgerDetails(summary.rows);
          if (current !== request.current) return;
          setStatement(summary);
          setCustomerBalance(summary.closing);
          setLedgerEntries(rows);
          return;
        }
        setNotice(result.error ? 'Customer only. Combined ledger is unavailable on this database.' : language === 'english'
          ? 'Customer only. Edit this customer and link a supplier to include purchases.'
          : 'வாடிக்கையாளர் மட்டும். கொள்முதல்களைக் காண சப்ளையரை இணைக்கவும்.');
      }
      await fetchCustomerEntries(current);
    } catch (error) {
      if (current === request.current) {
        setLoadError(error && typeof error === 'object' && 'message' in error
          ? String(error.message) : 'Unable to load ledger. Please retry.');
      }
    } finally {
      if (current === request.current) setLoading(false);
    }
  };

  const fetchCustomerEntries = async (current: number) => {
    
    // Fetch customer to get opening balance
    const { data: customerData, error: customerError } = await supabase
      .from('customers')
      .select('opening_balance')
      .eq('id', selectedCustomerId)
      .single();

    if (customerError) throw customerError;
    if (current !== request.current) return;

    let query = supabase
      .from('customer_ledger')
      .select(`
        *,
        customers (id, name_english, name_tamil, code)
      `)
      .eq('customer_id', selectedCustomerId)
      .order('transaction_date', { ascending: true });

    if (dateFrom) {
      query = query.gte('transaction_date', dateFrom);
    }
    if (dateTo) {
      query = query.lte('transaction_date', dateTo);
    }

    const { data, error } = await reportPages(query.order('created_at').order('id'));

    if (error) throw error;
    if (current !== request.current) return;

    // Deduplicate entries that refer to the same underlying transaction (e.g. receipts created by trigger AND RPC)
    const uniqueEntriesMap = new Map<string, any>();
    const nonReferencedEntries: any[] = [];

    for (const entry of (data || [])) {
      if (entry.reference_id && entry.transaction_type) {
        const key = `${entry.transaction_type}_${entry.reference_id}`;
        const existing = uniqueEntriesMap.get(key);
        if (!existing) {
          uniqueEntriesMap.set(key, entry);
        } else {
          // Keep the row with the richer/longer description
          if ((entry.description?.length || 0) > (existing.description?.length || 0)) {
            uniqueEntriesMap.set(key, entry);
          }
        }
      } else {
        nonReferencedEntries.push(entry);
      }
    }

    const deduplicatedData = [...Array.from(uniqueEntriesMap.values()), ...nonReferencedEntries];

    const selectedCustomerObj = customers.find(c => c.id === selectedCustomerId);

    // Fetch related bill numbers, entry dates, quantity, rate, and full record data for each entry
    const entriesWithDetails = await Promise.all((deduplicatedData || []).map(async (entry) => {
      let billNo = '';
      let entryDate = '';
      let quantity: number | null = null;
      let rate: number | null = null;
      let fullData: any = {};
      
      try {
        if (entry.transaction_type === 'sale') {
          const { data: sale } = await supabase
            .from('sales')
            .select(`
              *,
              customers (*),
              items (*),
              outward_entries!sales_outward_entry_id_fkey (*)
            `)
            .eq('id', entry.reference_id)
            .maybeSingle();

          if (sale) {
            billNo = sale.bill_serial_no || '';
            entryDate = (sale.outward_entries as any)?.entry_date || '';
            quantity = sale.quantity ?? null;
            rate = sale.rate ?? null;
            fullData = {
              sale,
              outwardEntry: sale.outward_entries,
              customer: sale.customers || selectedCustomerObj,
              item: sale.items || defaultItem
            };
          }
        } else if (entry.transaction_type === 'receipt') {
          const { data: receipt } = await supabase
            .from('receipts')
            .select('receipt_no')
            .eq('id', entry.reference_id)
            .maybeSingle();
          billNo = receipt?.receipt_no || '';
        } else if (entry.transaction_type === 'debit_note') {
          const { data: note } = await supabase
            .from('debit_notes')
            .select(`
              *,
              customers (*),
              items (*)
            `)
            .eq('id', entry.reference_id)
            .maybeSingle();

          if (note) {
            billNo = note.note_no || '';
            fullData = {
              debitNote: note,
              customer: note.customers || selectedCustomerObj,
              item: note.items || defaultItem
            };
          }
        } else if (entry.transaction_type === 'credit_note') {
          const { data: note } = await supabase
            .from('credit_notes')
            .select(`
              *,
              customers (*),
              items (*)
            `)
            .eq('id', entry.reference_id)
            .maybeSingle();

          if (note) {
            billNo = note.note_no || '';
            fullData = {
              creditNote: note,
              customer: note.customers || selectedCustomerObj,
              item: note.items || defaultItem
            };
          }
        }
      } catch (err) {
        console.error('Error fetching entry details:', err);
      }

      const description = entry.description 
        ? (billNo ? `${entry.description} - Bill: ${billNo}` : entry.description)
        : (billNo ? `Bill: ${billNo}` : '');

      return {
        ...entry,
        description,
        entry_date: entryDate,
        billNo,
        quantity,
        rate,
        fullData
      };
    }));

    // Recompute running balance on the client to ensure correctness, starting with opening balance
    const sorted = (entriesWithDetails || []).sort(
      (a, b) => new Date(a.transaction_date).getTime() - new Date(b.transaction_date).getTime()
    );

    const openingBalance = customerData?.opening_balance || 0;
    let running = openingBalance;
    const entriesWithBalance = sorted.map((e) => {
      const debit = Number(e.debit_amount) || 0;
      const credit = Number(e.credit_amount) || 0;
      running = running + debit - credit;
      return { ...e, debit_amount: debit, credit_amount: credit, balance: running };
    });

    if (current !== request.current) return;
    setLedgerEntries(entriesWithBalance);
    setCustomerBalance(running);
  };

  const getTotalDebit = () => {
    if (statement) return statement.debit;
    return ledgerEntries.reduce((sum, entry) => sum + entry.debit_amount, 0);
  };

  const getTotalCredit = () => {
    if (statement) return statement.credit;
    return ledgerEntries.reduce((sum, entry) => sum + entry.credit_amount, 0);
  };


  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{language === 'english' ? 'Customer Ledger' : 'வாடிக்கையாளர் லெட்ஜர்'}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div>
              <Label htmlFor="customer">
                {language === 'english' ? 'Customer' : 'வாடிக்கையாளர்'}
              </Label>
              <PartySelect role="customer" allowDisabled value={selectedCustomerId} onValueChange={id => { setOffset(0); setSelectedCustomerId(id); }}>
                <SelectTrigger>
                  <SelectValue placeholder={language === 'english' ? 'Choose customer...' : 'வாடிக்கையாளரை தேர்ந்தெடுக்கவும்...'} />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((customer) => (
                    <PartyOption party={customer} key={customer.id} value={customer.id}>
                      {getDisplayName(customer)} {customer.code && `(${customer.code})`}
                    </PartyOption>
                  ))}
                </SelectContent>
              </PartySelect>
            </div>

            <div>
              <Label htmlFor="date-from">
                {language === 'english' ? 'From Date' : 'தொடக்க தேதி'}
              </Label>
              <Input
                id="date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => { setOffset(0); setDateFrom(e.target.value); }}
              />
            </div>

            <div>
              <Label htmlFor="date-to">
                {language === 'english' ? 'To Date' : 'முடிவு தேதி'}
              </Label>
              <Input
                id="date-to"
                type="date"
                value={dateTo}
                onChange={(e) => { setOffset(0); setDateTo(e.target.value); }}
              />
            </div>

            <div className="flex items-end">
              <Button onClick={fetchLedgerEntries} disabled={!selectedCustomerId}>
                {language === 'english' ? 'View Ledger' : 'லெட்ஜரைப் பார்க்கவும்'}
              </Button>
            </div>
          </div>

          {selectedCustomerId && <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-md border p-1">
              <Button size="sm" variant={!combined ? 'default' : 'ghost'} aria-pressed={!combined}
                onClick={() => { setOffset(0); setCombined(false); }}>
                {language === 'english' ? 'Customer only' : 'வாடிக்கையாளர் மட்டும்'}
              </Button>
              <Button size="sm" variant={combined ? 'default' : 'ghost'} aria-pressed={combined}
                onClick={() => { setOffset(0); setCombined(true); }}>
                {language === 'english' ? 'Sales & purchases' : 'விற்பனை & கொள்முதல்'}
              </Button>
            </div>
            <ExcelButton title={statement ? 'Combined ledger' : 'Customer ledger'}
              disabled={loading || !!loadError || (!statement && !ledgerEntries.length)}
              report={() => {
                if (statement) return combinedReport('customer', selectedCustomerId, dateFrom, dateTo, statement);
                const customer = customers.find(c => c.id === selectedCustomerId);
                return ledgerReport(ledgerEntries, customer ? getDisplayName(customer) + ' (' + customer.code + ')' : '',
                  customerBalance - getTotalDebit() + getTotalCredit(), dateFrom, dateTo);
              }} />
            {statement && <span className="text-sm text-muted-foreground">
              {language === 'english' ? 'Supplier' : 'சப்ளையர்'} · {statement.supplier} ({statement.supplier_code})
            </span>}
            {notice && <span className="text-sm text-muted-foreground">{notice}</span>}
          </div>}
          {selectedCustomerId && !loading && !loadError && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6 p-4 bg-muted rounded-lg">
              <div className="text-center">
                <div className="text-2xl font-bold text-red-600">₹{getTotalDebit().toFixed(2)}</div>
                <div className="text-sm text-muted-foreground">
                  {statement ? (language === 'english' ? 'Total debit' : 'மொத்த பற்று') : (language === 'english' ? 'Total Sales' : 'மொத்த விற்பனை')}
                </div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">₹{getTotalCredit().toFixed(2)}</div>
                <div className="text-sm text-muted-foreground">
                  {statement ? (language === 'english' ? 'Total credit' : 'மொத்த வரவு') : (language === 'english' ? 'Total Received' : 'மொத்த பெற்றது')}
                </div>
              </div>
              <div className="text-center">
                <div className={`text-2xl font-bold ${customerBalance >= 0 ? 'text-red-600' : 'text-green-600'}`}>
                  ₹{Math.abs(customerBalance).toFixed(2)}
                </div>
                <div className="text-sm text-muted-foreground">
                  {statement ? balanceLabel(customerBalance, language === 'english') : language === 'english'
                    ? (customerBalance >= 0 ? 'Balance Due' : 'Advance')
                    : (customerBalance >= 0 ? 'செலுத்த வேண்டிய தொகை' : 'முன்பணம்')
                  }
                </div>
              </div>
              <div className="text-center">
                <div className="text-lg font-semibold">
                  {statement?.count ?? ledgerEntries.length} {language === 'english' ? 'Entries' : 'என்ட்ரிகள்'}
                </div>
                <div className="text-sm text-muted-foreground">
                  {language === 'english' ? 'Total Transactions' : 'மொத்த பரிவர்த்தனைகள்'}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {loadError ? <p role="alert" className="text-destructive">{loadError}</p> : loading ? (
        <Card>
          <CardContent className="p-6">
            <div className="text-center">
              {language === 'english' ? 'Loading...' : 'ஏற்றுகிறது...'}
            </div>
          </CardContent>
        </Card>
      ) : ledgerEntries.length > 0 || statement ? (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{language === 'english' ? 'Entry Date' : 'என்ட்ரி தேதி'}</TableHead>
                    <TableHead>{language === 'english' ? 'Bill Date' : 'பில் தேதி'}</TableHead>
                    <TableHead>{language === 'english' ? 'Type' : 'வகை'}</TableHead>
                    <TableHead>{language === 'english' ? 'Description / Bill' : 'விளக்கம் / பில்'}</TableHead>
                    <TableHead className="text-right">{language === 'english' ? 'Quantity' : 'அளவு'}</TableHead>
                    <TableHead className="text-right">{language === 'english' ? 'Rate (₹)' : 'விலை (₹)'}</TableHead>
                    <TableHead className="text-right">{language === 'english' ? 'Debit (₹)' : 'கடன் (₹)'}</TableHead>
                    <TableHead className="text-right">{language === 'english' ? 'Credit (₹)' : 'வரவு (₹)'}</TableHead>
                    <TableHead className="text-right">{language === 'english' ? 'Balance (₹)' : 'மீதி (₹)'}</TableHead>
                    <TableHead className="text-center">{language === 'english' ? 'Action' : 'செயல்'}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {statement && !offset && <TableRow className="bg-muted/40">
                    <TableCell colSpan={8}>{language === 'english' ? 'Opening balance' : 'தொடக்க இருப்பு'}</TableCell>
                    <TableCell className="text-right font-medium whitespace-nowrap">
                      ₹{Math.abs(statement.opening).toFixed(2)} {side(statement.opening)}
                    </TableCell>
                    <TableCell />
                  </TableRow>}
                  {statement && !ledgerEntries.length && <TableRow>
                    <TableCell colSpan={10} className="text-center">{language === 'english' ? 'No transactions in this period' : 'பரிவர்த்தனைகள் இல்லை'}</TableCell>
                  </TableRow>}
                  {ledgerEntries.map((entry: any) => (
                    <TableRow key={entry.source + ':' + entry.id}>
                      <TableCell>
                        {entry.entry_date ? format(new Date(entry.entry_date), 'dd/MM/yyyy') : (entry.transaction_type === 'sale' ? 'N/A' : '-')}
                      </TableCell>
                      <TableCell>{format(new Date(entry.transaction_date), 'dd/MM/yyyy')}</TableCell>
                      <TableCell>
                        <span className={`px-2 py-1 rounded text-xs font-medium ${
                          entry.transaction_type === 'purchase' ? 'bg-violet-100 text-violet-800'
                            : entry.transaction_type === 'payment' ? 'bg-amber-100 text-amber-800'
                            : entry.transaction_type === 'sale'
                            ? 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-400' 
                            : entry.transaction_type === 'receipt'
                            ? 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400'
                            : entry.transaction_type === 'debit_note'
                            ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/20 dark:text-orange-400'
                            : 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400'
                        }`}>
                          {entry.transaction_type === 'settlement' ? (language === 'english' ? 'Settlement' : 'தீர்வு')
                            : entry.transaction_type === 'purchase' ? (language === 'english' ? 'Purchase' : 'கொள்முதல்')
                            : entry.transaction_type === 'payment' ? (language === 'english' ? 'Payment' : 'பணம் செலுத்தியது')
                            : entry.transaction_type === 'sale'
                            ? (language === 'english' ? 'Sale' : 'விற்பனை')
                            : entry.transaction_type === 'receipt'
                            ? (language === 'english' ? 'Receipt' : 'ரசீது')
                            : entry.transaction_type === 'debit_note'
                            ? (language === 'english' ? 'Debit Note' : 'டெபிட் நோட்')
                            : (language === 'english' ? 'Credit Note' : 'கிரெடிட் நோட்')
                          }
                        </span>
                      </TableCell>
                      <TableCell>
                        {canPrint(entry.fullData) ? <LedgerBillLink entry={entry} /> : entry.description || "-"}
                        <NoteBreakdown note={entry.fullData?.creditNote ?? entry.fullData?.debitNote} tamil={language !== "english"} />
                      </TableCell>
                      <TableCell className="text-right">
                        {entry.quantity !== undefined && entry.quantity !== null ? `${entry.quantity} KG` : '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        {entry.rate !== undefined && entry.rate !== null ? `₹${entry.rate}` : '-'}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {entry.debit_amount > 0 ? `₹${entry.debit_amount.toFixed(2)}` : '-'}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {entry.credit_amount > 0 ? `₹${entry.credit_amount.toFixed(2)}` : '-'}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        <span className={entry.balance >= 0 ? 'text-red-600' : 'text-green-600'}>
                          ₹{Math.abs(entry.balance).toFixed(2)} {statement && side(entry.balance)}
                        </span>
                      </TableCell>
                      <TableCell className="text-center">
                        {canPrint(entry.fullData) ? <LedgerBillLink entry={entry} print /> : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {statement && statement.count > 50 && <div className="flex items-center justify-between border-t p-3 text-sm">
              <Button variant="outline" size="sm" disabled={!offset} onClick={() => setOffset(offset - 50)}>
                {language === 'english' ? 'Previous' : 'முந்தைய'}
              </Button>
              {offset + 1}–{offset + ledgerEntries.length} / {statement.count}
              <Button variant="outline" size="sm" disabled={offset + 50 >= statement.count} onClick={() => setOffset(offset + 50)}>
                {language === 'english' ? 'Next' : 'அடுத்து'}
              </Button>
            </div>}
          </CardContent>
        </Card>
      ) : selectedCustomerId ? (
        <Card>
          <CardContent className="p-6">
            <div className="text-center text-muted-foreground">
              {language === 'english' ? 'No transactions found for selected filters' : 'தேர்ந்தெடுக்கப்பட்ட வடிப்பானுக்கு எந்த பரிவர்த்தனையும் இல்லை'}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
};
