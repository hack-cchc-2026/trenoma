/**
 * Cómo se llama cada problema. Es una lista fija para que el mismo problema tenga siempre el mismo
 * nombre, y así se pueda contar y filtrar. La pista dice cómo reconocerlo y dónde buscar la partida.
 */
export const TIPOS = {
  "Falta baranda": "borde de losa, escalera o vano por donde alguien puede caer. Partidas de seguridad u obra_gruesa",
  "Vano sin tapar": "hueco en el piso, shaft o cámara abierta. Partidas de seguridad u obra_gruesa",
  "Andamio inseguro": "andamio incompleto, sin rodapié, sin anclar o con tablas sueltas. Partidas de seguridad u obra_gruesa",
  Grieta: "fisura o grieta en muro, losa, viga o pilar. Partidas de obra_gruesa",
  "Hormigón dañado": "nidos de piedra, hormigón desprendido o fierros a la vista. Partidas de obra_gruesa",
  Filtración: "agua, goteo o humedad que viene de una cañería, una losa o un baño. Partidas de sanitaria",
  "Cañería dañada": "cañería rota, suelta o mal unida, sin agua visible. Partidas de sanitaria",
  "Tablero sin tapa": "tablero eléctrico abierto o incompleto. Partidas de electrica",
  "Cable expuesto": "cables sueltos, pelados o sin canalizar. Partidas de electrica",
  "Enchufe mal instalado": "caja, enchufe o interruptor suelto, corrido o faltante. Partidas de electrica",
  "Ventana sin sello": "ventana que deja pasar agua o aire. Partidas de terminaciones",
  "Mancha en muro": "muro sucio, manchado o mal pintado, sin agua activa. Partidas de terminaciones",
  "Terminación dañada": "cerámica, puerta, piso o cielo roto, suelto o mal puesto. Partidas de terminaciones",
  "Ducto dañado": "ducto, rejilla o equipo de ventilación o calefacción suelto o roto. Partidas de clima",
  "Paso obstruido": "material o escombros que bloquean un pasillo, una escalera o una salida",
  Otro: "ninguno de los anteriores. Explica el problema en la solución",
} as const;

export const NOMBRES_TIPOS = Object.keys(TIPOS) as [keyof typeof TIPOS, ...(keyof typeof TIPOS)[]];
