import { useState, type ReactNode } from "react";
import {
  AgenteEstado,
  AgentePensando,
  Badge,
  Button,
  CapaToggle,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Casilla,
  ComposerTerreno,
  ESTADO,
  EstadoBadge,
  Encabezado,
  Field,
  HallazgoCard,
  HallazgoFila,
  Indicador,
  Input,
  InputArchivo,
  InputSugerencias,
  MensajeChat,
  Opciones,
  ORDEN_PRIORIDAD,
  PRIORIDAD,
  PanelFlotante,
  Registro,
  Selector,
  SelectorFecha,
  SemaforoBadge,
  SemaforoIcono,
  SemaforoSelector,
  Textarea,
  VistaSelector,
  type CapaVisible,
  type EstadoHallazgo,
  type HallazgoVista,
  type Prioridad,
} from "../src";
import { capa, neutro, plano, semaforo } from "../src/tokens";

// Datos ficticios
const hallazgos: HallazgoVista[] = [
  {
    id: "H-031",
    prioridad: "rojo",
    estado: "propuesto",
    tipo: "Falta baranda en losa",
    zona: "Piso 2 · Pasillo P-201",
    texto: "Borde de losa sin baranda al lado de la escalera, pasa gente.",
    reportadoPor: "Pedro Soto, capataz",
    hora: "09:42",
    solucion: "Instalar baranda provisoria de 1 m con rodapié y cerrar el paso con cinta hasta terminar.",
    trabajador: "Cuadrilla Obra gruesa 2 · J. Reyes",
    partida: "1.4.2 Protecciones colectivas",
  },
  {
    id: "H-029",
    prioridad: "amarillo",
    estado: "modificado",
    tipo: "Filtración en shaft",
    zona: "D-204 · Baño",
    texto: "Mancha de humedad en muro del shaft, parece la matriz.",
    reportadoPor: "Pedro Soto, capataz",
    hora: "08:15",
    solucion: "Revisar unión de PVC en shaft y reimpermeabilizar el muro afectado.",
    trabajador: "Cuadrilla Sanitaria 1 · M. Rojas",
    partida: "3.2.1 Impermeabilización",
    aprobadoPor: "Carla Muñoz",
  },
  {
    id: "H-027",
    prioridad: "verde",
    estado: "aprobado",
    tipo: "Enchufe descentrado",
    zona: "D-202 · Dormitorio 1",
    texto: "Caja de enchufe 3 cm corrida respecto del plano.",
    hora: "ayer 17:10",
    solucion: "Reubicar caja antes de empaste.",
    trabajador: "Cuadrilla Eléctrica · L. Vega",
    aprobadoPor: "Carla Muñoz",
  },
];

