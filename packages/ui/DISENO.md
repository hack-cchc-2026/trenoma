# MODUAR · Sistema de diseño

> **Minimalista y monocromo.** Blanco, grises y tinta casi negra. El rojo, el amarillo y el verde son del semáforo y de nadie más. Lo que propone el agente va con **borde punteado** hasta que la jefa de obra lo aprueba.

Este documento son las reglas. El código está en `packages/ui` y el catálogo visual se abre con `pnpm ui` (http://localhost:5173).

---

## 1. Para quién diseñamos

| Persona | Dónde | Qué necesita de la UI |
|---|---|---|
| **Capataz** (reporta) | Celular, al sol, a veces con guantes, una mano | Cámara primero, botones grandes (≥ 48 px, 56 px en acciones de terreno), texto ≥ 16 px, alto contraste, pocas palabras |
| **Jefa de obra** (aprueba) | Notebook u oficina de obra, también celular | Ver el plano con hallazgos, lista priorizada, aprobar / cambiar / rechazar rápido, registro de todo |
| Prevencionista, oficina técnica, bodeguero | Ambos | Las mismas piezas, otros permisos |

**Principios**, en orden de prioridad cuando chocan:

1. **Se entiende al sol.** Contraste AA mínimo, nada de grises claros para información, nada de texto sobre fotos.
2. **La prioridad no depende solo del color.** Semáforo = color + forma + palabra (octágono *Rojo · Hoy*, triángulo *Amarillo · Esta semana*, círculo *Verde · Leve*).
3. **El agente propone, la persona decide.** Toda salida del agente sin aprobar se ve como propuesta (punteado, ícono ✦ `Sparkles`, rótulo "Propuesta del agente").
4. **La empresa y la obra siempre están a la vista** (en `<Encabezado>`): el aislamiento por empresa también se ve.
5. **Una acción principal por vista.** Un solo botón `primary`.

---

## 2. Tokens

Fuente: `src/styles/theme.css` (CSS/Tailwind) y `src/tokens.ts` (JS, para SVG y three.js). `pnpm ui:check` verifica que coincidan.

### Color

| Rol | Clase Tailwind | Uso |
|---|---|---|
| Fondo de página | `bg-background` | Blanco `#ffffff` |
| Superficie | `bg-card` | Tarjetas, paneles, inputs |
| Hundido | `bg-muted` | Hover, zonas secundarias (`#f5f5f5`) |
| Texto | `text-foreground` | Tinta `#0a0a0a` |
| Texto secundario | `text-muted-foreground` | Metadatos, ayudas. Nunca para información crítica |
| Bordes | `border-border`, `border-border-strong`, `border-input` | Separadores, contorno de botones secundarios y campos |
| Marca y acción | `bg-primary`, `text-primary`, `bg-primary-soft`, `text-primary-ink`, `hover:bg-primary-hover` | Negro `#0a0a0a` (el token se llama `azul` por historia): botón principal, links, selección, agente. La selección se marca con fondo gris **y** una raya negra, no solo con el fondo |
| Destructivo | `bg-destructive`, `text-destructive` | Errores de formulario y borrar. **No** es prioridad |
| Semáforo | `bg-rojo` `bg-rojo-suave` `text-rojo-tinta` (igual con `amarillo` y `verde`) | **Solo prioridad de hallazgos** |
| Capas del plano | `bg-capa-arquitectura` `…-estructura` `…-electrica` `…-sanitaria` `…-clima` `…-recinto` `…-cuadricula` | Visor 2D/3D y sus leyendas |
| Gráficos | `chart-1`…`chart-5` | 1-3 = semáforo, 4 = negro, 5 = gris |

Reglas:
- **Prohibido** escribir colores sueltos (`#hex`, `bg-red-500`, `text-gray-400`, `bg-blue-600`…). Si falta un color, se agrega al tema (y se avisa).
- Texto sobre `*-suave` va siempre en `*-tinta` (ej. `bg-amarillo-suave text-amarillo-tinta`). Nunca texto amarillo sobre blanco.
- El estado de un hallazgo (`propuesto`, `aprobado`…) **no** usa rojo/amarillo/verde. Usa `<EstadoBadge>`.

### Tipografía

| Clase | Fuente | Uso |
|---|---|---|
| `font-sans` (por defecto) | Inter | Todo el texto de interfaz |
| `font-display` (automático en `h1`–`h4`) | Inter Tight 600, −0,02 em | Títulos, cifras grandes |
| `dato` | JetBrains Mono, tabular | Zonas (`D-204`), m², códigos de partida, horas, IDs, escalas |
| `rotulo` | Mono 11 px, mayúsculas, espaciado | Encabezados de sección pequeños, etiquetas de capa, "Propuesta del agente" |

Escala: la de Tailwind. Cuerpo `text-base` (16 px) en celular; `text-sm` solo para metadatos; `text-xs` solo para badges y `dato`. Títulos de pantalla `text-2xl`–`text-4xl`.

Las fuentes vienen empaquetadas con `@fontsource` (no dependen de Google Fonts: funcionan sin internet y en Docker).

### Espacio, forma y profundidad

- Espaciado: escala de 4 px de Tailwind. Padding de tarjeta `p-4`; separación entre tarjetas `gap-4`; entre secciones `mt-12`/`mt-16`.
- Radio: `rounded-sm` (badges), `rounded-md` (botones, campos), `rounded-lg` (tarjetas). Nada de `rounded-full` salvo puntos y avatares. Nada de `rounded-2xl`/`3xl`.
- Profundidad: **bordes, no sombras.** `shadow-flotante` solo para paneles que flotan sobre el plano (`<PanelFlotante>`).
- Toque: alto mínimo 44 px (`h-11`); en terreno 56 px (`size="terreno"`).

### Utilidades propias

| Utilidad | Para qué |
|---|---|
| `fondo-plano` | Cuadrícula de plano para el lienzo 2D |
| `borde-propuesta` | Borde punteado azul: algo que propuso el agente y no está aprobado |
| `animate-pulso-rojo` | Anillo pulsante: hallazgo rojo nuevo sin revisar. Solo eso |
| `dato`, `rotulo`, `font-display` | Ver tipografía |

### Movimiento

150 ms, `ease-obra`. Solo transiciones de color/opacidad y el pulso rojo. Se respeta `prefers-reduced-motion` (ya está en el tema).

---

## 3. Componentes

Importa todo desde `@trenoma/ui`. Si existe aquí, **úsalo en vez de crear otro**.

| Componente | Para qué | Notas |
|---|---|---|
| `Button` | Acciones | `variant`: `primary` (una por vista), `secondary`, `ghost`, `destructive`. `size`: `sm`, `md`, `lg`, `terreno`, `icon`. **Rechazar un hallazgo es `secondary`, no `destructive`** |
| `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` | Contenedores | |
| `PanelFlotante` | Paneles sobre el plano (capas, leyenda, detalle) | Único lugar con sombra |
| `Badge` | Etiquetas cortas | `neutro`, `marca`, `contorno`. Para prioridad usa `SemaforoBadge` |
| `Input`, `Textarea`, `Label`, `Field` | Formularios | `Field` conecta etiqueta, ayuda y error con ARIA |
| `Selector` | Elegir de una lista | En vez de `<select>`. `opciones`, con `grupo`, `icono` y `disabled` opcionales |
| `InputSugerencias` | Escribir con sugerencias | En vez de `<datalist>`. Acepta cualquier texto |
| `SelectorFecha` | Elegir un día | En vez de `type="date"`. Valor `"2026-12-19"` o `""` |
| `Casilla` | Sí o no | En vez de `type="checkbox"`. `ayuda` para la explicación |
| `Opciones` | Elegir entre 2 a 4, todas a la vista | En vez de `type="radio"`. `detalle` opcional |
| `InputArchivo` | Elegir un archivo | En vez de `type="file"`. La cámara del reporte sigue en `ComposerTerreno` |
| `SemaforoIcono` | Forma de color de la prioridad | `pulso` para rojo nuevo |
| `SemaforoBadge` | Prioridad con palabra y plazo | `conPlazo`, `size` |
| `SemaforoSelector` | Cambiar prioridad (jefa de obra) | Radio group accesible |
| `EstadoBadge` | Estado del hallazgo | `propuesto` punteado, `aprobado` azul, `modificado`, `rechazado`, `cerrado` |
| `HallazgoCard` | Hallazgo completo con propuesta y acciones | Recibe `HallazgoVista`; `puedeAprobar` muestra Aprobar / Cambiar / Rechazar |
| `HallazgoFila` | Fila compacta: lista del día, panel lateral del plano | |
| `MensajeChat` | Burbuja de chat (persona / agente) | Alimentar con `useChat` del AI SDK |
| `AgentePensando` | El agente está trabajando | |
| `ComposerTerreno` | Barra de reporte: cámara + frase + enviar | Cámara primero y más grande |
| `CapaToggle` | Prender/apagar una capa | Apilar dentro de `PanelFlotante` |
| `VistaSelector` | 2D / 3D | |
| `AgenteEstado` | Agente activo/en pausa + botón Pausar | Botón solo si hay `onToggle` (jefa de obra) |
| `Indicador` | Cifra grande para tableros | `prioridad` opcional |
| `Registro` | Bitácora quién / qué / cuándo / por qué | |
| `Encabezado`, `Marca` | Barra superior con empresa, obra y rol | En todas las pantallas |

**No uses los controles del navegador** (`<select>`, `<datalist>`, `type="date"`, `checkbox`, `radio`, `file`): cada uno los dibuja distinto. Las barras de scroll ya vienen en el tema; no las cambies por pantalla.

Vocabulario compartido en `lib/dominio.ts`: `PRIORIDAD`, `ORDEN_PRIORIDAD`, `ESTADO`, `ROL`, `CAPA`. Úsalo para etiquetas: no reescribas "Rojo · Hoy" a mano.

Si un componente de shadcn/ui hace falta (Dialog, Sheet, Tabs, Toast…), instálalo con `pnpm dlx shadcn@latest add <componente>` dentro de `apps/web`: toma estos colores solo porque el tema usa los nombres de variables de shadcn. No lo restyles con colores propios.

---

## 4. Plano 2D y 3D

- **Lienzo 2D:** SVG sobre `fondo-plano`. Recintos con relleno `capa.recinto` y trazo `neutro.tinta` 1.5 px; nombre del recinto en `JetBrains Mono` 11 px color `neutro.tinta`. Muros interiores (`capa.arquitectura`) en gris claro y exteriores (`capa.estructura`) en gris más oscuro y más gruesos.
- **Instalaciones:** sanitaria trazo discontinuo `6 4`, eléctrica punteado `2 4`, clima continuo. Cada una con su color de capa.
- **Hallazgos en el plano:** misma forma del semáforo (octágono / triángulo / círculo) dentro de un círculo blanco con borde del color. Nunca un pin genérico.
- **Controles:** `PanelFlotante` arriba a la izquierda con `VistaSelector` + `CapaToggle`; leyenda del semáforo y escala abajo a la derecha.
- **3D (three.js / react-three-fiber):** importa colores y medidas desde `@trenoma/ui/tokens` (`capa`, `semaforo`, `plano3d`). Fondo `neutro.papel`, muros `capa.estructura`, pisos `capa.recinto`, marcadores a `plano3d.alturaMarcador`.
- Los planos son **propuestas que valida un profesional**: muéstralo con un `rotulo` "Propuesta · validar con profesional" en el visor.

---

## 5. Textos (voz)

- Español de Chile, de obra, directo. Tú, no usted. Frases cortas.
- Botones con verbo: **Aprobar**, **Cambiar**, **Rechazar**, **Enviar reporte**, **Ver en plano**, **Pausar agente**. Nunca "OK", "Submit", "Aceptar" genérico.
- El agente habla en primera persona y dice qué hizo y qué propone: *"Lo ubiqué en el pasillo P-201. Lo marqué rojo por riesgo de caída. Propongo…"*. Nunca afirma que algo está asignado si no se aprobó.
- Prioridades siempre como *Rojo · Hoy*, *Amarillo · Esta semana*, *Verde · Leve*.
- Vacíos con acción: *"Sin hallazgos rojos hoy. Sube una foto para reportar."*
- Errores dicen qué hacer: *"No se pudo subir la foto. Revisa la señal y vuelve a intentar."*
- Datos ficticios siempre (nombres, empresas, obras). Nada de datos personales reales.

---

## 6. Checklist antes de entregar una pantalla

- [ ] Sin colores sueltos ni clases de paleta de Tailwind (`red-`, `gray-`, `blue-`…): solo tokens.
- [ ] Rojo/amarillo/verde aparecen solo como prioridad, y siempre con forma + palabra.
- [ ] Lo propuesto por el agente se ve como propuesta (punteado / ✦).
- [ ] Un solo botón `primary`.
- [ ] Listas, fechas, casillas y archivos con los componentes de aquí, no con los del navegador.
- [ ] Usable en 390 px de ancho; toques ≥ 44 px; texto de lectura ≥ 16 px.
- [ ] `Encabezado` con empresa, obra y rol.
- [ ] Foco visible al navegar con teclado; imágenes con `alt`; íconos decorativos con `aria-hidden`.
- [ ] Textos en español de obra, con verbos en los botones.

## 7. Cambiar el sistema

`packages/ui` es compartido. Para cambiar un token o un componente existente: avisa al equipo, cambia `theme.css` **y** `tokens.ts`, corre `pnpm ui:check`, agrega el ejemplo al playground. Componentes nuevos propios de una pantalla viven en su bloque; si se repiten en dos bloques, se suben aquí.
