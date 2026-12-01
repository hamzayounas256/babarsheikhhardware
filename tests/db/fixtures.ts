import type { PGlite } from "@electric-sql/pglite";
import { createUser } from "./harness";

export type RoleKey =
  | "owner" | "administrator" | "manager" | "product_editor"
  | "content_editor" | "inventory_manager" | "technician" | "customer_support";

/** Create an ACTIVE staff member with the given role (acts as the trusted provisioning path). */
export async function makeStaff(db: PGlite, role: RoleKey, email?: string): Promise<string> {
  const id = await createUser(db, email ?? `${role}-${Math.random().toString(36).slice(2, 8)}@test.local`);
  await db.query("update public.profiles set is_active = true where id = $1", [id]);
  await db.query(
    "insert into public.user_roles (user_id, role_id) select $1, id from public.roles where key = $2",
    [id, role],
  );
  return id;
}

/** A registered but role-less, inactive account (what an unwanted public sign-up looks like). */
export async function makeStranger(db: PGlite): Promise<string> {
  return createUser(db, `stranger-${Math.random().toString(36).slice(2, 8)}@test.local`);
}

export interface Seed {
  unitPiece: string;
  locationId: string;
  catSlug: string;
}

/** Minimal catalog rows committed as the trusted context. Returns ids. */
export async function seedCatalog(db: PGlite) {
  const one = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0].id;

  const unitPiece = await one("select id from public.units where code = 'piece'");
  const unitBox = await one("select id from public.units where code = 'box'");
  const location = await one("select id from public.inventory_locations where is_default");

  const brand = await one("insert into public.brands (slug, name, status) values ('sunrise','Sunrise','published') returning id");
  const cat = await one("insert into public.categories (slug, name, name_ur, status) values ('stoves','Stoves','چولہے','published') returning id");
  const sub = await one("insert into public.categories (parent_id, slug, name, status) values ($1,'gas-stoves','Gas Stoves','published') returning id", [cat]);

  const size = await one("insert into public.attributes (key, name, input_type, is_variant_axis, is_filterable, sort_order) values ('size','Size','select',true,true,1) returning id");
  const finish = await one("insert into public.attributes (key, name, input_type, is_variant_axis, is_filterable, sort_order) values ('finish','Finish','select',true,true,2) returning id");
  const opt = async (attr: string, v: string) =>
    one("insert into public.attribute_options (attribute_id, value) values ($1,$2) returning id", [attr, v]);
  const s2 = await opt(size, "2 inch");
  const s3 = await opt(size, "3 inch");
  const silver = await opt(finish, "Silver");
  const black = await opt(finish, "Black");

  // Published variable product: Door Hinge with 3 real combinations
  const hinge = await one(
    `insert into public.products (slug, name, name_ur, product_type, brand_id, model_number, status, selling_unit_id)
     values ('door-hinge','Stainless Steel Door Hinge','قبضہ','variable',$1,'DH-100','draft',$2) returning id`,
    [brand, unitPiece],
  );
  await db.query("insert into public.product_categories (product_id, category_id, is_primary) values ($1,$2,true)", [hinge, sub]);
  await db.query("insert into public.product_aliases (product_id, alias, kind) values ($1,'kabza','roman_urdu'),($1,'qabza','roman_urdu')", [hinge]);

  const variant = async (sku: string, price: number, opts: string[], attrs: string[], extra = "") => {
    const v = await one(
      `insert into public.product_variants (product_id, sku, retail_price, selling_unit_id ${extra ? "," + extra.split("=")[0] : ""})
       values ($1,$2,$3,$4 ${extra ? "," + extra.split("=")[1] : ""}) returning id`,
      [hinge, sku, price, unitPiece],
    );
    for (let i = 0; i < opts.length; i++) {
      await db.query("insert into public.variant_attribute_values (variant_id, attribute_id, option_id) values ($1,$2,$3)", [v, attrs[i], opts[i]]);
    }
    return v;
  };
  const v2s = await variant("DH-2-SIL", 120, [s2, silver], [size, finish]);
  const v3s = await variant("DH-3-SIL", 180, [s3, silver], [size, finish]);
  const v3b = await variant("DH-3-BLK", 200, [s3, black], [size, finish]);

  await db.query("update public.products set status = 'published' where id = $1", [hinge]);

  return { unitPiece, unitBox, location, brand, cat, sub, size, finish, s2, s3, silver, black, hinge, v2s, v3s, v3b };
}
