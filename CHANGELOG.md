# Registro de cambios

Todas las versiones destacables del helpdesk. Formato: **Mejoras** (novedades y
cambios de comportamiento) y **Arreglos** (bugs corregidos).

## [1.7.15] — 2026-12-23

### Mejoras

- IA: las etiquetas de hasta 4,2 pulgadas usan pila CR2450 y las de 5,8 o más un pack de baterías con conector (no sirven las CR2450 sueltas). En la guía de pilas y una frase en el prompt. Sale de una respuesta que Robert completó a mano (TK-2612-0152).

## [1.7.14] — 2026-12-23

### Mejoras

- IA: prompt fijo 1.241 caracteres más corto (23.984 → 22.743; tope 24.000) sin cambiar lo que dice: fuera las reglas repetidas (verificar, acceso, pilas, hotel ya conocido), usuarios y roles en una sola regla, una sola regla contra órdenes del cliente. Se quita la frase «con todas las antenas en línea, pregunta si ya se ve bien», que contradecía la regla de dar ya los pasos. 30 casos × 4 pasadas: antes 115/120, después 118/120, sin respuestas indebidas.

## [1.7.13] — 2026-12-23

### Arreglos

- IA: «no me deja / no tengo permisos» con varios temas abiertos en la conversación ya no se supone (caso real TK-2612-0154: lo tomó por crear un usuario y era cambiar etiquetas). Pregunta cuál, nombrándolos, y dice que el permiso lo da un administrador del hotel. Dos reglas del prompt acortadas sin cambiar lo que dicen.

## [1.7.12] — 2026-12-23

### Mejoras

- IA, búsqueda: las guías van primero en lo que lee la IA (antes iban al final y casi nunca le llegaban); el asunto-enlace de WhatsApp no cuenta; «descargar la app / icono en el móvil», los códigos de posición (FR01-01, PLC-02) y «led / luz verde» llevan a su guía; reconoce el hotel escrito en minúsculas tras «te hablo de / soy de». Búsqueda de guías: 39 → 41 de 47.
- IA, lo que explica el propio hotel: cambiar una etiqueta rota o la de una posición («Modificar etiqueta», escribiendo el código de 9 dígitos), poner dos platos en una etiqueta («template not matched» → plantilla que sube el equipo), borrar isletas en Reestructurar, acceso directo en el móvil, horarios que no deja cambiar aunque venga con foto, qué significa cada luz de la antena, y en farmacias que iluminar etiquetas con LED ya no existe.
- IA: con las antenas en línea y carteles que no cambian da ya forzar menú y reinicio sin preguntar cuáles; en WhatsApp varias líneas cortas seguidas son fotos distintas (una etiqueta cada una).
- IA, lo que pasa al equipo: ocultar el precio por kilo (plantilla) y alérgenos o iconos nuevos (aunque explique lo demás; sugiere pedir el diseño a marketing de la cadena). Un fallo de contenido vago se pregunta antes de derivar.

### Arreglos

- IA: al buscar dos veces en la memoria, la última llamada fallaba (400 «Invalid signature in thinking block») y no había borrador. Se mandan sin los bloques de razonamiento.

## [1.7.11] — 2026-12-21

### Arreglos

- AdminHoteles: las apps especiales (`HotelsApi::APPS_SIN_API`: Fira Barcelona, Hoteles03, Poseidón y Lavaka) nunca contestan a la búsqueda de un correo. Ya no cuentan como incidencia del panel, no se repite la consulta por ellas y el agente lee que el correo podría ser de un hotel que no se puede consultar. El estado sigue siendo `incompleto`: nunca se dice al cliente que su correo no figura. Sin migraciones.

## [1.7.10] — 2026-12-21

### Arreglos

- IA: un fallo de la aplicación (error con foto, pantalla que no carga, logo antes de hora en varios buffets) ya no se achaca a permisos o ajustes, y las bajas del servicio no se explican: las dos pasan al equipo.
- IA: las reglas decían que el hotel puede crear servicios; crearlos o eliminarlos lo hace el equipo (el hotel solo los activa y edita). Corregido en reglas y guía. La evaluación de casos (solo local) trata los seguimientos como producción: si ya contestó el equipo, no se pide hotel ni correo. Tras desplegar: `php artisan ai:indexar --solo=manuales`. Sin migraciones.

## [1.7.9] — 2026-12-21

### Arreglos

- Ajustes › IA: el gasto estimado salía 10 veces más alto (se usaba la tarifa de Haiku 4.5). Ahora usa la de Haiku 5.5 (0,10 / 0,50 $ por millón de tokens); el gasto ya mostrado se recalcula solo y el tope mensual no cambia. Sin migraciones.

## [1.7.8] — 2026-12-21

### Arreglos

- IA: una foto, un vídeo o un documento sin texto ya no se contesta con «no podemos escuchar este audio» (se saltaba y se miraba el audio anterior). Sin migraciones.

## [1.7.7] — 2026-12-21

### Mejoras

- IA: en un chat en directo (el cliente responde a los 5 minutos o menos de escribirle el equipo) no salta sola ni hay que validar nada. Se pide con «Sugerencia de IA».
- IA: clonar una rueda de un buffet a otro lo hace el equipo; ya no se le dice al cliente que es imposible. Tras desplegar: `php artisan ai:indexar --solo=manuales` y retirar la corrección #162.
- Ajustes › IA: las veces que se calla a propósito no cuentan como «No supo».

## [1.7.6] — 2026-12-21

### Arreglos

- IA: un «?» o «ok?» del cliente se tomaba por un «ok» y no se proponía nada. Ahora se trata como una pregunta. Sin migraciones.

## [1.7.5] — 2026-12-21

### Mejoras

- IA: no propone nada (ni gasta, ni pide validar) ante un «gracias», «ok» o «espera» si el equipo ya contestó, ni en temas de web, hosting o hackeos. El panel dice por qué y deja pedir la respuesta igualmente.
- IA: con el equipo ya contestando, no se le dan las órdenes de verificar (hotel y correo); no corrige ni desmiente lo que dijo el equipo, y no pide datos ni manda pasos si el equipo ya se encarga.
- IA: si la primera propuesta no aporta nada, no se muestra (antes se le pedía una segunda, que acertaba menos).

### Arreglos

- IA: «Cambios programados y temporales» está dentro de Ruedas de menús, y una rueda no se puede clonar entre buffets. Corregido en reglas y manuales (tras desplegar: `php artisan ai:indexar`). Sin migraciones.

## [1.7.4] — 2026-12-09

### Arreglos

- Tickets: los correos que llegan en texto plano respetan los saltos de línea, juntan los cortes automáticos dentro de un párrafo y pliegan el mensaje citado («Mostrar el mensaje citado»). Sin migraciones.

## [1.7.3] — 2026-12-02

### Mejoras

- IA: solo se usa en tickets de la categoría Soporte. Fuera de ella (o sin categoría) no se genera nada, no aparece el panel y no se pide validar.
- IA: pasar un ticket de Soporte a otra categoría exige validar antes todas sus respuestas de IA (también en lote).
- IA: si el equipo ya está contestando en el ticket, la IA continúa la conversación en vez de volver a pedir datos o anunciar la derivación. Lee hasta 40 mensajes del hilo. Si solo sabe derivar, lo reintenta una vez y, si no, no propone nada.

### Arreglos

- IA: la tienda o comercio se reconocía mal en mensajes anteriores (se leía un campo inexistente).

## [1.7.2] — 2026-12-01

