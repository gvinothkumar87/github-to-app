import { PartySelect, PartyOption } from '@/components/PartySelect';
import { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/integrations/supabase/client';
import { reportPages } from '@/lib/exports/reportPages';
import type { Customer, Supplier } from '@/types';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Party = Customer | Supplier;
export type NoteParty = { supplier: boolean; account?: Party };

export function notePartyFields({ supplier, account }: NoteParty) {
  if (!account) throw new Error('Select a customer or supplier');
  return supplier
    ? { supplier_id: account.id, customer_id: null }
    : { customer_id: account.id };
}

export function NotePartySelect({ value, onChange, editing = false, disabled = false }: {
  value: NoteParty;
  onChange: (value: NoteParty) => void;
  editing?: boolean;
  disabled?: boolean;
}) {
  const { language, getDisplayName } = useLanguage();
  const english = language === 'english';
  const supplier = english ? 'Supplier' : 'சப்ளையர்';
  const customer = english ? 'Customer' : 'வாடிக்கையாளர்';
  const table = value.supplier ? 'suppliers' : 'customers';
  const [accounts, setAccounts] = useState<Party[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setError(false);
    reportPages<Party>(supabase.from(table).select('*').order('name_english').order('id'))
      .then(result => {
        if (!active) return;
        setAccounts(result.data ?? []);
        setError(!!result.error);
      });
    return () => { active = false; };
  }, [table]);

  return (
    <div className="space-y-2">
      {!editing && <>
        <Label htmlFor="party-type">{english ? 'Party type' : 'கணக்கு வகை'}</Label>
        <Select value={table} disabled={disabled} onValueChange={next => {
          setAccounts([]);
          onChange({ supplier: next === 'suppliers' });
        }}>
          <SelectTrigger id="party-type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="customers">{customer}</SelectItem>
            <SelectItem value="suppliers">{supplier}</SelectItem>
          </SelectContent>
        </Select>
      </>}
      <Label htmlFor="note-party">{value.supplier ? supplier : customer} *</Label>
      <PartySelect role={value.supplier ? 'supplier' : 'customer'} key={table} editingParty={editing ? value.account : undefined} required disabled={disabled} value={value.account?.id ?? ''}
        onValueChange={id => onChange({ supplier: value.supplier, account: accounts.find(a => a.id === id) })}>
        <SelectTrigger id="note-party"><SelectValue placeholder={english ? 'Select account' : 'கணக்கைத் தேர்ந்தெடுக்கவும்'} /></SelectTrigger>
        <SelectContent>
          {accounts.map(a => <PartyOption party={a} key={a.id} value={a.id}>{getDisplayName(a)} ({a.code})</PartyOption>)}
        </SelectContent>
      </PartySelect>
      {error && <p role="alert">Could not load {table}.</p>}
    </div>
  );
}
