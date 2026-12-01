// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { as, createDatabase, expectDenied, type Row } from "../db/harness";
import { makeStaff, seedCatalog } from "../db/fixtures";

let db: PGlite;
let c: Awaited<ReturnType<typeof seedCatalog>>;
const staff = {} as Record<string, string>;
let stoveService: string;

const one = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0].id;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const svc = <T>(fn: Parameters<typeof as<T>>[3]) => as(db, "service_role", null, fn, { commit: true });
const asStaff = <T>(role: string, fn: Parameters<typeof as<T>>[3], commit = true) =>
  as(db, "authenticated", staff[role], fn, { commit });

const submit = (over: Record<string, unknown> = {}, token = "tok-" + Math.random().toString(36).slice(2) + "padpadpad") => {
  const secret = "secret-" + Math.random().toString(36).slice(2) + "-token-value-000000";
  const body = {
    name: "Ahmed", phone: "0321-5551234", appliance_type: "Gas stove", brand: "Sunrise", model: "SR-4",
    problem_description: "Burner does not ignite", privacy_consent: true, service_mode: "shop", client_token: token, ...over,
  };
  return svc(async (q) => (await q("select public.create_repair_request($1::jsonb, $2) as r", [JSON.stringify(body), sha(secret)])).rows[0].r as
    { id: string; reference: string; duplicate: boolean }).then((r) => ({ ...r, secret }));
};
const track = (ref: string, secret: string) =>
  svc(async (q) => (await q("select public.track_repair($1, $2) as t", [ref, sha(secret)])).rows[0].t as Record<string, any> | null); // eslint-disable-line @typescript-eslint/no-explicit-any

beforeAll(async () => {
  db = await createDatabase();
  c = await seedCatalog(db);
  for (const r of ["owner", "manager", "technician", "customer_support", "product_editor"] as const) staff[r] = await makeStaff(db, r);
  staff.technician2 = await makeStaff(db, "technician");
  stoveService = await one("insert into public.services (slug, name, status, offers_shop_repair, offers_home_visit, is_safety_critical) values ('gas-stove-repair','Gas stove repair','published',true,false,true) returning id");
  await db.query<Row>("insert into public.services (slug, name, status) values ('draft-svc','Not offered yet','draft')");
}, 60_000);
afterAll(async () => db.close());

describe("public repair request", () => {
  it("creates a request with a reference, initial history and only a HASH of the tracking token", async () => {
    const r = await submit({ service_id: stoveService });
    expect(r.reference).toMatch(/^RPR-\d{4}-\d{6}$/);
    const row = (await db.query<Row>("select tracking_token_hash, status, privacy_consent_at from public.repair_requests where id = $1", [r.id])).rows[0];
    expect(row.tracking_token_hash).toBe(sha(r.secret));
    expect(row.tracking_token_hash).not.toContain(r.secret);
    expect(row.status).toBe("new_request");
    expect(row.privacy_consent_at).not.toBeNull();
    const h = (await db.query<Row>("select to_status from public.repair_status_history where request_id = $1", [r.id])).rows;
    expect(h).toEqual([{ to_status: "new_request" }]);
  });

  it("a double submission returns the same reference and creates no second record", async () => {
    const token = "same-token-" + "x".repeat(20);
    const a = await submit({}, token), b = await submit({}, token);
    expect(b.duplicate).toBe(true);
    expect(b.reference).toBe(a.reference);
    expect((await db.query<Row>("select count(*)::int n from public.repair_requests where client_token = $1", [token])).rows[0].n).toBe(1);
  });

  it("requires privacy consent, a valid phone and a real, offered service", async () => {
    await expectDenied(submit({ privacy_consent: false }));
    await expectDenied(submit({ privacy_consent: undefined }));
    await expectDenied(submit({ phone: "12" }));
    await expectDenied(submit({ service_id: await one("select id from public.services where slug = 'draft-svc'") }));
    await expectDenied(submit({ service_id: stoveService, service_mode: "home_visit" }));     // not offered for this service
    await expectDenied(submit({ service_mode: "teleport" }));
    await expectDenied(submit({ problem_description: "x" }));
  });

  it("is server-only: visitors and staff cannot call it directly", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      const msg = await expectDenied(as(db, role, staff.owner, (q) => q("select public.create_repair_request('{}'::jsonb, 'x')")));
      expect(msg).toMatch(/permission denied|restricted/i);
    }
  });

  it("visitors cannot read repair data directly", async () => {
    const rows = await as(db, "anon", null, async (q) => {
      try { return (await q("select * from public.repair_requests")).rows; } catch { return []; }
    });
    expect(rows).toHaveLength(0);
  });
});

