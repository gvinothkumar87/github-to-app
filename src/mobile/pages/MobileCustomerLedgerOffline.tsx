import { NoteBreakdown } from '@/components/NoteBreakdown';
import { PartySelect, PartyOption } from '@/components/PartySelect';
import { LedgerBillLink } from '@/components/LedgerBillLink';
import { ExcelButton } from '@/components/ExcelButton';
import { ledgerReport } from '@/lib/exports/partyLedgerExcel';
import React, { useState, useEffect } from 'react';
import { CombinedPartyLedger } from '@/components/CombinedPartyLedger';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SelectContent, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Filter, Receipt, TrendingUp, TrendingDown, DollarSign } from 'lucide-react';
import { format } from 'date-fns';
import { useEnhancedOfflineData } from '../hooks/useEnhancedOfflineData';
import { OfflineStatusBanner } from '../components/OfflineStatusBanner';
import { databaseService } from '../services/database.service';
import { ONLINE_ONLY } from '../config';
import { reportPages } from '@/lib/exports/reportPages';
import { supabase } from '@/integrations/supabase/client';
import { combinedLedgerDetails } from '@/services/combinedLedgerDetails';

type LedgerNote = { amount: number; gst_percentage?: number | null };
interface CustomerLedgerEntry {
  fullData?: { creditNote?: LedgerNote; debitNote?: LedgerNote };
  id: string;
  quantity?: number | null;
  rate?: number | null;
  customer_id: string;
  transaction_type: string;
  transaction_date: string;
  description: string;
  debit_amount: number;
  credit_amount: number;
  balance: number;
  reference_id: string;
  created_at: string;
  updated_at: string;
}

async function onlineDetails(rows: CustomerLedgerEntry[]) {
  const result = [];
  for (let n = 0; n < rows.length; n += 50) {
    result.push(...await combinedLedgerDetails(rows.slice(n,n+50).map(row => ({ ...row, source: 'Customer' }))));
  }
  return result;
}

