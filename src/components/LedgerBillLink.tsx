import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Button } from './ui/button';

type Entry = { source?: string; supplier_id?: string; id: string; transaction_type: string; description?: string | null };

export function LedgerBillLink({ entry, print }: { entry: Entry; print?: boolean }) {
  const { language } = useLanguage();
  if (!['sale', 'purchase', 'debit_note', 'credit_note'].includes(entry.transaction_type)) {
    return <>{print ? '—' : entry.description || '—'}</>;
  }
  const source = entry.transaction_type === 'purchase' || entry.supplier_id || entry.source === 'Supplier' ? 'supplier' : 'customer';
  const english = language === 'english';
  const link = (
    <Link to={`/ledger-bill/${source}/${encodeURIComponent(entry.id)}`}
      target="_blank" rel="noopener noreferrer"
      title={english ? 'View and print bill in a new tab' : 'புதிய தாவலில் பில் பார்க்க / அச்சிட'}
      className={print ? 'h-8 gap-1 px-2 text-xs' : 'inline-flex items-center gap-1 text-primary hover:underline'}>
      {!print && (entry.description || (english ? 'View bill' : 'பில் பார்க்க'))}
      <Printer className="h-3.5 w-3.5 shrink-0" />
      {print && (english ? 'Print' : 'அச்சிடு')}
    </Link>
  );
  return print ? <Button asChild variant="outline" size="sm">{link}</Button> : link;
}
