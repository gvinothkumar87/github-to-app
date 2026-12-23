import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const compile = path => ts.transpileModule(
  readFileSync(new URL(path, import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }
).outputText
  .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '')
  .replace(/import\.meta/g, '({ env })');

const serviceCode = compile('../src/services/einvoiceService.ts');
const printCode = compile('../src/utils/ewayBillTemplate.ts');
const makeHtml = new Function('env', printCode + ';return getEwayBillContentHtml;')({});
const storage = () => {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
};

const settings = {
  gstin: '33AAAAA0000A1Z0', company_name: 'Synthetic Mill', address_line1: 'Test address',
  locality: 'Test city', state_code: '33', pin_code: 605201, einvoice_sandbox: true
};
const item = { name_english: 'Test item', hsn_no: '2302', unit: 'KG', gst_percentage: 5 };
const customer = { name_english: 'Synthetic Customer', gstin: '33BBBBB0000B1Z0', address_english: 'Test address', state_code: '33', pin_code: 605201 };
const baseSale = { bill_serial_no: 'TEST-001', sale_date: '2026-12-23', quantity: 10, rate: 100, lorry_no: 'TN00AB0000', irn: 'test-irn' };

function harness({ portal, response, session = storage(), local = storage() } = {}) {
  const calls = [], writes = [];
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'synthetic-session' } } }) },
    from: table => ({ update: data => ({ eq: (column, value) => {
      writes.push({ table, data, column, value });
      return Promise.resolve({ error: null });
    } }) })
  };
  const fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    return response ? response(request) :
      Response.json({ Status: 1, Data: { AuthToken: 'synthetic-token-' + calls.length } });
  };
  const window = { URL: { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} } };
  const document = { createElement: () => ({ click() {} }), body: { appendChild() {}, removeChild() {} } };
  const quietConsole = { log() {}, info() {}, warn() {}, error() {} };
  const { service, number } = new Function('env', 'supabase', 'noteTax', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY',
    'window', 'document', 'fetch', 'sessionStorage', 'localStorage', 'console',
    serviceCode + ';return {service: einvoiceService, number: toEWayBillApiNumber};')(
    { VITE_TAXPRO_SANDBOX_PORTAL: portal }, supabase, {}, 'https://test.invalid', 'test-key',
    window, document, fetch, session, local, quietConsole
  );
  return { service, number, calls, writes, session, local };
}

test('actual proxy requests use Portal 2 only for sandbox, with legacy override', async () => {
  for (const portal of [undefined, '1']) {
    const { service, calls } = harness({ portal });
    await service.authenticate(settings);
    await service.authenticateEWayBill(settings);
    await service.executeRequest(true, '/eiewb/dec/v1.03/ewaybill?Gstin=test', { method: 'POST' });
    await service.executeRequest(true, '/v1.03/dec/ewayapi?action=GetEwayBill&ewbNo=12345678901234', { method: 'GET' });
    await service.executeRequest(false, '/v1.03/dec/ewayapi?action=GetEwayBill', { method: 'GET' });
    await service.executeRequest(false, '/aspapi/v1.0/printewb?showdemo', { method: 'GET' });
    for (const call of calls.slice(0, 4)) {
      assert.equal(call.sandbox, true);
      assert.equal(call.queryParams.IRPUrl, portal ?? '2');
    }
    for (const call of calls.slice(4)) {
      assert.equal(call.sandbox, false);
      assert.equal(call.queryParams.IRPUrl, undefined);
    }
    assert.equal(calls[3].queryParams.ewbNo, '12345678901234');
  }
});

test('credentials and token caches are isolated by sandbox portal and production', async () => {
  const session = storage(), local = storage();
  const one = harness({ portal: '1', session, local });
  const two = harness({ portal: '2', session, local });
  for (const h of [one, two]) {
    await h.service.authenticate(settings);
    await h.service.authenticateEWayBill(settings);
    await h.service.authenticate(settings);
    await h.service.authenticateEWayBill(settings);
    assert.equal(h.calls.length, 2);
  }
  await one.service.authenticate({ ...settings, einvoice_sandbox: false });
  assert.equal(one.calls.length, 3);
  two.service.clearTaxProCredentialCache(settings.gstin, true);
  assert.equal(session.getItem('einvoice_token_' + settings.gstin + '_sandbox-irp1'), null);
  assert.equal(session.getItem('ewaybill_token_' + settings.gstin + '_sandbox-irp2'), null);
  assert.notEqual(session.getItem('einvoice_token_' + settings.gstin + '_prod'), null);
  await two.service.authenticate(settings);
  assert.equal(two.calls.length, 3);
});

test('numeric API fields preserve both valid lengths and reject malformed IDs', () => {
  const { number } = harness();
  for (const id of ['123456789012', '12345678901234', '99999999999999']) {
    assert.equal(String(number(id)), id);
    assert.equal(String(JSON.parse(JSON.stringify(number(id)))), id);
  }
  for (const id of ['1234567890', '12345678901']) assert.equal(String(number(id, true)), id);
  for (const id of ['123456789012x', '1234567890123', '123456789012345', '012345678901', '1e13', '123456789012.3']) {
    assert.throws(() => number(id), /Invalid E-Way Bill number/);
  }
});

