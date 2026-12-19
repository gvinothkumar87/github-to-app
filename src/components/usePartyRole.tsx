import { usePartyVisibility } from '@/components/PartySelect';
import { isActiveParty } from '@/utils/partyStatus';
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useLanguage } from '@/contexts/LanguageContext';

export type PartyRole = 'customer' | 'supplier';
type Option = { is_active: boolean; id: string; code: string; name_english: string; gstin: string | null };

export function usePartyRole(role: PartyRole, id?: string) {
  const { language } = useLanguage();
  const english = language === 'english';
  const opposite = role === 'customer' ? 'supplier' : 'customer';
  const table = role === 'customer' ? 'suppliers' : 'customers';
  const visibility = usePartyVisibility(opposite);
  const [linked, setLinked] = useState<Option>();
  const [both, setBoth] = useState(false);
  const [choice, setChoice] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLinked(undefined);
    setBoth(false);
    setChoice('');
    setError('');
    if (!id) return;
    async function checkLink() {
      const result = await supabase.from('customer_supplier_links').select('customer_id,supplier_id')
        .eq(role === 'customer' ? 'customer_id' : 'supplier_id', id!).maybeSingle();
      if (!active) return;
      if (result.error) return setError('Could not check the linked party. Single-role edits are still available.');
      if (!result.data) return;
      const other = await supabase.from(table).select('id,code,name_english,gstin,is_active')
        .eq('id',role === 'customer' ? result.data.supplier_id : result.data.customer_id).single();
      if (active && other.data) setLinked(other.data);
    }
    void checkLink();
    return () => { active = false; };
  }, [id,role,table]);

  useEffect(() => {
    if (!both) return;
    let active = true;
    async function loadOptions() {
      const all: Option[] = [];
      const taken = new Set<string>();
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from('customer_supplier_links')
          .select('customer_id,supplier_id').order('customer_id').range(offset, offset + 499);
        if (!active) return;
        if (error) return setError(error.code === 'PGRST205'
          ? 'The party linking update is pending on this database.' : error.message);
        for (const link of data) taken.add(role === 'customer' ? link.supplier_id : link.customer_id);
        if (data.length < 500) break;
      }
      for (;;) {
        const {data,error} = await supabase.from(table).select('id,code,name_english,gstin,is_active')
          .order('name_english').order('id').range(all.length,all.length+499);
        if (!active) return;
        if (error) return setError(error.message);
        all.push(...data);
        if (data.length < 500) break;
      }
      setOptions(all.filter(option => !taken.has(option.id)));
    }
    void loadOptions();
    return () => { active = false; };
  }, [both,table,role]);

  async function save(details: Record<string,string | number>) {
    if (!choice) throw new Error('Choose an existing record or create a new one.');
    const {data,error} = await supabase.rpc('save_dual_party', {
      p_role: role, p_id: id ?? null, p_details: details, p_other_id: choice === 'new' ? null : choice,
    });
    if (error) throw new Error(error.code === '23505'
      ? 'This party is already linked or its code is in use. Refresh and check the selected records.'
      : error.message);
    return data;
  }

  const label = english ? 'Both customer and supplier' : 'வாடிக்கையாளர் மற்றும் சப்ளையர்';
  const field = <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
    {linked ? <div><strong>{label}</strong><p>Linked {opposite} · {linked.name_english} ({linked.code})</p></div> :
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={both} onChange={e => {
          setBoth(e.target.checked); setChoice(''); setError(''); setOptions([]);
        }} />
        {label}
      </label>}
    {both && !linked && <>
      <select required aria-label={'Linked ' + opposite} className="w-full rounded-md border bg-background p-2"
        value={choice} onChange={e => setChoice(e.target.value)}>
        <option value="">Choose a {opposite} record</option>
        <option value="new">Create a new {opposite} with these details</option>
        {options.filter(o => visibility.showDisabled || isActiveParty(o) || o.id === choice).map(o => (
          <option key={o.id} value={o.id}>
            {o.name_english} · {o.code} {o.gstin} {!isActiveParty(o) && '(' + visibility.disabledLabel + ')'}
          </option>
        ))}
      </select>
      {visibility.checkbox}
      <p className="text-muted-foreground">{choice === 'new'
        ? 'The new ' + opposite + ' starts with ₹0. The opening balance is counted once.'
        : 'Link an existing record to include its history and opening balance. Both records keep their own details.'}</p>
    </>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
  </div>;
  return { field, save, both: both && !linked };
}
