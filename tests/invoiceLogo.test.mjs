import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(name, dependencies = {}) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, key => dependencies[key]);
  return exports;
}
const logos = load('utils/invoiceLogo');
const { generateInvoiceHtml } = load('utils/invoiceTemplate', { './invoiceLogo': logos });
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
function render(location, code, logo, qr = '', irn = '', outward = '') {
  const sale = { loading_place: location, sale_date: '2026-01-01', rate: 10, quantity: 2, irn };
  const item = { gst_percentage: 0 };
  return generateInvoiceHtml({
    sale, allSales: [sale], item, allItems: [item], customer: {},
    outwardEntry: { loading_place: outward },
    companySettings: { location_code: code, invoice_logo: logo, company_name: 'Govindan Rice Mill' },
    getDisplayName: () => 'Sample', convertNumberToWords: () => 'Twenty',
    baseAmount: 20, totalAmount: 20, totalQuantity: 2, gstAmount: 0, allGstZero: true,
    qrCodeDataUrl: qr,
  });
}
test('company initials appear only when the location has neither a QR nor a logo', () => {
  assert.equal(logos.companyInitials('Govindan Rice Mill'), 'GRM');
  assert.equal(logos.companyInitials(' Govindan Modern Rice Mill '), 'GMRM');
  assert.equal(logos.companyInitials('A. B. & Sons'), 'ABS');
  assert.equal(logos.companyInitials('GRM'), 'GRM');
  assert.equal(logos.companyMonogram('  '), null);
  const src = render('A','A',null).match(/src="([^"]+)" alt="Company initials"/);
  assert.ok(src);
  assert.match(decodeURIComponent(src[1]), />GRM<\/text>/);
  assert.doesNotMatch(render('A','B',null), /company-initials/);
  assert.doesNotMatch(render('A','A',png), /company-initials/);
  assert.doesNotMatch(render('A','A',null,'data:image/png;base64,QR'), /company-initials/);
});
test('sales invoice uses only the matching location, including outward-only entries', () => {
  assert.ok(render(' A ', 'a', png).includes(png));
  assert.ok(render(null, 'B', png, '', '', 'B').includes(png));
  assert.ok(!render('A', 'B', png, '', '', 'B').includes(png));
  assert.ok(!render(null, 'B', png).includes(png));
  assert.doesNotMatch(render('A', 'A', null), /lovable-uploads|class="logo"/);
  assert.doesNotMatch(render('A', 'A', png + '" onerror="bad'), /onerror|class="logo"/);
});
test('the e-invoice QR takes priority and a missing QR permits the location logo', () => {
  for (const irn of ['IRN', '']) {
    const html = render('A','A',png,'data:image/png;base64,QR',irn);
    assert.match(html, /alt="IRN QR Code"/);
    assert.ok(!html.includes(png));
  }
  assert.ok(render('A','A',png,'','IRN').includes(png));
});
test('settings and printing support databases awaiting the new column', async () => {
  const calls = [];
  const client = {
    from(){return this},
    select(columns){calls.push(columns); return this},
    eq(){return this},
    order(){return calls.length === 1 ? { error:{ code:'42703', message:'invoice_logo missing' } } : {data:[{location_code:'A'}]}}
  };
  const {invoiceLocations} = load('services/invoiceLocations', {
    '@/integrations/supabase/client':{supabase:client},
    '@/types/company':load('types/company'),
  });
  assert.equal((await invoiceLocations('A')).data[0].location_code,'A');
  assert.equal(calls[0],calls[1]+',invoice_logo');
  assert.doesNotMatch(calls[0],/password|username|\*/);
});