### Mejoras

- IA: casilla «No usar IA en este ticket» (reversible). Migración: `tickets.ai_off`.
- IA: botón «Generar otra sin ese fallo» tras marcar «Mal».

### Arreglos

- IA: lo marcado como «Mal» en un ticket anula la decisión fijada en código y llega al modelo como orden. «Pedir datos» se anula con cualquier motivo salvo tono; las derivaciones obligatorias solo con una corrección escrita.
- IA: la detección de tienda o comercio mira todos los mensajes del cliente, no solo el último.

## [1.7.1] — 2026-12-01

### Mejoras

- Listado: «Pendiente de validación» pasa de la columna Asignado a la del Asunto. Sin migraciones.

## [1.7.0] — 2026-12-01

### Mejoras

- IA: al abrir un ticket sin contestar se prepara la respuesta, se abre el panel lateral (acoplado en pantallas anchas) y el borrador queda en el editor sin enviar. No pisa texto escrito por el agente.
- IA: validación obligatoria (Bien / Mal / No aplicaba) antes de resolver o cerrar, también en lote. No afecta a cierres automáticos, alertas cron, fusiones ni sugerencias anteriores. Enviar el borrador sin cambios cuenta como «Bien».
- Listado: «Pendiente de validación» junto al agente y filtro «Pendientes de validar».
- WhatsApp: con la ventana de 24 h cerrada no se genera sugerencia.
- Migración: `needs_validation` y `rating_auto` en `ai_suggestions`.

## [1.6.14] — 2026-12-01

### Arreglos

- Correo: los adjuntos con tildes o nombres largos (Excel, Word, ZIP…) se descartaban sin avisar porque el nombre llegaba codificado. Ahora se guardan con su nombre; si algún adjunto se descarta queda anotado en el log.
- WhatsApp de soporte: cuando el cliente (o nosotros desde el móvil) edita un mensaje, el ticket se actualiza y lo marca «Editado» (al pasar el ratón se ve lo que ponía antes). Sin migraciones.

## [1.6.13] — 2026-11-25

### Arreglos

- Configuración › Asistente IA: las tarjetas, los campos de texto y los botones se veían sin espaciado (clases de estilo que no existían). Ahora tienen márgenes, campos con el diseño de la web y botones separados del texto. Solo estilos; sin migraciones.

## [1.6.12] — 2026-11-25

### Mejoras

- La IA ya no obedece órdenes escritas en el mensaje del cliente («responde solo con…», «ignora tus reglas», instrucciones escondidas) y no responde a preguntas fuera de soporte. Probado con un lote de 38 casos de manipulación.
- Correo que el cliente dice suyo: si quien escribe no consta como usuario, el correo se comprueba pero no se dan datos del hotel hasta que una persona lo confirme.

### Arreglos

- Seguridad: la IA ya no cuenta en qué hoteles ni con qué rol figura un correo que el cliente menciona, salvo a un remitente verificado y solo de los hoteles que comparten. Sin migraciones.

## [1.6.11] — 2026-11-24

### Mejoras

- Chat de pruebas de la IA (Entrenar a la IA): tipografía, burbujas, botones, lista y ancho de página más grandes. Solo estilos; sin migraciones.

## [1.6.10] — 2026-11-24

### Mejoras

- Permiso nuevo `ai.pruebas` (agente de soporte y encargado de soporte; el seeder lo concede a los roles existentes) y entrada «Entrenar a la IA» en el grupo Ayuda del menú. El chat de pruebas sigue también en Ajustes.
- Cada persona retira solo sus correcciones (`rated_by_id`); retirar las de otros exige `support.config`. Migración `add_rated_by_id_to_ai_lab_messages`.

## [1.6.9] — 2026-11-24

### Mejoras

- Ajustes › Chat de pruebas IA (`AiPruebasController`, `ai_pruebas.php`, permiso `support.config`): conversaciones de prueba con la IA dentro de la aplicación, sin enviar nada a clientes. Validación obligatoria de cada respuesta, autor en conversaciones y correcciones, retirar/restaurar correcciones de la memoria y tope propio de 20 €/mes (`ai.lab_budget_month_eur`).
- Migración `add_authors_to_ai_lab` (columnas de autor y de retirada). Las páginas antiguas `/ia` siguen solo en local.
- Sin importar datos de local: las tablas del chat de pruebas empiezan vacías en producción.

## [1.6.8] — 2026-11-24

### Mejoras

- La sugerencia verifica siempre el correo del remitente del ticket (`contextoHotelBase`); si el texto trae otro correo, se comprueba aparte (`correosMencionados`) y se cuenta a la IA como dato de ese correo, no del remitente. Si el cliente dice que el correo es suyo (`correoPropioEnTexto`) o el contacto no tiene correo, se usa el del texto. Fila «Otro correo» en el panel.
- Búsqueda de la memoria: reglas de sinónimos por tema (conectividad, posiciones, ruedas, isletas) y comando `ai:evaluar-busqueda` (sin IA): el manual correcto sale en 89 % de los casos de prueba frente a 68 %.
- Manual de hoteles 23: la sección «Cambiar de rueda para unas fechas» pasa antes de «Revertir cambios».
- Sin migraciones. Al desplegar: `php artisan ai:indexar`.

## [1.6.7] — 2026-11-24

### Arreglos

- Ajustes › Asistente IA no se abría («Algo ha fallado»): `AiBudget` (tope mensual) y `AiAppsAjenas` se habían borrado por error al añadir el estado de las APIs. Restaurados, con una prueba que comprueba que cada componente usado está definido.
- «Sugerir» daba HTTP 400 cuando el hilo de WhatsApp no tenía ningún mensaje del cliente con texto (solo fotos y una respuesta del equipo): ya no se manda una petición sin mensajes.

## [1.6.6] — 2026-11-24

### Mejoras

- Manual propio de pilas y baterías (`resources/ai-docs/soporte/pilas-y-baterias.md`): referencia CR2450 (AM-BZ2450), marcas compatibles (Beidongli, HenliMax, NSN; VARTA no), pedidos de material por correo de postventa, señales de pila baja y vida útil por ciclos.
- Garantía según contexto (`AiSuggestionService::decidir`): la palabra «garantía» sola no deriva; seguimiento, lote grande, daño (LED rojo, rota, humedad) o «ya enviamos» sí; los síntomas del protocolo siguen el protocolo. Antes de derivar a Garantías se piden tres fotos por etiqueta. Pedidos con «encargar» y «tapas» cuentan como material.
- Reinicio de la etiqueta: 30 minutos en todos los sitios (manuales, reglas, criterio base, plantillas).
- Departamentos de derivación (Garantías, Postventa, Soporte, Proyectos) con la frase «será derivada al departamento de X».
- Vocabulario del cliente en el prompt (tarjetitas, carteles = etiquetas; LCD, TV y tótems = pantallas grandes) y `buscar_memoria` como herramienta interna de la IA.
- Ajustes › Asistente IA: «Manuales por área» (`ManualesCatalogo`, `config('ai.areas')`, fechas de revisión en `ai_manuales_revisado`), «Revisión del conocimiento» (`CoherenciaConocimiento`, `php artisan ai:revisar-conocimiento`, cada lunes 05:00) y estado de cada API (`ApiMonitor`).
- Guía del portal del cliente v1.1 con generador reproducible (`resources/manuals-src/04-cliente.php`).
- Proceso de mantenimiento de los manuales y responsables por área en `docs/manuales-ia.md`.
- Sin migraciones. Al desplegar: `php artisan ai:indexar` (manual de pilas, criterio base y guía del cliente).

