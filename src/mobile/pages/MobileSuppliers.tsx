import React from 'react';
import { useNavigate } from 'react-router-dom';
import { MobileLayout } from '../components/MobileLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';
import { SupplierForm } from '@/components/forms/SupplierForm';

const MobileSuppliers: React.FC = () => {
  const navigate = useNavigate();
  const [adding, setAdding] = React.useState(false);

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
              <SupplierForm onSuccess={() => setAdding(false)} onCancel={() => setAdding(false)} />
            </div> : <Button variant="outline" onClick={() => navigate('/supplier-ledger')}>View supplier ledger</Button>}
          </CardContent>
        </Card>
      </div>
    </MobileLayout>
  );
};

export default MobileSuppliers;
