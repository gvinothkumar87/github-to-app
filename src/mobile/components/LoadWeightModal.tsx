import { prepareMamulReceipt, postMamulReceipt, type MamulReceipt } from '@/services/mamulReceipt';
import React, { useState, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { Camera, Upload, X, Loader2 } from 'lucide-react';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { useEnhancedOfflineData } from '../hooks/useEnhancedOfflineData';
import { supabase } from '@/integrations/supabase/client';

interface LoadWeightModalProps {
  isOpen: boolean;
  onClose: () => void;
  outwardEntry: {
    id: string;
    serial_no: number;
    item_id: string;
    empty_weight: number;
    load_weight?: number;
    net_weight?: number;
    customer_name?: string;
    item_name?: string;
  };
  onSuccess: () => void;
}

const LoadWeightModal: React.FC<LoadWeightModalProps> = ({
  isOpen,
  onClose,
  outwardEntry,
  onSuccess
}) => {
  const [loadWeight, setLoadWeight] = useState(outwardEntry.load_weight?.toString() || '');
  const [remarks, setRemarks] = useState('');
  const [pendingMamul, setPendingMamul] = useState<MamulReceipt | null>(null);
  const [loading, setLoading] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { user } = useAuth();
  const { update: updateOutwardEntry } = useEnhancedOfflineData('offline_outward_entries', [], { autoSync: true });

  const takePhoto = async () => {
    try {
      const photo = await CapCamera.getPhoto({
        quality: 60,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Camera,
      });

      if (photo.dataUrl) {
        setPhotoDataUrl(photo.dataUrl);
      }
    } catch (error: any) {
      console.error('Error taking photo:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Failed to take photo. Please check camera permissions.',
      });
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoDataUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoDataUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (uploadInputRef.current) {
      uploadInputRef.current.value = '';
    }
  };

  const uploadToGoogleDrive = async (dataUrl: string): Promise<string> => {
    try {
      const fileName = `loadweight_${Date.now()}_${outwardEntry.serial_no}.jpg`;

      console.log('📸 Original image data length:', dataUrl.length);
      console.log('📸 Image data preview:', dataUrl.substring(0, 50));

      // Compress before upload to avoid edge memory limits
      const { compressDataUrl } = await import('@/lib/image');
      const compressed = await compressDataUrl(dataUrl, { maxSize: 1600, quality: 0.7 });

      console.log('📸 Compressed image data length:', compressed.length);
      console.log('📸 Compressed data preview:', compressed.substring(0, 50));

      console.log('☁️ Uploading to Google Drive...', fileName);
      const { data, error } = await supabase.functions.invoke('upload-to-google-drive', {
        body: { fileData: compressed, fileName },
      });

      console.log('Raw upload response:', JSON.stringify({ data, error }, null, 2));

      if (error) {
        console.error('Upload error:', error);
        // specific error handling for FunctionsHttpError
        if (error instanceof Error && error.name === 'FunctionsHttpError') {
          const context = (error as any).context;
          if (context && context.json) {
            context.json().then((errBody: any) => {
              console.error('Detailed Upload Error:', errBody);
            }).catch(() => {
              /* ignore JSON parse error */
            });
          }
        }
        throw new Error(error.message || 'Failed to upload photo');
      }

      // Unwrap nested response if needed
      let responseData = data;

      // Check if response is wrapped in a data property
      if (data && typeof data === 'object') {
        // If we have data.data and no direct viewUrl/fileUrl, unwrap it
        if ('data' in data && !data.viewUrl && !data.fileUrl && !data.url) {
          responseData = data.data;
          console.log('Unwrapped nested response:', responseData);
        }
      }

      if (!responseData) {
        throw new Error('No response data from upload');
      }

      // Try multiple URL fields in order of preference
      const viewUrl = responseData.viewUrl || responseData.fileUrl || responseData.url || responseData.fileLink || responseData.directLink;

      if (!viewUrl) {
        console.error('Missing URL in response:', responseData);
        console.error('Available keys:', Object.keys(responseData));
        throw new Error(`No URL returned from upload. Keys: ${Object.keys(responseData).join(', ')}`);
      }

      console.log('Upload successful, URL:', viewUrl);
      return viewUrl;
    } catch (error: any) {
      console.error('Upload to Google Drive failed:', error);
      throw new Error(error.message || 'Failed to upload photo to Google Drive');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (pendingMamul) {
      setLoading(true);
      try {
        await postMamulReceipt(pendingMamul);
        setPendingMamul(null);
        toast({ title: 'Mamul receipt recorded' });
        onSuccess();
        onClose();
      } catch (error) {
        toast({ variant: 'destructive', title: 'Load saved. Mamul receipt needs attention.', description: (error as Error).message });
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!loadWeight || !Number.isFinite(Number(loadWeight)) || Number(loadWeight) <= 0) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Please enter a valid load weight",
      });
      return;
    }

    if (parseFloat(loadWeight) <= outwardEntry.empty_weight) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Load weight must be greater than empty weight",
      });
      return;
    }

    if (!photoDataUrl) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Please upload a weighment photo",
      });
      return;
    }

    setLoading(true);
    try {
      const netWeight = Number(loadWeight) - outwardEntry.empty_weight;
      const receipt = await prepareMamulReceipt(outwardEntry.id, outwardEntry.item_id, netWeight);
      setUploading(true);
      toast({
        title: "Uploading",
        description: "Uploading weighment photo...",
      });

      const photoUrl = await uploadToGoogleDrive(photoDataUrl);
      setUploadedPhotoUrl(photoUrl);
      setUploading(false);

      await updateOutwardEntry(outwardEntry.id, {
        load_weight: parseFloat(loadWeight),
        net_weight: netWeight,
        load_weight_updated_at: new Date().toISOString(),
        load_weight_updated_by: receipt?.userId ?? user?.id,
        remarks: remarks || null,
        is_completed: true,
        load_weight_photo_url: photoUrl
      });

      if (receipt) {
        try {
          await postMamulReceipt(receipt);
        } catch (error) {
          setPendingMamul(receipt);
          toast({ variant: 'destructive', title: 'Load saved. Mamul receipt needs attention.', description: (error as Error).message });
          return;
        }
      }

      toast({
        title: "Success",
        description: "Load weight updated successfully",
      });

      onSuccess();
      onClose();
    } catch (error: any) {
      console.error('Error updating load weight:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error?.message || 'Failed to update load weight',
      });
    } finally {
      setLoading(false);
      setUploading(false);
    }
  };

  const netWeight = loadWeight ? parseFloat(loadWeight) - outwardEntry.empty_weight : 0;

  return (
    <Dialog open={isOpen} onOpenChange={() => { if (!loading && !pendingMamul) onClose(); }}>
      <DialogContent className="max-w-md w-[95vw] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Update Load Weight</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate={Boolean(pendingMamul)} className="space-y-4">
          <div className="space-y-2">
            <div className="text-sm text-muted-foreground">
              <p>Serial No: <span className="font-medium">{outwardEntry.serial_no}</span></p>
              {outwardEntry.customer_name && (
                <p>Customer: <span className="font-medium">{outwardEntry.customer_name}</span></p>
              )}
              {outwardEntry.item_name && (
                <p>Item: <span className="font-medium">{outwardEntry.item_name}</span></p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Empty Weight (KG)</Label>
              <Input
                value={outwardEntry.empty_weight}
                disabled
                className="bg-muted"
              />
            </div>
            <div>
              <Label>Load Weight (KG) *</Label>
              <Input
                type="number"
                step="0.01"
                value={loadWeight}
                onChange={(e) => setLoadWeight(e.target.value)}
                placeholder="Enter load weight"
                required
                min={outwardEntry.empty_weight + 0.01}
              />
            </div>
          </div>

          {loadWeight && (
            <div>
              <Label>Net Weight (KG)</Label>
              <Input
                value={netWeight.toFixed(2)}
                disabled
                className="bg-muted font-medium"
              />
            </div>
          )}

          <div>
            <Label>Remarks (Optional)</Label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Add any remarks..."
              rows={2}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="weighment_photo">Weighment Photo *</Label>
            <input
              ref={fileInputRef}
              id="weighment_photo"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileSelect}
              className="hidden"
            />
            <input
              ref={uploadInputRef}
              id="weighment_upload"
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="hidden"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={takePhoto}
                className="flex-1"
              >
                <Camera className="mr-2 h-4 w-4" />
                Take Photo
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => uploadInputRef.current?.click()}
                className="flex-1"
              >
                <Upload className="mr-2 h-4 w-4" />
                Upload
              </Button>
            </div>
            {photoDataUrl && (
              <div className="relative mt-2">
                <img
                  src={photoDataUrl}
                  alt="Weighment preview"
                  className="w-full max-h-48 md:max-h-64 object-contain rounded-md border"
                />
                <Button
                  type="button"
                  variant="destructive"
                  size="icon"
                  className="absolute top-2 right-2"
                  onClick={handleRemovePhoto}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}
            {uploadedPhotoUrl && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 w-full"
                onClick={() => window.open(uploadedPhotoUrl, '_blank')}
              >
                View in Google Drive
              </Button>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={loading || Boolean(pendingMamul)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading || uploading || (!pendingMamul && (!loadWeight || !photoDataUrl))}>
              {(loading || uploading) && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {uploading ? 'Uploading...' : pendingMamul ? 'Retry Mamul Receipt' : 'Update Weight'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default LoadWeightModal;