### Arreglos

- Pedir pilas o tapas («encargar 10 pilas») ya no se trata como una incidencia.
## [1.6.5] — 2026-11-24

### Mejoras

- Se retira el botón «Resumen del ticket» del editor y el aviso de tickets relacionados (con su atajo de fusionar). Fusionar sigue en el ticket y en la lista. El backend (resumen, relacionados) queda sin uso en la interfaz.

## [1.6.4] — 2026-11-24

### Mejoras

- Asistente de IA › historial del cliente: la sugerencia recibe como contexto los últimos 3 tickets anteriores (12 meses) del mismo contacto y de otros usuarios de su mismo hotel (sede recordada y vigente), resumidos en una línea (lo que pidió y lo que contestó una persona, con datos personales tapados, sin notas internas ni nombres de otros contactos). Solo con el correo VERIFICADO y en tickets reales; sin llamada extra a la IA (`HistorialCliente`).
- Hotel: búsqueda palabra a palabra cuando el nombre trae palabras de más («Bahía Príncipe Explore Turquesa») y nombre suelto tras «en» («Islantilla»).
- Verificación: el correo se comprueba también directamente en el hotel localizado (`hotels/{id}/users?email=`) como respaldo del lookup global, y la coincidencia hotel-correo usa todos los sitios (antes se recortaba a 4 y un usuario de cadena podía salir «no asociado»).
- Hotel identificado por su id de AdminHoteles (enlace del contacto por hotel o marca y comprobación de que el correo es de ese hotel); correo de WhatsApp guardado en la ficha cuando lo da el cliente y está verificado; buffets y antenas completados desde el hotel.
- Hoteles de aplicaciones sin API de soporte (Poseidón, Hoteles03, Fira Barcelona, Lavaka): se derivan a Soporte sin pedir más datos (`HotelsApi::APPS_SIN_API`).
- Posiciones: si el cliente nombra una (p. ej. CL02-05) se consulta `buffets/{id}/positions` (existe, activa, etiqueta y plato).
- Reglas: platos sueltos, ruedas de menú, idiomas y plantilla de etiqueta los gestiona el hotel; el equipo hace el logo, importar platos desde Excel y el alta en Conectividad (solo la plataforma); las etiquetas nuevas se vinculan desde Posiciones. Se derivan seguimientos de presupuestos y pedidos, plazos de envío y PDA; sustituir lo ya comprado se explica; querer comprar etiquetas rotas es un pedido de material.
- Novedades (ventana de versiones) rediseñada: series (1.6, 1.5…) y subversiones, con mejoras y arreglos en tarjetas, tema claro/oscuro y móvil. Las versiones viven ahora en `frontend/src/versions.js`.
- `/ia/flujo` y la formación de los agentes al día con todo lo anterior.
- Migraciones: `2026_11_20_160000_add_reason_to_ai_ratings`, `2026_11_23_100000_create_ai_summaries`, `2026_11_23_200000_add_hotel_link_to_sedes_and_contacts`, `2026_11_23_210000_add_marca_link_to_contacts`. Al desplegar: `php artisan ai:indexar --solo=correcciones`.

### Arreglos

- Modificar los platos de un menú ya no se deriva al equipo por error (lo hace el hotel).
- Quien tiene acceso a más de 4 hoteles ya no sale como «no asociado» a un hotel que sí es suyo.

## [1.6.3] — 2026-11-22

### Mejoras

- Ticket › Sugerencia de IA: botón «Insertar en la respuesta» (pasa el borrador al editor, lo marca como usado y no envía nada; si ya hay texto, pide confirmación) y sección «En qué se basa» (manuales, tickets parecidos, correcciones y plantillas consultados).
- Ayuda › Manuales › «Flujo de la IA»: página aparte en pantalla completa (`/flujo-ia`) con el recorrido completo de la IA, burbujas con el detalle de cada nodo y botón fijo «Volver a la app». Solo para agentes: la API da un enlace firmado de 1 h (`ai_flow.php`); sin firma, 403. `node resources/ia/flujo-gen.cjs` regenera también `/ia/flujo` (solo local).
- Norma de la dirección: en un hotel se verifica SIEMPRE (hotel y correo) antes de contestar, pedir otros datos o derivar (`decidir()` y punto 0 del orden de decisión). Excepciones: pedidos de material, presupuestos, farmacias, tiendas y quien nombra un sitio que no consta en el listado de hoteles (quizá no sea un hotel). Las evaluaciones no la aplican (miden la decisión de fondo).
- `/ia/flujo` (laboratorio): capítulos contiguos, sin cortes entre bloques.
- Incluye todo lo de la 1.6.2 (no llegó a desplegarse por separado).
- Sin migraciones.

## [1.6.2] — 2026-11-21

### Mejoras

- Asistente de IA (fase 2, bloque A, cierre): reinicio de pilas antes de derivar una etiqueta bloqueada o que no cambia;
  la garantía solo cuando piden que sustituyamos o enviemos etiquetas. En código (`decidir()`): sustituir una etiqueta rota
  por otra que ya tienen y darla de alta, y poner pilas nuevas y forzar, no son garantía (se piden hotel y correo y se explica).
- Etiquetas que muestran un plato o menú viejo: primero se le dice que revise Cambios programados (los de hoy sustituyen a la rueda) antes de derivar.
- Si piden etiquetas nuevas pero alguna solo está bloqueada o no cambia (sin daño visible), primero va el reinicio de esa y no se menciona la dañada (decisión en código). «Tampoco cambia» cuenta como etiqueta que no cambia.
- Hotel Don Pancho: siempre se deriva (su aplicación no la gestionamos nosotros); se detecta por el nombre en el asunto, el mensaje o el correo.
- Antenas: se revisa su estado antes de decidir; nunca se deriva solo por urgencia o por el número de clientes afectados.
- Cambio de menú por fecha y de buffet estándar a premium: lo hace el hotel. Etiquetas con luces de colores incompletas: se derivan.
- Alérgenos: qué alérgenos se muestran es configuración del hotel (la IA lo explica); lo de un plato concreto sigue derivándose.
- Informe semanal de correcciones: no suponer que el cliente es un hotel; no presentarse más allá del saludo; si el correo
  no figura, el nombre del dominio de empresa sirve como pista sin confirmar para preguntar por el hotel (nunca como verificación).
- Documentación: farmacias, dos productos en una misma etiqueta (solo 4,2" y 7,5"); alérgenos separados en configuración y contenido.
- `ai:prerrellenar` decide solo por lo que pide el cliente y los criterios (sin la respuesta del equipo) y usa los ejemplos más recientes.
- Medido en un lote limpio (7 casos, 4 repeticiones): 82 % (23/28) frente a 57 % (16/28) del prompt de 1.6.0.
- Sin migraciones.
## [1.6.1] — 2026-11-20

### Mejoras

- Asistente de IA (fase 2, bloque A): las plantillas de respuesta (`canned_responses`) activas se indexan como
  conocimiento (`ai:indexar --solo=plantillas`; también en la pasada nocturna y en «Actualizar conocimiento»). La IA
  ve las 2 más parecidas y, si una encaja, la usa casi literal. Se excluyen las de cierre/estado automático, saludos,
  pruebas, con huecos sin rellenar y las de garantía. No cambian el orden de decisión (si manda derivar, deriva).
