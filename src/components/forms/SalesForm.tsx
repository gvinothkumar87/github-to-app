import { reportPages } from '@/lib/exports/reportPages';
import { PartySelect, PartyOption } from '@/components/PartySelect';
import { getPartyDisplayName } from '@/utils/partyDisplayName';
import { SaleConfirmationDialog } from '@/components/SaleConfirmationDialog';
import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/contexts/LanguageContext';
import { Customer, Item, CustomerShipAddress, OutwardEntry } from '@/types';
import { InvoiceGenerator } from '@/components/InvoiceGenerator';
import { buildFYPrefix, extractSerialNumber } from '@/utils/financialYear';
import { validateBillSequence } from '@/utils/billValidation';
import { OutwardEntrySummary } from '@/components/OutwardEntrySummary';
import { useLocations } from '@/hooks/useLocations';
import { ShipToAddressSelect } from '@/components/ShipToAddressSelect';

interface SalesFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export const SalesForm = ({ onSuccess, onCancel }: SalesFormProps) => {
  const [outwardEntries, setOutwardEntries] = useState<OutwardEntry[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const filteredOutwardEntries = outwardEntries.filter(entry => entry.item_id === selectedProductId);
  const [selectedEntry, setSelectedEntry] = useState<OutwardEntry | null>(null);
  const [selectedShipToAddressId, setSelectedShipToAddressId] = useState<string | null>(null);
  const [selectedShipToAddress, setSelectedShipToAddress] = useState<CustomerShipAddress | null>(null);
  const { locations } = useLocations();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [quantity, setQuantity] = useState('');
  const [rate, setRate] = useState('');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().split('T')[0]);
  const [billSerialNo, setBillSerialNo] = useState('');
  const [useSpecialSerial, setUseSpecialSerial] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  const [createdSale, setCreatedSale] = useState<any>(null);
  const { toast } = useToast();
  const { language, getDisplayName } = useLanguage();

  useEffect(() => {
    fetchCompletedEntries();
    const fetchOptions = async () => {
      const [customerResult, itemResult] = await Promise.all([
        reportPages(supabase.from('customers').select('*').order('name_english').order('id')),
        supabase.from('items').select('*').eq('is_active', true).order('name_english'),
      ]);
      if (customerResult.error || itemResult.error) {
        toast({ title: 'Error', description: 'Failed to load customers or products. Please reopen the form to retry.', variant: 'destructive' });
        return;
      }
      setCustomers(customerResult.data || []);
      setItems(itemResult.data || []);
    };
    fetchOptions();
  }, []);

  // Discard an outdated request when location, date, or series changes.
  useEffect(() => {
    if (!selectedEntry || billSerialNo) return;
    let cancelled = false;
    const generate = async () => {
      const serial = useSpecialSerial
        ? await generateSpecialSerial()
        : await generateBillSerial(selectedEntry.loading_place);
      if (!cancelled) setBillSerialNo(serial);
    };
    generate();
    return () => { cancelled = true; };
  }, [selectedEntry?.id, selectedEntry?.loading_place, saleDate, useSpecialSerial, billSerialNo]);

