import { readFileSync } from "node:fs";
import { test } from "node:test";
import { crearBase } from "./apoyo.ts";

/** La misma prueba que se corre contra la base real (db/pruebas), aquí con Postgres en memoria. */
for (const [que, archivo] of [
  ["límites del agente de fondo en la base (0010)", "agente_vivo"],
  ["credencial del trabajador en la base (0011)", "credencial"],
] as const) {
  test(que, async () => {
    const { pg } = await crearBase();
    await pg.exec(readFileSync(new URL(`../../../db/pruebas/${archivo}.sql`, import.meta.url), "utf8"));
  });
}