for (const id of ['123456789012', '12345678901234']) {
  test('generation, storage, lookup, Part B, extension, cancellation and local print preserve ' + id.length + ' digits', async () => {
    const { service, calls, writes } = harness({ response: request => {
      if (request.serviceType.endsWith('-auth')) return Response.json({ Status: 1, Data: { AuthToken: 'test-token' } });
      switch (request.queryParams.action) {
        case 'GetEwayBill': return Response.json({ Status: 1, Data: { ewbNo: Number(id) } });
        case 'VEHEWB': return Response.json({ Status: 1, Data: { vehUpdDate: '23/12/2026' } });
        case 'EXTENDVALIDITY': return Response.json({ Status: 1, Data: { validUpto: '24/12/2026' } });
        case 'CANEWB': return Response.json({ Status: 1, Data: { ewayBillNo: Number(id), cancelDate: '23/12/2026' } });
        default: return Response.json({ Status: 1, Data: { Irn: 'test-irn', EwbNo: Number(id), EwbDt: '23/12/2026' } });
      }
    } });
    const params = { sale: baseSale, allSales: [baseSale], allItems: [item], customer, item, companySettings: settings, distance: 100 };
    for (const result of [
      await service.generateStandaloneEWayBill(params),
      await service.generateEWayBill(params),
      await service.generateEInvoice({ ...params, generateEwayBill: true })
    ]) assert.equal(result.ewayBillNo, id);
    assert.equal(writes.length, 3);
    for (const write of writes) assert.equal(write.data.eway_bill_no, id);
    const sale = { ...baseSale, eway_bill_no: id };
    assert.equal(String((await service.getEWayBillDetails(id, settings)).ewbNo), id);
    const movement = { sale, companySettings: settings, vehicleNo: 'TN00AB0000', fromPlace: 'Test city', fromState: 33 };
    await service.updateEWayBillVehicle({ ...movement, reasonCode: '1', reasonRem: 'Test' });
    await service.extendEWayBillValidity({ ...movement, remainingDistance: 100, extnRsnCode: 1, extnRemarks: 'Test', fromPincode: 605201, consignmentStatus: 'M' });
    let printNumber;
    service.generateLocalEWayBillPDF = async (number, _settings, _filename, details) => {
      printNumber = number;
      assert.equal(String(details.ewbNo), id);
    };
    await service.downloadEWayBillPDF(id, settings);
    assert.equal(printNumber, id);
    const html = makeHtml({ ewbNo: id, ewbDetails: { ewbNo: Number(id) }, sale, companySettings: settings, customer, item, qrCodeDataUrl: 'data:image/png;base64,TEST' });
    assert.match(html, new RegExp('<td class="value">' + id + '</td>'));
    assert.match(html, new RegExp('barcode-number">' + id + '</div>'));
    assert.match(html, /<svg /);
    await service.cancelEWayBill(sale, settings, 2, 'Test cancel');
    for (const action of ['VEHEWB', 'EXTENDVALIDITY', 'CANEWB']) {
      const call = calls.find(c => c.queryParams.action === action);
      assert.equal(String(call.body.ewbNo), id);
      assert.equal(call.queryParams.IRPUrl, '2');
    }
    assert.equal(writes.at(-1).value, id);
  });
}

test('duplicate response without retrieved EWB never invents and saves a number', async () => {
  const { service, writes } = harness({ response: request => request.serviceType.endsWith('-auth')
    ? Response.json({ Status: 1, Data: { AuthToken: 'test-token' } })
    : Response.json({ Status: 0, ErrorDetails: [{ ErrorCode: '4002', ErrorMessage: 'Already generated' }] })
  });
  service.getEInvoiceDetails = async () => ({ Status: 1, Data: {} });
  await assert.rejects(service.generateEWayBill({ sale: baseSale, companySettings: settings, distance: 100 }), /Already generated/i);
  assert.equal(writes.length, 0);
});

test('stored EWB columns in database migration and offline schema are text', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20260622130000_add_einvoice_and_ewaybill.sql', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../src/integrations/powersync/columns.json', import.meta.url), 'utf8');
  assert.match(migration, /ADD COLUMN eway_bill_no TEXT/i);
  assert.match(schema, /"eway_bill_no": "text"/);
});

test('official print request preserves old and new ordinary EWB numbers (mocked provider)', async () => {
  for (const id of ['123456789012', '12345678901234']) {
    const { service, calls } = harness({ response: request => request.serviceType === 'print'
      ? new Response('%PDF-1.4 test PDF', { headers: { 'Content-Type': 'application/pdf' } })
      : Response.json({ Status: 1 })
    });
    service.getEWayBillDetails = async () => ({ Data: { ewbNo: id, itemList: [], VehiclListDetails: [] } });
    await service.downloadOfficialEWayBillPDF(id, { ...settings, einvoice_sandbox: false }, 'mock.pdf');
    const printRequest = calls.find(c => c.serviceType === 'print');
    assert.equal(String(JSON.parse(printRequest.body.Data).ewbNo), id);
    assert.equal(printRequest.sandbox, false); // mock fetch prevents any real production call
    assert.equal(printRequest.queryParams.IRPUrl, undefined);
  }
});


test('local PDF uses the entire 14-digit number and embeds a QR image', async () => {
  const { service } = harness();
  const dir = mkdtempSync(join(tmpdir(), 'grm-ewb-pdf-'));
  try {
    const filename = join(dir, 'test-ewb.pdf');
    await service.generateLocalEWayBillPDF('12345678901234', settings, filename, { ewbNo: 12345678901234 });
    const pdf = readFileSync(filename).toString('latin1');
    assert.match(pdf, /%PDF-/);
    assert.match(pdf, /12345678901234/);
    assert.match(pdf, /\/Subtype \/Image/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
