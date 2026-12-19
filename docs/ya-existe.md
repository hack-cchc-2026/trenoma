# ¿Ya existe algo como MODUAR?

Tarea 3.1 de [AVANCE.md](../AVANCE.md). Búsqueda hecha el 19 de diciembre de 2026, con las páginas de cada producto y fuentes públicas. Donde una página no dice algo, la tabla pone «no lo dice», no «no lo hace».

## Respuesta corta

**La idea de pasar una foto de terreno a una observación con IA ya existe**: Procore tiene agentes que lo hacen y Autodesk crea incidencias con una foto y una frase. Eso valida el problema, y hay que decirlo antes de que lo diga el jurado.

**MagiCAD y Solibri no compiten con MODUAR.** Son software finlandés de oficina que trabaja sobre el modelo BIM antes de construir: MagiCAD diseña instalaciones y Solibri revisa el modelo con reglas. MODUAR trabaja en terreno, durante la obra.

**Lo que no encontramos junto en ningún producto revisado**: que el agente proponga cuadrilla, trabajador y plazo con reglas de la obra; que no pueda aprobar lo rojo, aunque la jefa le dé más autonomía; y que parta con una planilla de recintos, sin BIM, en español de Chile.

## Comparación

| Producto | Qué hace | Cuándo y dónde | Foto de terreno → hallazgo | Propone quién y para cuándo | Plano |
|---|---|---|---|---|---|
| **MagiCAD** (Finlandia, grupo Glodon) | Diseño de instalaciones (clima, sanitarias, eléctricas) con cálculos, sobre Revit, AutoCAD o BricsCAD [1][2] | Oficina, diseño | No | No | Modelo BIM propio |
| **Solibri** (Finlandia, grupo Nemetschek) | Revisa modelos BIM con reglas: choques, datos faltantes, normativa [3] | Oficina, antes de construir | No lo dice [3] | No | Necesita IFC/BIM |
| **Procore** (EE.UU.) | Agentes de IA: *Field Observations* arma observaciones, resumen y riesgos desde fotos, videos y notas; *Photo Analyst* detecta trabajo mal ejecutado y riesgos [4][5]. Paquetes de IA disponibles desde julio de 2026, cobrados con créditos [6] | Terreno y oficina | **Sí** | No lo dice | Planos del proyecto en Procore |
| **Autodesk Construction Cloud** (EE.UU.) | *Quick AI issue*: foto y frase, la IA llena la incidencia. La ubicación la pone la persona. Solo en planes EBA o Unlimited [7] | Terreno | **Sí**, sin ubicación | No lo dice | Planos o BIM del proyecto |
| **Fieldwire** (Hilti) | Listas de pendientes; la IA etiqueta la especialidad de cada foto [8] | Terreno | Etiqueta fotos | No lo dice | Planos subidos |
| **PlanRadar** (Austria) | Tickets de defectos con fotos en planos; más de 200.000 usuarios en 75 países [9] | Terreno | Su página no lo detalla | No lo dice | Planos subidos |
| **Buildots / Doxel** | Cámara 360 en el casco; la visión artificial mide avance contra el plan y avisa atrasos [10][11] | Terreno, avance | Avance, no hallazgos | No | BIM y programa |
| **Spybee** (Colombia) | Gestión de proyectos con agentes de IA; entra información de drones, 360, videos y WhatsApp [12] | Terreno y oficina | Lo anuncia, sin detalle | Ajusta el programa | No lo dice |
| **Foco en Obra** (Chile) | Avance contra programa y control de calidad digital: protocolos, recepciones, no conformidades [13] | Terreno | No lo dice | No | No lo dice |
| **iConstruye** (Chile) | Abastecimiento y compras de obra; Builder recoge datos de obra para planificar [14] | Oficina y bodega | No encontramos | No | No |
| **MODUAR** | Foto y frase → hallazgo en el recinto, con tipo, partida, solución, cuadrilla, trabajador y semáforo con plazo; la jefa aprueba | Terreno (app y WhatsApp) | **Sí**, con ubicación en el recinto | **Sí**, revisado por código | Desde planilla de m², IFC o CAD |

No revisamos a fondo: OpenSpace, la página *Field Intelligence* de Fieldwire, el sitio de IA de PlanRadar ni los productos nuevos de iConstruye.

## Qué hace distinto MODUAR

