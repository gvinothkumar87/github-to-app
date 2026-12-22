import { NoteBreakdown } from '@/components/NoteBreakdown';
import { NotePartySelect, notePartyFields, type NoteParty } from '@/components/forms/NotePartySelect';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MobileLayout } from '../components/MobileLayout';
import { useEnhancedOfflineData } from '../hooks/useEnhancedOfflineData';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useLocations } from '@/hooks/useLocations';
import { useNoteNumber } from '@/hooks/useNoteNumber';
import { validateBillSequence } from '@/utils/billValidation';

import { SettlementTabs } from '@/components/SettlementTabs';

export const MobileCreditNoteForm = () => {
  const navigate = useNavigate();
  const { language, getDisplayName } = useLanguage();
  const { toast } = useToast();
  const { locations } = useLocations();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    item_id: '',
    reference_bill_no: '',
    amount: '',
    gst_percentage: '18.00',
    reason: '',
    note_date: new Date().toISOString().split('T')[0],
    mill: '',
  });

  const [party, setParty] = useState<NoteParty>({ supplier: false });
  const { data: items } = useEnhancedOfflineData('offline_items');
  const { data: creditNotes, create: createCreditNote } = useEnhancedOfflineData('offline_credit_notes', [], { autoSync: true });

  const selectedCustomer = party.account;
  const selectedItem = items.find((i: any) => i.id === formData.item_id);

  // Set default mill
  React.useEffect(() => {
    if (locations.length > 0 && !formData.mill) {
      setFormData(prev => ({ ...prev, mill: locations[0].location_code }));
    }
  }, [locations, formData.mill]);

  const { previewNoteNo, refreshNumber } = useNoteNumber('credit', formData.mill, new Date(formData.note_date));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!party.account || !formData.amount || !formData.reason) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: language === 'english' ? 'Please fill all required fields' : 'அனைத்து தேவையான புலங்களையும் நிரப்பவும்',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('No user found');

      const { data: noteNo, error: numberError } = await refreshNumber();

      if (numberError || !noteNo) throw new Error('Unable to load the next note number. Please retry.');

      // Validate sequence rules (same as bills)
      const mappedNotes = (creditNotes || []).map((note: any) => ({
        bill_serial_no: note.note_no,
        sale_date: note.note_date
      }));
      
      const validation = validateBillSequence(noteNo, formData.note_date, mappedNotes, false);
      if (!validation.isValid) {
        toast({
          variant: 'destructive',
          title: language === 'english' ? 'Sequence Error' : 'வரிசை பிழை',
          description: language === 'english' ? validation.error : validation.errorTa,
        });
        setLoading(false);
        return;
      }

      await createCreditNote({
        note_no: noteNo,
        ...notePartyFields(party),
        item_id: formData.item_id || null,
        reference_bill_no: formData.reference_bill_no || null,
        amount: parseFloat(formData.amount),
        gst_percentage: parseFloat(formData.gst_percentage),
        reason: formData.reason,
        note_date: formData.note_date,
        mill: formData.mill,
        created_by: user.id,
      });

      toast({
        title: language === 'english' ? 'Success' : 'வெற்றி',
        description: language === 'english'
          ? `Credit Note ${noteNo} created successfully`
          : `கிரெடிட் நோட் ${noteNo} வெற்றிகரமாக உருவாக்கப்பட்டது`,
      });

      navigate('/');
    } catch (error: any) {
      toast({
        title: language === 'english' ? 'Error' : 'பிழை',
        description: error.message || (language === 'english' ? 'Failed to create credit note' : 'கிரெடிட் நோட் உருவாக்குவதில் தோல்வி'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <MobileLayout
      title={language === 'english' ? 'Create Credit Note' : 'கிரெடிட் நோட் உருவாக்கவும்'}
    >
      <SettlementTabs>
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>
              {language === 'english' ? 'Credit Note Details' : 'கிரெடிட் நோட் விவரங்கள்'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="mill">
                  {language === 'english' ? 'Mill/Location *' : 'மில் / இடம் *'}
                </Label>
                <Select
                  value={formData.mill}
                  onValueChange={(value) => setFormData(prev => ({ ...prev, mill: value }))}
                  required
                >
                  <SelectTrigger>
                    <SelectValue placeholder={language === 'english' ? 'Select Mill' : 'மில்லைத் தேர்ந்தெடுக்கவும்'} />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((loc) => (
                      <SelectItem key={loc.location_code} value={loc.location_code}>
                        {loc.location_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="preview_note_no">
                  {language === 'english' ? 'Credit Note No. (Preview)' : 'கிரெடிட் நோட் எண் (முன்னோட்டம்)'}
                </Label>
                <Input
                  id="preview_note_no"
                  value={previewNoteNo}
                  readOnly
                  className="bg-muted font-semibold"
                />
              </div>

              <NotePartySelect value={party} onChange={setParty} disabled={loading} />

              <div>
                <Label htmlFor="reference_bill_no">
                  {language === 'english' ? 'Reference Bill No.' : 'குறிப்பு பில் எண்'}
                </Label>
                <Input
                  id="reference_bill_no"
                  value={formData.reference_bill_no}
                  onChange={(e) => setFormData(prev => ({ ...prev, reference_bill_no: e.target.value }))}
                  placeholder={language === 'english' ? 'Enter reference bill number' : 'குறிப்பு பில் எண்ணை உள்ளிடவும்'}
                />
              </div>

              <div>
                <Label htmlFor="item_id">
                  {language === 'english' ? 'Item (Optional)' : 'பொருள் (விருப்பம்)'}
                </Label>
                <Select
                  value={formData.item_id}
                  onValueChange={(value) => setFormData(prev => ({ ...prev, item_id: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={language === 'english' ? 'Select Item' : 'பொருளைத் தேர்ந்தெடுக்கவும்'} />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((item: any) => (
                      <SelectItem key={item.id} value={item.id}>
                        {getDisplayName(item)} ({item.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="amount">
                  {language === 'english' ? 'Total (including GST) *' : 'மொத்தம் (GST உட்பட) *'}
                </Label>
                <Input
                  id="amount"
                  type="number"
                  step="0.01"
                  value={formData.amount}
                  onChange={(e) => setFormData(prev => ({ ...prev, amount: e.target.value }))}
                  placeholder={language === 'english' ? 'Enter amount' : 'தொகையை உள்ளிடவும்'}
                  required
                />
              </div>

              <div>
                <Label htmlFor="gst_percentage">
                  {language === 'english' ? 'GST %' : 'GST %'}
                </Label>
                <Input
                  id="gst_percentage"
                  type="number"
                  step="0.01"
                  value={formData.gst_percentage}
                  onChange={(e) => setFormData(prev => ({ ...prev, gst_percentage: e.target.value }))}
                />
              </div>

              <NoteBreakdown amount={formData.amount} rate={formData.gst_percentage} tamil={language !== 'english'} />

              <div>
                <Label htmlFor="reason">
                  {language === 'english' ? 'Reason *' : 'காரணம் *'}
                </Label>
                <Textarea
                  id="reason"
                  value={formData.reason}
                  onChange={(e) => setFormData(prev => ({ ...prev, reason: e.target.value }))}
                  placeholder={language === 'english' ? 'Enter reason for credit note' : 'கிரெடிட் நோட்டிற்கான காரணத்தை உள்ளிடவும்'}
                  rows={3}
                  required
                />
              </div>

              <div>
                <Label htmlFor="note_date">
                  {language === 'english' ? 'Note Date *' : 'நோட் தேதி *'}
                </Label>
                <Input
                  id="note_date"
                  type="date"
                  value={formData.note_date}
                  onChange={(e) => setFormData(prev => ({ ...prev, note_date: e.target.value }))}
                  required
                />
              </div>

              {selectedCustomer && (
                <div className="bg-muted p-4 rounded-lg">
                  <h4 className="font-medium mb-2">
                    {party.supplier ? (language === 'english' ? 'Supplier Details' : 'சப்ளையர் விவரங்கள்') : (language === 'english' ? 'Customer Details' : 'வாடிக்கையாளர் விவரங்கள்')}
                  </h4>
                  <div className="space-y-1 text-sm">
                    <p><strong>{language === 'english' ? 'Name:' : 'பெயர்:'}</strong> {getDisplayName(selectedCustomer as any)}</p>
                    <p><strong>{language === 'english' ? 'Code:' : 'குறியீடு:'}</strong> {(selectedCustomer as any).code}</p>
                    {(selectedCustomer as any).contact_person && (
                      <p><strong>{language === 'english' ? 'Contact:' : 'தொடர்பு:'}</strong> {(selectedCustomer as any).contact_person}</p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <Button type="submit" disabled={loading} className="flex-1">
                  {loading
                    ? (language === 'english' ? 'Creating...' : 'உருவாக்குகிறது...')
                    : (language === 'english' ? 'Create Credit Note' : 'கிரெடிட் நோட் உருவாக்கவும்')
                  }
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate('/')}
                  className="flex-1"
                >
                  {language === 'english' ? 'Cancel' : 'ரத்து'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
      </SettlementTabs>
    </MobileLayout>
  );
};

export default MobileCreditNoteForm;
