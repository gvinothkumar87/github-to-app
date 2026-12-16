import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";
import { Supplier } from "@/types";
import { usePartyRole } from '../usePartyRole';

interface SupplierFormProps {
  supplier?: Supplier;
  onSuccess?: () => void;
  onCancel?: () => void;
}

const getEmptySupplierFormData = (code = "") => ({
  nickname: "",
  name_english: "",
  name_tamil: "",
  code,
  contact_person: "",
  phone: "",
  email: "",
  address_english: "",
  address_tamil: "",
  gstin: "",
  pin_code: "",
  state_code: "33",
  place_of_supply: "33",
  opening_balance: 0,
});

const getSupplierFormData = (supplier?: Supplier) => ({
  nickname: supplier?.nickname || "",
  name_english: supplier?.name_english || "",
  name_tamil: supplier?.name_tamil || "",
  code: supplier?.code || "",
  contact_person: supplier?.contact_person || "",
  phone: supplier?.phone || "",
  email: supplier?.email || "",
  address_english: supplier?.address_english || "",
  address_tamil: supplier?.address_tamil || "",
  gstin: supplier?.gstin || "",
  pin_code: supplier?.pin_code || "",
  state_code: supplier?.state_code || "33",
  place_of_supply: supplier?.place_of_supply || "33",
  opening_balance: supplier?.opening_balance || 0,
});

export function SupplierForm({ supplier, onSuccess, onCancel }: SupplierFormProps) {
  const party = usePartyRole('supplier', supplier?.id);
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState(getSupplierFormData(supplier));

  useEffect(() => {
    if (supplier) {
      setFormData(getSupplierFormData(supplier));
    } else {
      setFormData(getEmptySupplierFormData());
      generateSupplierCode();
    }
  }, [supplier]);

  const getNextSupplierCode = async () => {
    const { data, error } = await supabase
      .from("suppliers")
      .select("code")
      .ilike("code", "SUP%");

    if (error) throw error;

    const highestSupplierNumber = (data || []).reduce((highest, supplier) => {
      const match = supplier.code?.match(/^SUP(\d+)$/i);
      if (!match) return highest;
      return Math.max(highest, parseInt(match[1], 10));
    }, 0);

    return `SUP${String(highestSupplierNumber + 1).padStart(3, '0')}`;
  };

  const generateSupplierCode = async () => {
    try {
      const newCode = await getNextSupplierCode();
      setFormData(prev => ({ ...prev, code: newCode }));
    } catch (error: any) {
      toast({
        title: "Error",
        description: "Failed to generate supplier code",
        variant: "destructive",
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (party.both) {
        await party.save({ ...formData, code: supplier?.code ?? await getNextSupplierCode() });
        toast({ title: "Customer and supplier linked" });
      } else if (supplier) {
        const { error } = await supabase
          .from("suppliers")
          .update(formData)
          .eq("id", supplier.id);

        if (error) throw error;

        toast({
          title: "Success",
          description: "Supplier updated successfully",
        });
      } else {
        const latestCode = await getNextSupplierCode();
        const supplierData = { ...formData, code: latestCode };
        const { error } = await supabase
          .from("suppliers")
          .insert([supplierData]);

        if (error) throw error;

        toast({
          title: "Success",
          description: "Supplier added successfully",
        });

        const savedCodeMatch = latestCode.match(/^SUP(\d+)$/i);
        const nextCode = `SUP${String(parseInt(savedCodeMatch![1], 10) + 1).padStart(3, '0')}`;
        setFormData(getEmptySupplierFormData(nextCode));
      }
      onSuccess?.();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {party.field}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="name_english">Supplier Name (English) *</Label>
          <Input
            id="name_english"
            value={formData.name_english}
            onChange={(e) => setFormData({ ...formData, name_english: e.target.value })}
            required
          />
        </div>
        <div>
          <Label htmlFor="nickname">Nickname</Label>
          <Input id="nickname" value={formData.nickname}
            onChange={(e) => setFormData({ ...formData, nickname: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="name_tamil">Supplier Name (Tamil)</Label>
          <Input
            id="name_tamil"
            value={formData.name_tamil}
            onChange={(e) => setFormData({ ...formData, name_tamil: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="code">Supplier Code *</Label>
          <Input
            id="code"
            value={formData.code}
            readOnly
            className="bg-muted"
          />
        </div>
        <div>
          <Label htmlFor="contact_person">Contact Person</Label>
          <Input
            id="contact_person"
            value={formData.contact_person}
            onChange={(e) => setFormData({ ...formData, contact_person: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="phone">Phone</Label>
          <Input
            id="phone"
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="gstin">GSTIN</Label>
          <Input
            id="gstin"
            value={formData.gstin}
            onChange={(e) => setFormData({ ...formData, gstin: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="pin_code">Pin Code</Label>
          <Input
            id="pin_code"
            value={formData.pin_code}
            onChange={(e) => setFormData({ ...formData, pin_code: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="state_code">State Code</Label>
          <Input
            id="state_code"
            value={formData.state_code}
            onChange={(e) => setFormData({ ...formData, state_code: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="place_of_supply">Place of Supply</Label>
          <Input
            id="place_of_supply"
            value={formData.place_of_supply}
            onChange={(e) => setFormData({ ...formData, place_of_supply: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="opening_balance">Opening Balance</Label>
          <Input
            id="opening_balance"
            type="number"
            step="0.01"
            value={formData.opening_balance}
            onChange={(e) => setFormData({ ...formData, opening_balance: parseFloat(e.target.value) || 0 })}
          />
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="address_english">Address (English)</Label>
          <Input
            id="address_english"
            value={formData.address_english}
            onChange={(e) => setFormData({ ...formData, address_english: e.target.value })}
          />
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="address_tamil">Address (Tamil)</Label>
          <Input
            id="address_tamil"
            value={formData.address_tamil}
            onChange={(e) => setFormData({ ...formData, address_tamil: e.target.value })}
          />
        </div>
      </div>

      <Button type="submit" disabled={loading}>
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {supplier ? "Update Supplier" : "Add Supplier"}
      </Button>
      {onCancel && (
        <Button type="button" variant="outline" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
      )}
    </form>
  );
}