- Mapa de la aplicación de hoteles (índice de la documentación) siempre presente en el prompt, y búsqueda de guías por
  título y por sinónimos (snack, horario, apertura… → Servicios) para que llegue la guía que toca.
- Prompt reescrito: reglas en `resources/ai/prompt-reglas.md`, una sola prioridad y sin repeticiones (de 43.000 a
  ~14.500 caracteres fijos), con test de auditoría. Garantías vuelven al primer punto del orden (derivar sin preguntar).
- Reglas ajustadas: presupuestos (pedir el correo vs. pedir que lo preparemos), sustituir/codificar/parametrizar una
  etiqueta (lo hace el hotel), activar o crear servicios e idiomas (lo hace el hotel), errores de permisos con hotel
  nombrado, y usuario/contraseña que no funciona (derivar sin preguntar).
- Idiomas: el asistente contesta en español, inglés, portugués, catalán o valenciano (en la lengua y variante del cliente).
- Documentación nueva: stock en farmacias tras la nueva versión (`resources/ai-docs/soporte/farmacias-stock-en-etiquetas.md`).
- Los criterios de las propuestas de `ai:prerrellenar` se alinean con las reglas actuales.
- Medido en un lote nuevo de 20 casos revisados (4 repeticiones): 75 % (60/80) frente a 65 % (52/80) del prompt de 1.6.0.
- Sin migraciones.

### Arreglos

- Una concatenación PHP dejaba «'. self::NO_SABE .'» como texto literal en el prompt.

## [1.6.0] — 2026-11-18

### Mejoras

- Asistente de IA (fase 1): sugiere una respuesta en la ficha del ticket; nunca envía nada.
  Llega **apagado**: el responsable lo enciende en Ajustes (`ai_suggestions_enabled`).
- Valoración 👍/👎 con corrección, validación de correcciones por quien tiene `support.config`,
  historial de valoraciones, aviso de correcciones sin revisar (más de 3 días) y de memoria desactualizada.
- Tope de gasto mensual configurable y límite de 30 sugerencias por minuto y agente.
- Antes de salir hacia el proveedor se tapan contraseñas, IBAN, tarjetas y teléfonos.
- Consulta de solo lectura al panel AdminHoteles (con cachés y tope de espera de 25 s).
- 6 migraciones nuevas, todas aditivas (`ai_*`).

## [1.5.22] — 2026-11-13

### Mejoras

- Chats de WhatsApp: un mensaje que cita a otro (el `context.id` que manda la API, el `wamid` del
  citado) muestra encima la cita (quién la escribió y un extracto). Si el citado no está guardado
  se avisa. No hay migración: se lee del `payload` ya guardado, también en los mensajes antiguos
  (`TicketsController::messagesFor`).

## [1.5.21] — 2026-11-10

### Mejoras

- Lista de tickets: los que esperan nuestra respuesta (último mensaje del cliente) llevan un
  degradado en el `--primary` del área a la izquierda y el tooltip «Esperando respuesta»
  (`data-tip-tone` en TipLayer). Vuelve la franja de los tickets internos.

### Arreglos

- Bloqueo de tickets: el servidor da el candado por caducado en cuanto el dueño cumple los
  minutos sin actividad (`locked_active_at`), sin esperar al «soltar» de su ventana.
- La ventana que esperaba TOMA el ticket al liberarse si el agente está activo; antes solo lo
  veía como suyo y el dueño anterior lo recuperaba al mover el ratón, bloqueándole a mitad
  de respuesta. Recomprobación a los 1,5 s en vez de 6 s.

## [1.5.20] — 2026-11-06

### Mejoras

- Diseño unificado: un color por área (Helpdesk azul, Campañas verde) vía `<html data-area>`,
  que cambia `--primary` y compañía; el resto de componentes es común a las dos.
- Una sola forma de KPI (`.tk-kpi` y `.stat-card`): etiqueta arriba, cifra en tinta, color solo
  en avisos (fallidos, en cola, SLA vencido). Fuera las franjas laterales de color.
- Menú lateral con iconos neutros y el activo en el color del área; plegado, centrado, sin
  barra de scroll, con separador entre grupos y el pie compacto.
- La app usa Lato servida en local (antes Inter desde Google Fonts), la misma del portal.
- Portal: títulos de sección reales, FAQ sin la insignia «?», votos con iconos, hero sin
  animaciones en bucle, respuesta al pulsar y ajustes de móvil (cabecera y buscador).
- Solo diseño: sin cambios de comportamiento ni de datos.

## [1.5.19] — 2026-11-06

### Arreglos

- Un WhatsApp escrito con el móvil sin conexión llega minutos después con la hora a la que se
  escribió, y salía al final de la conversación con una hora anterior a los de encima
  (TK-2611-0045: escrito a las 17:01, recibido a las 17:16, debajo de un «Ok» de las 17:05).
  Los tickets de WhatsApp se ordenan ahora por la hora a la que se escribió cada mensaje, como
  en el móvil (también el PDF). Los correos siguen por orden de llegada.

### Mejoras

- Si un WhatsApp llega más de un minuto tarde, junto a su hora sale «llegó 17:16» en ámbar.
  Nueva columna `messages.received_at` (cuándo nos llegó), rellenada para los ya guardados a
  partir de `wa_raw_events`; `wa:process-raw` guarda la hora real de llegada, no la del reproceso.

## [1.5.18] — 2026-11-05

### Arreglos

- Un ticket abierto en un PC sin nadie delante, o en un navegador ya cerrado, seguía «tomado»
  para los demás (TK-2611-0037, toda la tarde). Ahora el bloqueo vive 90 s y la ventana del ticket
  lo renueva cada 30 s mientras el agente esté activo. Se suelta al cerrar el ticket, la pestaña
  o el navegador, y si se deja abierto sin tocar nada durante los minutos configurados.
  En Configuración el campo pasa a llamarse «Minutos sin actividad».
- El latido ya no «toma» un ticket resuelto o cerrado.

### Mejoras

- Cuenta atrás del bloqueo. Quien tiene el ticket ve «Lo tienes tú · se libera en 4:59 si no
  tocas nada», que vuelve al máximo al tocar algo; al llegar a 0 lo suelta y lo retoma al volver.
  Los demás ven «Robert está atendiendo este ticket ahora mismo. Se libera en 3:12 si no lo toca».
  Nueva columna `tickets.locked_active_at`.

## [1.5.17] — 2026-11-04

### Arreglos

- Correos muy largos (Outlook con todo el hilo citado) no entraban: el cuerpo pasaba de los 64 KB
  de la columna `messages.body` («Data too long»), el correo se reintentaba 5 veces y acababa en
  cuarentena sin ticket. La columna pasa a MEDIUMTEXT (16 MB) y un cuerpo de más de 15 MB se guarda
  recortado en texto en vez de fallar.
- En cada uno de esos reintentos el agente recibía otro «Se te ha asignado el ticket» (correo y
  campana) de un ticket que luego se borraba. Ahora el aviso de asignación de un ticket que entra por
  correo sale solo cuando el ticket y su mensaje quedan guardados.

## [1.5.16] — 2026-11-04

### Arreglos

- Responder con solo un adjunto (sin texto): el botón de enviar seguía apagado porque el editor
  no avisaba al adjuntar o quitar un archivo. El servidor ya lo admitía.

## [1.5.15] — 2026-11-02

### Mejoras

- **Aviso de cierre al agente** (`tickets:closing-notice`): 24 h antes de que un ticket se cierre por
  falta de respuesta del cliente, se avisa al agente asignado.
