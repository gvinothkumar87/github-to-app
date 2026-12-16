import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from './ui/button';
import { saveReport, type ExcelReport } from '@/lib/exports/reportExcel';

interface Props {
  title: string;
  disabled?: boolean;
  report: () => ExcelReport | Promise<ExcelReport>;
}

export function ExcelButton({ title, disabled, report }: Props) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  async function download() {
    setBusy(true);
    try {
      await saveReport(title, await report());
    } catch (error) {
      toast({ variant: 'destructive', title: 'Excel export failed',
        description: error instanceof Error ? error.message : 'Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  }
  const Icon = busy ? Loader2 : FileSpreadsheet;
  return <Button type="button" variant="outline" size="sm" className="w-fit gap-2"
    onClick={download} disabled={busy || disabled} aria-label={'Export ' + title + ' to Excel'}>
    <Icon className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
    {busy ? 'Exporting…' : 'Export Excel'}
  </Button>;
}
