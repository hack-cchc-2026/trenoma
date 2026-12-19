import { readFileSync } from "node:fs";
import { test } from "node:test";
import { crearBase } from "./apoyo.ts";

/** La misma prueba que se corre contra la base real (db/pruebas), aquí con Postgres en memoria. */
test("límites del agente de fondo en la base (0010)", async () => {
  const { pg } = await crearBase();
  await pg.exec(readFileSync(new URL("../../../db/pruebas/agente_vivo.sql", import.meta.url), "utf8"));
});