describe("secure tracking", () => {
  let req: Awaited<ReturnType<typeof submit>>;
  let job: string;

  beforeAll(async () => {
    req = await submit({ service_id: stoveService });
    job = await asStaff("manager", async (q) => (await q("insert into public.repair_jobs (request_id, technician_id, internal_notes, diagnosis, customer_notes, collection_instructions, estimated_completion) values ($1,$2,'customer is difficult - charge extra','faulty thermocouple','We are checking your stove','Collect from the shop counter',current_date + 3) returning id", [req.id, staff.technician])).rows[0].id);
  });

  it("needs BOTH the reference and the token", async () => {
    expect(await track(req.reference, req.secret)).not.toBeNull();
    expect(await track(req.reference, "wrong-token")).toBeNull();
    expect(await track("RPR-2026-999999", req.secret)).toBeNull();
    const other = await submit();
    expect(await track(req.reference, other.secret)).toBeNull();       // someone else's token
  });

  it("shows only customer-safe information - never internal notes, diagnosis, technician or contact data", async () => {
    const t = (await track(req.reference, req.secret))!;
    expect(t.customer_notes).toBe("We are checking your stove");
    const dump = JSON.stringify(t);
    for (const secret of ["difficult", "thermocouple", "0321", "Ahmed", staff.technician, req.secret, req.id]) {
      expect(dump, `leaked ${secret}`).not.toContain(secret);
    }
    expect(t.status).toBe("received");
    expect(t.collection_instructions).toBeNull();     // only revealed once ready_for_collection
  });

  it("anonymous callers cannot call the tracking function directly", async () => {
    const msg = await expectDenied(as(db, "anon", null, (q) => q("select public.track_repair($1, $2)", [req.reference, sha(req.secret)])));
    expect(msg).toMatch(/permission denied/i);
  });

  it("customer-hidden history entries never appear", async () => {
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'awaiting_inspection', 'Internal: waiting for shelf space', false)", [job]));
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'inspection_completed', 'Inspection done', true)", [job]));
    const t = (await track(req.reference, req.secret))!;
    const notes = t.history.map((h: { note: string }) => h.note);
    expect(notes).toContain("Inspection done");
    expect(notes).not.toContain("Internal: waiting for shelf space");
  });
});

