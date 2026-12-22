const fs = require('fs'),
  path = require('path');
const platform = path.resolve(process.env.CLIENT_PLATFORM || '../client-platform');
const root = path.join(platform, 'template/supabase/migrations') + path.sep;
const { PGlite } = require('node:module').createRequire(path.join(platform, 'test-tools/package.json'))(
  '@electric-sql/pglite'
);
const read = (p) =>
  fs.readFileSync(root + fs.readdirSync(root).find((f) => f.startsWith(p)), 'utf8').replace(/\r/g, '');
const b = read('20261008022109');
const ddl = (kind, name, end) => {
  const i = b.indexOf('CREATE ' + kind + ' "public"."' + name + '"');
  if (i < 0) throw Error(name);
  return b.slice(i, b.indexOf(end, i) + end.length);
};
let sql =
  "create role anon; create role authenticated; create role service_role;create schema auth; create schema private;create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;create function public.has_role(text,text) returns boolean language sql as $$select current_setting('test.admin',true)='yes'$$;set test.admin='yes';";
for (const t of [
  'customers',
  'suppliers',
  'sales',
  'items',
  'credit_notes',
  'debit_notes',
  'customer_ledger',
  'supplier_ledger',
  'cancelled_bills',
  'financial_audit_log',
]) {
  sql += ddl('TABLE', t, '\n);') + 'alter table public.' + t + ' add primary key(id);\n';
}
sql +=
  'create table stock_ledger(reference_id uuid, transaction_type text);create table outward_entries(id uuid);';
for (const n of [
  'handle_credit_note_ledger',
  'handle_debit_note_ledger',
  'prevent_debit_note_deletion_with_ledger',
  'recalculate_customer_ledger_balances',
  'update_supplier_balance',
  'validate_ledger_reference',
  'prevent_credit_note_deletion_with_ledger',
])
  sql += ddl('FUNCTION', n, '\n$$;');
sql += ddl('FUNCTION', 'cancel_bill', '\n$_$;');
sql += read('20261219052357').split('CREATE FUNCTION public.edit_sales_invoice')[0];
sql += b
  .split('\n')
  .filter((l) =>
    /^CREATE TRIGGER "((credit|debit)_note_ledger_trigger|validate_ledger_reference_trigger|auto_calculate_customer_balance|check_(credit|debit)_note_ledger_before_delete)"/.test(
      l
    )
  )
  .join('\n');
