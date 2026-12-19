import { usePartyVisibility } from '@/components/PartySelect';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MobileLayout } from '../components/MobileLayout';
import { UnifiedPurchaseBillsList } from '@/components/UnifiedPurchaseBillsList';
import { EditPurchaseForm } from '@/components/forms/EditPurchaseForm';
import { EditInwardEntryForm } from '@/components/forms/EditInwardEntryForm';
import { PurchaseInvoiceGenerator } from '@/components/PurchaseInvoiceGenerator';
import type { InwardEntry, Item, Purchase, Supplier } from '@/types';
import { useLanguage } from '@/contexts/LanguageContext';

type BillAction = { supplier: Supplier; item: Item } & (
  | { kind: 'edit'; purchase: Purchase }
  | { kind: 'inward'; inwardEntry: InwardEntry }
  | { kind: 'print'; purchase: Purchase; inwardEntry: InwardEntry | null }
);

const MobilePurchaseBillsList: React.FC = () => {
  const suppliers = usePartyVisibility('supplier');
  const navigate = useNavigate();
  const { language } = useLanguage();
  const [action, setAction] = useState<BillAction | null>(null);
  const close = () => setAction(null);

  return (
    <MobileLayout title={language === 'english' ? 'Purchase Bills' : 'கொள்முதல் பில்கள்'} showBackButton onBack={action ? close : () => navigate('/purchases')}>
      <div className="space-y-4 bg-white p-2 rounded-lg">
        <div className="overflow-x-auto pb-4">
          {action?.kind === 'edit' ? (
            <EditPurchaseForm purchase={action.purchase} supplier={action.supplier} item={action.item}
              onSuccess={close} onCancel={close} />
          ) : action?.kind === 'inward' ? (
            <EditInwardEntryForm inwardEntry={action.inwardEntry} supplier={action.supplier} item={action.item}
              onSuccess={close} onCancel={close} />
          ) : action?.kind === 'print' ? (
            <PurchaseInvoiceGenerator purchase={action.purchase} inwardEntry={action.inwardEntry}
              supplier={action.supplier} item={action.item} onClose={close} />
          ) : (
            <UnifiedPurchaseBillsList
              suppliers={suppliers}
              onEditPurchase={(purchase, _, supplier, item) => setAction({ kind: 'edit', purchase, supplier, item })}
              onEditInwardEntry={(inwardEntry, supplier, item) => setAction({ kind: 'inward', inwardEntry, supplier, item })}
              onPrintPurchase={(purchase, inwardEntry, supplier, item) => setAction({ kind: 'print', purchase, inwardEntry, supplier, item })}
            />
          )}
        </div>
      </div>
    </MobileLayout>
  );
};

export default MobilePurchaseBillsList;