describe("repair job workflow", () => {
  let req: Awaited<ReturnType<typeof submit>>;
  let job: string;

  beforeAll(async () => {
    req = await submit({ service_id: stoveService });
    job = await asStaff("manager", async (q) => (await q("insert into public.repair_jobs (request_id, technician_id) values ($1,$2) returning id", [req.id, staff.technician])).rows[0].id);
  });

  it("opening a job moves the request on and records history", async () => {
    expect((await db.query<Row>("select status from public.repair_requests where id = $1", [req.id])).rows[0].status).toBe("received");
    const h = (await db.query<Row>("select from_status, to_status from public.repair_status_history where request_id = $1 order by id", [req.id])).rows;
    expect(h.map((x) => x.to_status)).toEqual(["new_request", "received"]);
  });

  it("rejects invalid transitions", async () => {
    for (const to of ["completed", "in_progress", "approved", "ready_for_collection"]) {
      const msg = await expectDenied(asStaff("manager", (q) => q("select public.change_repair_status($1, $2)", [job, to]), false));
      expect(msg, to).toMatch(/cannot move/i);
    }
    await expectDenied(db.query<Row>("update public.repair_jobs set status = 'completed' where id = $1", [job]));   // also direct SQL
  });

  it("technician may update working fields of THEIR job, but not customer-facing or assignment fields", async () => {
    await asStaff("technician", (q) => q("update public.repair_jobs set inspection_notes = 'Igniter worn', diagnosis = 'Replace igniter', internal_notes = 'x' where id = $1", [job]));
    await asStaff("technician", (q) => q("select public.change_repair_status($1, 'awaiting_inspection', 'Started')", [job]));
    for (const sql of [
      "update public.repair_jobs set customer_notes = 'promise free repair' where id = $1",
      "update public.repair_jobs set technician_id = '" + staff.technician2 + "' where id = $1",   // reassigning to someone else
      "update public.repair_jobs set estimated_completion = current_date where id = $1",
    ]) {
      expect(await expectDenied(asStaff("technician", (q) => q(sql, [job]), false)), sql).toMatch(/technicians can only/i);
    }
  });

  it("another technician cannot see or change a job that is not assigned to them", async () => {
    const seen = await asStaff("technician2", async (q) => (await q("select id from public.repair_jobs")).rows, false);
    expect(seen).toHaveLength(0);
    expect(await expectDenied(asStaff("technician2", (q) => q("select public.change_repair_status($1, 'inspection_completed')", [job]), false))).toMatch(/not permitted/i);
    const touched = await asStaff("technician2", async (q) => (await q("update public.repair_jobs set diagnosis = 'x' where id = $1 returning id", [job])).rows, false);
    expect(touched).toHaveLength(0);
    // the assigned technician sees their own jobs (and only those)
    const mine = await asStaff("technician", async (q) => (await q("select id, technician_id from public.repair_jobs")).rows, false);
    expect(mine.map((r) => r.id)).toContain(job);
    expect(mine.every((r) => r.technician_id === staff.technician)).toBe(true);
  });

  it("customer support can view repairs but not edit them", async () => {
    expect((await asStaff("customer_support", async (q) => (await q("select id from public.repair_jobs")).rows, false)).length).toBeGreaterThan(0);
    expect(await asStaff("customer_support", async (q) => (await q("update public.repair_jobs set diagnosis = 'x' returning id")).rows, false)).toHaveLength(0);
    expect(await asStaff("product_editor", async (q) => (await q("select id from public.repair_jobs")).rows, false)).toHaveLength(0);
  });

  it("quotation -> approval -> in progress, with frozen quotation and exactly-once part consumption", async () => {
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'inspection_completed')", [job]));
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'quotation_prepared')", [job]));
    const quote = await asStaff("manager", async (q) => (await q("insert into public.repair_quotations (job_id, version, labour_amount) values ($1,1,500) returning id", [job])).rows[0].id);
    await asStaff("manager", (q) => q("insert into public.repair_quotation_items (quotation_id, description, variant_id, quantity, unit_price) values ($1,'Igniter',$2,2,175.25)", [quote, c.v3s]));
    const total = Number((await db.query<Row>("select total from public.repair_quotations where id = $1", [quote])).rows[0].total);
    expect(total).toBe(850.5);

    // cannot approve a draft
    expect(await expectDenied(asStaff("manager", (q) => q("select public.approve_repair_quotation($1, 'phone')", [quote]), false))).toMatch(/only a sent/i);
    await asStaff("manager", (q) => q("update public.repair_quotations set status = 'sent' where id = $1", [quote]));
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'awaiting_customer_approval')", [job]));
    // sent quotation is frozen
    await expectDenied(db.query<Row>("update public.repair_quotations set labour_amount = 1 where id = $1", [quote]));
    await expectDenied(db.query<Row>("insert into public.repair_quotation_items (quotation_id, description, quantity, unit_price) values ($1,'sneaky',1,1)", [quote]));

    await asStaff("manager", (q) => q("select public.approve_repair_quotation($1, 'whatsapp', 'Customer replied YES')", [quote]));
    await asStaff("manager", (q) => q("select public.approve_repair_quotation($1, 'whatsapp')", [quote]));   // idempotent
    const approved = (await db.query<Row>("select status, approved_at, approval_method from public.repair_quotations where id = $1", [quote])).rows[0];
    expect(approved.status).toBe("approved");
    expect(approved.approval_method).toBe("whatsapp");
    expect((await db.query<Row>("select status from public.repair_jobs where id = $1", [job])).rows[0].status).toBe("approved");

    // the customer now sees the approved quotation
    const t = (await track(req.reference, req.secret))!;
    expect(t.quotation.status).toBe("approved");
    expect(Number(t.quotation.total)).toBe(850.5);

    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'in_progress')", [job]));

    // parts: stock 6 available, consume 2 -> twice requested, deducted once
    await db.query<Row>("select public.record_stock_movement($1, 6, 'opening')", [c.v3s]);
    const part = await asStaff("manager", async (q) => (await q("insert into public.repair_job_parts (job_id, variant_id, quantity, unit_price) values ($1,$2,2,175.25) returning id", [job, c.v3s])).rows[0].id);
    const before = Number((await db.query<Row>("select sum(quantity) q from public.inventory_balances where variant_id = $1", [c.v3s])).rows[0].q);
    await asStaff("technician", (q) => q("select public.consume_repair_part($1)", [part]));
    await asStaff("technician", (q) => q("select public.consume_repair_part($1)", [part]));
    await asStaff("manager", (q) => q("select public.consume_repair_part($1)", [part]));
    const after = Number((await db.query<Row>("select sum(quantity) q from public.inventory_balances where variant_id = $1", [c.v3s])).rows[0].q);
    expect(after).toBe(before - 2);
    expect((await db.query<Row>("select count(*)::int n from public.inventory_transactions where idempotency_key = $1", ["repair_part:" + part])).rows[0].n).toBe(1);
    expect((await db.query<Row>("select status from public.repair_job_parts where id = $1", [part])).rows[0].status).toBe("consumed");

    // a technician NOT assigned cannot consume parts for this job
    const part2 = await one("insert into public.repair_job_parts (job_id, variant_id, quantity) values ($1,$2,1) returning id", [job, c.v3s]);
    expect(await expectDenied(asStaff("technician2", (q) => q("select public.consume_repair_part($1)", [part2]), false))).toMatch(/not permitted/i);
    // consuming more than exists fails and records nothing
    const huge = await one("insert into public.repair_job_parts (job_id, variant_id, quantity) values ($1,$2,5000) returning id", [job, c.v3s]);
    await expectDenied(asStaff("manager", (q) => q("select public.consume_repair_part($1)", [huge]), false));
    expect((await db.query<Row>("select status from public.repair_job_parts where id = $1", [huge])).rows[0].status).toBe("planned");
  });

  it("completes through the safety check and collection, stamping completion time", async () => {
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'quality_safety_check', 'Gas leak test passed')", [job]));
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'ready_for_collection')", [job]));
    const t = (await track(req.reference, req.secret))!;
    expect(t.status).toBe("ready_for_collection");
    await asStaff("manager", (q) => q("select public.change_repair_status($1, 'completed')", [job]));
    const row = (await db.query<Row>("select status, completed_at from public.repair_jobs where id = $1", [job])).rows[0];
    expect(row.status).toBe("completed");
    expect(row.completed_at).not.toBeNull();
    // terminal: nothing leaves "completed"
    await expectDenied(asStaff("manager", (q) => q("select public.change_repair_status($1, 'in_progress')", [job]), false));
    const hist = (await db.query<Row>("select to_status from public.repair_status_history where request_id = $1 order by id", [req.id])).rows.map((r) => r.to_status);
    expect(hist[0]).toBe("new_request");
    expect(hist.at(-1)).toBe("completed");
    await expectDenied(db.query<Row>("delete from public.repair_status_history"));
  });
});
