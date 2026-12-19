import { createContext, useContext, useState, type ComponentProps } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { isActiveParty } from '@/utils/partyStatus';
import { Select, SelectItem } from './ui/select';

type Role = 'customer' | 'supplier';

export function usePartyVisibility(role: Role) {
  const [showDisabled, setShowDisabled] = useState(false);
  const { language } = useLanguage();
  const english = language === 'english';
  const label = role === 'customer'
    ? (english ? 'Show disabled customers' : 'முடக்கப்பட்ட வாடிக்கையாளர்களைக் காட்டு')
    : (english ? 'Show disabled suppliers' : 'முடக்கப்பட்ட சப்ளையர்களைக் காட்டு');
  const checkbox = (
    <label className="flex w-fit cursor-pointer items-center gap-2 py-1.5 text-sm text-muted-foreground">
      <input type="checkbox" className="h-4 w-4 accent-primary" checked={showDisabled}
        onChange={event => setShowDisabled(event.target.checked)} />
      {label}
    </label>
  );
  return { showDisabled, checkbox, disabledLabel: english ? 'Disabled' : 'முடக்கப்பட்டது' };
}

const Visibility = createContext({
  showDisabled: false, allowDisabled: false, selected: '', disabledLabel: 'Disabled',
});

export function PartySelect({ role, allowDisabled = false, ...props }: ComponentProps<typeof Select> & {
  role: Role;
  allowDisabled?: boolean;
}) {
  const { checkbox, showDisabled, disabledLabel } = usePartyVisibility(role);
  return (
    <Visibility.Provider value={{ showDisabled, allowDisabled, disabledLabel, selected: props.value }}>
      <Select {...props} />
      {checkbox}
    </Visibility.Provider>
  );
}

export function PartyOption({ party, children, ...props }: ComponentProps<typeof SelectItem> & {
  party: { is_active?: unknown };
}) {
  const { showDisabled, allowDisabled, selected, disabledLabel } = useContext(Visibility);
  if (isActiveParty(party)) return <SelectItem {...props}>{children}</SelectItem>;
  // Keep the trigger text for an existing selection even when its option is hidden.
  const hidden = !showDisabled;
  if (hidden && selected !== props.value) return null;
  return (
    <SelectItem {...props} className={hidden ? 'hidden' : props.className}
      disabled={hidden || !allowDisabled || props.disabled}>
      {children} ({disabledLabel})
    </SelectItem>
  );
}
