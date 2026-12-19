import { PartySelect, PartyOption } from '@/components/PartySelect';
import { ExcelButton } from '@/components/ExcelButton';
import { excelDate } from '@/lib/exports/reportExcel';
import React, { useState, useEffect } from 'react';
import { MobileLayout } from '../components/MobileLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FileText, Download, Calendar, Users, Package, TrendingUp, TrendingDown, FileSpreadsheet } from 'lucide-react';
import { useEnhancedOfflineData } from '../hooks/useEnhancedOfflineData';
import { format } from 'date-fns';
import { toast } from '@/components/ui/use-toast';
import { exportGSTExcel } from '@/lib/exports/gstExcel';
import { useLocations } from '@/hooks/useLocations';

const MobileReports: React.FC = () => {
  const [selectedReport, setSelectedReport] = useState<string>('');
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [customerId, setCustomerId] = useState<string>('all');
  const [itemId, setItemId] = useState<string>('all');
  const [locationId, setLocationId] = useState<string>('all');
  const { locations } = useLocations();

  const options = { allReportRows: true };
  const salesReport = useEnhancedOfflineData('offline_sales', [], options);
  const receiptReport = useEnhancedOfflineData('offline_receipts', [], { ...options, enabled: selectedReport === 'receipt-summary' });
  const transitReport = useEnhancedOfflineData('offline_outward_entries', [], { ...options, enabled: selectedReport === 'transit-summary' });
  const { data: sales } = salesReport;
  const { data: customers } = useEnhancedOfflineData<{ id: string; name_english: string }>('offline_customers', [], options);
  const { data: items } = useEnhancedOfflineData<{ id: string; name_english: string }>('offline_items', [], options);
  const source = selectedReport === 'receipt-summary' ? receiptReport :
    selectedReport === 'transit-summary' ? transitReport : salesReport;

  const [reportData, setReportData] = useState<any>(null);
  useEffect(() => {
    setReportData(null);
  }, [selectedReport, startDate, endDate, customerId, itemId, locationId]);

  const reportTypes = [
    { value: 'sales-summary', label: 'Sales Summary', icon: TrendingUp },
    { value: 'customer-summary', label: 'Customer Summary', icon: Users },
    { value: 'item-summary', label: 'Item Summary', icon: Package },
    { value: 'receipt-summary', label: 'Receipt Summary', icon: FileText },
    { value: 'transit-summary', label: 'Transit Summary', icon: TrendingDown }
  ];

  const generateReport = () => {
    if (!selectedReport) {
      toast({ title: 'Error', description: 'Please select a report type', variant: 'destructive' });
      return;
    }

    if (source.error || !startDate || !endDate || startDate > endDate) {
      toast({ title: 'Cannot generate report', description: source.error || 'Check the date range.', variant: 'destructive' });
      return;
    }
    const filteredSales = (sales || []).filter((sale: any) => {
      const saleDate = new Date(sale.sale_date);
      const start = new Date(startDate);
      const end = new Date(endDate);
      
      let matchesDate = saleDate >= start && saleDate <= end;
      let matchesCustomer = customerId === 'all' || sale.customer_id === customerId;
      let matchesItem = itemId === 'all' || sale.item_id === itemId;
      let matchesLocation = locationId === 'all' || sale.loading_place === locationId;
      
      return matchesDate && matchesCustomer && matchesItem && matchesLocation;
    }) || [];

    switch (selectedReport) {
      case 'receipt-summary': {
        const rows = receiptReport.data.filter((r: any) => r.receipt_date >= startDate && r.receipt_date <= endDate &&
          (customerId === 'all' || r.customer_id === customerId));
        setReportData({type: 'Receipt Summary', period: `${startDate} to ${endDate}`, items: rows,
          totalAmount: rows.reduce<number>((sum,r: any) => sum + Number(r.amount),0)});
        break;
      }
      case 'transit-summary': {
        const rows = transitReport.data.filter((r: any) => r.entry_date >= startDate && r.entry_date <= endDate &&
          (customerId === 'all' || r.customer_id === customerId) && (itemId === 'all' || r.item_id === itemId) &&
          (locationId === 'all' || r.loading_place === locationId));
        setReportData({type: 'Transit Summary', period: `${startDate} to ${endDate}`, items: rows,
          totalQuantity: rows.reduce<number>((sum,r: any) => sum + Number(r.net_weight || 0),0)});
        break;
      }
      case 'sales-summary':
        const totalSales = filteredSales.reduce((sum: number, sale: any) => sum + (Number(sale.total_amount) || 0), 0);
        const totalQuantity = filteredSales.reduce((sum: number, sale: any) => sum + (Number(sale.quantity) || 0), 0);
        
        setReportData({
          type: 'Sales Summary',
          period: `${startDate} to ${endDate}`,
          totalRecords: filteredSales.length,
          totalAmount: totalSales,
          totalQuantity: totalQuantity,
          averagePerSale: filteredSales.length > 0 ? (Number(totalSales) / Number(filteredSales.length)) : 0,
          items: filteredSales
        });
        break;

      case 'customer-summary':
        const customerSales = filteredSales.reduce((acc: any, sale: any) => {
          const customer = (customers || []).find((c: any) => c.id === sale.customer_id);
          const customerName = (customer as any)?.name_english || 'Unknown';
          
          if (!acc[sale.customer_id]) {
            acc[sale.customer_id] = {
              customerName,
              totalAmount: 0,
              totalQuantity: 0,
              salesCount: 0
            };
          }
          
          acc[sale.customer_id].totalAmount += (Number(sale.total_amount) || 0);
          acc[sale.customer_id].totalQuantity += (Number(sale.quantity) || 0);
          acc[sale.customer_id].salesCount += 1;
          
          return acc;
        }, {});
        
        setReportData({
          type: 'Customer Summary',
          period: `${startDate} to ${endDate}`,
          totalCustomers: Object.keys(customerSales).length,
          items: Object.entries(customerSales).map(([id, data]: [string, any]) => ({
            id,
            ...data
          }))
        });
        break;

      case 'item-summary':
        const itemSales = filteredSales.reduce((acc: any, sale: any) => {
          const item = (items || []).find((i: any) => i.id === sale.item_id);
          const itemName = (item as any)?.name_english || 'Unknown';
          
          if (!acc[sale.item_id]) {
            acc[sale.item_id] = {
              itemName,
              totalAmount: 0,
              totalQuantity: 0,
              salesCount: 0
            };
          }
          
          acc[sale.item_id].totalAmount += (Number(sale.total_amount) || 0);
          acc[sale.item_id].totalQuantity += (Number(sale.quantity) || 0);
          acc[sale.item_id].salesCount += 1;
          
          return acc;
        }, {});
        
        setReportData({
          type: 'Item Summary',
          period: `${startDate} to ${endDate}`,
          totalItems: Object.keys(itemSales).length,
          items: Object.entries(itemSales).map(([id, data]: [string, any]) => ({
            id,
            ...data
          }))
        });
        break;

      default:
        setReportData(null);
    }

    toast({ title: 'Report generated', description: 'Report generated successfully' });
  };

  const excelReport = () => {
    const names = new Map(customers.map(c => [c.id, c.name_english]));
    const products = new Map(items.map(i => [i.id, i.name_english]));
    const rows = reportData.items.map((r: any) => {
      switch (selectedReport) {
        case 'receipt-summary':
          return { Date: excelDate(r.receipt_date), Receipt: r.receipt_no, Customer: names.get(r.customer_id),
            Method: r.payment_method, Remarks: r.remarks, 'Amount (₹)': r.amount };
        case 'transit-summary':
          return { Date: excelDate(r.entry_date), Entry: r.serial_no, Customer: names.get(r.customer_id),
            Item: products.get(r.item_id), Mill: r.loading_place, 'Lorry no': r.lorry_no,
            'Empty kg': r.empty_weight, 'Load kg': r.load_weight, 'Net kg': r.net_weight };
        case 'sales-summary':
          return { Date: excelDate(r.sale_date), Bill: r.bill_serial_no, Customer: names.get(r.customer_id),
            Item: products.get(r.item_id), Mill: r.loading_place, 'Lorry no': r.lorry_no,
            'Quantity (kg)': r.quantity, 'Rate (₹)': r.rate, 'Amount (₹)': r.total_amount };
        default:
          return { [selectedReport === 'customer-summary' ? 'Customer' : 'Item']: r.customerName || r.itemName,
            Sales: r.salesCount, 'Quantity (kg)': r.totalQuantity, 'Amount (₹)': r.totalAmount };
      }
    });
    return { rows, summary: { Period: reportData.period, Records: rows.length, 'Quantity (kg)': reportData.totalQuantity,
      'Amount (₹)': reportData.totalAmount, 'Average sale (₹)': reportData.averagePerSale } };
  };

  const exportReport = () => {
    if (!reportData) {
      toast({ title: 'Error', description: 'Please generate a report first', variant: 'destructive' });
      return;
    }

    const dataStr = JSON.stringify(reportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedReport}-${startDate}-to-${endDate}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    toast({ title: 'Report exported', description: 'Report exported successfully' });
  };

  const handleExportGSTExcel = async () => {
    const result = await exportGSTExcel({
      sales: sales as any[] || [],
      customers: customers as any[] || [],
      items: items as any[] || [],
      startDate,
      endDate,
      excludeDSeries: true
    }).catch(() => ({ success: false, message: 'Could not save the GST report.' }));

    if (result.success) {
      toast({ title: 'GST Report Exported', description: result.message });
    } else {
      toast({ title: 'GST export unavailable', description: result.message, variant: 'destructive' });
    }
  };

  if (source.loading) {
    return (
      <MobileLayout title="Reports">
        <div className="py-10 text-center text-muted-foreground">Loading reports...</div>
      </MobileLayout>
    );
  }

  return (
    <MobileLayout title="Reports">
      <div className="space-y-6">
        {/* Report Configuration */}
        <Card>
          <CardHeader>
            <CardTitle>Generate Report</CardTitle>
            <CardDescription>Configure and generate various business reports</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="reportType">Report Type</Label>
              <Select value={selectedReport} onValueChange={setSelectedReport}>
                <SelectTrigger>
                  <SelectValue placeholder="Select report type" />
                </SelectTrigger>
                <SelectContent>
                  {reportTypes.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      <div className="flex items-center gap-2">
                        <type.icon className="h-4 w-4" />
                        {type.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="startDate">Start Date</Label>
                <Input
                  id="startDate"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="endDate">End Date</Label>
                <Input
                  id="endDate"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            {/* Optional Filters */}
            <div>
              <Label htmlFor="customer">Customer (Optional)</Label>
              <PartySelect role="customer" allowDisabled value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger>
                  <SelectValue placeholder="All customers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All customers</SelectItem>
                  {(customers || []).map((customer: any) => (
                    <PartyOption party={customer} key={customer.id} value={customer.id}>
                      {customer.name_english}
                    </PartyOption>
                  ))}
                </SelectContent>
              </PartySelect>
            </div>

            <div hidden={selectedReport === 'receipt-summary'}>
              <Label htmlFor="item">Item (Optional)</Label>
              <Select value={itemId} onValueChange={setItemId}>
                <SelectTrigger>
                  <SelectValue placeholder="All items" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All items</SelectItem>
                  {(items || []).map((item: any) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name_english}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div hidden={selectedReport === 'receipt-summary'}>
              <Label htmlFor="location">Company / Location (Optional)</Label>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger>
                  <SelectValue placeholder="All locations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All locations</SelectItem>
                  {(locations || []).map((loc: any) => (
                    <SelectItem key={loc.location_code} value={loc.location_code}>
                      {loc.location_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={generateReport} className="flex-1">
                <FileText className="h-4 w-4 mr-2" />
                Generate Report
              </Button>
              {reportData && (
                <Button onClick={exportReport} variant="outline">
                  <Download className="h-4 w-4 mr-2" />
                  JSON
                </Button>
              )}
              {reportData && <ExcelButton title={reportData.type} report={excelReport} />}
              <Button onClick={handleExportGSTExcel} variant="secondary" disabled={salesReport.loading || !!salesReport.error}>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                GST Excel
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Report Results */}
        {reportData && (
          <Card>
            <CardHeader>
              <CardTitle>{reportData.type}</CardTitle>
              <CardDescription>Period: {reportData.period}</CardDescription>
            </CardHeader>
            <CardContent>
              {selectedReport === 'receipt-summary' && <p>{reportData.items.length} receipts · ₹{reportData.totalAmount.toLocaleString('en-IN')}</p>}
              {selectedReport === 'transit-summary' && <p>{reportData.items.length} outward entries · {reportData.totalQuantity.toLocaleString('en-IN')} kg</p>}
              {selectedReport === 'sales-summary' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="text-center p-4 bg-primary/10 rounded-lg">
                      <div className="text-2xl font-bold text-primary">
                        {reportData.totalRecords}
                      </div>
                      <div className="text-sm text-primary">Total Sales</div>
                    </div>
                    <div className="text-center p-4 bg-secondary/20 rounded-lg">
                      <div className="text-2xl font-bold text-secondary-foreground">
                        ₹{reportData.totalAmount.toFixed(2)}
                      </div>
                      <div className="text-sm text-secondary-foreground">Total Amount</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="text-center p-4 bg-accent/20 rounded-lg">
                      <div className="text-2xl font-bold text-accent-foreground">
                        {reportData.totalQuantity.toFixed(2)}
                      </div>
                      <div className="text-sm text-accent-foreground">Total Quantity</div>
                    </div>
                    <div className="text-center p-4 bg-muted rounded-lg">
                      <div className="text-2xl font-bold text-muted-foreground">
                        ₹{reportData.averagePerSale.toFixed(2)}
                      </div>
                      <div className="text-sm text-muted-foreground">Avg Per Sale</div>
                    </div>
                  </div>
                </div>
              )}

              {(selectedReport === 'customer-summary' || selectedReport === 'item-summary') && (
                <div className="space-y-4">
                  <div className="text-center p-4 bg-primary/10 rounded-lg">
                    <div className="text-2xl font-bold text-primary">
                      {selectedReport === 'customer-summary' ? reportData.totalCustomers : reportData.totalItems}
                    </div>
                    <div className="text-sm text-primary">
                      {selectedReport === 'customer-summary' ? 'Total Customers' : 'Total Items'}
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    {reportData.items.map((item: any, index: number) => (
                      <div key={index} className="p-3 border rounded-lg">
                        <div className="font-medium">
                          {selectedReport === 'customer-summary' ? item.customerName : item.itemName}
                        </div>
                        <div className="grid grid-cols-3 gap-2 mt-2 text-sm text-muted-foreground">
                          <div>Sales: {item.salesCount}</div>
                          <div>Qty: {item.totalQuantity.toFixed(2)}</div>
                          <div>₹{item.totalAmount.toFixed(2)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </MobileLayout>
  );
};

export default MobileReports;
