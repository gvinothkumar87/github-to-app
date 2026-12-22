import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import XLSX from 'xlsx';

function moduleFor(name, dependencies = {}) {
  const source = readFileSync(new URL('../src/lib/exports/' + name + '.ts', import.meta.url), 'utf8');
  const {outputText} = ts.transpileModule(source, {compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
  }});
  const exports = {};
  new Function('exports','require',outputText)(exports, key => dependencies[key]);
  return exports;
}
const excel = moduleFor('reportExcel', {xlsx: XLSX});
const {reportPages} = moduleFor('reportPages');
const reopen = book => XLSX.read(XLSX.write(book,{type:'buffer',bookType:'xlsx'}),{type:'buffer',cellDates:true});

test('GST summary and workbook add settlement debit notes and subtract credit notes', async () => {
  let book;
  const gst = moduleFor('gstExcel', {
    xlsx: XLSX, 'date-fns': await import('date-fns'),
    './reportExcel': {saveWorkbook: async value => { book = reopen(value); }},
  });
  const options = {
    sales: [], customers: [], items: [], startDate: '2026-11-01', endDate: '2026-11-30',
    debitNotes: [{note_no:'DN1', note_date:'2026-11-05', amount:5250, settlement_base:5000, settlement_igst:true, gst_percentage:5}],
    creditNotes: [{note_no:'CN1', note_date:'2026-11-06', amount:0.22, settlement_base:0.20, settlement_igst:false, gst_percentage:5}],
  };
  const totals = gst.calculateGSTSummary(options);
  assert.equal(totals.totalIGST, 250);
  assert.equal(totals.grandTotal, 5249.78);
  await gst.exportGSTExcel(options);
  const [debit, credit] = XLSX.utils.sheet_to_json(book.Sheets['GST Report']);
  assert.equal(debit.IGST,'250.00');
  assert.equal(debit.CGST,'0.00');
  assert.equal(debit['FINAL TOTAL'],'5250.00');
  assert.equal(credit.CGST,'-0.01');
  assert.equal(credit.AMOUNT,'-0.20');
});

test('workbook round trip retains dates, text, numbers, filters and formula-like labels as text', () => {
  const book = reopen(excel.reportWorkbook('Sales ledger', {rows: [
    {Date:excel.excelDate('2026-10-15'), Bill:'000135', Customer:'தமிழ்', Amount:562250.75, Remarks:'=1+1'},
  ], summary: {Records:1, Total:562250.75}}));
  const sheet = book.Sheets['Sales ledger'];
  assert.equal(sheet.A2.t,'d');
  assert.equal(sheet.A2.w,'15/10/2026');
  assert.equal(excel.excelDate('2026-10-15').v,46310);
  assert.equal(sheet.B2.v,'000135');
  assert.equal(sheet.C2.v,'தமிழ்');
  assert.equal(sheet.D2.t,'n');
  assert.equal(sheet.D2.v,book.Sheets.Summary.B2.v);
  assert.equal(sheet.E2.f,undefined);
  assert.equal(sheet.E2.v,'=1+1');
  assert.equal(sheet['!autofilter'].ref,'A1:E2');
});

test('paging reads past 1000 rows and discards partial results when a page fails', async () => {
  const rows = Array.from({length:1042},(_,id)=>({id}));
  const query = {range:async (a,b)=>({data:rows.slice(a,b+1),error:null})};
  assert.deepEqual((await reportPages(query)).data,rows);
  const failed = await reportPages({range:(a,b)=>a ? {error:{message:'offline'}} : query.range(a,b)});
  assert.equal(failed.data,null);
  assert.equal(failed.error.message,'offline');
});

test('combined export includes the full statement and checks for changes between pages',async () => {
  const shown = {count:103, opening:100, closing:-3, debit:0, credit:103, customer:'Test',supplier:'Supplier',
    customer_code:'001',supplier_code:'002'};
  const rows = Array.from({length:103},(_,i)=>({id:String(i),source:'Supplier',transaction_date:'2026-10-15',
    transaction_type:'purchase',credit_amount:1,debit_amount:0,balance:99-i}));
  let change = false;
  const offsets = [];
  const supabase = {rpc:async (_,args)=>{
    const offset = args.p_offset;
    offsets.push(offset);
    return {data:{...shown, count:change && offset ? 104 : 103, rows:rows.slice(offset,offset+50)}};
  }};
  const {combinedReport} = moduleFor('partyLedgerExcel',{
    '@/integrations/supabase/client':{supabase},
    '@/services/combinedLedgerDetails':{combinedLedgerDetails:async page=>page},
    './reportExcel':excel,
  });
  const run = () => combinedReport('customer','test','','',shown);
  const report = await run();
  assert.deepEqual(offsets,[0,50,100]);
  const book = reopen(excel.reportWorkbook('Combined ledger',report));
  const entries = XLSX.utils.sheet_to_json(book.Sheets['Combined ledger']);
  assert.equal(entries.length,103);
  assert.equal(entries[102]['Dr / Cr'],'Cr');
  assert.equal(report.summary['Closing (₹)'],-3);
  assert.equal(report.summary['Total credit (₹)'],103);
  change=true;
  await assert.rejects(run(),/statement changed/);
});