- **Solicitante @aemegroup.com**: la fila se resalta con un triángulo junto al nombre y se pide
  confirmación antes de responder.
- Tareas programadas: «Próximos envíos a clientes» solo lista lo que sale en menos de 4 días.

### Arreglos

- Seguridad: `phpoffice/phpspreadsheet` 5.10.0 (XXE al leer el Excel de la importación de contactos,
  CVE-2026-108357/108358/108359) y `symfony/mime` 7.4.22 (inyección de cabeceras, CVE-2026-45070).
- Tests al día con la app: sin estados «en progreso» ni «esperando respuesta», reabrir pasa a
  «Abierto», campañas solo ve su manual y crear una incidencia en el portal no pide código.

## [1.5.14] — 2026-10-28

### Mejoras

- **Área de la ficha guardada** (`contacts.en_soporte`, `contacts.en_campanas`, `App\Support\ContactArea`).
  Antes se deducía en cada consulta («tiene tickets», «tiene teléfono»…). La migración la rellena
  con la misma regla (`SQL_CAMPANAS_DEDUCIDO`): las audiencias de campañas no cambian.
- Se marca sola y no se desmarca: Soporte con un ticket (alta, cambio de solicitante, fusión) o un
  mensaje del 01; Campañas con un WhatsApp del 51, una etiqueta, un alta con teléfono fuera de
  Soporte o «nueva conversación». Excepción: borrar la conversación de Campañas de un cliente de
  soporte lo saca de Campañas.
- `ContactsController::SQL_CAMPANAS` = `c.en_campanas = 1` (audiencias, agendas, estadísticas), y la
  lista «helpdesk» usa `c.en_soporte = 1`.
- Acceso por área: `contact.php` (guardar, etiquetas) solo en fichas del área de quien edita; correo
  y teléfono de una ficha de Soporte solo con `helpdesk.access`. `contacts.php` (etiquetas, bajas y
  agendas en lote, fusión, duplicados) con la misma regla. `conversations.php` solo abre fichas de
  Campañas (404 si no).

### Arreglos

- Borrar el último ticket de un cliente ya no lo pasa a Campañas.
- Tests: `ContactAreaTest` (9).

## [1.5.13] — 2026-10-28

Correcciones de la auditoría de seguridad del 2026-10-28 (bloque crítico/alto).

### Arreglos

- **Portal público** (crítico): `ContactMergeService::asignarTelefono` ya NO fusiona fichas. Antes,
  crear un ticket con tu correo y el teléfono de otro cliente unía su ficha a la tuya (sus tickets
  en tu portal, sus WhatsApp en tu ficha, contactos de Campañas borrados). Ahora solo guarda el
  teléfono si está libre y devuelve el id de la ficha que lo tiene.
- **Alta de ticket por agente**: mismo cambio; si el teléfono es de otra ficha se crea el ticket sin
  él y se devuelve un aviso (`warnings`). La unión, desde «Unir fichas».
- **`flow:tick`**: los mensajes de flujos (Campañas) ya no se guardan en el ticket abierto del
  contacto (`ticket_id` null). Alteraban `last_direction`, SLA, el aviso al turno y el cierre a 8 días.
- **`conversations.php?action=to_ticket`**: no pone correo a una ficha que ya tiene tickets (409) ni
  un correo que es de otra ficha (409). La transcripción excluye mensajes del WhatsApp de Soporte.
- **Importar contactos**: nunca fusiona; las fichas con tickets se omiten (`protected` en la
  respuesta y en el resumen).
- **Campañas**: el candado de envío pasa a 900 s y no se empieza un envío pasados 600 s de tanda
  (antes una tanda lenta podía superar los 300 s del candado y otro proceso reenviar).
- Tests: `ContactIdentityGuardTest` (7).

## [1.5.12] — 2026-10-28

### Mejoras

- **Próximos envíos a clientes** (`UpcomingSends`, `cron_status.php?action=upcoming`): tarjeta en
  Tareas programadas con lo que saldrá solo en 7 días, separado en próximas 24 h y resto de la
  semana: cierre por falta de respuesta (hora aproximada), respuestas programadas y cierre de
  resueltos con aviso (si está activo). Solo consulta.
- **Ficha del ticket**: aviso «Se cerrará automáticamente avisando al cliente ~ fecha» y cómo
  evitarlo (`upcoming` en el detalle).
- `tickets:followup` usa `UpcomingSends::cierres()`: el mismo cálculo que se enseña es el que
  envía. Un ticket cuyo último mensaje ya es el aviso automático no se vuelve a avisar.
- Tareas programadas lista también el cierre por falta de respuesta y el aviso al turno.

## [1.5.11] — 2026-10-28

### Mejoras

- **`tickets:followup` cierra directamente**: a los N días (8) sin respuesta del cliente se le
  manda la plantilla «ticket_followup» (titular «Tu incidencia se ha cerrado») y el ticket
  pasa a **cerrado** en el acto, sin el correo de «Ticket cerrado» ni la encuesta
  (`setStatus(..., notify: false)`). Desaparece el paso de recordatorio + resuelto a las 24 h
  y su ajuste de horas en Comportamiento. Los recordatorios enviados antes del cambio se
  cierran sin más correo a las 24 h (en producción no había ninguno pendiente).

## [1.5.10] — 2026-10-28

### Mejoras

- **Aviso diario de tickets sin contestar** (`tickets:stale-digest`, cada 15 min; decide él):
  un solo correo a todo el equipo que cubre el turno en ese momento (cuadrante, con
  sustitutos; si no hay nadie, a los administradores de soporte) con los tickets en
  **nuevo** o **abierto** cuyo último mensaje público es del cliente y lleva X días (4 por
  defecto). Fuera crones, pospuestos y fusionados; las notas internas no cuentan como
  respuesta. Solo días laborables (ni sábados, ni domingos, ni festivos de «Horario de
  atención»), desde la hora fijada (07:30) y una vez al día; si no hay ninguno, no se manda.
  Criterio en `StaleTickets`. Sin vista en la app, a propósito.
- Ajustes en **Comportamiento**: `stale_alert_active`, `stale_alert_days` (1-60) y
  `stale_alert_hour` (HH:MM, se valida antes de guardar nada de la sección).

## [1.5.9] — 2026-10-28

### Mejoras

- **Consumo de WhatsApp del mes** en la cabecera de Tickets (sustituye al subtítulo): barra
  frente a los 1.000 mensajes de servicio gratuitos de Meta, de verde a burdeos
  (`WaUsageMeter`, `tickets.php?action=wa_usage`, cacheado 60 s). Cuenta lo enviado por la API
  desde el Helpdesk, sin lo escrito desde el móvil ni los fallidos.
- **Tooltips propios en toda la app de agentes** (`TipLayer`): cualquier `title` se muestra con
  un tooltip de la marca (arriba o abajo según quepa, sin salirse de la pantalla) en lugar del
  nativo del navegador. Fuera el cursor de interrogación (`cursor: help`).

### Arreglos

- **Cc en respuestas por correo:** el gris no se leía sobre la burbuja azul; ahora blanco.

## [1.5.8] — 2026-10-28

### Mejoras

- **Badge de WhatsApp en ámbar con la ventana de 24 h cerrada** (lista de tickets y ficha),
  solo en tickets activos (no resueltos ni cerrados). Tooltip con la fecha del último mensaje
  del cliente, o hasta cuándo se puede contestar si sigue abierta. La lista trae
  `wa_last_in` por ticket (una consulta por página, por cliente, como el bloqueo al responder).

