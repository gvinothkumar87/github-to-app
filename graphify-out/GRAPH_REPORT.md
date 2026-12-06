# Graph Report - github-to-app123  (2026-12-06)

## Corpus Check
- 330 files · ~308,599 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1391 nodes · 4868 edges · 82 communities (53 shown, 17 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 8 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0b388730`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- button.tsx
- useLanguage
- cn
- dependencies
- react
- Purchases.tsx
- UnifiedBillsList.tsx
- package.json
- runtime.ts
- einvoiceService.ts
- databaseService
- syncService
- utils.ts
- GRM Sales Mobile App
- InvoiceGenerator.tsx
- devDependencies
- command.tsx
- noteEinvoice.test.mjs
- compilerOptions
- components.json
- class-variance-authority
- compilerOptions
- build
- carousel.tsx
- hooks/use-toast.ts
- ewayBillTemplate.ts
- API Usage Audit Report
- GoogleDriveOAuthMobile
- form.tsx
- TaxPro GSP – Complete API Reference
- toast.tsx
- chart.tsx
- gstExcel.ts
- DebitNoteInvoiceGenerator.tsx
- compilerOptions
- pagination.tsx
- GoogleDriveOAuth
- ExampleInstrumentedTest.java
- API Usage Remediation Plan
- navigation-menu.tsx
- breadcrumb.tsx
- drawer.tsx
- scripts
- notePrintTemplate.ts
- Welcome to your Lovable project
- accordion.tsx
- taxpro-gsp/index.ts
- Shared backend instructions
- gradlew
- extract-template.cjs
- Q: Which listed Supabase secrets are used by github-to-app123 and what do they do?
- Q: What are the TAXPRO Supabase secrets and how should another GSTIN be onboarded?
- Q: Can the same GSP ASP credentials be used for separate clients and can anyone use them?
- Q: What is the production-safe implementation plan for TaxPro credential isolation?
- radio-group.tsx
- EntryImage
- upload-to-google-drive/index.ts
- taxproCredentialSecurity.test.mjs
- MainActivity.java
- Q: What depends on taxpro-gsp and how are mutating TaxPro requests retried?
- grm-username-login/index.ts
- billCancellation.database.mjs
- disabledParties.database.mjs
- rules/graphify.md
- workflows/graphify.md
- google-drive-oauth/index.ts
- username-login/index.ts
- BILL_CANCELLATION.md
- _
- BridgeActivity

## God Nodes (most connected - your core abstractions)
1. `cn()` - 236 edges
2. `react` - 149 edges
3. `useLanguage()` - 141 edges
4. `useToast()` - 101 edges
5. `lucide-react` - 86 edges
6. `Button` - 81 edges
7. `supabase` - 73 edges
8. `Card` - 72 edges
9. `CardContent` - 70 edges
10. `CardHeader` - 56 edges

## Surprising Connections (you probably didn't know these)
- `setup()` --indirect_call--> `noteTax()`  [INFERRED]
  tests/noteEinvoice.test.mjs → src/utils/notePrintTemplate.ts
- `AccordionItem` --calls--> `cn()`  [EXTRACTED]
  src/components/ui/accordion.tsx → src/lib/utils.ts
- `AccordionTrigger` --calls--> `cn()`  [EXTRACTED]
  src/components/ui/accordion.tsx → src/lib/utils.ts
- `AccordionContent` --calls--> `cn()`  [EXTRACTED]
  src/components/ui/accordion.tsx → src/lib/utils.ts
- `AlertTitle` --calls--> `cn()`  [EXTRACTED]
  src/components/ui/alert.tsx → src/lib/utils.ts

## Import Cycles
- None detected.

## Communities (82 total, 17 thin omitted)

### Community 0 - "button.tsx"
Cohesion: 0.10
Nodes (82): date-fns, sonner, BillsListProps, ExtendedOutwardEntry, AmountReceivedFormProps, CompanySettingsFormProps, CustomerFormProps, ShipAddressFormRow (+74 more)

### Community 1 - "useLanguage"
Cohesion: 0.06
Nodes (84): BillsList(), CreditNoteInvoiceGenerator(), CustomerLedgerView(), DebitNoteInvoiceGenerator(), AdminDeleteForm(), AmountReceivedForm(), CompanySettingsForm(), CreditNoteForm() (+76 more)

### Community 2 - "cn"
Cohesion: 0.05
Nodes (68): @radix-ui/react-context-menu, @radix-ui/react-dropdown-menu, @radix-ui/react-menubar, @radix-ui/react-separator, @radix-ui/react-tooltip, AlertDialogOverlay, CardFooter, ContextMenuCheckboxItem (+60 more)

### Community 3 - "dependencies"
Cohesion: 0.03
Nodes (71): dependencies, @capacitor/android, @capacitor/app, @capacitor/browser, @capacitor/camera, @capacitor/cli, @capacitor-community/sqlite, @capacitor/core (+63 more)

### Community 4 - "react"
Cohesion: 0.09
Nodes (35): @capacitor/app, @capacitor-community/sqlite, @capacitor/network, lucide-react, @radix-ui/react-progress, react, react-router-dom, Badge() (+27 more)

### Community 5 - "Purchases.tsx"
Cohesion: 0.06
Nodes (53): next-themes, @tanstack/react-query, queryClient, BackButtonHandler(), EditCreditNoteForm(), EditDebitNoteForm(), LanguageToggle(), AppSidebar() (+45 more)

### Community 6 - "UnifiedBillsList.tsx"
Cohesion: 0.09
Nodes (49): Audit, CancelledBillsAudit(), object(), AdminDeleteFormProps, EditInwardEntryFormProps, EditPurchaseFormProps, getEmptySupplierFormData(), getSupplierFormData() (+41 more)

### Community 7 - "package.json"
Cohesion: 0.04
Nodes (53): config, author, description, main, name, private, type, version (+45 more)

### Community 8 - "runtime.ts"
Cohesion: 0.07
Nodes (24): @powersync/web, App(), createLocalReadClient(), decode(), field(), fields, LocalSelect, own() (+16 more)

### Community 9 - "einvoiceService.ts"
Cohesion: 0.09
Nodes (22): SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, buildEInvoiceShipDetails(), clearEWayAuthUnavailable(), detailsCacheKey(), ewayAccountKey(), ewayAuthUnavailable, ewayCapabilityKey() (+14 more)

### Community 12 - "utils.ts"
Cohesion: 0.07
Nodes (20): clsx, @radix-ui/react-avatar, @radix-ui/react-checkbox, @radix-ui/react-hover-card, @radix-ui/react-scroll-area, @radix-ui/react-slider, @radix-ui/react-switch, react-resizable-panels (+12 more)

### Community 13 - "GRM Sales Mobile App"
Cohesion: 0.07
Nodes (27): 1. Install Dependencies, 2. Initialize Capacitor, 3. Add Platforms, 4. Build and Sync, 5. Run on Device/Simulator, Adding New Features, Architecture, Benefits (+19 more)

### Community 14 - "InvoiceGenerator.tsx"
Cohesion: 0.19
Nodes (17): @capacitor/core, qrcode, CreditNote, CreditNoteInvoiceGeneratorProps, Customer, Item, CompanyDetails, IrnInputDialog() (+9 more)

### Community 15 - "devDependencies"
Cohesion: 0.09
Nodes (23): devDependencies, autoprefixer, cross-env, electron, electron-builder, eslint, @eslint/js, eslint-plugin-react-hooks (+15 more)

### Community 16 - "command.tsx"
Cohesion: 0.10
Nodes (19): cmdk, @radix-ui/react-dialog, Command, CommandDialogProps, CommandEmpty, CommandGroup, CommandInput, CommandItem (+11 more)

### Community 17 - "noteEinvoice.test.mjs"
Cohesion: 0.10
Nodes (14): typescript, serviceCode, settings, supabase, bill, source, { buildNotePrintHtml, noteTax }, company (+6 more)

### Community 18 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+11 more)

### Community 19 - "components.json"
Cohesion: 0.12
Nodes (16): aliases, components, hooks, lib, ui, utils, rsc, $schema (+8 more)

### Community 20 - "class-variance-authority"
Cohesion: 0.17
Nodes (13): class-variance-authority, @radix-ui/react-toggle, @radix-ui/react-toggle-group, Alert, AlertDescription, AlertTitle, alertVariants, ToggleGroup (+5 more)

### Community 21 - "compilerOptions"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, isolatedModules, lib, module, moduleDetection, moduleResolution, noEmit (+7 more)

### Community 22 - "build"
Cohesion: 0.13
Nodes (15): build, appId, copyright, directories, files, nsis, productName, win (+7 more)

### Community 23 - "carousel.tsx"
Cohesion: 0.17
Nodes (14): embla-carousel-react, Carousel, CarouselApi, CarouselContent, CarouselContext, CarouselContextProps, CarouselItem, CarouselNext (+6 more)

### Community 24 - "hooks/use-toast.ts"
Cohesion: 0.19
Nodes (13): Action, ActionType, actionTypes, addToRemoveQueue(), dispatch(), genId(), listeners, memoryState (+5 more)

### Community 25 - "ewayBillTemplate.ts"
Cohesion: 0.25
Nodes (13): CODE128_PATTERNS, EwayBillPrintParams, generateCode128Svg(), generateEwayBillHtml(), get(), getEwayBillContentHtml(), getEwayBillStyles(), getStateName() (+5 more)

### Community 26 - "API Usage Audit Report"
Cohesion: 0.14
Nodes (13): API Usage Audit Report, Confidence and limitation, Critical: one user action can fan out into several billable API calls, Executive summary, Findings, High: cancellation fallback can probe multiple endpoint/payload combinations, High: failed E-way authentication is retried on every later action, High: proxy failover may submit one logical request up to three times (+5 more)

### Community 27 - "GoogleDriveOAuthMobile"
Cohesion: 0.20
Nodes (3): @capacitor/browser, GoogleDriveOAuthMobile, GoogleTokens

### Community 28 - "form.tsx"
Cohesion: 0.19
Nodes (12): @radix-ui/react-label, react-hook-form, FormControl, FormDescription, FormFieldContext, FormFieldContextValue, FormItem, FormItemContext (+4 more)

### Community 29 - "TaxPro GSP – Complete API Reference"
Cohesion: 0.17
Nodes (11): Cancel API Implementation Status, Cancel EWB Reason Codes, Cancel IRN Reason Codes, Common Auth Headers / Query Params, E-Invoice APIs, E-Way Bill APIs, Endpoints, EXTENDVALIDITY Payload Rules (+3 more)

### Community 30 - "toast.tsx"
Cohesion: 0.26
Nodes (10): @radix-ui/react-toast, Toast, ToastAction, ToastActionElement, ToastClose, ToastDescription, ToastProps, ToastTitle (+2 more)

### Community 31 - "chart.tsx"
Cohesion: 0.23
Nodes (10): recharts, ChartConfig, ChartContainer, ChartContext, ChartContextProps, ChartLegendContent, ChartTooltipContent, getPayloadConfigFromPayload() (+2 more)

### Community 32 - "gstExcel.ts"
Cohesion: 0.18
Nodes (11): xlsx, calculateGSTSummary(), CreditNote, Customer, DebitNote, exportGSTExcel(), GSTExcelOptions, GSTSummary (+3 more)

### Community 33 - "DebitNoteInvoiceGenerator.tsx"
Cohesion: 0.20
Nodes (9): Customer, DebitNote, DebitNoteInvoiceGeneratorProps, Item, cancelBill(), CancellableBillType, tables, einvoiceService (+1 more)

### Community 34 - "compilerOptions"
Cohesion: 0.18
Nodes (10): compilerOptions, allowJs, noImplicitAny, noUnusedLocals, noUnusedParameters, paths, skipLibCheck, strictNullChecks (+2 more)

### Community 35 - "pagination.tsx"
Cohesion: 0.20
Nodes (9): ButtonProps, Pagination(), PaginationContent, PaginationEllipsis(), PaginationItem, PaginationLink(), PaginationLinkProps, PaginationNext() (+1 more)

### Community 37 - "ExampleInstrumentedTest.java"
Cohesion: 0.33
Nodes (5): ExampleInstrumentedTest, ExampleUnitTest, androidx.test.ext.junit.runners.AndroidJUnit4, org.junit.runner.RunWith, org.junit.Test

### Community 38 - "API Usage Remediation Plan"
Cohesion: 0.22
Nodes (8): API Usage Remediation Plan, Expected impact, Goal, Phase 1 — Immediate request-amplification controls (implemented), Phase 2 — Observability (next deployment task), Phase 3 — Durable idempotency and reconciliation, Rollout, Verification

### Community 39 - "navigation-menu.tsx"
Cohesion: 0.25
Nodes (8): @radix-ui/react-navigation-menu, NavigationMenu, NavigationMenuContent, NavigationMenuIndicator, NavigationMenuList, NavigationMenuTrigger, navigationMenuTriggerStyle, NavigationMenuViewport

### Community 40 - "breadcrumb.tsx"
Cohesion: 0.22
Nodes (8): @radix-ui/react-slot, Breadcrumb, BreadcrumbEllipsis(), BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator()

### Community 41 - "drawer.tsx"
Cohesion: 0.22
Nodes (7): vaul, DrawerContent, DrawerDescription, DrawerFooter(), DrawerHeader(), DrawerOverlay, DrawerTitle

### Community 42 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, build, build:dev, build:electron, dev, dev:electron, lint, preview

### Community 43 - "notePrintTemplate.ts"
Cohesion: 0.36
Nodes (7): buildNotePrintHtml(), escape(), NotePrintData, NotePrintParty, noteTax(), PrintableNote, printNote()

### Community 44 - "Welcome to your Lovable project"
Cohesion: 0.29
Nodes (6): Can I connect a custom domain to my Lovable project?, How can I deploy this project?, How can I edit this code?, Project info, Welcome to your Lovable project, What technologies are used for this project?

### Community 45 - "accordion.tsx"
Cohesion: 0.40
Nodes (4): @radix-ui/react-accordion, AccordionContent, AccordionItem, AccordionTrigger

### Community 47 - "Shared backend instructions"
Cohesion: 0.50
Nodes (3): Canonical backend source, Making changes, Shared backend instructions

### Community 48 - "gradlew"
Cohesion: 0.83
Nodes (3): gradlew script, die(), warn()

### Community 49 - "extract-template.cjs"
Cohesion: 0.50
Nodes (3): fs, invoiceContent, printMatch

### Community 50 - "Q: Which listed Supabase secrets are used by github-to-app123 and what do they do?"
Cohesion: 0.50
Nodes (3): Answer, Q: Which listed Supabase secrets are used by github-to-app123 and what do they do?, Source Nodes

### Community 51 - "Q: What are the TAXPRO Supabase secrets and how should another GSTIN be onboarded?"
Cohesion: 0.50
Nodes (3): Answer, Q: What are the TAXPRO Supabase secrets and how should another GSTIN be onboarded?, Source Nodes

### Community 52 - "Q: Can the same GSP ASP credentials be used for separate clients and can anyone use them?"
Cohesion: 0.50
Nodes (3): Answer, Q: Can the same GSP ASP credentials be used for separate clients and can anyone use them?, Source Nodes

### Community 53 - "Q: What is the production-safe implementation plan for TaxPro credential isolation?"
Cohesion: 0.50
Nodes (3): Answer, Q: What is the production-safe implementation plan for TaxPro credential isolation?, Source Nodes

### Community 54 - "radio-group.tsx"
Cohesion: 0.50
Nodes (3): @radix-ui/react-radio-group, RadioGroup, RadioGroupItem

### Community 55 - "EntryImage"
Cohesion: 0.83
Nodes (4): EntryImage(), getGoogleDriveFileId(), getImageSrc(), getViewUrl()

### Community 97 - "_"
Cohesion: 0.10
Nodes (9): _, r, s, o, __dirname, MAIN_DIST, RENDERER_DIST, VITE_DEV_SERVER_URL (+1 more)

## Knowledge Gaps
- **430 isolated node(s):** `config`, `$schema`, `style`, `rsc`, `tsx` (+425 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 542 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **17 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `button.tsx`, `useLanguage`, `cn`, `Purchases.tsx`, `UnifiedBillsList.tsx`, `package.json`, `runtime.ts`, `utils.ts`, `InvoiceGenerator.tsx`, `command.tsx`, `class-variance-authority`, `carousel.tsx`, `hooks/use-toast.ts`, `form.tsx`, `toast.tsx`, `chart.tsx`, `DebitNoteInvoiceGenerator.tsx`, `pagination.tsx`, `navigation-menu.tsx`, `breadcrumb.tsx`, `drawer.tsx`, `accordion.tsx`, `radio-group.tsx`?**
  _High betweenness centrality (0.150) - this node is a cross-community bridge._
- **Why does `cn()` connect `cn` to `button.tsx`, `useLanguage`, `react`, `Purchases.tsx`, `UnifiedBillsList.tsx`, `utils.ts`, `InvoiceGenerator.tsx`, `command.tsx`, `class-variance-authority`, `carousel.tsx`, `form.tsx`, `toast.tsx`, `chart.tsx`, `pagination.tsx`, `navigation-menu.tsx`, `breadcrumb.tsx`, `drawer.tsx`, `accordion.tsx`, `radio-group.tsx`?**
  _High betweenness centrality (0.122) - this node is a cross-community bridge._
- **Why does `dependencies` connect `dependencies` to `package.json`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **What connects `config`, `$schema`, `style` to the rest of the system?**
  _430 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `button.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10372960372960373 - nodes in this community are weakly interconnected._
- **Should `useLanguage` be split into smaller, more focused modules?**
  _Cohesion score 0.060626858842370165 - nodes in this community are weakly interconnected._
- **Should `cn` be split into smaller, more focused modules?**
  _Cohesion score 0.045454545454545456 - nodes in this community are weakly interconnected._