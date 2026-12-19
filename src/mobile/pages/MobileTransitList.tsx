import { PartySelect, PartyOption, usePartyVisibility } from '@/components/PartySelect';
import { ExcelButton } from '@/components/ExcelButton';
import { excelDate } from '@/lib/exports/reportExcel';
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getPartyDisplayName } from '@/utils/partyDisplayName';
import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useLanguage } from '@/contexts/LanguageContext';
import { MobileLayout } from '../components/MobileLayout';
import { useEnhancedOfflineData } from '../hooks/useEnhancedOfflineData';
import { OfflineStatusBanner } from '../components/OfflineStatusBanner';
import LoadWeightModal from '../components/LoadWeightModal';
import { Plus, Truck, User, Package, Weight, Edit, WifiOff } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';

const MobileTransitList: React.FC = () => {
  const { language, getDisplayName } = useLanguage();
  const navigate = useNavigate();
  const [selectedEntry, setSelectedEntry] = useState<any>(null);
  const [showLoadWeightModal, setShowLoadWeightModal] = useState(false);
  const { data: allEntries, loading, isOnline, refresh, isServicesReady, error, remove } = useEnhancedOfflineData('offline_outward_entries', [], { autoSync: true, allReportRows: true });
  const { data: customers } = useEnhancedOfflineData<import('@/types').Customer>('offline_customers', [], { autoSync: true, allReportRows: true });
  const { data: items } = useEnhancedOfflineData('offline_items', [], { autoSync: true, allReportRows: true });
  
  const visibility = usePartyVisibility('customer');
  const byId = new Map(customers.map(c => [c.id, c]));
  const outwardEntries = allEntries.filter((entry: any) => visibility.includes(byId.get(entry.customer_id)));
  const [customerFilter, setCustomerFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'pending' | 'completed'>('pending');

  const getCustomerName = (customerId: string) => {
    const customer = byId.get(customerId);
    return customer ? getPartyDisplayName(customer, getDisplayName) + visibility.suffix(customer) : 'Unknown Customer';
  };

  const getItemName = (itemId: string) => {
    const item = items.find((i: any) => i.id === itemId) as any;
    return item ? getDisplayName(item) : 'Unknown Item';
  };

  const getStatus = (entry: any) => {
    if (entry.is_completed) {
      return 'Completed';
    } else if (entry.load_weight) {
      return 'Loaded';
    } else {
      return 'Entry Only';
    }
  };

  const getStatusColor = (entry: any) => {
    if (entry.is_completed) {
      return 'bg-green-100 text-green-800';
    } else if (entry.load_weight) {
      return 'bg-yellow-100 text-yellow-800';
    } else {
      return 'bg-blue-100 text-blue-800';
    }
  };

  const handleLoadWeight = (entry: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedEntry({
      ...entry,
      customer_name: getCustomerName(entry.customer_id),
      item_name: getItemName(entry.item_id)
    });
    setShowLoadWeightModal(true);
  };

  const handleLoadWeightSuccess = () => {
    refresh();
    setShowLoadWeightModal(false);
    setSelectedEntry(null);
  };



  // Filter entries based on active tab
  const filteredEntries = useMemo(() => {
    return outwardEntries.filter((entry: any) => {
      if (customerFilter !== 'all' && entry.customer_id !== customerFilter) return false;
      if (activeTab === 'completed') {
        return entry.is_completed;
      } else {
        return !entry.is_completed;
      }
    });
  }, [outwardEntries, activeTab, customerFilter]);

  // Count entries for badges
  const entryCounts = useMemo(() => {
    const pending = outwardEntries.filter((entry: any) => !entry.is_completed).length;
    const completed = outwardEntries.filter((entry: any) => entry.is_completed).length;
    return { pending, completed };
  }, [outwardEntries]);

  return (
    <MobileLayout title="Transit Logbook">
      <div className="space-y-4">
        <OfflineStatusBanner 
          isOnline={isOnline} 
          isServicesReady={isServicesReady}
          error={error}
        />
        <div className="flex items-center justify-between">
          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'pending' | 'completed')} className="flex-1">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="pending" className="flex items-center gap-2">
                {language === 'english' ? 'Pending' : 'நிலுவையில்'}
                {entryCounts.pending > 0 && (
                  <Badge variant="secondary" className="ml-1 h-5 min-w-[20px] text-xs">
                    {entryCounts.pending}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="completed" className="flex items-center gap-2">
                {language === 'english' ? 'Completed' : 'முடிக்கப்பட்டது'}
                {entryCounts.completed > 0 && (
                  <Badge variant="secondary" className="ml-1 h-5 min-w-[20px] text-xs">
                    {entryCounts.completed}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          
          <Button
            onClick={() => navigate('/transit/new')}
            size="sm"
            className="ml-4"
          >
            <Plus className="h-4 w-4 mr-2" />
            {language === 'english' ? 'Add' : 'சேர்க்கவும்'}
          </Button>
        </div>

        <div>
          <label htmlFor="transit-customer" className="text-sm font-medium">{language === 'english' ? 'Select Customer' : 'வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்'}</label>
          <PartySelect role="customer" visibility={visibility} allowDisabled value={customerFilter} onValueChange={setCustomerFilter}>
            <SelectTrigger id="transit-customer"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{language === 'english' ? 'All Customers' : 'அனைத்து வாடிக்கையாளர்கள்'}</SelectItem>
              {customers.map((customer: any) => <PartyOption party={customer} key={customer.id} value={customer.id}>{getPartyDisplayName(customer, getDisplayName)} ({customer.code})</PartyOption>)}
            </SelectContent>
          </PartySelect>
        </div>

        <ExcelButton title="Transit logbook" disabled={loading || !filteredEntries.length} report={() => ({
          rows: filteredEntries.map((e: any) => ({ Entry: e.serial_no, Date: excelDate(e.entry_date),
            Customer: getCustomerName(e.customer_id), Item: getItemName(e.item_id), Mill: e.loading_place,
            'Lorry no': e.lorry_no, 'Empty kg': e.empty_weight, 'Load kg': e.load_weight, 'Net kg': e.net_weight,
            Status: activeTab })),
        })} />
        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
            <p className="mt-2 text-muted-foreground">
              {language === 'english' ? 'Loading entries...' : 'பதிவுகளை ஏற்றுகிறது...'}
            </p>
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'pending' | 'completed')}>
            <TabsContent value="pending">
              {filteredEntries.length === 0 ? (
                <Card>
                  <CardContent className="text-center py-8">
                    <Truck className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground">
                      {language === 'english' ? 'No pending entries found' : 'நிலுவையில் உள்ள பதிவுகள் கிடைக்கவில்லை'}
                    </p>
                    <Button 
                      onClick={() => navigate('/transit/new')}
                      className="mt-4"
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      {language === 'english' ? 'Create First Entry' : 'முதல் பதிவை உருவாக்கவும்'}
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filteredEntries
                    .sort((a: any, b: any) => new Date(b.entry_date).getTime() - new Date(a.entry_date).getTime())
                    .map((entry: any) => (
              <Card 
                key={entry.id}
                className="transition-all"
              >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium text-sm">#{entry.serial_no}</h3>
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(entry)}`}>
                          {getStatus(entry)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {new Date(entry.entry_date).toLocaleDateString()}
                        </span>
                        <div className="flex gap-1">
                          {!entry.is_completed && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={(e) => handleLoadWeight(entry, e)}
                              className="h-6 px-2 text-xs"
                            >
                              <Edit className="h-3 w-3 mr-1" />
                              {entry.load_weight ? 'Edit' : 'Add'} Weight
                            </Button>
                          )}

                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm">
                        <User className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium">{getCustomerName(entry.customer_id)}</span>
                      </div>
                      
                      <div className="flex items-center gap-2 text-sm">
                        <Package className="h-4 w-4 text-muted-foreground" />
                        <span>{getItemName(entry.item_id)}</span>
                      </div>
                      
                      <div className="flex items-center gap-2 text-sm">
                        <Truck className="h-4 w-4 text-muted-foreground" />
                        <span className="font-mono">{entry.lorry_no}</span>
                      </div>
                      
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <Weight className="h-4 w-4 text-muted-foreground" />
                          <span>Empty: {entry.empty_weight} KG</span>
                        </div>
                        {entry.load_weight && (
                          <div className="text-right">
                            <span className="text-muted-foreground">Load: </span>
                            <span className="font-medium">{entry.load_weight} KG</span>
                          </div>
                        )}
                      </div>
                      
                      {entry.net_weight && (
                        <div className="flex justify-end text-sm">
                          <span className="bg-primary/10 text-primary px-2 py-1 rounded">
                            Net: {entry.net_weight} KG
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between items-center mt-3 pt-2 border-t">
                      <span className="text-xs text-muted-foreground">
                        {entry.loading_place}
                      </span>
                      <Badge variant={entry.sync_status === 'synced' ? 'default' : 'secondary'} className="text-xs">
                        {entry.sync_status === 'synced' ? 'Synced' : 'Pending'}
                      </Badge>
                    </div>
                    </CardContent>
                  </Card>
                ))}
                </div>
              )}
            </TabsContent>
            
            <TabsContent value="completed">
              {filteredEntries.length === 0 ? (
                <Card>
                  <CardContent className="text-center py-8">
                    <Truck className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground">
                      {language === 'english' ? 'No completed entries found' : 'முடிக்கப்பட்ட பதிவுகள் கிடைக்கவில்லை'}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filteredEntries
                    .sort((a: any, b: any) => new Date(b.entry_date).getTime() - new Date(a.entry_date).getTime())
                    .map((entry: any) => (
                      <Card 
                        key={entry.id}
                        className="transition-all"
                      >
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center gap-2">
                              <h3 className="font-medium text-sm">#{entry.serial_no}</h3>
                              <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(entry)}`}>
                                {getStatus(entry)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground">
                                {new Date(entry.entry_date).toLocaleDateString()}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-sm">
                              <User className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium">{getCustomerName(entry.customer_id)}</span>
                            </div>
                            
                            <div className="flex items-center gap-2 text-sm">
                              <Package className="h-4 w-4 text-muted-foreground" />
                              <span>{getItemName(entry.item_id)}</span>
                            </div>
                            
                            <div className="flex items-center gap-2 text-sm">
                              <Truck className="h-4 w-4 text-muted-foreground" />
                              <span className="font-mono">{entry.lorry_no}</span>
                            </div>
                            
                            <div className="flex items-center justify-between text-sm">
                              <div className="flex items-center gap-2">
                                <Weight className="h-4 w-4 text-muted-foreground" />
                                <span>Empty: {entry.empty_weight} KG</span>
                              </div>
                              {entry.load_weight && (
                                <div className="text-right">
                                  <span className="text-muted-foreground">Load: </span>
                                  <span className="font-medium">{entry.load_weight} KG</span>
                                </div>
                              )}
                            </div>
                            
                            {entry.net_weight && (
                              <div className="flex justify-end text-sm">
                                <span className="bg-primary/10 text-primary px-2 py-1 rounded">
                                  Net: {entry.net_weight} KG
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex justify-between items-center mt-3 pt-2 border-t">
                            <span className="text-xs text-muted-foreground">
                              {entry.loading_place}
                            </span>
                            <Badge variant={entry.sync_status === 'synced' ? 'default' : 'secondary'} className="text-xs">
                              {entry.sync_status === 'synced' ? 'Synced' : 'Pending'}
                            </Badge>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}

        {!isOnline && outwardEntries.length > 0 && (
          <Card className="bg-orange-50 border-orange-200">
            <CardContent className="p-4 text-center">
              <WifiOff className="h-8 w-8 text-orange-600 mx-auto mb-2" />
              <p className="text-sm text-orange-700">
                {language === 'english' 
                  ? 'Working offline. Changes will sync when online.' 
                  : 'ஆஃப்லைனில் செயல்படுகிறது. ஆன்லைனில் வரும்போது மாற்றங்கள் ஒத்திசைக்கப்படும்.'}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Load Weight Modal */}
        {selectedEntry && (
          <LoadWeightModal
            isOpen={showLoadWeightModal}
            onClose={() => setShowLoadWeightModal(false)}
            outwardEntry={selectedEntry}
            onSuccess={handleLoadWeightSuccess}
          />
        )}
      </div>
    </MobileLayout>
  );
};

export default MobileTransitList;