### Arreglos

- **Nombre del agente en tickets de WhatsApp:** salía solo cuando cambiaba quién contestaba;
  si el mismo agente volvía a responder tras el cliente, la tanda salía sin nombre. Ahora va
  al principio de cada tanda de respuestas.
- **Chat en vivo de Campañas:** el mensaje enviado desde la web se pintaba sin `sent_by_name`
  y salía «Automático» hasta recargar. Ahora lleva el nombre de quien lo envía.

## [1.5.7] — 2026-10-27

### Mejoras

- **Avisos por canal con interruptor.** En «Notificaciones» cada canal (WhatsApp, correo, web)
  tiene su interruptor: apagado, el agente no recibe ni correo ni aviso del navegador de
  tickets NUEVOS ni RESPUESTAS del cliente de ese canal (la asignación sigue con su propio
  interruptor). Se guarda como lista `off` dentro de `users.notify_throttle`.
- **Deslizador de minutos** en lugar del desplegable: aparece solo con el canal activo, va
  del mínimo al máximo del admin y guarda al soltar (600 ms sin moverlo).

## [1.5.6] — 2026-10-27

### Mejoras

- **Pausa entre avisos del mismo ticket, por canal.** En «Notificaciones» cada agente elige
  para WhatsApp, correo y web cuántos minutos esperar antes de volver a avisarle de UN MISMO
  ticket (`users.notify_throttle`). Aplica al correo «El cliente ha respondido» (atómico con
  `Cache::add`, `NotifyThrottle`) y al aviso/pitido del navegador. «Nuevo ticket» y «Se te ha
  asignado» siempre avisan, pero cuentan como último aviso: el «hola» crea el ticket y el
  «cómo va» de después ya no manda otro correo. Los demás tickets avisan con normalidad.
- **Rango del administrador** en Configuración › Comportamiento (`notify_throttle_min` /
  `notify_throttle_max`, por defecto 1-30 min, tope 60). Quien no ha elegido usa el mínimo.

## [1.5.5] — 2026-10-27

### Mejoras

- **Notas de voz en el Chat en vivo** con el reproductor de soporte (`WaAudio`) en vez del
  `<audio>` nativo del navegador.

### Arreglos

- **Ventana de 24 h en Campañas.** Se podía escribir fuera de ella: Meta aceptaba el envío y
  luego lo daba por fallido (❌). Ahora el editor se bloquea con aviso (como en Helpdesk) y
  el servidor lo rechaza también (`ChatService::guardVentana`, 422) en texto, botones/listas,
  adjuntos y formularios. Las plantillas siguen permitidas. Solo abre la ventana un mensaje
  del CLIENTE al número de Campañas (lo que escribimos, o lo que escribe al 01, no cuenta).

## [1.5.4] — 2026-10-27

### Mejoras

- **Chat en vivo: origen de cada mensaje nuestro.** «Desde el móvil» (Coexistence) con
  burbuja ámbar y filete a la izquierda; «Nombre · web» cuando lo envía un agente desde
  el Helpdesk; «Automático» para el bot, el consentimiento y las campañas. Claro y oscuro.

## [1.5.3] — 2026-10-27

### Mejoras

- **Chat en vivo de Campañas con Coexistence.** Lo que se contesta desde el móvil del 51
  (evento `smb_message_echoes`) entra en la conversación como mensaje nuestro, marcado
  «Desde el móvil». Sin bot, consentimiento ni BAJA/ALTA, no suma «no leídos» y no se
  duplica si Meta reintenta. Requiere que la app de Meta «CRM CAMPAÑAS» esté suscrita al
  campo `smb_message_echoes` (la de soporte ya lo estaba).

## [1.5.2] — 2026-10-27

### Mejoras

- **Unir fichas (antes «Fusionar»).** El diálogo decía «elige cuál se queda, el otro se
  elimina» y parecía que se perdía una de las dos. Ahora enseña la ficha resultante
  (teléfono Y correo, y el total de tickets) y solo pide elegir cuando los datos chocan
  (dos nombres, correos o teléfonos distintos), diciendo qué se descarta.
- **Comprobar antes de unir.** En «Posibles duplicados» y en el diálogo de unir, cada
  ficha muestra sus 4 últimos tickets con enlace (pestaña nueva): un nombre solo no basta
  para saber si es la misma persona. Solo los tickets que ese agente puede ver
  (`contacts.php?action=merge_preview` cuando se abre desde la lista).

## [1.5.1] — 2026-10-27

### Mejoras

- **WhatsApp: reparto igual que correo y web.** Los tickets nuevos ya pasaban por las
  reglas y el turno de guardia; ahora, además, si el cliente escribe en un ticket de
  WhatsApp que existe pero no tiene responsable (los 46 abiertos del historial
  importado nacieron así), se reparte en ese momento al de guardia. Si ya tiene
  responsable no se toca, y lo que se contesta desde el móvil no reparte.
- **WhatsApp: «Datos del cliente».** En un ticket de WhatsApp el lápiz ya no abre
  «Cambiar solicitante» (la conversación es de ese teléfono): edita el nombre y, opcional,
  el correo del MISMO cliente. Si ese correo es de otra ficha sin teléfono (escribió antes
  por correo o web), se unen; si es de una ficha con otro teléfono, no se toca nada.
- **Seguimiento automático solo en Soporte:** el recordatorio a los 8 días y el resuelto
  24 h después ya no se aplican a Garantías, Pedidos y facturas ni a tickets sin categoría.

### Arreglos

- **Foto con texto en WhatsApp:** el pie salía a la derecha de la imagen, apretado y
  cortado; ahora va debajo y del ancho de la foto, como en el móvil.

## [1.5.0] — 2026-10-27

### Mejoras

- **WhatsApp de soporte (el 01) → tickets.** Los mensajes de clientes crean o alimentan
  tickets (regla de 7 días: reabre una conversación reciente o abre una nueva). Lo que se
  contesta desde el móvil (Coexistence) entra como «Desde el móvil». Sin bot, sin
  consentimiento y sin correos automáticos al cliente. Interruptor «Tickets de WhatsApp»
  (solo superadmin) y comandos `wa:import-history` y `wa:process-raw`.
- **Responder por WhatsApp desde el ticket**, con un editor limitado a lo que admite
  WhatsApp. Fuera de la ventana de 24 h se avisa de que solo se puede contestar desde el
  móvil.
- **Archivos de WhatsApp guardados 6 meses** en el servidor (`wa:media`; los vídeos no) y
  aviso «no disponible» cuando ya no se pueden descargar.
- **Tiempo real (Reverb)** en producción: avisos y bandeja al instante. Si el websocket
  falla, se vuelve solo al sondeo cada 10 s. Instalación: `deploy/reverb/instalar.sh`.
- **Avisos de tickets en modo sondeo** (ticket nuevo, asignación y respuesta del cliente
  por WhatsApp), con resumen cuando llegan muchos de golpe.
- **Filtro por canal** en Tickets (correo / WhatsApp / web, con el mismo criterio que la
  etiqueta de canal).
- **Seguimiento sin respuesta** (correo y web): recordatorio a los N días y resuelto N
  horas después. Configurable en Comportamiento y solo para los tickets nuevos.

### Arreglos

- `messages.media_mime` ampliado: un Excel recibido por WhatsApp hacía fallar la
  importación del historial.
- Tiempo real: la autorización del canal privado iba a una ruta relativa (405) y nunca
  se suscribía.
- Las conversaciones anteriores de WhatsApp respetan la visibilidad del agente.

