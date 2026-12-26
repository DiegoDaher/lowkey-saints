import { db } from "../_shared/db.ts";
import { createWhatsAppHandler } from "./handler.ts";

Deno.serve(createWhatsAppHandler(db));
