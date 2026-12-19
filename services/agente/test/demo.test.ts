import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { Hallazgo, Registro } from "@trenoma/contracts";
import { listarHallazgos, listarRegistro } from "../src/hallazgos.ts";
import { NOMBRES_TIPOS } from "../src/tipos.ts";
import { andes, biobio, crearBase, DEMO } from "./apoyo.ts";

const { pg, base } = await crearBase(DEMO);

test("obra en marcha: cumple el contrato, usa los tipos del agente y cubre todos los estados y plazos", async () => {
  const hallazgos = await listarHallazgos(base, andes);
  assert.equal(hallazgos.length, 16);
  hallazgos.forEach((h) => Hallazgo.parse(h));
  assert.deepEqual([...new Set(hallazgos.map((h) => h.estado))].sort(), ["aprobado", "cerrado", "modificado", "propuesto", "rechazado"]);
  for (const h of hallazgos) assert.ok((NOMBRES_TIPOS as string[]).includes(h.tipo), h.tipo);
  const { rows } = await pg.query<{ codigo: string; servicio: string | null }>(
    "select dato ->> 'codigo' as codigo, servicio from public.hallazgo_contrato where obra_id = $1 order by 1", [andes.obra_id]);
  const de = (s: string | null) => rows.filter((r) => r.servicio === s).map((r) => r.codigo);
  assert.deepEqual(de("cumplido"), ["H-001", "H-002", "H-003"]);
  assert.deepEqual(de("atrasado"), ["H-004", "H-005"]);
  assert.deepEqual(de(null), ["H-006"]);
  assert.ok(["H-007", "H-009"].every((c) => de("vencido").includes(c)));
  assert.deepEqual(de("por_vencer").filter((c) => c !== "H-014"), ["H-010"]);
});

test("obra en marcha: cada decisión está en el registro, a nombre de quien corresponde y en orden", async () => {
  const registro = await listarRegistro(base, andes);
  registro.forEach((r) => Registro.parse(r));
  assert.equal(registro.length, 16 + 11 + 5 + 2, "propuestas, decisiones, cierres y la pausa");
  const del = (codigo: string) => registro.filter((r) => r.que.includes(codigo)).reverse().map((r) => [r.quien.tipo, r.que]);
  assert.deepEqual(del("H-007"), [["agente", "propuso H-007"], ["persona", "cambió H-007 de amarillo a rojo y la asignación"]]);
  assert.deepEqual(del("H-005").map(([, que]) => que), ["propuso H-005", "aprobó H-005", "cerró H-005"]);
  assert.ok(registro.every((r) => Date.parse(r.cuando) <= Date.now()), "nada en el futuro");
});

test("obra en marcha: la otra empresa ve solo lo suyo, se puede repetir y el código sigue en H-017", async () => {
  assert.equal((await listarHallazgos(base, biobio)).length, 2);
  await pg.exec(readFileSync(new URL(`../../../${DEMO}`, import.meta.url), "utf8"));
  assert.equal((await listarHallazgos(base, andes)).length, 16);
  assert.equal((await listarRegistro(base, andes)).length, 34);
  const { rows } = await pg.query<{ codigo: string }>(
    `insert into public.hallazgo (empresa_id, obra_id, tipo, prioridad, solucion_propuesta, reportado_por)
     values ($1, $2, 'Otro', 'verde', 'Ordenar', $3) returning codigo`, [andes.token.empresa_id, andes.obra_id, andes.token.sub]);
  assert.equal(rows[0]!.codigo, "H-017");
});