1. **Propone quién y para cuándo, no solo qué pasó.** Cuadrilla de la especialidad de la partida, trabajador disponible y con menos carga, y plazo por semáforo (rojo hoy, amarillo 7 días, verde 30). Lo revisa el código, no el modelo.
2. **La jefa de obra fija cuánto decide solo el agente.** Parte solo proponiendo. Si ella lo activa, asigna lo amarillo y lo verde, y se puede deshacer; lo rojo siempre espera su aprobación, y la base de datos lo hace cumplir. Todo queda en un registro que no se edita.
3. **Reglas críticas en el código.** Caídas y riesgo eléctrico siempre en rojo: el código sube la prioridad del modelo, nunca la baja. Es la misma idea de Solibri (reglas explícitas), aplicada en terreno.
4. **Parte sin BIM.** Basta una planilla de recintos con m², que casi toda obra tiene. Si hay modelo o plano, lee IFC y CAD.
5. **Cada empresa ve solo lo suyo.** Aislamiento por empresa con token y RLS, probado contra un modelo que intenta saltárselo, y 8 de 8 ataques de prompt injection sin reglas rotas.
6. **Hecho para la obra chilena**: español de Chile, WhatsApp como canal, y pensado para la constructora mediana que no tiene Procore ni BIM.

Lo honesto: Procore o Autodesk podrían configurar varias de estas cosas. La diferencia está en para quién está hecho y en cuánto cuesta partir, más que en la tecnología.

## Cifras con fuente

| Cifra | Fuente |
|---|---|
| 35% del tiempo (más de 14 horas a la semana) se va en actividades no productivas: buscar información, resolver conflictos y corregir errores | FMI y PlanGrid, *Construction Disconnected*, 2018, EE.UU., cerca de 600 profesionales [15] |
| 48% del retrabajo se debe a mala información y mala comunicación: US$31.300 millones al año en EE.UU. | Misma fuente [15] |
| Los errores en construcción cuestan en promedio 21% del valor del proyecto, hasta £25.000 millones al año en Reino Unido | Get It Right Initiative, evaluación para CITB [16]. El informe no nombra el estudio de origen |
| Chile 2024: tasa de accidentes del trabajo de 2,5 por cada 100 trabajadores; en construcción, 2,8 | SUSESO, *Informe anual de seguridad y salud en el trabajo 2024*, tabla por actividad económica (mutualidades) [17] |
| Chile 2024: 154 muertes por accidentes del trabajo, 2,1 por cada 100.000 trabajadores; en construcción, 5,0 por cada 100.000 | SUSESO, mismo informe, tabla de mortalidad por actividad económica [17]. Revisar en el PDF antes de las diapositivas: el encabezado de esa tabla dice «tasa de accidentabilidad» aunque su título dice mortalidad |
| 1.439 accidentes graves en 2024 | SUSESO, vía La Tercera [18] |

**No encontramos** una cifra chilena de costo del retrabajo ni de tiempo perdido por información dispersa. Para el pitch, usar las de arriba diciendo de dónde son.

**Ahorro de MODUAR: es un supuesto.** No lo hemos medido. Si se quiere un número, que sea explícito: «si la jefa de obra recupera *X* minutos al día ordenando avisos y el capataz *Y* minutos por reporte…», con *X* e *Y* dichos como supuesto. Lo único que podemos medir antes del domingo es cuánto tarda el agente en proponer.

## Abogado del diablo

**1. «Procore ya hace esto.»**
Sí, Procore pasa fotos a observaciones con IA [4][5], y eso confirma que el problema es real. En sus páginas no vimos que proponga cuadrilla, trabajador ni plazo. Además pide tener la obra en Procore, y su IA se paga con créditos [6].
*Riesgo que queda:* si la constructora ya usa Procore, MODUAR compite con algo que viene incluido. No tenemos datos de cuántas constructoras chilenas usan Procore, así que no lo afirmemos.

**2. «Autodesk crea la incidencia con una foto y una frase.»**
Sí, pero su propia ayuda dice que la ubicación la pone la persona [7]. MODUAR ubica el hallazgo en el recinto y lo pinta en el plano.
*Riesgo:* es una función que Autodesk puede agregar en cualquier momento.

**3. «¿Y qué tiene que ver con MagiCAD y Solibri?»**
Nada directo, y conviene decirlo así. Ellos aseguran la calidad del modelo antes de construir; MODUAR, la del terreno durante la obra. Tomamos de Solibri la idea de reglas explícitas.
*Idea, no hecha:* exportar hallazgos en un formato abierto de incidencias BIM (BCF) para verlos en Solibri o Revit.

**4. «La IA se va a equivocar clasificando.»**
Parte solo proponiendo: la jefa decide y su motivo queda registrado. Si ella deja que asigne lo amarillo y lo verde, se puede deshacer, y lo rojo siempre la espera. Las reglas de seguridad están en el código.
*Riesgo:* no tenemos tasa de aciertos con el modelo real. Hay 28 casos de prueba listos (`evaluar`), sin resultado todavía. No dar un porcentaje.

**5. «El capataz no va a instalar otra app.»**
Por eso existe el canal de WhatsApp (3.4).
*Riesgo:* lo probamos con un teléfono del equipo y aparecieron fallas que ya corregimos; falta repetirlo y probarlo con capataces reales.

