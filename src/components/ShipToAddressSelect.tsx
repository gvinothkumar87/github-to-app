import { useEffect, useState } from 'react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { Customer, CustomerShipAddress } from '@/types';
import { useLanguage } from '@/contexts/LanguageContext';

interface ShipToAddressSelectProps {
  customerId: string;
  autoSelectDefault?: boolean;
  customer?: Customer | null;
  value: string | null;
  onChange: (value: string | null, address: CustomerShipAddress | null) => void;
}

const BILL_TO_VALUE = '__bill_to__';

export const ShipToAddressSelect = ({ customerId, customer, value, onChange, autoSelectDefault = true }: ShipToAddressSelectProps) => {
  const { language, getDisplayName } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [addresses, setAddresses] = useState<CustomerShipAddress[]>([]);

  useEffect(() => {
    let cancelled = false;
    setAddresses([]);
    setLoading(Boolean(customerId));
    if (!customerId) {
      setAddresses([]);
      onChange(null, null);
      return;
    }

    supabase
      .from('customer_ship_addresses')
      .select('*')
      .eq('customer_id', customerId)
      .eq('is_active', true)
      .order('is_default', { ascending: false })
      .order('label')
      .then(({ data, error }) => {
        if (cancelled) return;
        setLoading(false);
        if (error) {
          console.error('Error fetching ship-to addresses:', error);
          setAddresses([]);
          return;
        }

        const rows = (data || []) as CustomerShipAddress[];
        setAddresses(rows);
        const selectedAddress = rows.find(addr => addr.id === value);
        if (selectedAddress) {
          onChange(selectedAddress.id, selectedAddress);
        } else if (autoSelectDefault && value !== BILL_TO_VALUE) {
          // Older customers may have shipping locations without a default flag.
          const defaultAddress = rows.find(addr => addr.is_default) || rows[0] || null;
          onChange(defaultAddress?.id || null, defaultAddress);
        } else if (value && value !== BILL_TO_VALUE) {
          onChange(null, null);
        }
      });

    return () => { cancelled = true; };
  }, [customerId, autoSelectDefault]);

  if (!customerId) return null;

  return (
    <div className="space-y-2">
      <Label>{language === 'english' ? 'Ship To Address' : 'அனுப்பும் முகவரி'}</Label>
      <Select
        disabled={loading}
        value={loading ? '' : value || BILL_TO_VALUE}
        onValueChange={(nextValue) => {
          if (nextValue === BILL_TO_VALUE) {
            onChange(null, null);
            return;
          }
          const selected = addresses.find(addr => addr.id === nextValue) || null;
          onChange(nextValue, selected);
        }}
      >
        <SelectTrigger>
          <SelectValue placeholder={loading
            ? (language === 'english' ? 'Loading ship-to addresses...' : 'அனுப்பும் முகவரிகளை ஏற்றுகிறது...')
            : (language === 'english' ? 'Select ship-to address' : 'அனுப்பும் முகவரியை தேர்ந்தெடுக்கவும்')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={BILL_TO_VALUE}>
            {language === 'english' ? 'Same as Bill To' : 'பில் முகவரியே பயன்படுத்தவும்'}
            {customer ? ` - ${getDisplayName(customer)}` : ''}
          </SelectItem>
          {addresses.map(addr => (
            <SelectItem key={addr.id} value={addr.id}>
              {addr.label}{addr.is_default ? ' (Default)' : ''} - {addr.pin_code || addr.state_code || ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value && addresses.find(addr => addr.id === value) && (
        <p className="text-xs text-muted-foreground">
          {addresses.find(addr => addr.id === value)?.address_english}
        </p>
      )}
    </div>
  );
};