export function App() {
  return (
    <div className="min-h-dvh">
      <Encabezado
        obra="Edificio Los Aromos"
        empresa="Constructora Andes Sur (ficticia)"
        rol="jefa_obra"
        acciones={<AgenteEstado activo onToggle={() => {}} className="hidden sm:inline-flex" />}
      />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="max-w-3xl">
          <p className="rotulo text-primary">Sistema de diseño · v0.1</p>
          <h1 className="mt-2 text-4xl sm:text-5xl">Plano técnico para la obra</h1>
          <p className="mt-3 text-lg text-muted-foreground">
            Papel, tinta y azul de plano. El rojo, amarillo y verde son del semáforo y de nadie más. Lo que propone el
            agente va con borde punteado hasta que la jefa de obra lo aprueba.
          </p>
        </div>

        <Seccion titulo="Colores" id="colores">
          <div className="grid gap-6 lg:grid-cols-2">
            <Grupo titulo="Neutros">
              {Object.entries(neutro).map(([k, v]) => (
                <Muestra key={k} nombre={k} hex={v} />
              ))}
            </Grupo>
            <Grupo titulo="Marca y acción (negro)">
              {Object.entries(plano).map(([k, v]) => (
                <Muestra key={k} nombre={k} hex={v} />
              ))}
            </Grupo>
            <Grupo titulo="Semáforo (solo prioridad)">
              {Object.entries(semaforo).flatMap(([p, c]) =>
                Object.entries(c).map(([k, v]) => <Muestra key={p + k} nombre={`${p}.${k}`} hex={v} />),
              )}
            </Grupo>
            <Grupo titulo="Capas del plano">
              {Object.entries(capa).map(([k, v]) => (
                <Muestra key={k} nombre={k} hex={v} />
              ))}
            </Grupo>
          </div>
        </Seccion>

        <Seccion titulo="Tipografía" id="tipografia">
          <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
            <Card>
              <CardContent className="space-y-3 pt-4">
                <p className="rotulo text-muted-foreground">font-display · Inter Tight</p>
                <p className="font-display text-5xl leading-none">Hallazgo H-031</p>
                <p className="font-display text-3xl">Lista priorizada del día</p>
                <p className="font-display text-xl">Propuesta del agente</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-3 pt-4">
                <p className="rotulo text-muted-foreground">font-sans · Inter</p>
                <p className="text-base">
                  Texto de lectura a 16 px. El capataz lee esto al sol con el celular en una mano.
                </p>
                <p className="rotulo text-muted-foreground">dato · JetBrains Mono</p>
                <p className="dato text-base">D-204 · 12,40 m² · 3.2.1 · 09:42</p>
                <p className="rotulo text-muted-foreground">rotulo</p>
                <p className="rotulo">Capas · Partidas · Cuadrillas</p>
              </CardContent>
            </Card>
          </div>
        </Seccion>

        <Seccion titulo="Botones" id="botones">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Aprobar</Button>
            <Button variant="secondary">Cambiar</Button>
            <Button variant="ghost">Ver en plano</Button>
            <Button variant="destructive">Borrar obra</Button>
            <Button size="sm">Pequeño</Button>
            <Button size="lg">Grande</Button>
            <Button disabled>Deshabilitado</Button>
          </div>
          <div className="mt-4 max-w-sm">
            <Button size="terreno">Enviar reporte</Button>
          </div>
        </Seccion>

        <Seccion titulo="Semáforo" id="semaforo">
          <div className="grid gap-6 md:grid-cols-3">
            {ORDEN_PRIORIDAD.map((p) => (
              <Card key={p}>
                <CardContent className="space-y-3 pt-4">
                  <div className="flex items-center gap-3">
                    <SemaforoIcono prioridad={p} className="size-8" />
                    <div>
                      <p className="font-display text-xl">{PRIORIDAD[p].etiqueta}</p>
                      <p className="dato text-sm text-muted-foreground">{PRIORIDAD[p].plazo}</p>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">{PRIORIDAD[p].descripcion}</p>
                  <div className="flex flex-wrap gap-2">
                    <SemaforoBadge prioridad={p} />
                    <SemaforoBadge prioridad={p} size="md" conPlazo={false} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <SelectorDemo />
        </Seccion>

        <Seccion titulo="Estado del hallazgo" id="estados">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(ESTADO) as EstadoHallazgo[]).map((e) => (
              <EstadoBadge key={e} estado={e} />
            ))}
          </div>
          <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
            El estado nunca usa colores del semáforo. Propuesto = punteado (sugerencia del agente), aprobado = azul lleno,
            cerrado = tinta.
          </p>
        </Seccion>

        <Seccion titulo="Hallazgos" id="hallazgos">
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
              {hallazgos.map((h) => (
                <HallazgoCard key={h.id} hallazgo={h} puedeAprobar onVerEnPlano={() => {}} />
              ))}
            </div>
            <Card className="h-fit">
              <CardHeader>
                <p className="rotulo text-muted-foreground">Lista priorizada del día</p>
                <CardTitle>3 abiertos</CardTitle>
              </CardHeader>
              <div className="px-2 pb-2">
                {hallazgos.map((h, i) => (
                  <HallazgoFila key={h.id} hallazgo={h} seleccionado={i === 0} />
                ))}
              </div>
            </Card>
          </div>
        </Seccion>

        <Seccion titulo="Plano multicapa" id="plano">
          <PlanoDemo />
        </Seccion>

        <Seccion titulo="Chat de terreno (celular)" id="chat">
          <ChatDemo />
        </Seccion>

        <Seccion titulo="Indicadores" id="indicadores">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Indicador etiqueta="Rojos abiertos" valor={2} prioridad="rojo" detalle="1 sin revisar" />
            <Indicador etiqueta="Amarillos" valor={7} prioridad="amarillo" detalle="vencen el viernes" />
            <Indicador etiqueta="Verdes" valor={12} prioridad="verde" />
            <Indicador etiqueta="Tiempo de cierre" valor="4,5" unidad="h" detalle="promedio rojos, últimos 7 días" />
          </div>
        </Seccion>

        <Seccion titulo="Elegir" id="elegir">
          <ElegirDemo />
        </Seccion>

        <Seccion titulo="Registro y formularios" id="registro">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Registro</CardTitle>
                <CardDescription>Quién, qué, cuándo y por qué.</CardDescription>
              </CardHeader>
              <CardContent>
                <Registro
                  items={[
                    { id: "1", quien: "Agente MODUAR", que: "propuso el hallazgo H-031 como rojo", cuando: "Hoy 09:42", esAgente: true },
                    { id: "2", quien: "Carla Muñoz · Jefa de obra", que: "cambió H-029 de rojo a amarillo", cuando: "Hoy 08:30", porque: "No hay riesgo para personas, sí para terminaciones." },
                    { id: "3", quien: "Carla Muñoz · Jefa de obra", que: "pausó el agente", cuando: "Ayer 19:02" },
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Cambiar propuesta</CardTitle>
                <CardDescription>Patrón de formulario: Field conecta etiqueta, ayuda y error.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Field label="Trabajador o cuadrilla" ayuda="Se avisará a la cuadrilla al aprobar.">
                  {(p) => <Input {...p} defaultValue="Cuadrilla Obra gruesa 2" />}
                </Field>
                <Field label="Motivo del cambio" error="Escribe el motivo: queda en el registro.">
                  {(p) => <Textarea {...p} placeholder="Ej: la cuadrilla 2 está en el piso 5" />}
                </Field>
                <div className="flex gap-2">
                  <Button>Guardar y aprobar</Button>
                  <Button variant="ghost">Cancelar</Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </Seccion>
      </main>
    </div>
  );
}

function Seccion({ titulo, id, children }: { titulo: string; id: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-16 scroll-mt-20">
      <h2 className="mb-5 border-b border-border pb-2 text-2xl">{titulo}</h2>
      {children}
    </section>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="rotulo mb-2 text-muted-foreground">{titulo}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>
    </div>
  );
}

function Muestra({ nombre, hex }: { nombre: string; hex: string }) {
  return (
    <div className="overflow-hidden rounded-md border border-border bg-card">
      <div className="h-10 border-b border-border" style={{ background: hex }} />
      <div className="px-2 py-1.5">
        <p className="truncate text-xs font-semibold">{nombre}</p>
        <p className="dato text-[0.6875rem] text-muted-foreground">{hex}</p>
      </div>
    </div>
  );
}

function ElegirDemo() {
  const [prioridad, setPrioridad] = useState<Prioridad | "todas">("todas");
  const [zona, setZona] = useState("");
  const [carpeta, setCarpeta] = useState("General");
  const [fecha, setFecha] = useState("2026-12-19");
  const [disponible, setDisponible] = useState(true);
  const [modo, setModo] = useState("propone");
  const [archivo, setArchivo] = useState<File | null>(null);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Prioridad">
        {(p) => (
          <Selector
            {...p}
            value={prioridad}
            onChange={setPrioridad}
            opciones={[
              { value: "todas", label: "Todas" },
              ...ORDEN_PRIORIDAD.map((c) => ({ value: c, label: `${PRIORIDAD[c].etiqueta} · ${PRIORIDAD[c].plazo}`, icono: <SemaforoIcono prioridad={c} className="size-4 shrink-0" /> })),
            ]}
          />
        )}
      </Field>
      <Field label="Recinto" error={zona ? undefined : "Elige dónde es."}>
        {(p) => (
          <Selector
            {...p}
            value={zona}
            onChange={setZona}
            placeholder="Elige un recinto"
            opciones={[1, 2, 3].flatMap((piso) => [1, 2, 3, 4, 5].map((n) => ({ value: `D-${piso}0${n}`, label: `D-${piso}0${n}`, grupo: `Piso ${piso}`, disabled: n === 4 })))}
          />
        )}
      </Field>
      <Field label="Carpeta" ayuda="Elige una o escribe una nueva.">
        {(p) => <InputSugerencias {...p} value={carpeta} onChange={setCarpeta} sugerencias={["General", "Contratos", "Seguridad", "Planos"]} />}
      </Field>
      <Field label="Fecha de ingreso">{(p) => <SelectorFecha {...p} value={fecha} onChange={setFecha} />}</Field>
      <Field label="Archivo">{(p) => <InputArchivo {...p} archivo={archivo} onChange={setArchivo} />}</Field>
      <Casilla checked={disponible} onChange={setDisponible} ayuda="Si está con licencia, desmárcalo.">
        Disponible
      </Casilla>
      <Opciones
        aria-label="Cuánto decide solo"
        className="grid-cols-3 md:col-span-2"
        value={modo}
        onChange={setModo}
        opciones={[
          { value: "propone", label: "Solo propone" },
          { value: "color", label: "Por color" },
          { value: "todo", label: "Todo" },
        ]}
      />
    </div>
  );
}

function SelectorDemo() {
  const [p, setP] = useState<Prioridad>("rojo");
  return (
    <div className="mt-6 max-w-md">
      <p className="mb-2 text-sm font-semibold">Cambiar prioridad</p>
      <SemaforoSelector value={p} onChange={setP} />
    </div>
  );
}

// Plano de ejemplo: muestra cómo debe verse el visor (bloque WEB) con el JSON del bloque PLANO.
const recintos = [
  { id: "D-201 · Living", x: 40, y: 40, w: 260, h: 180 },
  { id: "D-201 · Dorm. 1", x: 300, y: 40, w: 160, h: 180 },
  { id: "D-204 · Baño", x: 460, y: 40, w: 120, h: 110 },
  { id: "D-202 · Dorm. 1", x: 460, y: 150, w: 200, h: 170 },
  { id: "P-201 · Pasillo", x: 40, y: 220, w: 420, h: 100 },
];
const marcadores: { x: number; y: number; p: Prioridad }[] = [
  { x: 120, y: 270, p: "rojo" },
  { x: 520, y: 95, p: "amarillo" },
  { x: 590, y: 230, p: "verde" },
];

function PlanoDemo() {
  const [vista, setVista] = useState<"2d" | "3d">("2d");
  const [capas, setCapas] = useState<Record<CapaVisible, boolean>>({
    arquitectura: true,
    estructura: true,
    electrica: false,
    sanitaria: true,
    clima: false,
    gas: false,
    hallazgos: true,
  });
  const set = (c: CapaVisible) => (v: boolean) => setCapas((s) => ({ ...s, [c]: v }));
  return (
    <div className="fondo-plano relative h-[480px] overflow-hidden rounded-lg border border-border">
      <svg viewBox="0 0 700 360" className="absolute inset-0 m-auto h-full w-full p-6 sm:pl-64">
        {capas.arquitectura &&
          recintos.map((r) => (
            <g key={r.id}>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={capa.recinto} stroke={neutro.tinta} strokeWidth={1.5} />
              <text x={r.x + 8} y={r.y + 18} fontSize={11} fontFamily="JetBrains Mono Variable" fill={neutro.tinta}>
                {r.id}
              </text>
            </g>
          ))}
        {capas.estructura && (
          <g fill={capa.estructura}>
            {[40, 300, 460, 660].map((x) => [40, 220, 320].map((y) => <rect key={`${x}-${y}`} x={x - 6} y={y - 6} width={12} height={12} />))}
          </g>
        )}
        {capas.sanitaria && <path d="M520 60 V140 H600" fill="none" stroke={capa.sanitaria} strokeWidth={2.5} strokeDasharray="6 4" />}
        {capas.electrica && <path d="M320 60 H440 V200 H640" fill="none" stroke={capa.electrica} strokeWidth={2} strokeDasharray="2 4" />}
        {capas.clima && <path d="M60 200 H280" fill="none" stroke={capa.clima} strokeWidth={2.5} />}
        {capas.hallazgos &&
          marcadores.map((m, i) => (
            <g key={i} transform={`translate(${m.x - 11} ${m.y - 11})`}>
              <circle cx={11} cy={11} r={15} fill="#fff" stroke={semaforo[m.p].fill} strokeWidth={1.5} opacity={0.95} />
              <svg width={22} height={22} viewBox="0 0 16 16">
                {m.p === "rojo" && <polygon points="5,1 11,1 15,5 15,11 11,15 5,15 1,11 1,5" fill={semaforo.rojo.fill} />}
                {m.p === "amarillo" && <polygon points="8,1.5 15,14.5 1,14.5" fill={semaforo.amarillo.fill} />}
                {m.p === "verde" && <circle cx={8} cy={8} r={6.5} fill={semaforo.verde.fill} />}
              </svg>
            </g>
          ))}
      </svg>
      <PanelFlotante className="absolute top-3 left-3 w-56 p-2">
        <div className="flex items-center justify-between px-1.5 pb-2">
          <p className="rotulo text-muted-foreground">Capas</p>
          <VistaSelector value={vista} onChange={setVista} />
        </div>
        {(Object.keys(capas) as CapaVisible[]).map((c) => (
          <CapaToggle key={c} capa={c} activa={capas[c]} onChange={set(c)} cantidad={c === "hallazgos" ? 3 : undefined} />
        ))}
      </PanelFlotante>
      <p className="rotulo absolute top-4 right-4 text-muted-foreground">Propuesta · validar con profesional</p>
      <PanelFlotante className="absolute right-3 bottom-3 flex items-center gap-3 px-3 py-2">
        {ORDEN_PRIORIDAD.map((p) => (
          <span key={p} className="flex items-center gap-1.5 text-xs font-medium">
            <SemaforoIcono prioridad={p} className="size-3" /> {PRIORIDAD[p].plazo}
          </span>
        ))}
        <Badge variant="contorno" className="dato">1:100</Badge>
      </PanelFlotante>
    </div>
  );
}

function ChatDemo() {
  const [texto, setTexto] = useState("");
  return (
    <div className="mx-auto flex h-[640px] w-full max-w-[390px] flex-col overflow-hidden rounded-[28px] border-8 border-foreground bg-background shadow-flotante">
      <Encabezado obra="Edificio Los Aromos" empresa="Andes Sur" rol="capataz" className="static" />
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        <MensajeChat autor="persona" nombre="Pedro Soto" hora="09:41">
          Borde de losa sin baranda al lado de la escalera, pasa gente.
        </MensajeChat>
        <MensajeChat autor="agente" hora="09:42">
          Lo ubiqué en el <b>pasillo P-201</b> del piso 2. Lo marqué como{" "}
          <SemaforoBadge prioridad="rojo" className="align-middle" /> por riesgo de caída. Propongo que la cuadrilla
          Obra gruesa 2 instale baranda provisoria. Se lo envié a Carla para aprobar.
        </MensajeChat>
        <AgentePensando />
      </div>
      <ComposerTerreno value={texto} onChange={setTexto} onSubmit={() => setTexto("")} />
    </div>
  );
}