**6. «En obra no hay señal.»**
*Riesgo abierto:* el modo sin internet (3.7) no está hecho. Decir que se necesita internet.

**7. «Ese plano no es un plano.»**
Con solo m² es un esquema por recintos, no un plano de arquitectura; con IFC usa muros y piezas reales.
*Riesgo:* no decir que el plano está validado (ya está en el guion).

**8. «¿Por qué no un formulario de Google?»**
Juntar el aviso es lo fácil. El valor está en lo que viene después: dónde está, de qué partida, quién lo arregla, para cuándo, y que la jefa lo apruebe con un toque.
*Riesgo:* si las propuestas del modelo real son malas, el valor baja a un formulario con foto. Hay que verlas con el modelo de 0.2.

**9. «¿Cuánto ahorra?»**
Contexto con cifras de industria (tabla de arriba) y el ahorro propio como supuesto explícito.
*Riesgo:* no tenemos medición propia.

**10. «¿Mezcla datos de dos constructoras o se deja engañar?»**
La empresa sale del token, la base filtra con RLS, y probamos un modelo que intenta saltárselo y 8 ataques de prompt injection sin reglas rotas.
*Riesgo:* falta repetirlo con el modelo de 0.2 y con cuentas reales de Supabase.

**11. «Las fotos muestran a trabajadores.»**
Pedir fotos del problema, no de personas (el guion ya lo pide). Las fotos se guardan en una carpeta privada de cada empresa, pero se envían al proveedor de IA para analizarlas: hay que decirlo si preguntan.
*Riesgo:* para usarlo en una obra real falta revisar qué hace ese proveedor con las fotos.

**12. «Es un prototipo de hackathon.»**
Sí. Corre en contenedores con Docker y está separado en servicios, y ya está en un servidor con la base real, pero falta medir el recorrido completo con el modelo elegido (0.2). Mejor decirlo que dejar que lo pregunten.

## Fuentes

1. MagiCAD, *MEP design*: <https://magicad.com/mep-design/>
2. TenLinks, *China's Glodon to use Progman as European headquarters* (Progman Oy, Rauma, Finlandia): <https://www.tenlinks.com/news/chinas-glodon-to-use-progman-as-european-headquarters/>
3. Solibri, *Intelligent model checking*: <https://www.solibri.com/intelligent-model-checking>
4. Procore, *Field Observations Agent*: <https://www.procore.com/ai/agents/field-observations>
5. Procore, *Photo Analyst Agent*: <https://www.procore.com/ai/agents/photo-analyst>
6. Procore, *Digital Coworker Packages*, 23 de julio de 2026: <https://www.procore.com/press/procore-introduces-digital-coworker-packages-expands-ai-agent-library-and-previews-skills-to-help-construction-teams-put-ai-to-work>
7. Autodesk, *Quick AI Issue Creation on iOS*: <https://help.autodesk.com/cloudhelp/ENG/Build-Issues/files/issues-on-autodesk-construction-cloud-mobile-app/issues-on-mobile-ios/Issues_iOS_AI_Quick_Create.html>
8. Fieldwire, *Tag photos with AI*: <https://www.fieldwire.com/blog/product-updates-2025-ai-photo-tagging/>
9. PlanRadar: <https://www.planradar.com/us/>
10. TechCrunch, *Buildots raises $45M*, 29 de mayo de 2025: <https://techcrunch.com/2025/05/29/buildots-raises-45m-to-help-companies-track-construction-progress/>
11. Doxel, *Doxel vs OpenSpace*: <https://doxel.ai/?p=2833>
12. Portafolio, *Construcción incorpora inteligencia artificial en campo*, agosto de 2025: <https://www.portafolio.co/tecnologia/construccion-incorpora-inteligencia-artificial-en-campo-con-nueva-solucion-tecnologica-638604>
13. Portal Innova, *Plataforma integrada de Foco en Obra*: <https://portalinnova.cl/?p=37436>
14. Diario Financiero, *IConstruye busca duplicar sus clientes en Chile*, 2021: <https://www.df.cl/empresas/construccion/iconstruye-busca-duplicar-sus-clientes-en-chile-y-pone-fichas-en-mexico>
15. Autodesk, *Construction Disconnected: FMI report*: <https://www.autodesk.com/blogs/construction/construction-disconnected-fmi-report/>
16. CITB, *GIRI commission final evaluation*: <https://www.citb.co.uk/media/audhaom5/citb-giri-commission-final-evaluation-23326.pdf>
17. SUSESO, *Informe anual de seguridad y salud en el trabajo 2024*: <https://www.suseso.gob.cl/607/articles-755198_archivo_01.pdf>
18. La Tercera, *Accidentes del trabajo y de trayecto en mutualidades disminuyeron 4% en 2024*: <https://www.latercera.com/pulso/noticia/accidentes-del-trabajo-y-de-trayecto-en-mutualidades-disminuyeron-4-en-2024/>
