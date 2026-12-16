import { ExcelButton } from '@/components/ExcelButton';
import { excelDate } from '@/lib/exports/reportExcel';
import { reportPages } from '@/lib/exports/reportPages';
import { getLiveReadClient, useLiveRevision } from '@/integrations/powersync/runtime';
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { format } from "date-fns";
import { useLocations } from "@/hooks/useLocations";

export function StockLedgerView() {
  const liveRevision = useLiveRevision(['items', 'stock_ledger']);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<any[]>([]);
  const [selectedItem, setSelectedItem] = useState("");
  const [selectedMill, setSelectedMill] = useState("");
  const { locations } = useLocations();
  const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
  const [currentStock, setCurrentStock] = useState(0);
  const [openingStock, setOpeningStock] = useState(0);
  const { language, getDisplayName } = useLanguage();

  useEffect(() => {
    fetchItems();
  }, [liveRevision]);

  useEffect(() => {
    if (locations.length > 0 && !selectedMill) {
      setSelectedMill(locations[0].location_code);
    }
  }, [locations]);

  useEffect(() => {
    if (selectedItem) {
      fetchStockLedger();
    }
  }, [selectedItem, selectedMill, liveRevision]);

  const fetchItems = async () => {
    const { data } = await reportPages(getLiveReadClient()
      .from("items")
      .select("*")
      .eq("is_active", true)
      .order("name_english").order('id'));
    
    if (data) setItems(data);
    setLoading(false);
  };

  const fetchStockLedger = async () => {
    setLoading(true);
    
    // Get item opening stock
    const { data: itemData } = await getLiveReadClient()
      .from("items")
      .select("opening_stock")
      .eq("id", selectedItem)
      .single();
    
    setOpeningStock(itemData?.opening_stock || 0);
    
    // Get stock ledger entries for selected mill
    const { data } = await reportPages<import('@/integrations/supabase/types').Tables<'stock_ledger'>>(getLiveReadClient()
      .from("stock_ledger")
      .select("*")
      .eq("item_id", selectedItem)
      .eq("mill", selectedMill)
      .order("transaction_date", { ascending: true })
      .order("created_at", { ascending: true }).order('id'));

    if (data && data.length > 0) {
      setLedgerEntries(data);
      setCurrentStock(data[data.length - 1].running_stock || 0);
    } else {
      setLedgerEntries([]);
      setCurrentStock(itemData?.opening_stock || 0);
    }
    setLoading(false);
  };

  if (loading && !selectedItem) {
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
          <CardTitle>Stock Ledger</CardTitle>
          <ExcelButton title="Stock ledger" disabled={loading || !selectedItem || !selectedMill} report={() => {
            const item = items.find(i => i.id === selectedItem);
            return {
              rows: ledgerEntries.map(e => ({ Date: excelDate(e.transaction_date), Type: e.transaction_type,
                Description: e.description, Mill: e.mill, Item: getDisplayName(item), Unit: item.unit,
                In: e.quantity_in, Out: e.quantity_out, Balance: e.running_stock })),
              summary: { Item: getDisplayName(item), Mill: selectedMill, Unit: item.unit,
                'Opening stock': openingStock, 'Current stock': currentStock },
            };
          }} />
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Select Item</Label>
                <Select value={selectedItem} onValueChange={setSelectedItem}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select an item" />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {getDisplayName(item)} - {item.code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label>Select Mill</Label>
                <Select value={selectedMill} onValueChange={setSelectedMill}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select mill" />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((loc) => (
                      <SelectItem key={loc.id} value={loc.location_code}>
                        {language === 'english' ? loc.location_code : loc.location_name || loc.location_code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {selectedItem && (
              <div className="space-y-2">
                <div className="text-lg">
                  <span className="font-medium">Opening Stock:</span> {openingStock.toFixed(2)} {items.find(i => i.id === selectedItem)?.unit}
                </div>
                <div className="text-xl font-semibold">
                  Current Stock: {currentStock.toFixed(2)} {items.find(i => i.id === selectedItem)?.unit}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {selectedItem && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Mill</TableHead>
                  <TableHead className="text-right">In</TableHead>
                  <TableHead className="text-right">Out</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center">
                      <Loader2 className="h-6 w-6 animate-spin inline" />
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {/* Opening Stock Entry */}
                    {selectedItem && openingStock > 0 && (
                      <TableRow className="bg-muted/30">
                        <TableCell>-</TableCell>
                        <TableCell className="font-semibold">Opening Stock</TableCell>
                        <TableCell>Initial stock balance</TableCell>
                        <TableCell>{selectedMill}</TableCell>
                        <TableCell className="text-right text-green-600 font-semibold">
                          {openingStock.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right">-</TableCell>
                        <TableCell className="text-right font-semibold">
                          {openingStock.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    )}
                    
                    {/* Ledger Entries */}
                    {ledgerEntries.length === 0 && openingStock === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center">
                          No stock movements found
                        </TableCell>
                      </TableRow>
                    ) : (
                      ledgerEntries.map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell>{format(new Date(entry.transaction_date), "dd/MM/yyyy")}</TableCell>
                          <TableCell className="capitalize">{entry.transaction_type}</TableCell>
                          <TableCell>{entry.description}</TableCell>
                          <TableCell>{entry.mill}</TableCell>
                          <TableCell className="text-right text-green-600">
                            {entry.quantity_in > 0 ? entry.quantity_in.toFixed(2) : "-"}
                          </TableCell>
                          <TableCell className="text-right text-red-600">
                            {entry.quantity_out > 0 ? entry.quantity_out.toFixed(2) : "-"}
                          </TableCell>
                          <TableCell className="text-right font-semibold">
                            {entry.running_stock.toFixed(2)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
