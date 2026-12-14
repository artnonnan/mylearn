// Sets the owner PIN from EDIT_PIN in .env.local. Every device and the Claude connector must sign in again.
// Same as running `select private.set_pin('<PIN>');` in the Supabase SQL editor.
import pg from "pg";

const pin = process.env.EDIT_PIN?.trim();
if (!pin || !/^\d{4,12}$/.test(pin)) throw new Error("EDIT_PIN in .env.local must be 4-12 digits");

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
await db.query("select private.set_pin($1)", [pin]);
await db.end();
console.log("PIN set; every device and the Claude connector must sign in again");
