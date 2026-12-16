import { LedgerBillPreview } from '@/components/LedgerBillPreview';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter as Router, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Bills from "./pages/Bills";
import DebitNote from "./pages/DebitNote";
import CreditNote from "./pages/CreditNote";
import Suppliers from "./pages/Suppliers";
import Purchases from "./pages/Purchases";
import SupplierLedger from "./pages/SupplierLedger";
import StockLedger from "./pages/StockLedger";
import GSTExport from "./pages/GSTExport";
import AmountReceived from "./pages/AmountReceived";
import CompanySettings from "./pages/CompanySettings";
import PageAccessControl from "./pages/PageAccessControl";
import NotFound from "./pages/NotFound";
import Auth from "./pages/Auth";
import GoogleDriveCallback from "./pages/GoogleDriveCallback";
import { AuthProvider } from "./contexts/AuthContext";
import { LanguageProvider } from "./contexts/LanguageContext";
import ProtectedRoute from "./components/ProtectedRoute";
import BackButtonHandler from "./components/BackButtonHandler";

import BillValidationReport from "./pages/BillValidationReport";
import ActivitiesLog from "./pages/ActivitiesLog";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <BackButtonHandler />
        <AuthProvider>
          <LanguageProvider>
            <Routes>
              <Route path="/ledger-bill/:source/:id" element={<LedgerBillPreview />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/auth/google-callback" element={<GoogleDriveCallback />} />
              <Route path="/bills" element={
                <ProtectedRoute>
                  <Bills />
                </ProtectedRoute>
              } />
              <Route path="/bill-validation-report" element={
                <ProtectedRoute>
                  <BillValidationReport />
                </ProtectedRoute>
              } />
              <Route path="/debit-note" element={
                <ProtectedRoute>
                  <DebitNote />
                </ProtectedRoute>
              } />
              <Route path="/credit-note" element={
                <ProtectedRoute>
                  <CreditNote />
                </ProtectedRoute>
              } />
              <Route path="/suppliers" element={
                <ProtectedRoute>
                  <Suppliers />
                </ProtectedRoute>
              } />
              <Route path="/purchases" element={
                <ProtectedRoute>
                  <Purchases />
                </ProtectedRoute>
              } />
              <Route path="/supplier-ledger" element={
                <ProtectedRoute>
                  <SupplierLedger />
                </ProtectedRoute>
              } />
              <Route path="/stock-ledger" element={
                <ProtectedRoute>
                  <StockLedger />
                </ProtectedRoute>
              } />
              <Route path="/gst-export" element={
                <ProtectedRoute>
                  <GSTExport />
                </ProtectedRoute>
              } />
              <Route path="/amount-received" element={
                <ProtectedRoute>
                  <AmountReceived />
                </ProtectedRoute>
              } />
              <Route path="/company-settings" element={
                <ProtectedRoute>
                  <CompanySettings />
                </ProtectedRoute>
              } />
              <Route path="/page-access" element={
                <ProtectedRoute>
                  <PageAccessControl />
                </ProtectedRoute>
              } />
              <Route path="/" element={
                <ProtectedRoute>
                  <Index />
                </ProtectedRoute>
              } />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="/activities" element={
                <ProtectedRoute>
                  <ActivitiesLog />
                </ProtectedRoute>
              } />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </LanguageProvider>
        </AuthProvider>
      </Router>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
