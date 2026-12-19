import { reportPages } from '@/lib/exports/reportPages';
import { PartySelect, PartyOption } from '@/components/PartySelect';
import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/contexts/LanguageContext';
import { Customer } from '@/types';

interface AmountReceivedFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export const AmountReceivedForm = ({ onSuccess, onCancel }: AmountReceivedFormProps) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().split('T')[0]);
  const [remarks, setRemarks] = useState('');
  const [loading, setLoading] = useState(false);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [selectedLedger, setSelectedLedger] = useState('');
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const { toast } = useToast();
  const { language, getDisplayName } = useLanguage();

  useEffect(() => {
    fetchCustomers();
    fetchLedgers();
  }, []);

  const fetchCustomers = async () => {
    const { data, error } = await reportPages(supabase.from('customers').select('*').order('name_english').order('id'));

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

  const fetchLedgers = async () => {
    const { data, error } = await supabase
      .from('ledgers')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: language === 'english' ? 'Failed to fetch ledgers' : 'லெட்ஜர்களை பெறுவதில் தோல்வி',
        variant: 'destructive',
      });
      return;
    }

    setLedgers(data || []);
  };

  const fetchCustomerBalance = async (customerId: string) => {
    if (!customerId) {
      setCustomerBalance(0);
      return;
    }

    setBalanceLoading(true);
    try {
      const { data, error } = await supabase
        .from('customer_ledger')
        .select('reference_id, transaction_type, debit_amount, credit_amount')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Error fetching customer balance:', error);
        setCustomerBalance(0);
        return;
      }

      // Calculate running balance with deduplication by reference_id
      let balance = 0;
      const seenKeys = new Set<string>();

      data?.forEach(entry => {
        if (entry.reference_id && entry.transaction_type) {
          const key = `${entry.transaction_type}_${entry.reference_id}`;
          if (seenKeys.has(key)) return;
          seenKeys.add(key);
        }
        balance += (entry.debit_amount || 0) - (entry.credit_amount || 0);
      });

      setCustomerBalance(balance);
    } catch (error) {
      console.error('Error calculating customer balance:', error);
      setCustomerBalance(0);
    } finally {
      setBalanceLoading(false);
    }
  };

  const handleCustomerChange = (customerId: string) => {
    setSelectedCustomerId(customerId);
    fetchCustomerBalance(customerId);
  };

  const request = useRef<{ payload: string; id: string }>();
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedCustomerId || !amount || !selectedLedger) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: language === 'english' ? 'Please select customer, enter amount and select ledger' : 'வாடிக்கையாளர், தொகை மற்றும் லெட்ஜர் தேர்ந்தெடுக்கவும்',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);

    try {
      const selectedLedgerData = ledgers.find(l => l.id === selectedLedger);
      const body = {
        customer_id: selectedCustomerId,
        amount: Number(amount),
        receipt_date: receiptDate,
        payment_method: paymentMethod,
        remarks: remarks || (selectedLedgerData ? `Received to ${selectedLedgerData.name}` : null),
        source_ledger_id: selectedLedger,
        sales_transfer: true,
      };
      const payload = JSON.stringify(body);
      if (request.current?.payload !== payload) {
        request.current = { payload, id: crypto.randomUUID() };
      }
      const { data, error } = await supabase.functions.invoke('create-customer-receipt', {
        body: { ...body, request_id: request.current.id },
      });
      if (error) throw error;
      if (!data?.success || !data.receipt_no) throw new Error('Could not confirm receipt');
      const receiptNo = data.receipt_no;
      request.current = undefined;

      toast({
        title: language === 'english' ? 'Success' : 'வெற்றி',
        description: language === 'english' 
          ? `Receipt ${receiptNo} created and recorded in ${selectedLedgerData?.name || 'selected ledger'}` 
          : `ரசீது ${receiptNo} உருவாக்கப்பட்டு ${selectedLedgerData?.name || 'தேர்ந்தெடுக்கப்பட்ட லெட்ஜர்'} இல் பதிவு செய்யப்பட்டது`,
      });

      // Reset form
      setSelectedCustomerId('');
      setAmount('');
      setPaymentMethod('cash');
      setReceiptDate(new Date().toISOString().split('T')[0]);
      setRemarks('');
      setSelectedLedger('');
      setCustomerBalance(0);
      
      onSuccess();
      
    } catch (error: any) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: error.message || (language === 'english' ? 'Failed to create receipt' : 'ரசீது உருவாக்கத்தில் தோல்வி'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>{language === 'english' ? 'Amount Received' : 'பெற்ற தொகை'}</CardTitle>
        <CardDescription>
          {language === 'english' 
            ? 'Record payment received from customer'
            : 'வாடிக்கையாளரிடமிருந்து பெற்ற பணத்தை பதிவு செய்யவும்'
          }
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="customer">
              {language === 'english' ? 'Customer' : 'வாடிக்கையாளர்'}
            </Label>
            <PartySelect role="customer" value={selectedCustomerId} onValueChange={handleCustomerChange}>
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
            
            {selectedCustomerId && (
              <div className="mt-2 p-3 bg-muted rounded-lg">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    {language === 'english' ? 'Current Balance:' : 'தற்போதைய இருப்பு:'}
                  </span>
                  {balanceLoading ? (
                    <span className="text-sm">
                      {language === 'english' ? 'Loading...' : 'ஏற்றுகிறது...'}
                    </span>
                  ) : (
                    <span className={`text-sm font-bold ${customerBalance > 0 ? 'text-red-600' : customerBalance < 0 ? 'text-green-600' : 'text-gray-600'}`}>
                      ₹{Math.abs(customerBalance).toFixed(2)} {customerBalance > 0 ? (language === 'english' ? '(Outstanding)' : '(நிலுவை)') : customerBalance < 0 ? (language === 'english' ? '(Advance)' : '(முன்பணம்)') : ''}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <Label htmlFor="amount">
              {language === 'english' ? 'Amount' : 'தொகை'}
            </Label>
            <Input
              id="amount"
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={language === 'english' ? 'Enter amount...' : 'தொகையை உள்ளிடவும்...'}
              required
            />
          </div>

          <div>
            <Label htmlFor="receipt-date">
              {language === 'english' ? 'Receipt Date' : 'ரசீது தேதி'}
            </Label>
            <Input
              id="receipt-date"
              type="date"
              value={receiptDate}
              onChange={(e) => setReceiptDate(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="payment-method">
              {language === 'english' ? 'Payment Method' : 'கட்டண முறை'}
            </Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">
                  {language === 'english' ? 'Cash' : 'பணம்'}
                </SelectItem>
                <SelectItem value="cheque">
                  {language === 'english' ? 'Cheque' : 'காசோலை'}
                </SelectItem>
                <SelectItem value="bank_transfer">
                  {language === 'english' ? 'Bank Transfer' : 'வங்கி பரிமாற்றம்'}
                </SelectItem>
                <SelectItem value="upi">UPI</SelectItem>
                <SelectItem value="card">
                  {language === 'english' ? 'Card' : 'கார்டு'}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="ledger">
              {language === 'english' ? 'Select Ledger' : 'லெட்ஜர் தேர்ந்தெடுக்கவும்'} *
            </Label>
            <Select value={selectedLedger} onValueChange={setSelectedLedger}>
              <SelectTrigger>
                <SelectValue placeholder={language === 'english' ? 'Choose ledger to record payment...' : 'பணம் பதிவு செய்ய லெட்ஜர் தேர்ந்தெடுக்கவும்...'} />
              </SelectTrigger>
              <SelectContent>
                {ledgers.map((ledger) => (
                  <SelectItem key={ledger.id} value={ledger.id}>
                    {language === 'english' ? ledger.name : (ledger.name_tamil || ledger.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="remarks">
              {language === 'english' ? 'Remarks (Optional)' : 'குறிப்புகள் (விருப்பமான)'}
            </Label>
            <Textarea
              id="remarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={language === 'english' ? 'Enter any additional notes...' : 'கூடுதல் குறிப்புகள் உள்ளிடவும்...'}
              rows={3}
            />
          </div>

          <div className="flex gap-2">
            <Button type="submit" disabled={loading || !selectedCustomerId || !amount || !selectedLedger}>
              {loading 
                ? (language === 'english' ? 'Creating...' : 'உருவாக்குகிறது...') 
                : (language === 'english' ? 'Create Receipt' : 'ரசீது உருவாக்கு')
              }
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              {language === 'english' ? 'Cancel' : 'ரத்து'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
};
