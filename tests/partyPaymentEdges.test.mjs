import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the actual handlers with local substitutes for Deno and the Supabase transport.
for (const [party, kind] of [['customer', 'receipt'], ['supplier', 'payment']]) {
  test(`${party} manual and bank posting`, async () => {
    const path = resolve(process.env.CLIENT_PLATFORM ?? '../client-platform',
      'template/supabase/functions', `create-${party}-${kind}`, 'index.ts');
    const compiled = ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
      reportDiagnostics: true,
    });
    assert.deepEqual(compiled.diagnostics, []);
    let handler;
    const calls = [];
    let fail = false;
    const client = {
      auth: { getUser: async () => ({ data: { user: { id: 'actor' } } }) },
      rpc: async (name, args) => {
        calls.push({ name, args });
        return fail ? { error: new Error('rollback') } : { data: { success: true } };
      },
    };
    vm.runInNewContext(compiled.outputText, {
      exports: {}, Response, Deno: { env: { get: () => '' } },
      require: () => ({
        serve: fn => { handler = fn; },
        createClient: () => client,
        getProjectSecretKey: () => '',
      }),
    });
    const send = body => handler(new Request('https://example.invalid', {
      method: 'POST', headers: { Authorization: 'Bearer test' },
      body: JSON.stringify({ [party + '_id']: 'party', [kind + '_date']: '2026-10-11',
        created_by: 'other', amount: 33, payment_method: 'Cash', request_id: 'retry', ...body }),
    }));
    assert.equal((await send({})).status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'post_manual_party_payment');
    assert.equal(calls[0].args.p_actor, 'actor');
    assert.equal(calls[0].args.p_kind, kind);
    assert.equal(calls[0].args.p_data.request_id, 'retry');
    assert.equal(calls[0].args.p_data.party_id, 'party');
    assert.equal((await send({ bankReconData: { reference_number: 'test' } })).status, 200);
    assert.equal(calls[1].name, `reconcile_${party}_${kind}_v2`);
    fail = true;
    assert.equal((await send({})).ok, false);
    assert.equal(calls.length, 3);
  });
}
