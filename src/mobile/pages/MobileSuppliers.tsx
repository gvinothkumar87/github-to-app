import React from 'react';
import { useNavigate } from 'react-router-dom';
import { MobileLayout } from '../components/MobileLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';
import { SupplierForm } from '@/components/forms/SupplierForm';
import { usePartyVisibility } from '@/components/PartySelect';
import { useLanguage } from '@/contexts/LanguageContext';
import { isActiveParty } from '@/utils/partyStatus';
import { useEnhancedOfflineData } from '../hooks/useEnhancedOfflineData';
import type { Supplier } from '@/types';

const MobileSuppliers: React.FC = () => {
  const navigate = useNavigate();
  const [adding, setAdding] = React.useState(false);
  const directory = usePartyVisibility('supplier');
  const { getDisplayName, language } = useLanguage();
  const { data, error, loading, refresh } = useEnhancedOfflineData<Supplier>('suppliers', [], { allReportRows: true });
  const visible = data.filter(s => directory.showDisabled || isActiveParty(s));

  return (
    <MobileLayout title="Suppliers" showBackButton>
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-semibold">Suppliers Directory</h2>
          <Button onClick={() => setAdding(true)} size="sm">
            <Plus className="h-4 w-4 mr-2" />
            Add Supplier
          </Button>
        </div>
        
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            {adding ? <div className="text-left text-foreground">
              <SupplierForm onSuccess={() => { setAdding(false); void refresh(); }} onCancel={() => setAdding(false)} />
            </div> : <div className="space-y-3 text-left">
              <Button variant="outline" onClick={() => navigate('/supplier-ledger')}>View supplier ledger</Button>
              {directory.checkbox}
              {error ? <p role="alert">{error}</p> : loading ? <p>Loading…</p> : visible.length === 0
                ? <p>{language === 'english' ? 'No suppliers found' : 'சப்ளையர்கள் கிடைக்கவில்லை'}</p>
                : <ul className="divide-y">
                  {visible.map(s => <li key={s.id} className="py-2 text-foreground">
                    {getDisplayName(s)} ({s.code}) {!isActiveParty(s) && <span className="text-destructive">{directory.disabledLabel}</span>}
                  </li>)}
                </ul>}
            </div>}
          </CardContent>
        </Card>
      </div>
    </MobileLayout>
  );
};

export default MobileSuppliers;
