# E-Way Bill numbering transition (January 2027)

## What changed

- The GSTN advisory dated 4 November 2026 schedules regular EWB numbers to grow from 12 to 14 digits, and consolidated numbers from 10 to 11 digits, from 1 January 2027.
- Existing sales database migration and PowerSync mapping already use text for EWB identifiers; no SQL migration needed based on checked-in schemas.
- Sandbox requests now select TaxPro Portal 2 using the documented IRPUrl query parameter. Both e-invoice authentication/IRN-linked calls and standalone EWB authentication/actions use the same selected sandbox portal. Production routing is unchanged. Set VITE_TAXPRO_SANDBOX_PORTAL=1 for a separate legacy sandbox build if required.
- Auth tokens, EWB details and negative-auth capability caches distinguish sandbox portals. Credential replacement/clear invalidates the corresponding cache.
- Numeric NIC request fields accept exact 12/14 digit EWBs and 10/11 digit consolidated identifiers where relevant, rejecting malformed values rather than truncating.
- Duplicate-generation recovery no longer fabricates an EWB if retrieval fails. Reconcile the existing portal record instead of generating again.
- No central backend edits are required for the query parameter: the existing canonical client-platform taxpro-gsp function already forwards queryParams. Confirm that the test project's deployed function matches it before testing.

## Local verification

Run:

    npm ci
    node --test tests/ewayBillCompatibility.test.mjs tests/apiUsageReduction.test.mjs tests/billCancellation.test.mjs tests/noteEinvoice.test.mjs
    npm run build

Tests use synthetic data and mock all API and Supabase requests. They assert old/new generation result persistence, lookup, Part B, extension, cancellation, print handoff, HTML/barcode rendering, token isolation, no fake EWB generation, and exact numeric round trips. These are not GSTN end-to-end tests.

The consolidated print menu currently accepts an ordinary sales EWB number and retrieves ordinary EWB details. This is not evidence of a complete consolidated EWB workflow; numeric format compatibility is tested, but actual consolidated generation/lookup/print requires a separate verified CEWB flow if used.

## Pre-release acceptance (isolated test project only)

1. Confirm server-managed TaxPro sandbox credentials and canonical deployed proxy. Never copy secrets into the frontend or use production sales records.
2. Use a sandbox-enabled company setting in the approved test project and synthetic sales/vehicle records. Authenticate, generate standalone EWB and IRN + EWB, then retrieve the 14-digit numbers. Verify exact values in sales and offline sync. Do not replay generation if the provider indicates an existing bill; reconcile instead.
3. Update Part B, extend if eligible, and cancel test-only records. Test local PDF and scan the barcode/QR. The official TaxPro print sandbox path currently requests a demo PDF, not actual generated data; verify the real 14-digit print contract with TaxPro before relying on it.
4. Verify legacy 12-digit lookup and printing, and test the 10/11-digit consolidated flow separately if used. Test the selected portal's old-record interoperability as applicable; do not infer new number portal origin from old digit-position rules.
5. Verify deployed schema types, no number truncation, no production route changes. Record the test results; get explicit approval for the frontend release to the intended production target. Desktop/mobile installations need their respective rebuilds/releases. No backend deployment, schema change, or credential change is part of this branch.

Sources:
- https://docs.ewaybillgst.gov.in/Documents/ewb_no_14digits_advisory.pdf
- https://docs.ewaybillgst.gov.in/apidocs/release-notes.html
- https://gsthelp.charteredinfo.com/ewb/support_for_multiple_irp.htm
- https://gsthelp.charteredinfo.com/e-Invoice/support_for_multiple_irp_and_interoperability.htm