  const fetchCompletedEntries = async () => {
    try {
      // First get all completed outward entries
      const { data: entries, error: entriesError } = await supabase
        .from('outward_entries')
        .select(`
          *,
          customers (*),
          items (id, name_english, name_tamil, code, unit, unit_weight, gst_percentage, hsn_no, is_active, created_at, updated_at)
        `)
        .eq('is_completed', true)
        .order('created_at', { ascending: false });

      if (entriesError) throw entriesError;

      // Get all sales to filter out entries that have already been converted to sales
      const { data: sales, error: salesError } = await supabase
        .from('sales')
        .select('outward_entry_id');

      if (salesError) throw salesError;

      // Filter out entries that have already been converted to sales
      const soldEntryIds = new Set(sales?.map(s => s.outward_entry_id) || []);
      const availableEntries = (entries || []).filter(entry => !soldEntryIds.has(entry.id) && entry.customers);

      setOutwardEntries(availableEntries as OutwardEntry[]);
    } catch (error: any) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: language === 'english' ? 'Failed to fetch entries' : 'என்ட்ரிகளை பெறுவதில் தோல்வி',
        variant: 'destructive',
      });
      console.error('Error fetching completed entries:', error);
    }
  };

  const calculateQuantity = () => {
    if (!selectedEntry) return 0;
    return Number(quantity) || 0;
  };

  const calculateTotalAmount = () => {
    if (!selectedEntry || !rate) return 0;
    const quantity = calculateQuantity();
    const baseAmount = quantity * parseFloat(rate);
    const gstPercent = selectedEntry.items?.gst_percentage || 0;
    const gstAmount = baseAmount * (gstPercent / 100);
    return baseAmount + gstAmount;
  };

  const getBaseAmount = () => {
    if (!selectedEntry || !rate) return 0;
    const quantity = calculateQuantity();
    return quantity * parseFloat(rate);
  };

  const getGstAmount = () => {
    const baseAmount = getBaseAmount();
    const gstPercent = selectedEntry?.items?.gst_percentage || 0;
    return baseAmount * (gstPercent / 100);
  };

  const generateSpecialSerial = async () => {
    try {
      // For special serial, get D prefixed serials like D001, D002, D003
      const { data: existingBills } = await supabase
        .from('sales_bill_numbers')
        .select('bill_serial_no')
        .like('bill_serial_no', 'D%');

      let nextNumber = 1;
      if (existingBills && existingBills.length > 0) {
        let maxNumber = 0;

        existingBills.forEach(bill => {
          const serial = bill.bill_serial_no;
          const num = parseInt((serial || 'D0').replace('D', ''));
          maxNumber = Math.max(maxNumber, num);
        });

        nextNumber = maxNumber + 1;
      }

      const serialNumber = nextNumber.toString().padStart(3, '0');
      return `D${serialNumber}`;
    } catch (error) {
      console.error('Error generating special serial:', error);
      return 'D001';
    }
  };

  const generateBillSerial = async (loadingPlace: string) => {
    try {
      // Fetch company settings — reads prefix and financial year flag
      const { data: allSettings } = await supabase
        .from('company_settings')
        .select('location_code, start_bill_no, bill_prefix, bill_digits, financial_year_in_serial')
        .eq('is_active', true);

      const searchLoc = (loadingPlace || '').trim().toUpperCase();
      const settings = allSettings?.find(s => (s.location_code || '').trim().toUpperCase() === searchLoc);

      const startNo = settings?.start_bill_no || 1;
      const basePrefix = settings?.bill_prefix || '';
      const digits = settings?.bill_digits || 3;
      const useFY = settings?.financial_year_in_serial ?? false;

      // Build effective prefix: base only, or base + current FY label
      const billDate = new Date(saleDate || Date.now());
      const effectivePrefix = useFY
        ? buildFYPrefix(basePrefix, billDate)
        : basePrefix;

      // Query only bills matching this FY prefix (scoped to current year)
      let query = supabase.from('sales_bill_numbers').select('bill_serial_no');
      if (effectivePrefix) {
        query = query.like('bill_serial_no', `${effectivePrefix}-%`);
      }

      const { data: existingBills } = await query;

      let nextNumber = startNo;
      if (existingBills && existingBills.length > 0) {
        let maxNumber = 0;
        existingBills.forEach(bill => {
          if (effectivePrefix) {
            const num = extractSerialNumber(bill.bill_serial_no || '');
            if (!isNaN(num)) maxNumber = Math.max(maxNumber, num);
          } else {
            const serialStr = (bill.bill_serial_no || '').trim();
            if (/^\d+$/.test(serialStr)) {
              const num = parseInt(serialStr, 10);
              if (!isNaN(num)) maxNumber = Math.max(maxNumber, num);
            }
          }
        });
        nextNumber = Math.max(startNo, maxNumber + 1);
      }

      const serialNumber = nextNumber.toString().padStart(digits, '0');
      return effectivePrefix ? `${effectivePrefix}-${serialNumber}` : serialNumber;
    } catch (error) {
      console.error('Error generating bill serial:', error);
      return '1';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedEntry?.customers || !selectedEntry.items || !selectedEntry.lorry_no.trim() || !Number.isFinite(Number(rate)) || Number(rate) <= 0 || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: language === 'english' ? 'Please select a customer and product, and enter a lorry number, positive quantity and rate' : 'என்ட்ரி மற்றும் விலையை தேர்ந்தெடுக்கவும்',
        variant: 'destructive',
      });
      return;
    }

    // Validate loading_place exists
    if (!selectedEntry.loading_place) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: language === 'english' ? 'Loading place is missing from outward entry' : 'ஏற்றும் இடம் காணவில்லை',
        variant: 'destructive',
      });
      return;
    }

    if (loading) return;
    setShowConfirmation(true);
  };

  const confirmSale = async () => {
    if (loading || !selectedEntry) return;
    setLoading(true);

    try {
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id || '';

      // Use provided bill serial or generate if empty
      const finalBillSerial = billSerialNo || (useSpecialSerial
        ? await generateSpecialSerial()
        : await generateBillSerial(selectedEntry.loading_place));

      // Fetch existing bills with same prefix for validation
      const prefixMatch = finalBillSerial.match(/^(.*?)(\d+)$/);
      const prefix = prefixMatch ? prefixMatch[1] : '';
      
      let query = supabase.from('sales').select('bill_serial_no, sale_date');
      if (prefix) {
        query = query.like('bill_serial_no', `${prefix}%`);
      }
      
      const { data: existingBills } = await query;
      
      const validation = validateBillSequence(finalBillSerial, saleDate, existingBills || [], useSpecialSerial);
      if (!validation.isValid) {
        toast({
          title: language === 'english' ? 'Sequence Error' : 'வரிசை பிழை',
          description: language === 'english' ? validation.errorEn : validation.errorTa,
          variant: 'destructive',
        });
        setLoading(false);
        return;
      }

      // Prepare sale data
      const baseAmount = getBaseAmount();
      const gstAmount = getGstAmount();

      const saleData = {
        outward_entry_id: selectedEntry.id,
        customer_id: selectedEntry.customer_id,
        ship_to_address_id: selectedShipToAddressId,
        item_id: selectedEntry.item_id,
        quantity: calculateQuantity(),
        rate: parseFloat(rate),
        base_amount: baseAmount,
        gst_amount: gstAmount,
        total_amount: calculateTotalAmount(),
        bill_serial_no: finalBillSerial,
        sale_date: saleDate,
        created_by: userId,
        loading_place: selectedEntry.loading_place,
        lorry_no: selectedEntry.lorry_no,
      };

      // Prepare ledger data
      const ledgerData = {
        customer_id: selectedEntry.customer_id,
        transaction_date: saleDate,
        debit_amount: calculateTotalAmount(),
        description: `Sale - ${getDisplayName(selectedEntry.items!)} (${selectedEntry.lorry_no})`,
      };

      // Use transactional RPC function
      const { data: result, error: rpcError } = await supabase.rpc('create_sale_with_ledger', {
        p_sale_data: saleData,
        p_ledger_data: ledgerData,
      });

      if (rpcError) throw rpcError;

      const resultData = result as { sale_id: string; ledger_id: string; success: boolean };
      if (!resultData || !resultData.success) throw new Error('Failed to create sale');

      // Fetch the created sale for invoice
      const { data: sale, error: fetchError } = await supabase
        .from('sales')
        .select()
        .eq('id', resultData.sale_id)
        .single();

      if (fetchError) throw fetchError;

      toast({
        title: language === 'english' ? 'Success' : 'வெற்றி',
        description: language === 'english' ? 'Sale created successfully' : 'விற்பனை வெற்றிகரமாக உருவாக்கப்பட்டது',
      });

      // Set created sale and show invoice
      setCreatedSale(sale);
      setShowInvoice(true);

    } catch (error: any) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: error.message || (language === 'english' ? 'Failed to create sale' : 'விற்பனை உருவாக்கத்தில் தோல்வி'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  if (showInvoice && createdSale && selectedEntry) {
    return (
      <InvoiceGenerator
        sale={createdSale}
        outwardEntry={selectedEntry}
        customer={selectedEntry.customers!}
        shipToAddress={selectedShipToAddress || (createdSale as any).customer_ship_addresses || null}
        item={selectedEntry.items!}
        onClose={() => {
          setShowInvoice(false);
          setCreatedSale(null);
          onSuccess();
        }}
      />
    );
  }

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>{language === 'english' ? 'Create Sale' : 'விற்பனை உருவாக்கு'}</CardTitle>
        <CardDescription>
          {language === 'english'
            ? 'Convert completed outward entry to sale'
            : 'முடிக்கப்பட்ட வெளிச்செல்லும் என்ட்ரியை விற்பனையாக மாற்றவும்'
          }
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="transit-product">{language === 'english' ? 'Select Product *' : 'பொருளைத் தேர்ந்தெடுக்கவும் *'}</Label>
            <Select value={selectedProductId} onValueChange={id => {
              setSelectedProductId(id);
              setSelectedEntry(null);
              setSelectedShipToAddressId(null);
              setSelectedShipToAddress(null);
              setQuantity('');
              setRate('');
              setBillSerialNo('');
              setUseSpecialSerial(false);
              setShowConfirmation(false);
            }}>
              <SelectTrigger id="transit-product"><SelectValue placeholder={language === 'english' ? 'Choose product...' : 'பொருளைத் தேர்ந்தெடுக்கவும்...'} /></SelectTrigger>
              <SelectContent>
                {items.map(item => <SelectItem key={item.id} value={item.id}>{getDisplayName(item)} ({item.code})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="outward-entry">
              {language === 'english' ? 'Select Outward Entry' : 'வெளிச்செல்லும் என்ட்ரியை தேர்ந்தெடுக்கவும்'}
            </Label>
            <PartySelect role="customer" value={selectedEntry?.id || ''} disabled={!selectedProductId} onValueChange={(value) => {
              const entry = filteredOutwardEntries.find(e => e.id === value);
              setSelectedEntry(entry ? { ...entry } : null);
              setQuantity(entry ? String((entry.net_weight || 0) / (entry.items?.unit_weight || 1)) : '');
              setRate('');
              setSelectedShipToAddressId(null);
              setSelectedShipToAddress(null);
              setBillSerialNo(''); // Reset bill serial to trigger auto-generation
              setUseSpecialSerial(false); // Reset special serial checkbox
              
              if (entry) {
                const defaultDate = entry.load_weight_updated_at 
                  ? new Date(entry.load_weight_updated_at).toISOString().split('T')[0]
                  : entry.entry_date 
                    ? new Date(entry.entry_date).toISOString().split('T')[0]
                    : new Date().toISOString().split('T')[0];
                setSaleDate(defaultDate);
              }
            }}>
              <SelectTrigger>
                <SelectValue placeholder={language === 'english' ? 'Choose entry...' : 'என்ட்ரியை தேர்ந்தெடுக்கவும்...'} />
              </SelectTrigger>
              <SelectContent>
                {filteredOutwardEntries.map((entry) => (
                  <PartyOption party={entry.customers} key={entry.id} value={entry.id}>
                    S.No: {entry.serial_no} - {getPartyDisplayName(entry.customers!, getDisplayName)} - {getDisplayName(entry.items!)} ({entry.net_weight} KG)
                  </PartyOption>
                ))}
              </SelectContent>
            </PartySelect>
          </div>

          {selectedProductId && filteredOutwardEntries.length === 0 && (
            <p className="text-sm text-muted-foreground">{language === 'english' ? 'No completed, unsold outward entries for this product.' : 'இந்தப் பொருளுக்கு முடிக்கப்பட்ட, விற்கப்படாத வெளிச்செல்லும் பதிவுகள் இல்லை.'}</p>
          )}

          {selectedEntry && (
            <OutwardEntrySummary entry={selectedEntry} customer={selectedEntry.customers} item={selectedEntry.items} />
          )}

          {selectedEntry && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="sale-customer">{language === 'english' ? 'Customer *' : 'வாடிக்கையாளர் *'}</Label>
                <PartySelect role="customer" value={selectedEntry.customer_id} onValueChange={id => {
                  const customer = customers.find(c => c.id === id);
                  if (!customer) return;
                  setSelectedEntry({ ...selectedEntry, customer_id: id, customers: customer });
                  setSelectedShipToAddressId(null);
                  setSelectedShipToAddress(null);
                }}>
                  <SelectTrigger id="sale-customer"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {selectedEntry.customers && !customers.some(c => c.id === selectedEntry.customer_id) && (
                      <PartyOption party={selectedEntry.customers} value={selectedEntry.customer_id}>
                        {getDisplayName(selectedEntry.customers)}
                      </PartyOption>
                    )}
                    {customers.map(c => <PartyOption party={c} key={c.id} value={c.id}>{getDisplayName(c)} ({c.code})</PartyOption>)}
                  </SelectContent>
                </PartySelect>
              </div>
              <div>
                <Label htmlFor="sale-product">{language === 'english' ? 'Product *' : 'பொருள் *'}</Label>
                <Select value={selectedEntry.item_id} onValueChange={id => {
                  const item = items.find(i => i.id === id);
                  if (!item) return;
                  setSelectedEntry({ ...selectedEntry, item_id: id, items: item });
                  setQuantity(String((selectedEntry.net_weight || 0) / (item.unit_weight || 1)));
                }}>
                  <SelectTrigger id="sale-product"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {selectedEntry.items && !items.some(i => i.id === selectedEntry.item_id) && <SelectItem value={selectedEntry.item_id}>{getDisplayName(selectedEntry.items)}</SelectItem>}
                    {items.map(i => <SelectItem key={i.id} value={i.id}>{getDisplayName(i)} ({i.code})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="sale-loading-place">{language === 'english' ? 'Loading Place *' : 'ஏற்றும் இடம் *'}</Label>
                <Select value={selectedEntry.loading_place} onValueChange={value => {
                  setSelectedEntry({ ...selectedEntry, loading_place: value });
                  setBillSerialNo('');
                }}>
                  <SelectTrigger id="sale-loading-place"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {selectedEntry.loading_place && !locations.some(l => l.location_code === selectedEntry.loading_place) && <SelectItem value={selectedEntry.loading_place}>{selectedEntry.loading_place}</SelectItem>}
                    {locations.map(l => <SelectItem key={l.id} value={l.location_code}>{l.location_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="sale-lorry">{language === 'english' ? 'Lorry Number *' : 'லாரி எண் *'}</Label>
                <Input id="sale-lorry" value={selectedEntry.lorry_no} onChange={e => setSelectedEntry({ ...selectedEntry, lorry_no: e.target.value })} required />
              </div>
              <div>
                <Label htmlFor="sale-quantity">{language === 'english' ? 'Bill Quantity' : 'பில் அளவு'} ({selectedEntry.items?.unit}) *</Label>
                <Input id="sale-quantity" type="number" min="0.001" step="any" value={quantity} onChange={e => setQuantity(e.target.value)} required />
                <p className="text-xs text-muted-foreground">{language === 'english' ? 'Defaults to net weight ÷ product unit weight. Adjust for this sale if needed.' : 'நிகர எடை ÷ பொருள் யூனிட் எடை. தேவையெனில் மாற்றலாம்.'}</p>
              </div>
            </div>
          )}

          {selectedEntry && (
            <ShipToAddressSelect
              customerId={selectedEntry.customer_id}
              customer={selectedEntry.customers}
              value={selectedShipToAddressId}
              onChange={(id, address) => {
                setSelectedShipToAddressId(id);
                setSelectedShipToAddress(address);
              }}
            />
          )}

          <div>
            <Label htmlFor="sale-date">
              {language === 'english' ? 'Sale Date' : 'விற்பனை தேதி'}
            </Label>
            <Input
              id="sale-date"
              type="date"
              value={saleDate}
              onChange={(e) => { setSaleDate(e.target.value); setBillSerialNo(''); }}
              required
            />
          </div>

          <div>
            <Label htmlFor="use-special-serial" className="flex items-center gap-2 cursor-pointer">
              <input
                id="use-special-serial"
                type="checkbox"
                checked={useSpecialSerial}
                onChange={(e) => {
                  setUseSpecialSerial(e.target.checked);
                  setBillSerialNo(''); // Reset to trigger auto-generation
                }}
                className="rounded border-gray-300"
              />
              {language === 'english' ? 'Use Special Serial (D001)' : 'சிறப்பு எண் பயன்படுத்தவும் (D001)'}
            </Label>
          </div>

          <div>
            <Label htmlFor="bill-serial">
              {language === 'english' ? 'Bill Serial Number' : 'பில் எண்'}
            </Label>
            <Input
              id="bill-serial"
              type="text"
              value={billSerialNo}
              onChange={(e) => setBillSerialNo(e.target.value)}
              placeholder={language === 'english' ? 'Auto-generated' : 'தானாக உருவாக்கப்பட்டது'}
            />
          </div>

          <div>
            <Label htmlFor="rate">
              {language === 'english' ? 'Rate per Unit (₹)' : 'யூனிட் ஒன்றுக்கான விலை (₹)'}
            </Label>
            <Input
              id="rate"
              type="number"
              step="0.01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder={language === 'english' ? 'Enter rate...' : 'விலையை உள்ளிடவும்...'}
              required
            />
          </div>

          {selectedEntry && rate && (
            <div className="bg-primary/10 p-4 rounded-lg space-y-2">
              <div className="flex justify-between items-center text-sm">
                <span>{language === 'english' ? 'Net Weight:' : 'நிகர எடை:'}</span>
                <span>{selectedEntry.net_weight} KG</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span>{language === 'english' ? 'Bill Quantity:' : 'பில் அளவு (நிகர÷யூனிட்):'}</span>
                <span>{calculateQuantity().toFixed(2)} {selectedEntry.items?.unit}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span>{language === 'english' ? 'Base Amount (Qty×Rate):' : 'அடிப்படை தொகை (அளவு×விலை):'}</span>
                <span>₹{getBaseAmount().toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span>{language === 'english' ? 'GST Amount:' : 'ஜிஎஸ்டி தொகை:'}</span>
                <span>₹{getGstAmount().toFixed(2)}</span>
              </div>
              <div className="border-t pt-2 flex justify-between items-center">
                <span className="font-medium">
                  {language === 'english' ? 'Total Amount (Base+GST):' : 'மொத்த தொகை (அடிப்படை+ஜிஎஸ்டி):'}
                </span>
                <span className="text-lg font-bold">
                  ₹{calculateTotalAmount().toFixed(2)}
                </span>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <Button type="submit" disabled={loading || !selectedEntry || !rate}>
              {loading
                ? (language === 'english' ? 'Creating...' : 'உருவாக்குகிறது...')
                : (language === 'english' ? 'Create Sale' : 'விற்பனை உருவாக்கு')
              }
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              {language === 'english' ? 'Cancel' : 'ரத்து'}
            </Button>
          </div>
        </form>
            <SaleConfirmationDialog
              open={showConfirmation} onOpenChange={setShowConfirmation} onConfirm={confirmSale} loading={loading}
              customer={selectedEntry?.customers} shipTo={selectedShipToAddress} lorryNo={selectedEntry?.lorry_no}
              lines={[{ name: selectedEntry?.items ? getDisplayName(selectedEntry.items) : '', quantity: calculateQuantity(), rate: Number(rate), unit: selectedEntry?.items?.unit }]}
            />

      </CardContent>
    </Card>
  );
};