const MobileCustomerLedgerOffline: React.FC = () => {
  const navigate = useNavigate();
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [ledgerEntries, setLedgerEntries] = useState<CustomerLedgerEntry[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [showFilters, setShowFilters] = useState(false);

  const { data: customers, isOnline, isServicesReady, error } = useEnhancedOfflineData('offline_customers', [], { allReportRows: true });

  useEffect(() => {
    if (selectedCustomerId && isServicesReady) {
      fetchLedgerEntries();
    }
  }, [selectedCustomerId, dateFrom, dateTo, isServicesReady]);

  const fetchLedgerEntries = async () => {
    if (!selectedCustomerId || !isServicesReady) return;

    setLoading(true);
    try {
      const result = ONLINE_ONLY ? await reportPages(supabase.from('customer_ledger')
        .select('*').eq('customer_id',selectedCustomerId).order('transaction_date').order('created_at').order('id'))
        : { data: await databaseService.findAll('customer_ledger'), error: null };
      if (result.error) throw result.error;
      const allEntries = result.data;
      
      let filteredEntries = allEntries.filter((entry: any) => entry.customer_id === selectedCustomerId);
      
      if (dateFrom) {
        filteredEntries = filteredEntries.filter((entry: any) => entry.transaction_date >= dateFrom);
      }
      if (dateTo) {
        filteredEntries = filteredEntries.filter((entry: any) => entry.transaction_date <= dateTo);
      }
      
      // Deduplicate entries by (transaction_type, reference_id)
      const uniqueEntriesMap = new Map<string, any>();
      const nonReferencedEntries: any[] = [];

      for (const entry of filteredEntries) {
        if (entry.reference_id && entry.transaction_type) {
          const key = `${entry.transaction_type}_${entry.reference_id}`;
          const existing = uniqueEntriesMap.get(key);
          if (!existing) {
            uniqueEntriesMap.set(key, entry);
          } else if ((entry.description?.length || 0) > (existing.description?.length || 0)) {
            uniqueEntriesMap.set(key, entry);
          }
        } else {
          nonReferencedEntries.push(entry);
        }
      }

      filteredEntries = [...Array.from(uniqueEntriesMap.values()), ...nonReferencedEntries];

      // Sort by transaction date
      filteredEntries.sort((a: any, b: any) => new Date(a.transaction_date).getTime() - new Date(b.transaction_date).getTime());
      
      // Fetch bill numbers and details for each entry
      const entriesWithBillNo = ONLINE_ONLY ? await onlineDetails(filteredEntries) : await Promise.all(filteredEntries.map(async (entry: any) => {
        let billNo = '';
        let quantity: number | null = null;
        let rate: number | null = null;
        let fullData: any = {};
        
        try {
          if (entry.transaction_type === 'sale') {
            const sales = await databaseService.findAll('sales');
            const sale = sales.find((s: any) => s.id === entry.reference_id);
            if (sale) {
              billNo = sale.bill_serial_no || '';
              quantity = sale.quantity ?? null;
              rate = sale.rate ?? null;
              fullData = { sale };
            }
          } else if (entry.transaction_type === 'receipt') {
            const receipts = await databaseService.findAll('receipts');
            const receipt = receipts.find((r: any) => r.id === entry.reference_id);
            billNo = receipt?.receipt_no || '';
          } else if (entry.transaction_type === 'debit_note') {
            const debitNotes = await databaseService.findAll('debit_notes');
            const note = debitNotes.find((n: any) => n.id === entry.reference_id);
            if (note) {
              billNo = note.note_no || '';
              fullData = { debitNote: note };
            }
          } else if (entry.transaction_type === 'credit_note') {
            const creditNotes = await databaseService.findAll('credit_notes');
            const note = creditNotes.find((n: any) => n.id === entry.reference_id);
            if (note) {
              billNo = note.note_no || '';
              fullData = { creditNote: note };
            }
          }
        } catch (err) {
          console.error('Error fetching bill number:', err);
        }

        const description = entry.description 
          ? (billNo ? `$<LedgerBillLink entry={entry} /> - Bill: ${billNo}` : entry.description)
          : (billNo ? `Bill: ${billNo}` : '');

        return { ...entry, description, billNo, quantity, rate, fullData };
      }));
      
      // Calculate running balance for each entry
      let runningBalance = 0;
      const entriesWithBalance = entriesWithBillNo.map((entry: any) => {
        const debit = Number(entry.debit_amount) || 0;
        const credit = Number(entry.credit_amount) || 0;
        runningBalance = runningBalance + debit - credit;
        return {
          ...entry,
          balance: runningBalance
        };
      });
      
      setLedgerEntries(entriesWithBalance);
      setCustomerBalance(runningBalance);
      
    } catch (error) {
      setLedgerEntries([]);
      console.error('Error fetching ledger entries:', error);
    } finally {
      setLoading(false);
    }
  };

  const getTotalDebit = () => {
    return ledgerEntries.reduce((sum, entry) => sum + entry.debit_amount, 0);
  };

  const getTotalCredit = () => {
    return ledgerEntries.reduce((sum, entry) => sum + entry.credit_amount, 0);
  };

  const selectedCustomer = customers.find((c: any) => c.id === selectedCustomerId);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-background border-b">
        <div className="flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/')}
              className="p-2"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" />
              <h1 className="text-lg font-semibold">Customer Ledger</h1>
            </div>
          </div>
          {selectedCustomerId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
              className="p-2"
            >
              <Filter className="h-4 w-4" />
            </Button>
          )}
        </div>

        {/* Customer Selection & Filters */}
        <div className="p-4 border-t bg-muted/30">
          <OfflineStatusBanner 
            isOnline={isOnline} 
            isServicesReady={isServicesReady}
            error={error}
          />
          <div className="space-y-4">
            <div>
              <Label>Customer</Label>
              <PartySelect role="customer" allowDisabled value={selectedCustomerId} onValueChange={setSelectedCustomerId}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Choose customer..." />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((customer: any) => (
                    <PartyOption party={customer} key={customer.id} value={customer.id}>
                      {customer.name_english} {customer.code && `(${customer.code})`}
                    </PartyOption>
                  ))}
                </SelectContent>
              </PartySelect>
            </div>

            {showFilters && selectedCustomerId && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>From Date</Label>
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="h-10"
                  />
                </div>

                <div>
                  <Label>To Date</Label>
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="h-10"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-4">
        {selectedCustomer && <CombinedPartyLedger role="customer" id={selectedCustomerId} from={dateFrom} to={dateTo} />}
        {selectedCustomer && (
          <>
            {/* Customer Info */}
            <Card className="mb-4">
              <CardContent className="p-4">
                <div className="text-center">
                  <h2 className="text-lg font-semibold">{(selectedCustomer as any)?.name_english}</h2>
                  <p className="text-sm text-muted-foreground">{(selectedCustomer as any)?.code}</p>
                </div>
              </CardContent>
            </Card>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <Card className="p-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-red-500" />
                  <div className="flex-1">
                    <div className="text-lg font-bold text-red-600">₹{getTotalDebit().toFixed(2)}</div>
                    <div className="text-xs text-muted-foreground">Total Sales</div>
                  </div>
                </div>
              </Card>
              
              <Card className="p-3">
                <div className="flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-green-500" />
                  <div className="flex-1">
                    <div className="text-lg font-bold text-green-600">₹{getTotalCredit().toFixed(2)}</div>
                    <div className="text-xs text-muted-foreground">Total Received</div>
                  </div>
                </div>
              </Card>
            </div>

            {/* Balance Card */}
            <Card className="mb-4">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <DollarSign className={`h-8 w-8 ${customerBalance >= 0 ? 'text-red-500' : 'text-green-500'}`} />
                  <div className="flex-1">
                    <div className={`text-2xl font-bold ${customerBalance >= 0 ? 'text-red-600' : 'text-green-600'}`}>
                      ₹{Math.abs(customerBalance).toFixed(2)}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {customerBalance >= 0 ? 'Balance Due' : 'Advance'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-semibold">{ledgerEntries.length}</div>
                    <div className="text-xs text-muted-foreground">Entries</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Ledger Entries */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Transaction History</CardTitle>
                <ExcelButton title="Customer ledger" disabled={loading || !ledgerEntries.length}
                  report={() => ledgerReport(ledgerEntries, (selectedCustomer as {name_english: string}).name_english, 0, dateFrom, dateTo)} />
              </CardHeader>
              <CardContent className="p-0">
                {loading ? (
                  <div className="flex items-center justify-center p-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
                    <div className="ml-2 text-muted-foreground">Loading...</div>
                  </div>
                ) : ledgerEntries.length > 0 ? (
                  <div className="divide-y">
                    {ledgerEntries.map((entry) => (
                      <div key={entry.id} className="p-4">
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className={`px-2 py-1 rounded text-xs font-medium ${
                                entry.transaction_type === 'sale' 
                                  ? 'bg-red-100 text-red-800' 
                                  : entry.transaction_type === 'receipt'
                                  ? 'bg-green-100 text-green-800'
                                  : entry.transaction_type === 'debit_note'
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}>
                                {entry.transaction_type === 'sale' ? 'Sale' : 
                                 entry.transaction_type === 'receipt' ? 'Receipt' :
                                 entry.transaction_type === 'settlement' ? 'Settlement' :
                                 entry.transaction_type === 'debit_note' ? 'Debit Note' : 'Credit Note'}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {format(new Date(entry.transaction_date), 'dd/MM/yyyy')}
                              </span>
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {entry.description}
                              <NoteBreakdown note={entry.fullData?.creditNote ?? entry.fullData?.debitNote} />
                            </div>
                            {(entry.quantity !== undefined && entry.quantity !== null || entry.rate !== undefined && entry.rate !== null) && (
                              <div className="flex gap-3 text-xs font-medium text-muted-foreground mt-1">
                                {entry.quantity !== undefined && entry.quantity !== null && (
                                  <span>Qty: {entry.quantity} KG</span>
                                )}
                                {entry.rate !== undefined && entry.rate !== null && (
                                  <span>Rate: ₹{entry.rate}</span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            {entry.debit_amount > 0 && (
                              <div className="text-red-600 font-medium">
                                +₹{entry.debit_amount.toFixed(2)}
                              </div>
                            )}
                            {entry.credit_amount > 0 && (
                              <div className="text-green-600 font-medium">
                                -₹{entry.credit_amount.toFixed(2)}
                              </div>
                            )}
                            <div className={`text-xs font-medium ${entry.balance >= 0 ? 'text-red-600' : 'text-green-600'}`}>
                              Balance: ₹{Math.abs(entry.balance).toFixed(2)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-center p-8">
                    <div className="text-center text-muted-foreground">
                      <Receipt className="h-12 w-12 mx-auto mb-2 opacity-50" />
                      <p>No transactions found</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}

        {!selectedCustomerId && (
          <Card>
            <CardContent className="p-8">
              <div className="text-center text-muted-foreground">
                <Receipt className="h-16 w-16 mx-auto mb-4 opacity-50" />
                <p>Select a customer to view their ledger</p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default MobileCustomerLedgerOffline;