## [1.4.3] — 2026-10-26

### Seguridad (pendientes de la auditoría del 26/10)

- **Portal: botón «Salir».** Anula el pase en el servidor (aunque alguien lo hubiera
  copiado, deja de valer) y borra de ese navegador el pase, los enlaces de tickets y el
  «último visto». Solo aparece cuando hay algo del cliente guardado. Los demás
  dispositivos del cliente no se ven afectados.
- **Cuenta del agente: «Cerrar sesión en todos los dispositivos».** Sube la versión del
  token: todas las sesiones abiertas (también esta) caen al instante. Queda anotado en
  Actividad.

### Arreglos

- La pista de «Nueva contraseña» decía «mín. 6 caracteres»; el mínimo real es 8.

## [1.4.2] — 2026-10-26

### Mejoras

- **«¿A quién se lo envías?»** con tarjetas al crear una campaña (WhatsApp y correo): por
  segmento (Interés + Tipo: dentro de un grupo vale cualquiera, entre grupos todos), por
  etiquetas (cualquiera o todas a la vez), por agenda (solo WhatsApp), por provincia o a
  todos los contactos de Campañas. Recuento en vivo con los excluidos por baja. Nunca
  incluye clientes que solo son del Helpdesk.
- **Audiencias guardadas**: la regla se guarda con nombre y se recalcula en cada envío.
  El historial de campañas muestra a quién se envió.
- **Filtros en el Chat en vivo de Campañas**: Interés, Tipo y otras etiquetas (mismo criterio
  que las audiencias), provincia, «ventana de 24 h abierta» (se les puede responder sin
  plantilla), «sin clasificar» y «ocultar dados de baja». Se recuerdan en el navegador.
- **Registro de consentimientos y bajas (RGPD)**: cada aceptación, baja o vuelta a
  suscribirse queda anotada con fecha y origen (WhatsApp, enlace del correo o un agente).
  Se descarga en CSV desde «Seguridad de envíos», solo con acceso a Campañas y permiso de
  ajustes. Las bajas que ya había entran como «anterior al registro».

### Arreglos

- La baja desde el enlace del correo no guardaba la fecha.

## [1.4.1] — 2026-10-26

### Mejoras

- **Campañas en tramos de días:** «Repartir en varios días» al crear la campaña (X
  contactos al día, o durante X días), con la fecha estimada del último envío. Cada día
  sigue a la misma hora a la que se programó.
- **Campañas solo en días laborables** (nuevo interruptor en «Seguridad de envíos»,
  encendido por defecto): nada sale en sábado, domingo ni en los festivos de Horarios /
  Turnos. Lo pendiente sigue el siguiente día laborable.

### Arreglos

- Al llegar al tope diario, la campaña seguía a medianoche; ahora continúa al día
  siguiente a la hora a la que se programó.

## [1.4.0] — 2026-10-26

### Mejoras

- **Etiquetas de Campañas excluyentes por grupo:** Interés (alto, medio, bajo) y Tipo
  (cliente, no cliente, excliente). Al poner una se quitan las de su grupo, desde la
  ficha, en bloque, el Kanban, el bot, la importación o la fusión.
- **Contactos › Campañas** solo muestra contactos de Campañas, no los clientes del
  Helpdesk que tienen teléfono.
- **«Puede recibir tickets asignados»** por usuario. Apagado, nadie le asigna tickets.
- **Un cliente = una ficha.** Teléfono en un formato único con prefijo (34…) en todas las
  entradas, con una migración que normaliza y fusiona los ya existentes. Fusión automática
  cuando el teléfono lo confirma, y aviso de «posibles duplicados» en Contactos con
  fusionar o «no es la misma persona».
- **Número 51 de Campañas migrado a Coexistence** (nuevo Phone Number ID y WABA).

### Seguridad (auditoría del 26/10)

- Las cuentas deshabilitadas ya no pueden entrar, y deshabilitar o cambiar la contraseña
  cierra sus sesiones.
- Un remitente externo ya no puede sacar adjuntos de otros clientes con el PDF del
  portal.
- Visibilidad de tickets en asignar, categorizar, estado, prioridad, bloqueo y
  programadas.
- Separación entre Campañas y Helpdesk: chat y envío del 51, contactos, etiquetas,
  agendas, stats, analíticas e informes.
- «Eliminar conversación» ya no borra los tickets del cliente.
- Las contraseñas de los buzones ya no se pueden extraer con «Probar conexión».
- Sin escalada a superadmin con `users.manage`. El nodo SQL de los flujos tiene lista
  blanca de tablas.
- Variables escapadas en los correos automáticos. Las respuestas efectivas respetan la
  visibilidad.
- Las URL de descarga llevan un token de medios de 24 h, nunca el de sesión. Los
  adjuntos toman su tipo de la extensión y nunca se abre un SVG en línea.
- Límites en los códigos del portal y en la consulta pública de estado.
- Dependencias PHP actualizadas (`composer audit` sin avisos).

### Arreglos

- Crear un ticket a mano con un teléfono que ya tenía otro contacto daba error 500.
- Los interruptores de la ficha de usuario se veían blancos cuando estaban activados.

## [1.1.3] — 2026-10-08

### Mejoras

- **Iniciar conversación con un número que no es contacto.** Nuevo botón «＋ Nueva
  conversación» en el Chat en vivo de Campañas: se teclea país + número (+ nombre
  opcional), se crea/reutiliza el contacto y se abre el hilo. Como a un número «frío»
  (fuera de la ventana de 24 h) WhatsApp solo deja arrancar con una **plantilla**
  aprobada, al abrir el chat se ofrece directamente el selector de plantillas. Cuando la
  persona responde, se abre la ventana y ya se chatea con normalidad. Respeta el candado
  de WhatsApp (si no está configurado, el botón queda deshabilitado) y el permiso
  `inbox.reply`. Nuevo endpoint `conversations.php?action=start`.

## [1.1.2] — 2026-10-01

### Mejoras

- **Descripción por prioridad.** Cada prioridad puede llevar una frase corta que explica
  cuándo usarla; se muestra bajo el nombre (en cursiva) en el selector de prioridad —en la
  ficha y al crear un ticket— y es editable en **Configuración → Prioridades**. Las cuatro
  de serie vienen con texto por defecto (Urgente: «Servicio completamente caído o impacto
  grave», etc.).

## [1.1.1] — 2026-10-01

### Mejoras

- **Nuevos colores de estado:** Nuevo (rosa), Abierto (púrpura), Planificado (cian),
  Resuelto (verde) y Cerrado (azul). El color sigue viniendo del backend (fuente única),
  así que se aplica a la vez en la bandeja, la ficha y los informes.

### Arreglos

- **Un ticket cerrado ya no se marca como «sin responder».** Si el cliente escribió lo
  último antes de cerrarlo, ya no sale el punto naranja junto al asunto ni el indicador
  amarillo: un ticket resuelto/cerrado nunca está pendiente de nuestra respuesta.

## [1.1.0] — 2026-09-29

### Mejoras

- **Estados nuevos: Nuevo · Abierto · Planificado · Resuelto · Cerrado.** «Planificado»
  para peticiones que se gestionan a días/semanas (activo, pero sin que corra el SLA).
  Se retira «En progreso» (se fusiona en «Abierto»). «Esperando respuesta» deja de ser
  estado y pasa a un indicador redondo en la columna de estado (amarillo «!» sin
  responder · verde «✓» respondido; punto de color en vista compacta). El reloj del SLA
  se **pausa solo** mientras esperas al cliente, y cuando el cliente responde el ticket
  vuelve a «Abierto».

