// Para otros bloques (por ejemplo, la herramienta ubicar_en_plano del agente).
export { leerPlanilla, filasDesdeContrato, aFilasContrato, ErrorPlanilla, type FilaPlanilla } from "./planilla.ts";
export { generarPlano, zonaDeRecinto, centro, type ResultadoPlano } from "./generador.ts";
export { crearApp, almacenEnMemoria, type AlmacenPlanos, type Autorizar } from "./app.ts";
export { leerIfc, esModeloIfc, ErrorModelo, type ModeloIfc } from "./ifc.ts";
export { planoDesdeModelo, type ResultadoModelo } from "./modelo.ts";
export { deducirRecintos } from "./recintos-muros.ts";
