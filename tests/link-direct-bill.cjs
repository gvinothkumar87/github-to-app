// Run with @electric-sql/pglite 0.3.14 available on NODE_PATH. No remote connection.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const read = file => readFileSync(path.resolve(__dirname, '../../client-platform/template/supabase/migrations', file), 'utf8');
const baseline = read('20261008022109_baseline.sql');
function definition(start, end) {
  const index = baseline.indexOf(start);
  assert.ok(index >= 0, start);
  return baseline.slice(index, baseline.indexOf(end, index) + end.length);
}
async function test() {
  const db = new PGlite();
  const run = sql => db.exec(sql);
  const rows = async sql => (await db.query(sql)).rows;
  await run(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
      $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TYPE public.app_role AS ENUM ('admin','user');
    CREATE TABLE user_roles(user_id uuid, role app_role);
    CREATE TABLE items(id uuid, opening_stock numeric, name_english text);
    CREATE TABLE customers(id uuid, name_english text);
    GRANT SELECT ON items,customers TO authenticated;
    ${['outward_entries','sales','stock_ledger','customer_ledger'].map(name =>
      definition('CREATE TABLE "public"."' + name + '" (', ');') +
      ' ALTER TABLE ' + name + ' ADD PRIMARY KEY(id);').join('\n')}
    ${definition('CREATE FUNCTION "public"."has_role"(', '$$;')}
    ${definition('CREATE FUNCTION "public"."handle_sale_stock"(', '$$;')}
    ${definition('CREATE TRIGGER "handle_sale_stock_trigger"', ';')}
    GRANT SELECT,UPDATE ON sales,outward_entries TO authenticated;
    INSERT INTO outward_entries(serial_no,customer_id,item_id,lorry_no,driver_mobile,empty_weight,net_weight,is_completed,is_posted,ledger_transaction_id)
      VALUES(10,gen_random_uuid(),gen_random_uuid(),'TN 01-AB1234','',100,200,true,true,gen_random_uuid());
    INSERT INTO sales(customer_id,item_id,quantity,rate,total_amount,lorry_no,bill_serial_no)
      SELECT customer_id,item_id,net_weight,5,1000,'tn01ab1234','A1' FROM outward_entries;
    INSERT INTO customer_ledger(customer_id,transaction_type,reference_id,debit_amount)
      SELECT customer_id,'sale',id,1000 FROM sales;
  `);
  await run(read('20261216050028_link_posted_outward_to_direct_sale.sql'));
  const link = "SELECT link_posted_outward_to_direct_sale(o.id,s.id,'same dispatch',o.updated_at,s.updated_at) FROM outward_entries o,sales s";
  await run('SET ROLE authenticated');
  await assert.rejects(run(link), /Admin access required/);
  await assert.rejects(run('UPDATE sales SET outward_entry_id=(SELECT id FROM outward_entries)'), /admin link/);
  await run("RESET ROLE; INSERT INTO user_roles VALUES(auth.uid(),'admin'); SET ROLE authenticated");
  await assert.rejects(run(link.replace('same dispatch','  ')), /reason/);
  await assert.rejects(run(link.replace('s.updated_at','null')), /changed/);
  await run('UPDATE sales SET quantity=201');
  await assert.rejects(run(link), /must match/);
  await run('UPDATE sales SET quantity=200');
  await run("UPDATE sales SET lorry_no='OTHER'");
  await assert.rejects(run(link), /must match/);
  await run("UPDATE sales SET lorry_no='tn01ab1234'");
  await run("RESET ROLE; INSERT INTO sales(customer_id,item_id,quantity,rate,total_amount,lorry_no,bill_serial_no) SELECT customer_id,item_id,quantity,rate,total_amount,lorry_no,bill_serial_no FROM sales; SET ROLE authenticated");
  await assert.rejects(run(link), /single-line/);
  await run('RESET ROLE; DELETE FROM sales WHERE id NOT IN (SELECT reference_id FROM customer_ledger); SET ROLE authenticated');
  await run('UPDATE outward_entries SET is_posted=false');
  await assert.rejects(run(link), /posted Kooli/);
  await run('UPDATE outward_entries SET is_posted=true; RESET ROLE');
  const snapshot = () => rows('SELECT to_jsonb(o) dispatch,to_jsonb(c) ledger,to_jsonb(l) stock,to_jsonb(s)-\'outward_entry_id\'-\'updated_at\' bill FROM outward_entries o,customer_ledger c,stock_ledger l,sales s');
  const before = await snapshot();
  await run('SET ROLE authenticated');
  await run(link);
  await assert.rejects(run(link), /already linked/);
  assert.equal((await rows('SELECT has_linked_direct_sale(array[id]) ok FROM sales'))[0].ok,true);
  const [audit] = await rows('SELECT * FROM outward_sale_links');
  assert.equal(audit.reason,'same dispatch');
  assert.equal(audit.sale_before.outward_entry_id,null);
  assert.equal(audit.outward_id,(await rows('SELECT outward_entry_id FROM sales'))[0].outward_entry_id);
  await assert.rejects(run('DELETE FROM outward_sale_links'), /permission denied/);
  await assert.rejects(run('UPDATE sales SET outward_entry_id=null'), /admin link/);
  await assert.rejects(run('UPDATE outward_entries SET net_weight=10'), /dispatch details/);
  await run('RESET ROLE');
  await assert.rejects(run('DELETE FROM customer_ledger'), /linked direct bill/);
  await assert.rejects(run('DELETE FROM sales'), /foreign key/);
  await assert.rejects(run('INSERT INTO sales(outward_entry_id,customer_id,item_id,quantity,rate,total_amount) SELECT id,customer_id,item_id,200,1,200 FROM outward_entries'), /already linked/);
  assert.deepEqual(await snapshot(),before);
  // Upgrade with an existing link, then select a different mill and a multi-line bill.
  await run(read('20261216055003_allow_admin_any_direct_bill.sql'));
  await run(`
    INSERT INTO outward_entries(serial_no,customer_id,item_id,lorry_no,driver_mobile,empty_weight,net_weight,is_completed,is_posted,ledger_transaction_id,loading_place)
      VALUES(488,gen_random_uuid(),gen_random_uuid(),'TN34V6455','',100,19700,true,true,gen_random_uuid(),'MATTAPARAI');
    INSERT INTO sales(customer_id,item_id,quantity,rate,total_amount,lorry_no,bill_serial_no,loading_place)
      SELECT customer_id,item_id,19700,30.7,604790,lorry_no,'135','VASAVI TRADERS' FROM outward_entries WHERE serial_no=488;
    SET ROLE authenticated;
  `);
  const list = async search => (await db.query('SELECT list_direct_bills_for_link($1,0) bills',[search])).rows[0].bills;
  const linkBill = bill => db.query("SELECT link_posted_outward_to_direct_bill(id,$1,'Reviewed',updated_at,$2) FROM outward_entries WHERE serial_no=488",
    [bill.id,JSON.stringify(bill.versions)]);
  const [candidate] = await list('135');
  assert.equal(candidate.lines[0].mill,'VASAVI TRADERS');
  assert.equal((await list('')).length,1);
  await run('BEGIN');
  await linkBill(candidate);
  assert.equal((await list('')).length,0);
  await run('ROLLBACK');
  await run(`
    RESET ROLE;
    INSERT INTO sales(customer_id,item_id,quantity,rate,total_amount,lorry_no,bill_serial_no,loading_place)
      SELECT customer_id,gen_random_uuid(),20,1,20,'OTHER','135',loading_place FROM sales WHERE bill_serial_no='135';
    UPDATE sales SET customer_id=(SELECT customer_id FROM outward_entries WHERE serial_no=10),sale_date=current_date-2 WHERE bill_serial_no='135';
    SET ROLE authenticated;
  `);
  await assert.rejects(linkBill(candidate),/changed/);
  const [multi] = await list('OTHER');
  assert.equal(multi.lines.length,2);
  await linkBill(multi);
  await assert.rejects(linkBill(multi),/already linked/);
  assert.equal((await rows('SELECT * FROM outward_sale_links')).length,3);
  assert.equal((await rows("SELECT * FROM sales WHERE bill_serial_no='135' AND outward_entry_id IS NOT NULL AND loading_place='VASAVI TRADERS'")).length,2);
  await run('RESET ROLE');
  await run('DELETE FROM user_roles; SET ROLE authenticated');
  await assert.rejects(list(''),/Admin access required/);
  await assert.rejects(linkBill(multi),/Admin access required/);
  assert.deepEqual(await rows('SELECT * FROM outward_sale_links'),[]);
  await db.close();
  console.log('PASS: admin link, audit, matching, duplicate and deletion guards, stock and ledger preservation');
}
test().catch(err => { console.error(err.message, err.where, err.detail); process.exitCode = 1; });