- **Triaje antes de trabajar.** Los tickets entran con prioridad «sin asignar» y no se
  pueden responder, anotar ni asignar hasta ponerles una prioridad.

- **Un agente solo responde sus tickets.** No se puede contestar un ticket asignado a
  otro agente (sale un botón «Asignármelo»); si está sin asignar, se autoasigna al
  responder. Superadmin y encargados se saltan la regla.

- **Al añadir una nota, se ofrece cambiar el estado** (Resuelto, Planificado o Cerrado)
  — p. ej. una nota «gestionado por teléfono».

- **Coherencia entre categoría y agente.** Las «áreas» de un agente son las categorías
  que atiende. Al asignar a un agente de varias áreas cuya categoría no coincide, se
  pregunta a cuál mover; al cambiar la categoría a una que el asignado no lleva, se
  ofrece reasignar o quitar la asignación. Y al responder un ticket sin categoría, toma
  la del área del agente.

- **Enlace directo a un ticket.** Cada ticket tiene una URL que lo abre y un botón
  «Enlace» para copiarla; con un ticket abierto la barra del navegador ya lo refleja.

- **Avisos personalizables por usuario.** Nuevo aviso «Respuesta del cliente» (correo al
  agente cuando el cliente contesta, con botón «Abrir el ticket»), y cada agente elige
  desde Notificaciones qué avisos por correo quiere recibir.

- **Notificaciones más visibles.** El número de avisos aparece sobre el favicon de la
  pestaña, y el sonido de aviso es una campana más fuerte (aún más y repetida con la
  ventana oculta).

- **Bandeja: filtros y columnas.** Filtro de categoría **múltiple** (y siempre muestra
  los «sin categoría»); las columnas de tiempos nacen ocultas (botón «Tiempos»); los
  contadores de arriba cuadran con la lista al usar una vista/categoría; y se puede
  **salir de una vista** pulsándola otra vez.

- **Ficha del ticket más clara.** Se ve el **asunto** arriba de la conversación y el
  **teléfono** del cliente (clicable). El cliente puede apuntar su teléfono también
  desde el portal.

- **Turnos: se distinguen mejor pasado y futuro** (los días por venir resaltan), en
  claro y oscuro. Etiquetas de cliente visibles también en la vista compacta.

- **Fecha en cada mensaje del chat** («19:58 - lunes 14/09/26»), hora y estrella más
  legibles, y vista previa del texto completo en «Parecidas».

- **Contactos.** La lista de Campañas muestra solo contactos de WhatsApp y enseña la
  empresa/tienda. La plantilla de muestra «hello_world» de WhatsApp ya no aparece.

### Arreglos

- **El estado «tomado» no se soltaba al cerrar un ticket.** Al resolver/cerrar, el ticket
  quedaba bloqueado («lo está atendiendo X») para el resto hasta que caducaba solo. Ahora
  se libera al instante, y abrir un ticket cerrado ya no lo vuelve a bloquear.

- **Las fotos grandes de los clientes no llegaban a la incidencia.**
  Un correo con una foto de móvil (15-20 MB) creaba el ticket pero **sin la
  imagen**: se descartaba en silencio por el límite de 10 MB por adjunto. Ahora el
  correo entrante admite hasta 30 MB por archivo (la subida del agente sigue en 10
  MB). Además, las imágenes incrustadas que llegan sin nombre de fichero ya no se
  pierden (se reconoce el tipo por su MIME).

- **El bloqueo de un ticket no se liberaba si el agente se iba.**
  Al abrir un ticket se bloquea para que dos agentes no contesten a la vez, y
  debe caducar solo si el agente deja de estar activo. Pero el refresco de fondo
  (sondeo / mensaje entrante) volvía a tomar el candado en cada ciclo, así que un
  agente con el modal abierto —aunque estuviera ausente— lo mantenía bloqueado
  para todos hasta cerrarlo. Ahora el refresco de fondo solo informa del estado y
  únicamente el «latido» por actividad real renueva el candado: si el agente se va
  ~2 min sin tocar nada, el ticket se libera y otro puede contestar.

- **Nombres de remitente con acentos ilegibles en la bandeja.**
  Los tickets de correo mostraban el contacto como
  `=?UTF-8?Q?Fusi=C3=B3n_Ribera?=` en vez de «Fusión Ribera»: el nombre llegaba
  codificado en MIME y se guardaba sin decodificar. Ahora se decodifica al entrar
  el correo (también en la cuarentena), y una migración corrige los contactos que
  ya estaban guardados así. Tras desplegar hay que ejecutar `php artisan migrate`.

## [1.0.1] — 2026-09-11

### Mejoras

- **Respuestas efectivas · la estrella es ahora un interruptor.**
  El botón ⭐ de una respuesta enviada guarda **y quita** de la memoria de
  respuestas efectivas. Antes solo guardaba y no había forma de deshacerlo
  (un segundo clic solo decía «ya estaba guardada»). Además:
  - La estrella se ve **rellena y siempre visible** cuando esa respuesta está
    guardada, para saber de un vistazo cuáles están en la memoria.
  - El estado **se mantiene al recargar**: la ficha del ticket indica qué
    mensajes están marcados.
  - Cada respuesta efectiva queda enlazada al mensaje del que salió.

- **Aviso «Te han mencionado» en la bandeja.**
  Si te @mencionan en una nota interna de un ticket y **aún no lo has abierto**,
  su fila muestra un chip **«@ Te han mencionado»** junto al asunto. Al abrir el
  ticket, esas menciones quedan vistas: el chip desaparece y baja el contador de
  la campana. Se resuelve con una sola consulta por página (sin coste por fila).

- **Los avisos del navegador abren el ticket concreto.**
  Al pulsar una notificación de escritorio (respuesta nueva, ticket nuevo o
  asignación) ahora se abre **directamente ese ticket**, en vez de llevar solo a
  la lista de tickets. (La campana ya lo hacía.)

- **Los agentes pueden editar contactos.**
  El rol **Agente** incluye ahora el permiso `contacts.edit`, así que puede
  editar la ficha de un contacto (nombre, correo, teléfono, empresa, etc.).
  Antes solo podían los encargados y el superadministrador.

### Arreglos

- **Las notificaciones no abrían el ticket si ya estabas en la bandeja.**
  Si estabas en «Gestión de tickets» y pulsabas una notificación (campana o
  aviso del navegador), el ticket no se abría, porque el id a abrir solo se leía
  al montar la pantalla. Ahora se sincroniza y el ticket se abre siempre.

- **Orden por última actividad en la importación de Faveo.**
  Los tickets importados tomaban una «última actividad» desfasada (el campo del
  ticket de Faveo, no su último mensaje real), así que un ticket antiguo con una
  respuesta reciente no subía en la bandeja. Ahora se calcula del último mensaje
  real del hilo. (Los tickets ya importados se recalcularon.)

- **Nombres de contacto en código MIME.**
  Algunos nombres llegaban de Faveo sin decodificar (p. ej. `=?utf-8?B?...?=`).
  Ahora se decodifican al importar, y los que ya estaban guardados así se
  corrigieron.

## [1.0.0]

- Primera versión del helpdesk: bandeja de tickets, portal público del cliente,
  canal de correo (IMAP/SMTP), campañas, SLA, turnos, informes, roles y
  permisos, importación del histórico de Faveo, y despliegue en servidor propio.
