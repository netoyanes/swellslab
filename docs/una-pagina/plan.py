# Arma docs/Swells-Lab-plan-por-agente.pdf: portada + una página por agente. Uso: python3 plan.py && node (ver pdf en README del script)
import html, json
F = "../../supabase/functions/agentes/diseno/fuentes"
A = [
 dict(n="01", nombre="Recepción de mensajes", paso="2 · Que te escriban", estado="Ya existía", pantalla="/studio/crm y /admin/cola",
  mision="Que ninguna persona que escribe por Instagram o Facebook se quede sin respuesta.",
  flujo=["Llega un mensaje o comentario", "La IA lo lee y prepara respuesta", "Queda en la cola", "Tú apruebas o editas", "Sale dentro de 24 horas"],
  hace=["Recibe mensajes directos y comentarios de Instagram y Facebook.", "Junta todo en una sola conversación por persona.", "Prepara la respuesta con los datos de tus fichas de producto.", "Avisa cuando la conversación pide a una persona.", "Si alguien escribe BAJA, deja de escribirle."],
  tu=[("Revisar respuestas en la cola", 20), ("Contestar tú lo que pide a una persona", 10)],
  candados=[("Escribirle a alguien que no escribió", "No existe: solo contesta a quien ya escribió, en la ventana de 24 horas."), ("Inventar un precio", "Los precios salen de tus fichas, no del modelo."), ("Insistir de más", "Máximo dos seguimientos por conversación."), ("Seguir tras una baja", "BAJA corta toda comunicación con esa persona.")],
  plan=dict(objetivo="Convertir cada mensaje entrante en una conversación atendida.", produce="Respuestas listas y conversaciones ordenadas por persona.", dinero="Uso de Claude por mensaje. La API de Meta no cuesta.", indicador="Mensajes entrantes contestados el mismo día.", alto="Una respuesta enviada con un dato equivocado: revisa la ficha de ese producto."),
  cuenta=["mensajes al mes", "% que pide informes", "conversaciones con interés"],
  semaforo=("Todo contestado el mismo día.", "Mensajes de más de un día en la cola.", "Conexión de Meta vencida: vuelve a conectar."),
  activar=["Ya opera. Revisa que tus fichas tengan precios vigentes.", "Decide si la respuesta automática pasa por la cola (ver PENDIENTES).", "Confirma en Conexiones que Facebook e Instagram digan «activo»."]),
 dict(n="02", nombre="Calificador y propuestas", paso="3 · Que reciban propuesta", estado="Ya existía", pantalla="/studio y /studio/crm",
  mision="Saber quién sí encaja y ponerle enfrente una propuesta con paquete y precio.",
  flujo=["Hay una conversación con interés", "Se califica el encaje", "Se arma la propuesta en el portal", "Tú la publicas y la mandas", "La oportunidad avanza de etapa"],
  hace=["Califica cada conversación según lo que la persona pide.", "Arma la propuesta en el portal con el paquete que encaja.", "Crea la oportunidad en el CRM al nacer la propuesta.", "Registra cuándo el cliente abre la propuesta.", "Lleva las etapas: nueva, vista, en conversación, ganada, perdida."],
  tu=[("Revisar y publicar propuestas", 30), ("Dar seguimiento a las vistas", 30)],
  candados=[("Prometer resultados", "El modelo no escribe cifras de resultados."), ("Precio distinto al de lista", "El precio sale de la tabla de paquetes."), ("Propuesta vieja circulando", "Cada propuesta tiene días de vigencia."), ("Oportunidad olvidada", "El jefe de turno avisa a las 48 horas sin respuesta.")],
  plan=dict(objetivo="Que cada interesado serio reciba una propuesta clara en días, no semanas.", produce="Propuestas en el portal y oportunidades con etapa.", dinero="Uso de Claude por propuesta. Sin otro costo.", indicador="Propuestas vistas que pasan a «en conversación».", alto="Propuestas vistas y sin respuesta se acumulan: llama, no mandes otra."),
  cuenta=["propuestas enviadas al mes", "% que se gana", "clientes nuevos"],
  semaforo=("Las propuestas vistas tienen seguimiento en 48 horas.", "Tres o más propuestas vistas sin seguimiento.", "Un mes sin propuestas enviadas: falta alimentar el embudo."),
  activar=["Ya opera. Confirma precios de Zarpe, Corriente, Oleaje y Marea.", "Revisa la vigencia por omisión de las propuestas.", "Mira una propuesta en el teléfono antes de mandarla."]),
 dict(n="03", nombre="Radar", paso="2 · Que te escriban", estado="Nuevo · en sombra", pantalla="/admin/cola y /admin/agentes",
  mision="Amanecer con una lista corta de negocios que sí vale la pena visitar o escribir.",
  flujo=["Tú cargas giro y zona", "De noche busca y audita sitios", "Puntúa con tus criterios", "Deja prospecto en la cola", "Tú decides a quién escribir"],
  hace=["Busca negocios por giro y zona con la API oficial de Places.", "Lee hasta 5 páginas del sitio público de cada negocio.", "Puntúa con 15 criterios en 4 grupos: encaje, hueco, venta y contacto.", "Prepara hoja de una página, propuesta demo y borrador de correo.", "Para Instagram, Facebook o WhatsApp deja solo el borrador para copiar."],
  tu=[("Cargar o ajustar búsquedas", 10), ("Revisar prospectos y aprobar", 35)],
  candados=[("Raspar Google Maps", "No existe: solo la API oficial; de Google se guarda solo el identificador."), ("Saturarte de trabajo", "Con 3 montajes abiertos se frena solo aunque esté en activo."), ("Molestar a quien pidió baja", "Consulta la lista de supresión antes de cada borrador."), ("Entrar donde no debe", "Respeta robots.txt y pide cada página una sola vez."), ("Gastar de más", "Máximo 20 prospectos por noche.")],
  plan=dict(objetivo="Llenar la parte alta del embudo sin que busques a mano.", produce="Hasta 20 prospectos por noche, con puntaje y material listo.", dinero="Places por búsqueda (monto desconocido) y Claude por auditoría.", indicador="Prospectos con 70 puntos o más por semana.", alto="Dos semanas sin prospectos arriba de 50: cambia giro o zona."),
  cuenta=["prospectos aprobados al mes", "% que responde", "conversaciones nuevas"],
  semaforo=("Cada mañana hay prospectos reales y de la zona.", "Muchos sin sitio o con puntaje bajo: ajusta criterios.", "Alarma de restricción de Google: no reintentes ese día."),
  activar=["Clave de Places y presupuesto con alerta en Google Cloud.", "Tres noches en sombra: negocios reales y puntaje con sentido.", "Compara tres hojas contra el sitio real del negocio."]),
 dict(n="04", nombre="Correo", paso="2 · Que te escriban", estado="Nuevo · en sombra", pantalla="/admin/cola",
  mision="Abrir conversación con negocios que no te conocen, sin arriesgar tu dominio.",
  flujo=["El radar deja un borrador", "Tú lo apruebas o editas", "Sale en horario hábil", "Un solo seguimiento a los 4 días hábiles", "Respuesta, rebote o baja quedan registrados"],
  hace=["Envía solo correos aprobados por ti, uno por uno.", "Revisa SPF, DKIM y DMARC antes de cada tanda.", "Manda un único seguimiento a los 4 días hábiles; nunca un tercero.", "Registra entregas, rebotes, quejas y bajas.", "Incluye liga de baja de un clic y aviso de privacidad."],
  tu=[("Aprobar o editar correos", 20), ("Contestar a quien respondió", 10)],
  candados=[("Mandar de más", "El correo número 11 del día no sale."), ("Seguir tras una queja", "Una queja pausa todo el envío y dispara alarma."), ("Dominio dañado", "Rebotes arriba de 3% en 7 días o falla de DNS: pausa sola."), ("Escribirle a un suprimido", "Se consulta la lista antes del borrador y antes del envío."), ("Envío sin tu visto bueno", "Lo aprobado en sombra nunca sale.")],
  plan=dict(objetivo="Convertir prospectos fríos en respuestas, con volumen bajo y cuidado.", produce="Hasta 10 correos al día y su seguimiento.", dinero="Resend (plan con límite gratuito; verifica) y Claude por borrador.", indicador="Respuestas por cada 100 correos enviados.", alto="Una queja de spam: no levantes la pausa el mismo día."),
  cuenta=["correos enviados al mes", "% que responde", "conversaciones nuevas"],
  semaforo=("Cero quejas y rebotes abajo de 3%.", "Rebotes cerca de 3% o pocas respuestas: revisa a quién escribes.", "Queja o falla de SPF, DKIM o DMARC: envío en pausa."),
  activar=["Dominio verificado; SPF, DKIM y DMARC pasan.", "Tres correos de prueba a tus cuentas: llegan a bandeja y la baja funciona.", "Empieza con tope de 3 al día; súbelo tras dos semanas limpias."]),
 dict(n="05", nombre="Editor de noticias", paso="1 · Que te vean", estado="Nuevo · en sombra", pantalla="/admin/cola y /admin/agentes",
  mision="Que cada semana tengas algo útil y comprobable que decir sobre IA y sustentabilidad.",
  flujo=["Tú defines temas y fuentes", "El sábado busca en la web", "Valida las fuentes", "Deja el lote en la cola", "Tú escribes «mi lectura» y apruebas"],
  hace=["Busca noticias con la herramienta de búsqueda web de Claude.", "Acepta solo fuente primaria o dos fuentes independientes.", "Escribe resumen propio y «qué significa para un negocio en México».", "Entrega 5 láminas, texto para Instagram y Facebook, y versión LinkedIn.", "Guarda las ligas de cada fuente junto a la pieza."],
  tu=[("Abrir fuentes y escribir «mi lectura»", 20), ("Aprobar el lote semanal", 10)],
  candados=[("Publicar algo falso", "Sin fuente comprobable la noticia no entra."), ("Liga inventada", "Solo cuentan ligas que de verdad salieron en la búsqueda."), ("Usar imagen o rostro ajeno", "Sin imágenes de medios ni personas reales en la ilustración."), ("Cifras sin respaldo", "Las guardas rechazan cifras que no estén en la fuente."), ("Publicar sin ti", "Este agente no publica: solo deja en la cola.")],
  plan=dict(objetivo="Volverte la referencia local en el tema, con dos piezas por semana.", produce="Dos piezas completas por semana, una por pilar.", dinero="Claude y búsqueda web (costo por búsqueda desconocido; máximo 8 por semana).", indicador="Piezas aprobadas por semana (meta: 2).", alto="Dos semanas sin fuente válida: cambia temas o fuentes preferidas."),
  cuenta=["piezas publicadas al mes", "personas alcanzadas por pieza", "personas alcanzadas"],
  semaforo=("Dos piezas por semana y fuentes que dicen lo que el resumen dice.", "Una sola pieza o temas repetidos: agrega temas.", "Una fuente no respalda el resumen: descarta la pieza."),
  activar=["Dos semanas en sombra abriendo cada fuente.", "Temas y fuentes preferidas cargados en la tabla.", "Clave de Claude con búsqueda web encendida."]),
 dict(n="06", nombre="Diseño y publicación", paso="1 · Que te vean", estado="Nuevo · en sombra", pantalla="/admin/cola y /admin/agentes",
  mision="Que lo aprobado salga con tu marca, a su hora, y se sepa qué pieza trajo a cada cliente.",
  flujo=["Hay noticia aprobada u oferta cargada", "Dibuja las láminas con tu marca", "Deja la pieza en la cola", "Tú apruebas texto, fecha y hora", "Publica y mide cada día"],
  hace=["Dibuja en código portada, lámina interior, cierre y pieza de oferta.", "Entrega JPEG de 1080 × 1350 en Supabase Storage.", "Publica en Instagram y Facebook, con carrusel y hora programada.", "Guarda el identificador de la publicación, alcance y comentarios diarios.", "Pone a cada oferta su código de origen: ig o fb más el paquete."],
  tu=[("Revisar láminas en el teléfono", 10), ("Aprobar texto, fecha y hora", 10)],
  candados=[("Publicar sin aprobación", "Solo publica piezas con fila aprobada en activo."), ("Publicar dos veces", "Si falla a medias no reintenta solo."), ("Chocar con el publicador de Figma", "Vive en tabla propia; el anterior no toma sus piezas."), ("Precio escrito por la IA", "El precio de la oferta lo escribes tú en la tabla."), ("Bloqueo de Meta", "Un aviso de restricción pausa la publicación.")],
  plan=dict(objetivo="Presencia constante sin que diseñes ni programes a mano.", produce="Carruseles de 5 láminas y piezas de oferta por red.", dinero="La API de Meta no cuesta. La ilustración es opcional y cuesta por imagen (monto desconocido).", indicador="Mensajes que mencionan un código de origen.", alto="Una pieza publicada con error: corrige la plantilla antes de la siguiente."),
  cuenta=["piezas de oferta al mes", "mensajes con código por pieza", "conversaciones con código"],
  semaforo=("Piezas a su hora y con alcance registrado.", "Alcance vacío: faltan permisos de estadísticas en Meta.", "Publicación en pausa por restricción: revisa la conexión."),
  activar=["Mira las láminas en el teléfono: nada cortado.", "Decide tokens: página «01 Sistema» de Figma o los provisionales.", "Primera pieza real a una hora en que estés pendiente."]),
 dict(n="07", nombre="LinkedIn", paso="1 · Que te vean", estado="Nuevo · en sombra", pantalla="/admin (Bitácora) y /admin/cola",
  mision="Que dueños y gerentes te vean trabajar cada semana, con tu voz y con prueba.",
  flujo=["Tú anotas la semana en la bitácora", "El domingo salen dos borradores", "Tú adjuntas la prueba y apruebas", "Se publica martes y jueves a las 9:00", "Cada día te dice a quién comentar"],
  hace=["Escribe dos borradores desde tu bitácora y la actividad del CRM.", "Rota cinco pilares: bitácora, operación real, medir, demos y Leer el mar.", "Sigue el molde: dato, tres o cuatro frases, prueba y una sola pregunta.", "Publica en tu perfil personal por la API oficial.", "Te recuerda 5 contactos al día de tu lista de 50."],
  tu=[("Anotar la bitácora", 15), ("Adjuntar prueba y aprobar", 10), ("Comentar a los contactos del día", 20)],
  candados=[("Inventar una historia", "Sin bitácora no hay borrador."), ("Automatizar lo prohibido", "No lee perfiles, no conecta, no manda mensajes, no reacciona."), ("Publicar sin prueba", "Sin captura queda «listo para copiar» y lo publicas tú."), ("Token vencido", "Se pausa, te avisa y deja el texto para copiar."), ("Dos preguntas o ninguna", "El molde se valida en código antes de la cola.")],
  plan=dict(objetivo="Confianza previa a la visita: que ya te conozcan cuando llegues.", produce="Dos publicaciones por semana y un recordatorio diario.", dinero="La API no cuesta. Claude por borrador.", indicador="Conversaciones que empiezan con «te vi en LinkedIn».", alto="Semana sin entradas en la bitácora: no habrá borradores."),
  cuenta=["publicaciones al mes", "conversaciones por publicación", "conversaciones nuevas"],
  semaforo=("Dos publicaciones por semana y comentarios diarios hechos.", "Borradores sin prueba acumulados en Bitácora.", "LinkedIn en pausa: genera un token nuevo."),
  activar=["Token e identificador cargados; anota cuándo caduca.", "Dos semanas publicando a mano lo «listo para copiar».", "Primera captura sin datos de clientes."]),
 dict(n="08", nombre="Anuncios", paso="1 · Que te vean", estado="Nuevo · en sombra", pantalla="/admin/cola",
  mision="Que cada peso de pauta compre conversaciones que califican, y parar a tiempo si no.",
  flujo=["Lee tu cuenta a las 7:00", "Calcula gasto y costo por conversación", "Cruza con el CRM por código", "Propone acción con pesos y razón", "Ejecuta solo lo que apruebas"],
  hace=["Lee gasto, conversaciones iniciadas y costo por conversación.", "Cuenta cuántas personas calificaron, por código de origen.", "Propone pausar un anuncio, mover presupuesto o cambiar pieza.", "Juzga un anuncio solo después de 150 pesos gastados.", "No crea campañas, conjuntos ni anuncios."],
  tu=[("Leer la propuesta del día y decidir", 15)],
  candados=[("Pasarse del presupuesto", "Tope de $3,000 al mes: se rechaza aunque lo apruebes por error."), ("Seguir pagando sin resultado", "A los $1,000, si la conversación pasa de $80 o nadie calificó, propone pausar todo."), ("Subir el tope con un clic", "La base no acepta más de $3,000."), ("Crear campañas", "No existe esa función."), ("Cuenta en otra moneda", "Si no está en pesos, se detiene.")],
  plan=dict(objetivo="Acelerar la atención con gasto topado y decisiones con datos.", produce="Una lectura diaria y propuestas con monto y razón.", dinero="Máximo $3,000 al mes en pauta. La API no cuesta.", indicador="Costo por conversación (límite: $80) y calificadas.", alto="Regla de paro a los $1,000 gastados."),
  cuenta=["pesos gastados al mes", "÷ costo por conversación", "conversaciones compradas"],
  semaforo=("Conversación abajo de $80 y al menos una calificada.", "Cerca de $1,000 sin calificadas: prepara el paro.", "Alarma de tope: aprueba «Pausar todo»."),
  activar=["Límite de gasto de la cuenta en Meta en $3,000. Sin esto no lo actives.", "Cada anuncio con su código de origen en el nombre.", "Una semana en sombra: las cifras coinciden con Meta."]),
 dict(n="09", nombre="Jefe de turno", paso="5 · Que se queden", estado="Nuevo · en sombra", pantalla="/admin/cola y /admin/agentes",
  mision="Que en cinco minutos sepas qué pasó, qué te toca hoy y qué se está saliendo de control.",
  flujo=["Vigila cada 30 minutos", "Junta cifras de las tablas", "Resumen diario a las 9:30", "Tablero semanal los viernes", "Día 30: informe y petición de referido"],
  hace=["Resume lo que espera en la cola, por agente.", "Avisa de propuestas sin respuesta a las 48 horas.", "Dispara alarmas: queja, pausa, restricción, tope, gasto, error repetido.", "Vigila el gasto de Claude (aviso a los 20 dólares al mes).", "Prepara el informe del día 30 de cada cliente y pide referido."],
  tu=[("Leer el resumen diario", 15), ("Atender alarmas y pausas", 10)],
  candados=[("Cifras inventadas", "Los números salen de tablas, no del modelo."), ("Alarma repetida", "Una misma alarma se registra una sola vez hasta atenderla."), ("Levantar una pausa sin revisar", "Solo tú levantas pausas, con confirmación."), ("Agente fallando en silencio", "Tres errores seguidos disparan alarma."), ("Mensaje al cliente sin ti", "El informe y el referido van a la cola.")],
  plan=dict(objetivo="Cuidar la mensualidad y pedir el siguiente cliente a quien ya confía.", produce="Resumen diario, tablero semanal, informes y referidos.", dinero="Claude por resumen. Correo de avisos por Resend.", indicador="Clientes con mensualidad activa (meta: 3).", alto="Alarma sin atender más de un día."),
  cuenta=["clientes en día 30", "% que da un referido", "referidos nuevos"],
  semaforo=("Cola al día y sin alarmas abiertas.", "Cosas con más de dos días esperando en la cola.", "Alarma o pausa abierta: atiéndela antes que nada."),
  activar=["Tu correo en sus topes y remitente de avisos cargado.", "Las cifras del resumen coinciden con el CRM.", "Provoca una alarma de prueba: llega una sola vez."]),
]
e = html.escape
def pagina(a):
    mins = sum(m for _, m in a["tu"])
    nuevo = "Nuevo" in a["estado"]
    return f'''<section class="p"><header><div class="num">{a["n"]}</div><div class="tit"><div class="mono rojo">{e(a["paso"])} · <span class="{"verde" if nuevo else "gris"}">{e(a["estado"])}</span></div><h1>{e(a["nombre"])}</h1><p>{e(a["mision"])}</p></div><div class="donde mono">Dónde lo ves<b>{e(a["pantalla"])}</b></div></header>
<div class="flujo">{"".join(f"<div><i>{i+1}</i>{e(t)}</div>" for i, t in enumerate(a["flujo"]))}</div>
<div class="cols"><div class="col">
<div class="caja"><h2><s class="ia">IA</s>Lo que hace solo</h2><ul>{"".join(f"<li>{e(t)}</li>" for t in a["hace"])}</ul></div>
<div class="caja"><h2><s class="tu">TÚ</s>Lo que te toca <em>{mins} min a la semana</em></h2><table class="tt">{"".join(f"<tr><td><span class='chk'></span>{e(t)}</td><td>{m} min</td></tr>" for t, m in a["tu"])}</table></div>
<div class="caja cand"><h2><s class="no">✕</s>Candados: a prueba de errores</h2><table class="ct"><tr><th>Lo que podría salir mal</th><th>Por qué no puede pasar</th></tr>{"".join(f"<tr><td>{e(r)}</td><td>{e(c)}</td></tr>" for r, c in a["candados"])}</table></div>
</div><div class="col">
<div class="caja plan"><h2><s class="din">$</s>Plan de negocio</h2><dl><dt>Objetivo</dt><dd>{e(a["plan"]["objetivo"])}</dd><dt>Qué produce</dt><dd>{e(a["plan"]["produce"])}</dd><dt>Cuánto cuesta</dt><dd>{e(a["plan"]["dinero"])}</dd><dt>Tu tiempo</dt><dd>{mins} minutos a la semana.</dd><dt>El número que mandas</dt><dd>{e(a["plan"]["indicador"])}</dd><dt>Señal de alto</dt><dd>{e(a["plan"]["alto"])}</dd></dl></div>
<div class="caja cuenta"><h2>Tu cuenta (llénala con tus números)</h2><div class="op"><div><b></b>{e(a["cuenta"][0])}</div><span>{"" if a["cuenta"][1].startswith("÷") else "×"}</span><div><b></b>{e(a["cuenta"][1])}</div><span>=</span><div class="res"><b></b>{e(a["cuenta"][2])}</div></div><p>No pongo cifras de resultado: salen de tus tablas después de la primera semana en sombra.</p></div>
<div class="caja sem"><h2>Semáforo</h2><div class="s v"><i></i><span><b>Sigue.</b> {e(a["semaforo"][0])}</span></div><div class="s a"><i></i><span><b>Ajusta.</b> {e(a["semaforo"][1])}</span></div><div class="s r"><i></i><span><b>Alto.</b> {e(a["semaforo"][2])}</span></div></div>
<div class="caja act"><h2>{"Antes de pasarlo a activo" if nuevo else "Para tenerlo al día"}</h2>{"".join(f"<div class='ck'><span class='chk'></span>{e(t)}</div>" for t in a["activar"])}</div>
</div></div>
<footer class="mono"><span>La IA trabaja. Una persona responde. Tú apruebas.</span><span>Swells Lab · Agente {a["n"]} de 09</span></footer></section>'''
total = sum(m for a in A for _, m in a["tu"]); resto = 450 - total
portada = f'''<section class="p port"><div class="mono rojo">Swells Lab · sistema de ventas · diciembre 2026</div><h1>Un plan por agente</h1><p class="sub">Nueve agentes, una página cada uno: qué hace, qué te toca, por qué no puede salir mal y cómo te acerca a cobrar.</p>
<div class="meta"><b>Meta: 3 mensualidades activas al 31 de marzo de 2027</b><span>con 7.5 horas tuyas a la semana</span></div>
<h2>Cómo leer cada página</h2><div class="leer"><div><s class="ia">IA</s><b>Lo que hace solo</b>No te pide nada.</div><div><s class="tu">TÚ</s><b>Lo que te toca</b>Con minutos por semana.</div><div><s class="no">✕</s><b>Candados</b>El error y por qué no puede pasar.</div><div><s class="din">$</s><b>Plan de negocio</b>Objetivo, costo, número que mandas y señal de alto.</div></div>
<h2>Tus 7.5 horas, repartidas</h2><table class="pres"><tr><th>Agente</th><th>Paso del embudo</th><th>Estado</th><th>Min / semana</th></tr>{"".join(f"<tr><td><i>{a['n']}</i>{e(a['nombre'])}</td><td>{e(a['paso'])}</td><td>{e(a['estado'])}</td><td>{sum(m for _, m in a['tu'])}</td></tr>" for a in A)}<tr class="v"><td><i>—</i>Visitas y cierres (solo tú)</td><td>4 · Que firmen</td><td>Tu trabajo</td><td>{resto}</td></tr><tr class="t"><td colspan="3">Total</td><td>450 = 7.5 h</td></tr></table>
<p class="nota">Los minutos son una propuesta de arranque, no una medición. Ajústalos tras dos semanas.</p>
<div class="llaves"><div><div class="mono rojo">Candado general</div><h3>Tres llaves para que algo salga</h3></div><ol><li>La credencial del servicio está cargada.</li><li>El agente está en <b>activo</b>. Solo tú lo cambias.</li><li>Hay una fila aprobada por ti, creada ya en activo.</li></ol><p>Si falta una, queda como ensayo. Hoy: todo en sombra y reloj apagado.</p></div>
<h2>Orden sugerido para activar</h2><div class="orden"><div><i>1</i>Jefe de turno<span>solo te escribe a ti</span></div><div><i>2</i>Noticias y Diseño<span>contenido propio</span></div><div><i>3</i>LinkedIn<span>tu perfil</span></div><div><i>4</i>Radar<span>solo lee</span></div><div><i>5</i>Anuncios<span>con límite en Meta</span></div><div><i>6</i>Correo<span>el de más riesgo</span></div></div>
<footer class="mono"><span>La IA trabaja. Una persona responde. Tú apruebas.</span><span>Uno a la vez · una semana en sombra antes de cada uno</span></footer></section>'''
css = f'''@font-face{{font-family:Serif;src:url({F}/InstrumentSerif-Regular.ttf)}}@font-face{{font-family:Geist;src:url({F}/Geist-Regular.ttf)}}@font-face{{font-family:Geist;src:url({F}/Geist-SemiBold.ttf);font-weight:600}}@font-face{{font-family:Mono;src:url({F}/DMMono-Medium.ttf)}}
@page{{size:Letter;margin:0}}*{{box-sizing:border-box;margin:0;padding:0}}body{{font-family:Geist;color:#0A1A1F;font-size:11.4px;line-height:1.4}}
.p{{width:8.5in;height:11in;background:#FBF8F2;padding:.42in .45in .32in;display:flex;flex-direction:column;gap:10px;page-break-after:always;overflow:hidden}}
.mono{{font-family:Mono;text-transform:uppercase;letter-spacing:.12em;font-size:7.6px}}.rojo{{color:#B93A1E}}.verde{{color:#1E6F7A}}.gris{{color:#56676C}}
header{{display:flex;gap:14px;align-items:flex-start;border-bottom:1.5px solid #0A1A1F;padding-bottom:10px}}.num{{font-family:Serif;font-size:64px;line-height:.85;color:#FF5B3A}}.tit{{flex:1}}
h1{{font-family:Serif;font-weight:400;font-size:32px;line-height:1.05;margin:3px 0 4px}}.tit p{{font-size:12.5px;color:#0F3B46;max-width:4.6in}}
.donde{{text-align:right;color:#56676C}}.donde b{{display:block;font-family:Geist;text-transform:none;letter-spacing:0;font-size:9px;color:#0A1A1F;margin-top:3px;max-width:1.5in}}
.flujo{{display:grid;grid-template-columns:repeat(5,1fr)}}.flujo div{{background:#DDEBE6;color:#0F3B46;padding:7px 12px 7px 20px;clip-path:polygon(0 0,calc(100% - 10px) 0,100% 50%,calc(100% - 10px) 100%,0 100%,10px 50%);font-size:10px;display:flex;gap:6px;align-items:center;min-height:44px}}
.flujo div:first-child{{clip-path:polygon(0 0,calc(100% - 10px) 0,100% 50%,calc(100% - 10px) 100%,0 100%);padding-left:10px}}.flujo div:last-child{{background:#0F3B46;color:#FBF8F2}}.flujo i{{font-family:Mono;font-style:normal;font-size:8px;opacity:.7}}
.cols{{display:grid;grid-template-columns:1.12fr 1fr;gap:10px;flex:1}}.col{{display:flex;flex-direction:column;gap:10px}}
.caja{{background:#fff;border:1px solid #E2DACB;padding:10px 12px}}.caja h2{{font-family:Serif;font-weight:400;font-size:16px;margin-bottom:6px;display:flex;align-items:center;gap:7px}}.caja h2 em{{margin-left:auto;font-family:Mono;font-style:normal;font-size:7.5px;color:#B93A1E;text-transform:uppercase;letter-spacing:.1em}}
s{{text-decoration:none;font-family:Mono;font-size:7px;width:16px;height:16px;border-radius:50%;display:inline-grid;place-items:center;color:#fff;flex:none}}.ia{{background:#1E6F7A}}.tu{{background:#0A1A1F}}.no{{background:#B93A1E}}.din{{background:#FF5B3A}}
ul{{padding-left:13px}}li{{margin-bottom:3px}}table{{width:100%;border-collapse:collapse}}
.tt td{{padding:4px 0;border-top:1px dashed #E2DACB}}.tt td:last-child{{text-align:right;font-family:Mono;font-size:8px;white-space:nowrap}}
.chk{{display:inline-block;width:9px;height:9px;border:1.2px solid #0A1A1F;margin-right:7px;vertical-align:-1px;flex:none}}
.cand{{flex:1;background:#F4EFE6}}.ct th{{text-align:left;font-family:Mono;font-size:7.4px;text-transform:uppercase;letter-spacing:.1em;color:#56676C;padding-bottom:4px}}.ct td{{padding:5px 6px 5px 0;border-top:1px solid #E2DACB;vertical-align:top}}.ct td:first-child{{width:36%;color:#B93A1E;font-weight:600}}
.plan{{border-top:3px solid #FF5B3A}}dl{{display:grid;grid-template-columns:86px 1fr;gap:5px 8px}}dt{{font-family:Mono;font-size:7.4px;text-transform:uppercase;letter-spacing:.1em;color:#56676C;padding-top:2px}}
.op{{display:flex;align-items:flex-end;gap:6px;margin:4px 0 6px}}.op div{{flex:1;font-size:9.2px;color:#56676C;text-align:center}}.op b{{display:block;height:24px;border:1.2px solid #0A1A1F;background:#FBF8F2;margin-bottom:3px}}.op .res b{{border-color:#FF5B3A;border-width:2px}}.op span{{font-family:Serif;font-size:18px;padding-bottom:16px}}.cuenta p{{color:#56676C;font-size:9px}}
.s{{display:flex;gap:8px;align-items:flex-start;padding:4px 0;border-top:1px dashed #E2DACB}}.s i{{width:11px;height:11px;border-radius:50%;flex:none;margin-top:1px}}.v i{{background:#2E9E6B}}.a i{{background:#E8B020}}.r i{{background:#D03A1E}}
.act{{flex:1;background:#0A1A1F;color:#FBF8F2;border-color:#0A1A1F}}.act .chk{{border-color:#FBF8F2}}.ck{{display:flex;padding:4px 0;border-top:1px solid #29393e}}
footer{{display:flex;justify-content:space-between;color:#56676C}}
.port{{gap:12px}}.port h1{{font-size:54px;margin:6px 0 0}}.sub{{font-size:13px;color:#0F3B46;max-width:5.4in}}.port h2{{font-family:Serif;font-weight:400;font-size:19px;margin-top:4px}}
.meta{{background:#0F3B46;color:#FBF8F2;padding:12px 16px;display:flex;justify-content:space-between;align-items:baseline}}.meta b{{font-family:Serif;font-weight:400;font-size:21px}}.meta span{{color:#DDEBE6}}
.leer{{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}}.leer div{{background:#fff;border:1px solid #E2DACB;padding:9px 10px;color:#56676C}}.leer b{{display:block;color:#0A1A1F;margin:5px 0 2px;font-size:10.5px}}
.pres th{{text-align:left;font-family:Mono;font-size:7px;text-transform:uppercase;letter-spacing:.1em;color:#56676C;padding:0 0 5px}}.pres td{{padding:4.5px 0;border-top:1px solid #E2DACB;font-size:11.4px}}.pres td:last-child,.pres th:last-child{{text-align:right;font-family:Mono}}.pres i{{font-family:Mono;font-style:normal;color:#B93A1E;margin-right:9px;font-size:8px}}.pres .v td{{background:#DDEBE6;font-weight:600}}.pres .v td:first-child{{padding-left:6px}}.pres .t td{{border-top:1.5px solid #0A1A1F;font-weight:600}}
.nota{{color:#56676C;font-size:9.5px;margin-top:-6px}}
.llaves{{background:#0A1A1F;color:#FBF8F2;padding:12px 16px;display:grid;grid-template-columns:1.1fr 1.5fr 1.2fr;gap:14px;align-items:center}}.llaves h3{{font-family:Serif;font-weight:400;font-size:18px;margin-top:4px}}.llaves ol{{padding-left:14px}}.llaves p{{color:#DDEBE6}}.llaves .rojo{{color:#FF5B3A}}
.orden{{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;flex:1;align-content:start}}.orden div{{background:#fff;border:1px solid #E2DACB;border-top:3px solid #1E6F7A;padding:8px;font-weight:600}}.orden i{{display:block;font-family:Serif;font-style:normal;font-weight:400;font-size:22px;color:#FF5B3A;line-height:1}}.orden span{{display:block;font-weight:400;color:#56676C;font-size:9.5px;margin-top:2px}}'''
open("plan.html", "w").write(f'<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Swells Lab · Un plan por agente</title><style>{css}</style></head><body>{portada}{"".join(pagina(a) for a in A)}</body></html>')
print("minutos de agentes:", total, "· visitas:", resto)
