"use client";

/**
 * Vista 3D del plano (tarea 1.7): extruye muros, pilares y recintos del piso elegido
 * con three.js. Recibe del visor el mismo piso, capas, hallazgos y selección que el 2D.
 * Se carga solo en el navegador (ver `visor-plano-obra.tsx`): three.js no corre en el servidor.
 */
import type { Hallazgo, Prioridad, Punto, Recinto } from "@trenoma/contracts";
import { PRIORIDAD } from "@trenoma/ui";
import { capa as color, neutro, plano as azul, semaforo } from "@trenoma/ui/tokens";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  aTres,
  centroPlano,
  encuadre,
  escalaMarcador,
  escenaDelNivel,
  GROSOR_LOSA,
  RADIO_LINEA,
  techoDelNivel,
  ultimoNivel,
  type Linea,
  type Solido,
  type Techo,
} from "../../lib/plano/escena3d.ts";
import { areaDibujo, cajaDe, centroide, hallazgosDelNivel, semaforoPorRecinto } from "../../lib/plano/geometria.ts";
import type { EstadoVisor } from "./visor-plano.tsx";

/** Un toque que mueve el dedo más que esto es un giro de cámara, no una selección. */
const ARRASTRE_PX = 6;

export function Plano3D({
  plano,
  nivel,
  capas,
  conAbajo,
  conTecho,
  marco,
  hallazgos,
  seleccionado,
  onSeleccionar,
  recintoElegido = null,
  onElegirRecinto,
  ubicaciones,
}: EstadoVisor) {
  const { marcadores } = useMemo(() => hallazgosDelNivel(plano, hallazgos, nivel), [plano, hallazgos, nivel]);
  const semaforoZonas = useMemo(() => semaforoPorRecinto(marcadores), [marcadores]);
  const escena = useMemo(
    () =>
      escenaDelNivel(plano, nivel, capas, marcadores, semaforoZonas, conAbajo, conTecho, recintoElegido && ubicaciones ? { recinto: recintoElegido, ubicaciones } : null),
    [plano, nivel, capas, marcadores, semaforoZonas, conAbajo, conTecho, recintoElegido, ubicaciones],
  );
  // Con pisos abajo, la losa del piso elegido se ve a través: así se ven las piezas de abajo.
  const opacidadLosa = escena.abajo.length > 0 ? 0.55 : 1;
  const fondo = Math.min(0, ...escena.abajo.map((a) => a.desnivel));
  const centro = useMemo(() => centroPlano(plano), [plano]);
  // La cámara parte encuadrando el plano; al cambiar de piso no se mueve.
  const [camara] = useState(() => {
    const ultimo = ultimoNivel(plano);
    const techo = conTecho && ultimo !== null ? techoDelNivel(plano, ultimo) : null;
    // Con `marco`, la cámara encuadra lo mismo en todos los planos: misma escala que el 2D al cambiar de plano.
    const area = areaDibujo(plano, marco);
    return encuadre({ ...plano, ancho: area.ancho, largo: area.largo }, escena.alturaNivel, techo ? techo.base + techo.alto : escena.alturaNivel);
  });
  const escala = escalaMarcador(plano);
  const nombreNivel = plano.niveles.find((n) => n.numero === nivel)?.nombre ?? `Nivel ${nivel}`;

  // Para no soltar la selección al terminar de girar la cámara.
  const inicioToque = useRef<{ x: number; y: number } | null>(null);
  const fueArrastre = (ev: { clientX: number; clientY: number }) => {
    const i = inicioToque.current;
    return i !== null && Math.hypot(ev.clientX - i.x, ev.clientY - i.y) > ARRASTRE_PX;
  };

  return (
    <div
      className="absolute inset-0"
      role="group"
      aria-label={`Vista 3D de ${nombreNivel}: ${escena.zonas.length} recintos, ${escena.marcadores.length} hallazgos abiertos. Arrastra para girar y pellizca para acercar.`}
      onPointerDown={(ev) => {
        inicioToque.current = { x: ev.clientX, y: ev.clientY };
      }}
    >
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ position: camara.posicion, fov: 45, near: 0.1, far: camara.distanciaMax * 3 }}
        style={{ touchAction: "none" }}
        onPointerMissed={(ev) => {
          if (fueArrastre(ev)) return;
          onSeleccionar(null);
          onElegirRecinto?.(null);
        }}
        fallback={
          <p className="absolute inset-0 m-auto h-fit max-w-xs p-4 text-center text-sm text-muted-foreground">
            Este equipo no puede mostrar la vista 3D. Usa la vista 2D.
          </p>
        }
      >
        <color attach="background" args={[neutro.papel]} />
        <hemisphereLight args={[neutro.superficie, neutro.hundido, 1.1]} />
        <directionalLight position={[12, 24, 9]} intensity={1.6} />
        <directionalLight position={[-10, 8, -14]} intensity={0.35} />
        <Controles objetivo={camara.objetivo} distanciaMax={camara.distanciaMax} />

        <gridHelper
          args={[Math.ceil(Math.max(plano.ancho, plano.largo) + 6), Math.ceil(Math.max(plano.ancho, plano.largo) + 6), color.cuadricula, color.cuadricula]}
          position={[0, fondo - 0.005, 0]}
        />

        {escena.abajo.map((piso) => (
          <group key={piso.numero} position-y={piso.desnivel}>
            {piso.recintos.map((r) => (
              <group key={r.id}>
                <Prisma contorno={r.poligono} centro={centro} base={0} altura={GROSOR_LOSA} color={color.recinto} bordes={0.25} />
                <Rotulo recinto={r} centro={centro} tenue />
              </group>
            ))}
            {piso.solidos.map((s) => (
              <Muro key={s.id} solido={s} centro={centro} />
            ))}
          </group>
        ))}

        {escena.zonas.map((z) => (
          <group key={z.recinto.id}>
            <Prisma
              contorno={z.recinto.poligono}
              centro={centro}
              base={0}
              altura={GROSOR_LOSA}
              color={z.colorLosa}
              opacidad={opacidadLosa}
              bordes={z.elegido ? 1 : 0.35}
              onClick={
                onElegirRecinto
                  ? (ev) => {
                      ev.stopPropagation();
                      if (fueArrastre(ev.nativeEvent)) return;
                      onSeleccionar(null);
                      onElegirRecinto(recintoElegido === z.recinto.id ? null : z.recinto.id);
                    }
                  : undefined
              }
            />
            {z.elegido && (
              <Prisma contorno={z.recinto.poligono} centro={centro} base={GROSOR_LOSA} altura={escena.alturaNivel - GROSOR_LOSA} color={azul.azul} opacidad={0.06} bordes={0.8} />
            )}
            <Rotulo recinto={z.recinto} centro={centro} />
            {z.volumen && (
              <Prisma
                contorno={z.recinto.poligono}
                centro={centro}
                base={GROSOR_LOSA}
                altura={z.volumen.altura - GROSOR_LOSA}
                color={z.volumen.color}
                opacidad={z.volumen.opacidad}
              />
            )}
          </group>
        ))}

        {escena.solidos.map((s) => (
          <Muro key={s.id} solido={s} centro={centro} />
        ))}
        {escena.lineas.map((l) => (
          <Cañeria key={l.id} linea={l} centro={centro} />
        ))}

        {escena.techo && <Techo3D techo={escena.techo} centro={centro} />}

        {escena.marcadores.map(({ hallazgo, punto }) => (
          <Marcador
            key={hallazgo.id}
            hallazgo={hallazgo}
            posicion={aTres(punto, 0, centro)}
            altura={escena.alturaMarcador}
            escala={escala}
            seleccionado={seleccionado === hallazgo.id}
            onTocar={(ev) => {
              ev.stopPropagation();
              if (fueArrastre(ev.nativeEvent)) return;
              onSeleccionar(seleccionado === hallazgo.id ? null : hallazgo.id);
            }}
          />
        ))}
      </Canvas>

      {/* Para teclado y lector de pantalla: el lienzo 3D no se puede recorrer. */}
      <ul className="sr-only">
        {escena.marcadores.map(({ hallazgo: h }) => (
          <li key={h.id}>
            <button type="button" aria-pressed={seleccionado === h.id} onClick={() => onSeleccionar(seleccionado === h.id ? null : h.id)}>
              {`${h.codigo}: ${h.tipo}, ${PRIORIDAD[h.prioridad].etiqueta} · ${PRIORIDAD[h.prioridad].plazo}, en ${h.zona?.nombre ?? "zona sin ubicar"}`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Cámara orbitable con mouse y con los dedos (girar, pellizcar, arrastrar con dos dedos). */
function Controles({ objetivo, distanciaMax }: { objetivo: [number, number, number]; distanciaMax: number }) {
  const { camera, gl, invalidate } = useThree();
  useEffect(() => {
    const controles = new OrbitControls(camera, gl.domElement);
    controles.target.set(...objetivo);
    controles.enableDamping = true;
    controles.dampingFactor = 0.12;
    controles.minDistance = 2;
    controles.maxDistance = distanciaMax;
    // No dejar que la cámara pase bajo el piso.
    controles.maxPolarAngle = Math.PI / 2 - 0.04;
    controles.update();
    let pendiente = 0;
    const alCambiar = () => {
      invalidate();
      // Con amortiguación la cámara sigue moviéndose un rato después de soltar.
      cancelAnimationFrame(pendiente);
      pendiente = requestAnimationFrame(() => {
        if (controles.update()) invalidate();
      });
    };
    controles.addEventListener("change", alCambiar);
    invalidate();
    return () => {
      cancelAnimationFrame(pendiente);
      controles.removeEventListener("change", alCambiar);
      controles.dispose();
    };
  }, [camera, gl, invalidate, objetivo, distanciaMax]);
  return null;
}

/** Contorno del plano extruido hacia arriba entre `base` y `base + altura`. */
function usePrisma(contorno: Punto[], centro: Punto, altura: number) {
  const geometria = useMemo(() => {
    // El contorno se dibuja en el plano XY con y invertida y se acuesta con rotación -90° en x:
    // así (x, y) del plano queda en (x, z) de three.js y la extrusión sube por y.
    const forma = new THREE.Shape(contorno.map((p) => new THREE.Vector2(p.x - centro.x, -(p.y - centro.y))));
    return new THREE.ExtrudeGeometry(forma, { depth: altura, bevelEnabled: false });
  }, [contorno, centro, altura]);
  const bordes = useMemo(() => new THREE.EdgesGeometry(geometria, 25), [geometria]);
  useEffect(
    () => () => {
      geometria.dispose();
      bordes.dispose();
    },
    [geometria, bordes],
  );
  return { geometria, bordes };
}

function Prisma({
  contorno,
  centro,
  base,
  altura,
  color: tinta,
  opacidad = 1,
  bordes: opacidadBordes = 0,
  onClick,
}: {
  contorno: Punto[];
  centro: Punto;
  base: number;
  altura: number;
  color: string;
  opacidad?: number;
  bordes?: number;
  /** 3.25 · Tocar la losa elige el recinto. */
  onClick?: (ev: ThreeEvent<MouseEvent>) => void;
}) {
  const { geometria, bordes } = usePrisma(contorno, centro, altura);
  const translucido = opacidad < 1;
  return (
    <group rotation-x={-Math.PI / 2} position-y={base}>
      <mesh geometry={geometria} onClick={onClick}>
        <meshStandardMaterial color={tinta} transparent={translucido} opacity={opacidad} depthWrite={!translucido} roughness={0.9} />
      </mesh>
      {opacidadBordes > 0 && (
        <lineSegments geometry={bordes}>
          <lineBasicMaterial color={neutro.tinta} transparent opacity={opacidadBordes} />
        </lineSegments>
      )}
    </group>
  );
}

function Muro({ solido: s, centro }: { solido: Solido; centro: Punto }) {
  return <Prisma contorno={s.contorno} centro={centro} base={s.base} altura={s.altura} color={s.color} opacidad={s.opacidad} bordes={0.3} />;
}

/** Techo a dos aguas: dos faldones y dos tímpanos, en gris claro con bordes. */
function Techo3D({ techo: t, centro }: { techo: Techo; centro: Punto }) {
  const { geometria, bordes } = useMemo(() => {
    const v = (x: number, y: number, h: number) => aTres({ x, y }, h, centro);
    const b = t.base;
    const c = t.base + t.alto;
    const A = v(t.minX, t.minY, b);
    const B = v(t.maxX, t.minY, b);
    const C = v(t.maxX, t.maxY, b);
    const D = v(t.minX, t.maxY, b);
    let caras: [number, number, number][][];
    if (t.eje === "x") {
      const ym = (t.minY + t.maxY) / 2;
      const R1 = v(t.minX, ym, c);
      const R2 = v(t.maxX, ym, c);
      caras = [[A, B, R2], [A, R2, R1], [C, D, R1], [C, R1, R2], [A, R1, D], [B, C, R2]];
    } else {
      const xm = (t.minX + t.maxX) / 2;
      const R1 = v(xm, t.minY, c);
      const R2 = v(xm, t.maxY, c);
      caras = [[A, R1, R2], [A, R2, D], [B, C, R2], [B, R2, R1], [A, B, R1], [D, R2, C]];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(caras.flat(2), 3));
    g.computeVertexNormals();
    return { geometria: g, bordes: new THREE.EdgesGeometry(g, 20) };
  }, [t, centro]);
  useEffect(
    () => () => {
      geometria.dispose();
      bordes.dispose();
    },
    [geometria, bordes],
  );
  return (
    <group>
      <mesh geometry={geometria}>
        <meshStandardMaterial color={neutro.bordeFuerte} side={THREE.DoubleSide} roughness={0.85} />
      </mesh>
      <lineSegments geometry={bordes}>
        <lineBasicMaterial color={neutro.tinta} transparent opacity={0.45} />
      </lineSegments>
    </group>
  );
}

/** Cañería, canalización o ducto: un tubo por el recorrido, a su altura. */
function Cañeria({ linea, centro }: { linea: Linea; centro: Punto }) {
  const geometria = useMemo(() => {
    const ruta = new THREE.CurvePath<THREE.Vector3>();
    const puntos = linea.puntos.map((p) => new THREE.Vector3(...aTres(p, linea.altura, centro)));
    for (let i = 1; i < puntos.length; i++) ruta.add(new THREE.LineCurve3(puntos[i - 1]!, puntos[i]!));
    return new THREE.TubeGeometry(ruta, Math.max(8, puntos.length * 6), RADIO_LINEA, 8, false);
  }, [linea, centro]);
  useEffect(() => () => geometria.dispose(), [geometria]);
  const opacidad = linea.opacidad ?? 1;
  return (
    <mesh geometry={geometria}>
      <meshStandardMaterial color={linea.color} roughness={0.6} transparent={opacidad < 1} opacity={opacidad} depthWrite={opacidad >= 1} />
    </mesh>
  );
}

/**
 * Nombre y código de un recinto, impresos sobre su losa como en un plano de papel.
 * `tenue`: piso de abajo, en gris. El texto usa la fuente del tema (ya cargada por la página).
 */
function Rotulo({ recinto: r, centro, tenue = false }: { recinto: Recinto; centro: Punto; tenue?: boolean }) {
  const nombre = r.nombre.split(" · ").at(-1) ?? r.nombre;
  const caja = cajaDe(r.poligono);
  const c = centroide(r.poligono);
  const { textura, ancho, alto } = useMemo(() => {
    const lienzo = document.createElement("canvas");
    const px = 64;
    const ctx = lienzo.getContext("2d")!;
    const fuenteNombre = `600 ${px}px "Inter Variable", Inter, sans-serif`;
    const fuenteCodigo = `500 ${px * 0.6}px "JetBrains Mono Variable", "JetBrains Mono", monospace`;
    ctx.font = fuenteNombre;
    const anchoNombre = ctx.measureText(nombre).width;
    ctx.font = fuenteCodigo;
    const anchoTexto = Math.max(anchoNombre, ctx.measureText(r.codigo).width);
    lienzo.width = Math.ceil(anchoTexto + px * 0.5);
    lienzo.height = Math.ceil(px * 1.9);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = neutro.tinta;
    ctx.font = fuenteNombre;
    ctx.fillText(nombre, lienzo.width / 2, px * 0.6);
    ctx.fillStyle = neutro.tintaSuave;
    ctx.font = fuenteCodigo;
    ctx.fillText(r.codigo, lienzo.width / 2, px * 1.45);
    const t = new THREE.CanvasTexture(lienzo);
    t.anisotropy = 4;
    // Que quepa en el recinto: a lo más 80 % del ancho y 45 % del largo. Los de abajo, más chicos.
    const proporcion = lienzo.height / lienzo.width;
    const anchoM = Math.min(caja.ancho * 0.8, (caja.alto * 0.45) / proporcion, tenue ? 1.7 : 1.9);
    return { textura: t, ancho: anchoM, alto: anchoM * proporcion };
  }, [nombre, r.codigo, caja.ancho, caja.alto, tenue]);
  useEffect(() => () => textura.dispose(), [textura]);
  return (
    <mesh position={aTres(c, GROSOR_LOSA + 0.012, centro)} rotation-x={-Math.PI / 2} renderOrder={1}>
      <planeGeometry args={[ancho, alto]} />
      <meshBasicMaterial map={textura} transparent opacity={tenue ? 0.7 : 1} depthWrite={false} />
    </mesh>
  );
}

/** Forma del semáforo en el plano XY, centrada y de radio ~1: octágono, triángulo o círculo. */
function formaSemaforo(prioridad: Prioridad): THREE.BufferGeometry {
  const forma = PRIORIDAD[prioridad].forma;
  if (forma === "octagono") return new THREE.CircleGeometry(1, 8, Math.PI / 8);
  if (forma === "triangulo") {
    const t = new THREE.Shape([new THREE.Vector2(0, 1), new THREE.Vector2(0.95, -0.72), new THREE.Vector2(-0.95, -0.72)]);
    return new THREE.ShapeGeometry(t);
  }
  return new THREE.CircleGeometry(0.85, 32);
}

/** Anillo de borde; punteado (en tramos) si el hallazgo es una propuesta del agente. */
function anillo(interior: number, exterior: number, punteado: boolean): THREE.BufferGeometry {
  if (!punteado) return new THREE.RingGeometry(interior, exterior, 48);
  const tramos = 12;
  const partes = Array.from({ length: tramos }, (_, i) => {
    const g = new THREE.RingGeometry(interior, exterior, 4, 1, (i * 2 * Math.PI) / tramos, (Math.PI / tramos) * 1.1);
    return g.toNonIndexed();
  });
  const total = partes.reduce((n, g) => n + g.getAttribute("position").count, 0);
  const posiciones = new Float32Array(total * 3);
  let desde = 0;
  for (const g of partes) {
    const arr = g.getAttribute("position").array as Float32Array;
    posiciones.set(arr, desde);
    desde += arr.length;
    g.dispose();
  }
  const unido = new THREE.BufferGeometry();
  unido.setAttribute("position", new THREE.BufferAttribute(posiciones, 3));
  return unido;
}

/**
 * Hallazgo: un pin desde el punto del piso hasta un cartel que siempre mira a la cámara,
 * con la forma y el color de su semáforo (forma + color, igual que en el 2D).
 */
function Marcador({
  hallazgo: h,
  posicion,
  altura,
  escala,
  seleccionado,
  onTocar,
}: {
  hallazgo: Hallazgo;
  posicion: [number, number, number];
  altura: number;
  escala: number;
  seleccionado: boolean;
  onTocar: (ev: ThreeEvent<MouseEvent>) => void;
}) {
  const r = 0.42 * escala;
  const tinta = semaforo[h.prioridad].fill;
  const geo = useMemo(
    () => ({
      forma: formaSemaforo(h.prioridad),
      borde: anillo(0.88, 1, h.estado === "propuesto"),
      resalte: new THREE.RingGeometry(1.15, 1.32, 48),
      fondo: new THREE.CircleGeometry(1, 32),
      punto: new THREE.CircleGeometry(0.35, 24),
    }),
    [h.prioridad, h.estado],
  );
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  const gl = useThree((s) => s.gl);
  const cartel = useRef<THREE.Group>(null);
  // El cartel mira siempre a la cámara: se orienta antes de cada cuadro dibujado.
  useFrame(({ camera }) => {
    cartel.current?.quaternion.copy(camera.quaternion);
  });

  return (
    <group position={posicion}>
      {/* Punto exacto en el piso y pin vertical */}
      <mesh geometry={geo.punto} rotation-x={-Math.PI / 2} position-y={GROSOR_LOSA + 0.01} scale={r}>
        <meshBasicMaterial color={tinta} />
      </mesh>
      <mesh position-y={altura / 2}>
        <cylinderGeometry args={[0.025 * escala, 0.025 * escala, altura, 6]} />
        <meshBasicMaterial color={neutro.tinta} transparent opacity={0.55} />
      </mesh>
      <group
        ref={cartel}
        position-y={altura}
        scale={r}
        onClick={onTocar}
        onPointerOver={(ev) => {
          ev.stopPropagation();
          gl.domElement.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = "";
        }}
      >
        {seleccionado && (
          <mesh geometry={geo.resalte} renderOrder={3}>
            <meshBasicMaterial color={azul.azul} depthTest={false} side={THREE.DoubleSide} />
          </mesh>
        )}
        <mesh geometry={geo.fondo} renderOrder={3}>
          <meshBasicMaterial color={neutro.superficie} depthTest={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geo.borde} renderOrder={4}>
          <meshBasicMaterial color={tinta} depthTest={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geo.forma} scale={0.62} renderOrder={5}>
          <meshBasicMaterial color={tinta} depthTest={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}
