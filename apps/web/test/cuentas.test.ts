import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Rol } from "@trenoma/contracts";
import { EquipoEjemplo } from "../src/lib/cuentas/memoria.ts";
import { EntradaAcceso, EntradaCuenta, EntradaInvitacion, explicarBase, explicarRegistro, PUEDE } from "../src/lib/cuentas/reglas.ts";

const de = (e: EquipoEjemplo, rol: string) => e.personas.find((p) => p.rol === rol)!;

test("cada código de error de la base tiene su mensaje", () => {
  const sql = readFileSync(new URL("../../../db/migrations/0008_cuentas.sql", import.meta.url), "utf8");
  const codigos = [...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]!);
  assert.ok(codigos.length > 8);
  for (const codigo of codigos) assert.ok(explicarBase(codigo), `falta el mensaje de ${codigo}`);
  assert.equal(explicarBase("duplicate key value violates…"), null);
});

test("cada rol explica qué puede hacer", () => {
  assert.deepEqual(Object.keys(PUEDE).sort(), [...Rol.options].sort());
});

test("la cuenta pide correo válido y clave de 8 o más", () => {
  assert.equal(EntradaCuenta.parse({ correo: "  Ana@Obra.Example ", clave: "12345678" }).correo, "ana@obra.example");
  assert.equal(EntradaCuenta.safeParse({ correo: "ana", clave: "12345678" }).success, false);
  assert.equal(EntradaCuenta.safeParse({ correo: "ana@obra.example", clave: "1234567" }).success, false);
});

test("la invitación y el acceso no aceptan campos de más ni roles inventados", () => {
  const base = { para: "Pedro", rol: "capataz", administra: false };
  assert.ok(EntradaInvitacion.safeParse(base).success);
  assert.equal(EntradaInvitacion.safeParse({ ...base, empresa_id: "otra" }).success, false);
  assert.equal(EntradaInvitacion.safeParse({ ...base, rol: "dueño" }).success, false);
  assert.equal(EntradaAcceso.safeParse({ id: "x", rol: "capataz", administra: false }).success, false);
});

test("un error desconocido de Supabase no muestra detalles internos", () => {
  assert.match(explicarRegistro("user_already_exists"), /ya tiene cuenta/);
  assert.equal(explicarRegistro("unexpected_failure"), explicarRegistro(undefined));
});

test("modo de ejemplo: siempre queda alguien que administra", () => {
  const e = new EquipoEjemplo();
  const jefa = de(e, "jefa_obra");
  const capataz = de(e, "capataz");
  assert.equal(e.administra(jefa.id), true);
  assert.equal(e.administra(capataz.id), false);
  assert.equal(e.cambiar({ id: jefa.id, rol: "jefa_obra", administra: false, activo: true }), "falta_administrador");
  assert.equal(e.cambiar({ id: jefa.id, rol: "jefa_obra", administra: true, activo: false }), "falta_administrador");
  assert.equal(e.cambiar({ id: capataz.id, rol: "bodeguero", administra: true, activo: true }), null);
  assert.equal(e.cambiar({ id: jefa.id, rol: "jefa_obra", administra: false, activo: true }), null);
  assert.equal(e.administra(jefa.id), false);
  assert.equal(e.cambiar({ id: "otra", rol: "capataz", administra: false, activo: true }), "no_existe");
});

test("modo de ejemplo: una invitación se anula una sola vez", () => {
  const e = new EquipoEjemplo();
  e.invitar({ para: "Pedro", rol: "capataz", administra: false });
  const id = e.pendientes[0]!.id;
  assert.equal(e.anular(id), null);
  assert.equal(e.anular(id), "invitacion_invalida");
});