sql += read('20261217034903').split('-- Run as the caller')[0];
sql += read('20261219040331') + '\n' + read('20261220154746') + '\n' + read('20261221025610') + '\n';
sql += `do $$
declare
 c uuid:=gen_random_uuid(); i uuid:=gen_random_uuid(); t uuid:=gen_random_uuid();
 a uuid; s uuid; r record; p jsonb; n int:=0;
begin
 insert into customers(id,name_english,code) values(c,'Sample','C');
 insert into items(id,name_english,code,gst_percentage) values(i,'Sample','I',5);
 insert into suppliers(id,name_english,code) values(t,'Haulier','S');
 for r in select * from (values
 (149696820,1206348,296400,1577886,148119,147970800),
 (140049000,-918,287100,300492,139749,139608800),
 (130243114,1004212,261100,1328578,128915,128785600),
 (119494830,1122950,237100,1428052,118067,117948700),
 (117070590,2115254,232300,2464932,114606,114491100)
 ) as samples(gross,difference,labour,note,tds,net) loop
 n:=n+1;
 insert into sales(customer_id,item_id,quantity,rate,total_amount,sale_date,bill_serial_no)
 values(c,i,100,11000,r.gross/100.0,'2026-11-01','B'||n) returning id into a;
 p:=jsonb_build_object('sale',a,'version',now(),'quantity',100,'gross',r.gross,'date','2026-11-15','reference','D'||n,
 'tdsDate','2026-11-15','category','Goods','tds',r.tds,'rate',0.1,'tax',5,'approved',true,'rounding',true,
 'noteNo','C'||n,'note',r.note,'net',r.net,'lines',jsonb_build_array(
 jsonb_build_object('kind','Quality','mode','before','amount',r.difference),
 jsonb_build_object('kind','Unload & weighment','mode','before','amount',r.labour)));
 if n=1 then
   begin perform post_sales_settlement(p||'{"approved":false}');raise exception 'Unapproved expense accepted';
   exception when others then if sqlerrm not like 'Confirm GST%' then raise; end if;end;
   begin perform post_sales_settlement(p||'{"net":10}');raise exception 'Totals mismatch accepted';
   exception when others then if sqlerrm not like 'Check the settlement totals%' then raise; end if;end;
   assert not exists(select from credit_notes);
 end if;
 s:=post_sales_settlement(p);
 assert (select settlement_base from credit_notes where note_no='C'||n)=(r.difference+r.labour)/100.0;
 assert (select sum(credit_amount-debit_amount) from customer_ledger where customer_id=c)=
 (select sum(((detail->>'gross')::bigint-(detail->>'net')::bigint)/100.0) from sales_settlements where reversed_at is null);
 begin perform post_sales_settlement(p);raise exception 'Duplicate accepted';
 exception when others then if sqlerrm not like '%already has a credit note%' then raise; end if;end;
 begin update sales set total_amount=100 where id=a;raise exception 'Edit accepted';
 exception when others then if sqlerrm not like 'Reverse the linked%' then raise; end if;end;
 perform review_sales_settlement(s,'Matched','test',0);
 perform review_sales_settlement(s,'Claimed','test',1);
 end loop;
 assert (select sum(amount) from credit_notes)=70999.40;
 assert (select sum((detail->>'tds')::bigint) from sales_settlements)=649456;
 assert (select sum((detail->>'net')::bigint) from sales_settlements)=648805000;
 perform review_sales_settlement(s,'Matched','corrected',2);
 perform review_sales_settlement(s,'Reverse','test',3);
 assert (select count(*) from credit_notes)=4;
 insert into supplier_ledger(supplier_id,reference_id,transaction_type,credit_amount) values(t,gen_random_uuid(),'purchase',250);
 p:=p||jsonb_build_object('note',0,'noteNo',null,'tds',0,'net',117040590,'rounding',false,'lines',
 jsonb_build_array(jsonb_build_object('kind','Unloading','mode','after','amount',5000),
 jsonb_build_object('kind','Freight','mode','payable','amount',25000,'supplier',t)));
 s:=post_sales_settlement(p);
 assert (select sum(credit_amount-debit_amount) from supplier_ledger)=0;
 assert (select sum(credit_amount-debit_amount) from customer_ledger)=
 (select sum(((detail->>'gross')::bigint-(detail->>'net')::bigint)/100.0) from sales_settlements where reversed_at is null);
 perform review_sales_settlement(s,'Reverse','test',0);
 assert (select sum(credit_amount-debit_amount) from supplier_ledger)=250;
 begin perform post_sales_settlement(jsonb_set(p,'{lines,1,amount}','30000')||'{"net":117035590}');
   raise exception 'Excess payable accepted';
 exception when others then if sqlerrm<>'Insufficient transporter payable' then raise;end if;end;
 assert (select count(*) from sales_settlements where reversed_at is null)=4;
 -- Premium plus a pre-tax reduction, separate freight and withholding.
 p:=p||'{"note":-525000,"noteNo":"DN1","taxMode":"IGST","tds":10525,"net":117385065,
  "lines":[{"kind":"Quality","mode":"before","amount":-550000},
           {"kind":"Weighment","mode":"before","amount":50000},
           {"kind":"Freight","mode":"after","amount":200000}]}';
 s:=post_sales_settlement(p);
 assert (select count(*) from debit_notes where amount=5250 and settlement_base=5000 and settlement_igst and reference_bill_no='B5')=1;
 assert (select count(*) from customer_ledger where transaction_type='debit_note' and debit_amount=5250 and credit_amount=0)=1;
 assert (select sum(credit_amount-debit_amount) from customer_ledger)=
 (select sum(((detail->>'gross')::bigint-(detail->>'net')::bigint)/100.0) from sales_settlements where reversed_at is null);
 begin update debit_notes set amount=1 where note_no='DN1';raise exception 'Edit accepted';
 exception when others then if sqlerrm not like 'Reverse the linked%' then raise;end if;end;
 begin perform post_sales_settlement(p);raise exception 'Duplicate debit accepted';
 exception when others then if sqlerrm not like '%already has a debit note%' then raise;end if;end;
 perform review_sales_settlement(s,'Reverse','test',0);
 assert not exists(select from debit_notes);
 assert not exists(select from customer_ledger where transaction_type='debit_note');
 assert exists(select from cancelled_bills where bill_type='debit_note' and bill_no='DN1');
 -- TDS can exactly offset an increase without erasing the debit note.
 p:=p||'{"note":-22,"noteNo":"DN2","taxMode":"CGST + SGST","tds":22,"net":117070590,
  "lines":[{"kind":"Rate","mode":"before","amount":-20}]}';
 s:=post_sales_settlement(p);
 assert exists(select from debit_notes where amount=0.22 and settlement_base=0.20 and not settlement_igst);
 perform review_sales_settlement(s,'Reverse','test',0);
 perform set_config('test.admin','no',true);
 begin perform post_sales_settlement(p);raise exception 'Permission check failed';
 exception when others then if sqlerrm<>'Admin required' then raise; end if;end;
end $$;
select 'Settlement checks passed' as result;`;
(async () => {
  const db = new PGlite();
  try {
    const out = await db.exec(sql);
    console.log(out.at(-1).rows);
  } catch (e) {
    console.error(e.message, e.detail, e.where);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
})();
