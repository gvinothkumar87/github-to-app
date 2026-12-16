import { useState, useEffect } from "react";
import { CombinedPartyLedger } from './CombinedPartyLedger';
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { format } from "date-fns";

export function SupplierLedgerView() {
  const [loading, setLoading] = useState(true);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
  const [balance, setBalance] = useState(0);
  const { getDisplayName } = useLanguage();

  useEffect(() => {
    fetchSuppliers();
  }, []);

  useEffect(() => {
    if (selectedSupplier) {
      fetchLedger();
    }
  }, [selectedSupplier]);

  const fetchSuppliers = async () => {
    const { data } = await supabase
      .from("suppliers")
      .select("*")
      .order("name_english");
    
    if (data) setSuppliers(data);
    setLoading(false);
  };

  const fetchLedger = async () => {
    setLoading(true);
    
    // Fetch supplier to get opening balance
    const { data: supplierData, error: supplierError } = await supabase
      .from("suppliers")
      .select("opening_balance")
      .eq("id", selectedSupplier)
      .single();

    if (supplierError) {
      console.error('Error fetching supplier:', supplierError);
    }

    const { data } = await supabase
      .from("supplier_ledger")
      .select("*")
      .eq("supplier_id", selectedSupplier)
      .order("transaction_date", { ascending: true });

    const openingBalance = supplierData?.opening_balance || 0;

    if (data && data.length > 0) {
      // Recalculate balance starting from opening balance
      let runningBalance = openingBalance;
      const entriesWithBalance = data.map((entry: any) => {
        runningBalance += entry.debit_amount - entry.credit_amount;
        return {
          ...entry,
          balance: runningBalance,
        };
      });
      setLedgerEntries(entriesWithBalance.reverse()); // Reverse for descending order display
      setBalance(runningBalance);
    } else {
      setLedgerEntries([]);
      setBalance(openingBalance);
    }
    setLoading(false);
  };

  if (loading && !selectedSupplier) {
    return (
      <div className="flex justify-center items-center p-8">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Supplier Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Select value={selectedSupplier} onValueChange={setSelectedSupplier}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {getDisplayName(supplier)} - {supplier.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedSupplier && <CombinedPartyLedger role="supplier" id={selectedSupplier} />}
            {selectedSupplier && (
              <div className="text-xl font-semibold">
                Current Balance: ₹{balance.toFixed(2)}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {selectedSupplier && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center">
                      <Loader2 className="h-6 w-6 animate-spin inline" />
                    </TableCell>
                  </TableRow>
                ) : ledgerEntries.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center">
                      No transactions found
                    </TableCell>
                  </TableRow>
                ) : (
                  ledgerEntries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>{format(new Date(entry.transaction_date), "dd/MM/yyyy")}</TableCell>
                      <TableCell>{entry.description}</TableCell>
                      <TableCell className="text-right">
                        {entry.debit_amount > 0 ? `₹${entry.debit_amount.toFixed(2)}` : "-"}
                      </TableCell>
                      <TableCell className="text-right">
                        {entry.credit_amount > 0 ? `₹${entry.credit_amount.toFixed(2)}` : "-"}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        ₹{entry.balance.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
