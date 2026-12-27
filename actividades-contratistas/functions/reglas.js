// Reglas de auditoría por tipo de documento, dictadas por Jerman (25 al 27 dic 2026).
// Cada documento tiene su propia lista CERRADA de puntos: la IA solo dice si cada uno se cumple,
// con qué cita y en qué página. Los textos que ve el usuario salen de aquí, no de la IA, así que
// no puede inventar criterios. Para cambiar una regla basta con editar este archivo y publicar
// (firebase deploy --only functions).
//
// Punto: { id, nivel, nombre (si cumple), falta (si no cumple), criterio (instrucción para la IA) }
// nivel: "ley" = incumple una exigencia · "mej" = por mejorar.
const p = (id, nivel, nombre, falta, criterio) => ({ id, nivel, nombre, falta, criterio });

// ---------- Puntos que se repiten, con el matiz de cada documento ----------
const encabezado = (nivel = "ley", campos = "código, versión, revisión, fecha y número de página") =>
  p("encabezado", nivel, "Encabezado completo", "Encabezado incompleto",
    `Deben estar estos datos, cada uno por separado: ${campos}. "Versión" y "Revisión" son datos distintos. Un campo con título pero sin valor cuenta como faltante. Un número de página automático cuenta como presente. En el detalle nombra solo los que faltan.`);
const firmaRL = () =>
  p("firma_rl", "ley", "Firma del representante legal", "Falta la firma del representante legal",
    "Debe estar FIRMADO por el representante legal (o por quien la empresa designó para aprobar): firma manuscrita, imagen de firma, timbre con firma o firma electrónica. Un espacio en blanco o solo el nombre escrito es no_cumple. Si hay una firma pero no se sabe de quién es, por_confirmar.");
const firmasERA = () =>
  p("firmas_era", "ley", "Firmas de elaboró, revisó y aprobó", "Faltan firmas de elaboró, revisó o aprobó",
    "Deben estar las tres firmas puestas: quien elaboró, quien revisó y quien aprobó. En el detalle nombra las que faltan.");
const seccionERA = (nivel) =>
  p("seccion_era", nivel, "Sección elaboró, revisó y aprobó", "Falta la sección elaboró, revisó o aprobó",
    "Basta que exista la sección con los tres roles, en cualquier parte del documento. Aquí NO evalúes si están firmadas.");
const cambios = (nivel = "ley") =>
  p("cambios", nivel, "Control de cambios", "Falta el control de cambios",
    "Debe existir una sección o tabla de control de cambios (versión, fecha, descripción del cambio), en cualquier parte del documento.");
const citas = () =>
  p("citas", "ley", "Citas legales vigentes y correctas", "Cita normativa derogada o un artículo que no corresponde",
    "no_cumple si cita el DS 40 como norma vigente (está derogado) o si cita un artículo del DS 44 que no trata de lo que dice el documento, según la lista de artículos. Mencionar el DS 40 solo para decir que fue derogado no es falta. Si no cita ninguna norma, no_aplica.");
const ds44 = (extra = "") =>
  p("ds44", "ley", "Cita el DS 44", "No cita el DS 44 vigente", `Debe mencionar el DS 44 en su marco legal, objetivo o encabezado. ${extra}`.trim());
const fechaVigente = (criterio) => p("vigencia", "ley", "Fecha vigente", "La fecha no está vigente", criterio);
// Jerman, 26 dic: la vigencia se cuenta desde la fecha de cada documento, no por año calendario.
const UN_ANIO = "Calcula la fecha de vencimiento: 12 meses desde la elaboración, revisión o actualización más reciente que muestre el documento (mira también el control de cambios). Si el documento indica una próxima actualización anterior a eso, vence en esa fecha. No cuentes por año calendario: uno de julio de 2026 vence en julio de 2027. Si la fecha de vencimiento ya pasó respecto de hoy, no_cumple; si no, cumple. Usa por_confirmar solo si no se puede calcular (sin fecha, ilegible o con fechas que se contradicen). En el detalle escribe la fecha usada y la de vencimiento.";

export const REGLAS = {
  E04: {
    codigo: "E04", nombre: "Nómina de personal",
    enfoque: "Lo central es verificar que las personas de la nómina sean exactamente las que participan en el proyecto. NO audites aquí el marco legal ni las citas de normas, aunque veas errores.",
    puntos: [
      p("personas", "ley", "Las personas coinciden con el registro del contratista", "Hay personas que no coinciden con el registro del contratista",
        "Compara nombre y RUT de cada persona con la lista PERSONAS REGISTRADAS que se entrega junto al documento. no_cumple si un RUT no coincide con el del registro para esa misma persona. Si aparece alguien que no está en el registro, o falta alguien del registro, por_confirmar (puede haber ingresado o salido del proyecto). Ignora diferencias de tildes, mayúsculas, puntos o segundos nombres. Si no se entrega la lista, por_confirmar. En el detalle nombra a las personas."),
      p("rut", "ley", "RUT de cada trabajador", "Hay trabajadores sin RUT", "Cada persona de la nómina debe tener su RUT."),
      p("cargo", "ley", "Cargo de cada trabajador", "Hay trabajadores sin cargo especificado", "Cada persona debe tener un cargo bien especificado según su rol en el proyecto. Un cargo genérico que no permite saber qué hace es por_confirmar."),
      encabezado(), firmaRL(), cambios(),
    ],
  },
  E05: {
    codigo: "E05", nombre: "Reglamento interno completo (RIOHS)",
    enfoque: "Lo más importante es que el procedimiento de la Ley Karin (Ley 21.643 y su reglamento, DS 21 de 2024) esté bien expresado. En el RIOHS NO se exige código, versión, revisión ni control de cambios. No exijas el Decreto 91 de 2026: no está publicado.",
    puntos: [
      p("karin_procedimiento", "ley", "Ley Karin: cómo y ante quién se denuncia", "Ley Karin: no explica cómo ni ante quién se denuncia", "Debe decir cómo se denuncia (verbal o por escrito) y ante quién. Solo nombrar la ley o copiar sus definiciones es no_cumple."),
      p("karin_investigacion", "ley", "Ley Karin: investigación y plazos", "Ley Karin: no define la investigación o sus plazos", "Debe decir quién investiga y los plazos: 3 días para iniciar la investigación o derivarla a la Dirección del Trabajo, y 30 días para terminarla."),
      p("karin_resguardo", "ley", "Ley Karin: medidas de resguardo", "Ley Karin: faltan medidas de resguardo", "Debe indicar medidas de resguardo para la persona denunciante."),
      p("karin_sanciones", "ley", "Ley Karin: sanciones", "Ley Karin: faltan las sanciones", "Debe indicar las medidas o sanciones que se aplican tras la investigación y su plazo (15 días)."),
      p("karin_terceros", "ley", "Ley Karin: violencia de terceros", "Ley Karin: no trata la violencia de terceros", "Debe decir qué se hace cuando el agresor es un tercero (cliente, usuario, proveedor)."),
      p("karin_prevencion", "ley", "Ley Karin: protocolo de prevención", "Ley Karin: falta el protocolo de prevención", "Debe incluir el protocolo de prevención del acoso sexual, laboral y la violencia en el trabajo (DS 44 art. 58 letra j)."),
      p("jornada", "ley", "Jornada dentro del máximo legal", "La jornada supera el máximo legal", "Jornada ordinaria semanal máxima: 42 horas desde el 26-04-2026 y 40 horas desde el 26-04-2028. Declarar más que el tope vigente hoy es no_cumple. Declarar 40 horas antes de 2028 es válido. Jornadas excepcionales o trabajadores del artículo 22: por_confirmar."),
      p("preambulo", "ley", "Preámbulo", "Falta el preámbulo o está incompleto", "DS 44 art. 58 N°1: objetivo, alcance y mención del artículo 67 de la Ley 16.744."),
      p("disposiciones", "ley", "Disposiciones generales", "Faltan disposiciones generales exigidas por el DS 44", "DS 44 art. 58 N°2: exámenes médicos; notificación e investigación de accidentes; Comité Paritario; responsabilidades de jefaturas; EPP; riesgo grave e inminente; emergencias; reclamos y propuestas. En el detalle nombra lo que falta."),
      p("obligaciones", "ley", "Capítulo de obligaciones", "Falta el capítulo de obligaciones", "DS 44 art. 59."),
      p("prohibiciones", "ley", "Capítulo de prohibiciones", "Falta el capítulo de prohibiciones", "DS 44 art. 60. Debe incluir, entre otras, violencia o acoso y consumo de alcohol y drogas."),
      p("sanciones", "ley", "Sanciones y tope de multa", "Las sanciones faltan o superan el tope", "DS 44 art. 61: amonestación escrita o multa de hasta la cuarta parte (25%) de la remuneración diaria, con reclamo ante la Inspección del Trabajo."),
      p("art154", "ley", "Contenidos del artículo 154 del Código del Trabajo", "Faltan contenidos del artículo 154 del Código del Trabajo", "Turnos y horas de inicio y término, descansos, tipos de remuneración, lugar, día y hora de pago, cargos ante quienes reclamar, normas para menores, igualdad de remuneraciones y procedimiento de reclamo, entre otros. Si el reglamento es solo de higiene y seguridad (menos de 10 trabajadores), no_aplica. Si no se sabe cuántos trabajadores tiene, por_confirmar. En el detalle nombra lo que falta."),
      p("fecha", "mej", "Fecha de vigencia o actualización", "No indica fecha de vigencia o actualización", "Debe indicar desde cuándo rige o cuándo se actualizó."),
      firmaRL(), citas(),
    ],
  },
  E05R: {
    codigo: "E05", nombre: "Respaldos de ingreso del RIOHS (SEREMI y DT)",
    enfoque: "Es el comprobante de haber subido el RIOHS a la web de la SEREMI de Salud y a la de la Dirección del Trabajo (DS 44 art. 57). Se exigen los dos, pero pueden venir en archivos separados.",
    puntos: [
      p("seremi", "ley", "Respaldo de ingreso en la SEREMI de Salud", "Falta el respaldo de ingreso en la SEREMI de Salud", "Debe verse el comprobante de ingreso en la SEREMI de Salud. Si el archivo solo trae el de la Dirección del Trabajo, por_confirmar: el otro puede venir aparte."),
      p("dt", "ley", "Respaldo de ingreso en la Dirección del Trabajo", "Falta el respaldo de ingreso en la Dirección del Trabajo", "Debe verse el comprobante de ingreso en la Dirección del Trabajo. Si el archivo solo trae el de la SEREMI, por_confirmar: el otro puede venir aparte."),
      p("empresa", "ley", "El respaldo es de la empresa auditada", "El respaldo no corresponde a la empresa auditada", "La razón social del comprobante debe ser la de la empresa auditada."),
    ],
  },
  E09: {
    codigo: "E09", nombre: "Matriz de riesgos (MIPER)",
    enfoque: "Se audita estructura, no si los riesgos elegidos son los correctos. La portada y el número de página son opcionales. No exijas hojas de apoyo (glosario, tablas VEP, listado de riesgos, FSCE). Lo que no aplica al rubro no es falta.",
    puntos: [
      encabezado("ley", "código, versión, revisión y fecha"),
      p("procesos", "ley", "Levantamiento de procesos", "Falta el levantamiento de procesos", "Debe existir un levantamiento de procesos, tareas y puestos, con conteo de trabajadores que considere identidad sexogenérica."),
      p("iper_base", "ley", "IPER: proceso, puesto, tarea y rutina", "La IPER no identifica proceso, puesto, tarea o rutina", "Columnas de proceso, puesto de trabajo, tarea y si es rutinaria o no rutinaria."),
      p("iper_personas", "ley", "IPER: cantidad de personas con enfoque de género", "La IPER no cuenta a las personas con enfoque de género", "Conteo de personas por puesto separado por género."),
      p("iper_sensibles", "ley", "IPER: personas especialmente sensibles", "La IPER no considera a personas especialmente sensibles", "Debe EXISTIR la columna o sección de personas sensibles (discapacidad, embarazo, lactancia, adultos mayores, adolescentes) con medidas especiales. Puede estar en blanco o decir N/A."),
      p("iper_peligros", "ley", "IPER: peligros y riesgos por puesto", "La IPER no identifica peligros y riesgos por puesto", "DS 44 art. 7 N°1: peligro, familia, riesgo, código y riesgo específico con su definición."),
      p("iper_evaluacion", "ley", "IPER: evaluación con probabilidad y nivel de riesgo", "La IPER no evalúa probabilidad y nivel de riesgo", "DS 44 art. 7 N°2: probabilidad, consecuencia y valor o nivel de riesgo (VEP), en los grupos seguridad y emergencias, higiénicos, psicosociales y músculo esqueléticos."),
      p("iper_grupos", "ley", "Riesgos ergonómicos, psicosociales, violencia y acoso", "No considera riesgos ergonómicos, psicosociales, violencia o acoso", "DS 44 art. 7: la matriz debe considerarlos. En el detalle nombra los que faltan."),
      p("iper_control", "ley", "IPER: medidas y jerarquía de control", "La IPER no indica medidas o jerarquía de control", "Medidas de control, jerarquía de control y requisito legal asociado."),
      p("iper_responsables", "ley", "IPER: responsables y fechas", "La IPER no indica responsables o fechas", "Responsable de ejecución y responsable de seguimiento, con fechas."),
      p("iper_residual", "ley", "IPER: riesgo residual", "La IPER no evalúa el riesgo residual", "Riesgo residual y su clasificación."),
      p("metodologia", "ley", "Metodología de la Guía Técnica del ISP", "No indica la metodología de la Guía Técnica del ISP", "Debe indicar que usa la Guía Técnica del ISP (versión 3, Resolución 668 de 2025) y la metodología GEMA. Si usa la guía sin decir la versión, por_confirmar."),
      ds44(),
      p("revision_anual", "ley", "Revisada en los últimos 12 meses", "No consta revisión en los últimos 12 meses", `DS 44 art. 7: se revisa al menos cada año. ${UN_ANIO}`),
      seccionERA("ley"), firmaRL(), cambios(), citas(),
    ],
  },
  E10: {
    codigo: "E10", nombre: "Difusión de la matriz de riesgos",
    enfoque: "Es el registro de que los trabajadores conocieron los riesgos de su matriz. No exijas un formato determinado.",
    puntos: [
      encabezado(), firmaRL(),
      p("firma_relator", "ley", "Firma del relator", "Falta la firma del relator", "Quien hizo la difusión debe haber firmado."),
      p("firmas_trabajadores", "ley", "Firma y datos de cada asistente", "Faltan firmas o datos de asistentes", "Cada trabajador asistente debe tener nombre, RUT y firma. En el detalle di cuántos faltan, o quiénes si son pocos."),
      fechaVigente(UN_ANIO),
      ds44("Además debe citar el artículo que corresponde (art. 7, matriz informada a los trabajadores; el art. 15 también es válido). Si nombra el DS 44 sin artículo, no_cumple."),
      citas(),
    ],
  },
  E11: {
    codigo: "E11", nombre: "Procedimiento de trabajo seguro (PTS)",
    enfoque: "Cada PTS trata una actividad distinta. Audita SOLO la estructura y lo que exige el DS 44. No opines sobre si los riesgos, pasos o EPP elegidos son los correctos ni compares con otros PTS.",
    puntos: [
      encabezado(), firmasERA(), firmaRL(), cambios(),
      p("peligros", "ley", "Peligros y medidas de control de la actividad", "Faltan los peligros y medidas de control de la actividad", "Debe existir la sección con contenido, referida a la actividad del PTS."),
      p("epp", "ley", "EPP exigido para la actividad", "No indica el EPP exigido para la actividad", "Debe existir la sección con contenido."),
      p("emergencia", "ley", "Emergencias y riesgo grave e inminente", "Falta el plan de emergencia o qué hacer ante riesgo grave e inminente", "Debe tratar las dos cosas (DS 44 arts. 18 y 19). En el detalle di cuál falta."),
      p("marco", "ley", "Referencias: DS 44 y Ley 16.744", "Las referencias no incluyen el DS 44 o la Ley 16.744", "Debe citar ambos. Si el PTS trata convivencia, acoso o violencia, también la Ley 21.643. En el detalle nombra los que faltan."),
      citas(),
    ],
  },
  E13: {
    codigo: "E13", nombre: "Estudio de EPP por cargo",
    enfoque: "Define qué EPP necesita cada cargo. No exijas un formato determinado, sí estos contenidos mínimos.",
    puntos: [
      encabezado(),
      p("empresa", "ley", "Datos de la empresa", "Datos de la empresa incompletos", "Razón social, RUT, representante legal, teléfono, correo y mutualidad. En el detalle nombra los que faltan."),
      firmasERA(), firmaRL(),
      p("epp_cargo", "ley", "EPP descritos por cargo", "No describe los EPP por cargo", "Debe listar los EPP separados por cargo."),
      p("certificacion", "ley", "Norma o certificación ISP de cada EPP", "Hay EPP sin norma o certificación ISP", "DS 44 art. 13: cada EPP debe indicar norma, certificación o registro ISP. Un texto de relleno como \"[Cert. ISP]\" cuenta como faltante."),
      p("marco", "ley", "Marco legal: DS 44, DS 594 y Ley 16.744", "Marco legal incompleto", "Debe citar los tres. En el detalle nombra los que faltan."),
      cambios(), citas(),
    ],
  },
  E15: {
    codigo: "E15", nombre: "Listado de equipos y maquinarias",
    enfoque: "Inventario de vehículos, maquinaria, equipos y herramientas. Una categoría vacía porque la empresa no la usa no es falta.",
    puntos: [encabezado(), fechaVigente(UN_ANIO), firmasERA(), firmaRL(), cambios()],
  },
  E16: {
    codigo: "E16", nombre: "Programa anual de capacitación",
    enfoque: "Hay capacitaciones GENERALES (exigibles a toda empresa) y ESPECÍFICAS (según el riesgo del rubro: altura, riesgos eléctricos, conducción y otras). Exige siempre las generales; las específicas, solo si el documento muestra que aplican. No cruces fechas ni meses con otros documentos ni evalúes si algo se hizo en el mes previsto.",
    puntos: [
      encabezado(),
      fechaVigente("Debe ser el programa del año en curso según la fecha de hoy. Un programa del año siguiente también es válido. Uno de un año anterior es no_cumple."),
      firmasERA(), firmaRL(),
      p("acciones", "ley", "Capacitaciones a realizar", "No muestra las capacitaciones a realizar", "Debe listar las capacitaciones planificadas."),
      p("generales", "ley", "Capacitaciones generales", "Faltan capacitaciones generales", "Deben estar: uso y cuidado de EPP, uso de extintores y Ley Karin. En el detalle nombra las que faltan."),
      p("art16", "ley", "Capacitación del art. 16: 8 horas y cada 2 años como máximo", "La capacitación del art. 16 no indica 8 horas o su repetición cada 2 años", "DS 44 art. 16: curso de al menos 8 horas que se repite en un plazo de hasta 2 años. Si solo se hace al ingreso, o no indica duración, no_cumple. En el detalle di qué falta."),
      p("especificas", "mej", "Capacitaciones específicas del rubro", "Faltan capacitaciones específicas del rubro", "Solo si el documento muestra un riesgo propio del rubro sin capacitación asociada: por_confirmar. Si no se puede saber, no_aplica."),
      ds44(), citas(),
    ],
  },
  E17: {
    codigo: "E17", nombre: "Programa anual de prevención",
    enfoque: "No cruces fechas ni meses con el programa de capacitación ni evalúes si algo se hizo en el mes previsto. Lo que no aplica al rubro (por ejemplo ruido o conducción) no es falta.",
    puntos: [
      encabezado(),
      fechaVigente("Debe ser el programa del año en curso según la fecha de hoy. Un programa del año siguiente también es válido. Uno de un año anterior es no_cumple."),
      firmasERA(), firmaRL(),
      p("actividades", "ley", "Actividades, plazos y responsables", "Faltan actividades, plazos o responsables", "DS 44 art. 8: medidas o actividades, plazos y responsables de su ejecución. En el detalle di qué falta."),
      p("alcohol", "ley", "Prevención de alcohol y drogas", "No incluye actividades de prevención de alcohol y drogas", "DS 44 art. 8: exigido siempre."),
      p("vida_sana", "ley", "Vida y alimentación saludables", "No incluye actividades de vida y alimentación saludables", "DS 44 art. 8: exigido siempre."),
      p("conduccion", "ley", "Prevención en conducción de vehículos", "No incluye actividades de prevención en conducción", "DS 44 art. 8: solo si la empresa conduce vehículos motorizados. Si el documento no permite saberlo, por_confirmar."),
      p("contenido", "ley", "Actividades preventivas mínimas", "Faltan actividades preventivas mínimas", "Revisión y difusión de la matriz, elaboración y difusión de PTS, información de riesgos (IRL), capacitación en uso de EPP, capacitación Ley Karin, protocolo psicosocial (CEAL-SM), revisión del RIOHS, inspecciones y reuniones de seguridad. PREXOR (ruido) y TMERT (músculo esquelético) solo si aplican al rubro. En el detalle nombra las que faltan."),
      p("art16", "ley", "Capacitación del art. 16: 8 horas y cada 2 años como máximo", "La capacitación del art. 16 no indica 8 horas o su repetición cada 2 años", "DS 44 art. 16: curso de al menos 8 horas que se repite en un plazo de hasta 2 años. Si solo se hace al ingreso, o no indica duración, no_cumple. En el detalle di qué falta."),
      ds44(), citas(),
    ],
  },
  T04: {
    codigo: "T04", nombre: "IRL de un trabajador",
    enfoque: "Se audita la ESTRUCTURA y lo que exige el DS 44 art. 15. No compares riesgos, productos ni textos con otras empresas. Una sección ausente o vacía porque no aplica al rubro o cargo no es falta; si dudas, por_confirmar. No exijas un orden ni títulos determinados. Una IRL recortada o genérica no cumple.",
    puntos: [
      ds44("Se espera el artículo 15. Un documento basado en el DS 40 (ODI o \"derecho a saber\") no cumple."),
      p("lugar", "ley", "Características del lugar de trabajo", "No describe el lugar de trabajo", "Art. 15 N°1: espacio de trabajo, condiciones ambientales, orden y aseo."),
      p("maquinas", "ley", "Máquinas y herramientas", "No informa máquinas y herramientas", "Art. 15 N°1 letra d. Si el cargo no permite saber si las usa, por_confirmar."),
      p("riesgos", "ley", "Riesgos del cargo y medidas preventivas", "No detalla los riesgos del cargo ni sus medidas", "Art. 15 N°2. Una frase general como \"fue informado de los riesgos\" es no_cumple."),
      p("emergencias", "ley", "Riesgos de emergencias", "No informa riesgos de emergencias", "Art. 15 N°2: riesgos y medidas ante emergencias, catástrofes y desastres."),
      p("pts", "ley", "Procedimientos de trabajo seguro", "No nombra procedimientos de trabajo seguro", "Art. 15 N°3."),
      p("productos", "ley", "Productos y sustancias", "No informa productos y sustancias", "Art. 15 N°4. Si el cargo no manipula sustancias, no_aplica; si no se puede saber, por_confirmar."),
      p("trabajador", "ley", "Datos del trabajador", "Datos del trabajador incompletos", "Nombre, RUT y cargo. En el detalle nombra los que faltan."),
      p("empresa", "mej", "Datos de la empresa", "Datos de la empresa incompletos", "Razón social y RUT de la empresa."),
      firmaRL(),
      p("firma_trabajador", "ley", "Sección de firma del trabajador", "Falta la sección de firma del trabajador", "Basta que exista la sección de firma del trabajador. Aquí NO evalúes si está firmada."),
      p("relator", "mej", "Sección de firma del relator", "Falta la sección de firma del relator", "Basta que exista la sección para quien informó los riesgos."),
      p("contacto", "mej", "Contacto de emergencia", "Falta el contacto de emergencia", "Persona o teléfono de contacto en caso de emergencia."),
      p("normas", "mej", "Normas generales", "Faltan las normas generales", "Normas generales de seguridad u obligaciones del trabajador."),
      encabezado("mej"), seccionERA("mej"), cambios("mej"), citas(),
    ],
  },
  T05: {
    codigo: "T05", nombre: "Entrega del RIOHS al trabajador",
    enfoque: "Es solo el acta de entrega, no el reglamento. El control de cambios es OPCIONAL: no lo menciones.",
    puntos: [
      p("firmas_trabajadores", "ley", "Firma y datos de cada trabajador", "Faltan firmas o datos de trabajadores", "Cada trabajador que recibió el reglamento debe tener nombre, RUT, cargo, fecha y firma. En el detalle di cuántos faltan, o quiénes si son pocos."),
      firmaRL(),
      fechaVigente("La fecha de entrega debe existir y ser igual o posterior a la versión vigente del RIOHS que indica el documento. Si no indica la versión o su fecha, por_confirmar."),
      p("marco", "ley", "Marco legal de la entrega", "Marco legal incompleto", "Debe citar el artículo 156 del Código del Trabajo (entrega gratuita) o un rango que lo incluya, y la Ley 21.643 (Ley Karin). En el detalle nombra lo que falta."),
      encabezado("mej"), citas(),
    ],
  },
  T06: {
    codigo: "T06", nombre: "Entrega de EPP al trabajador",
    enfoque: "Cada empresa usa su propio formato: no exijas secciones ni columnas determinadas. La declaración de \"haber sido capacitado\" no reemplaza el registro de capacitación (T09), pero eso no se audita aquí.",
    puntos: [
      p("firma_trabajador", "ley", "Firma del trabajador", "Falta la firma del trabajador", "Debe estar FIRMADO por el trabajador. Un espacio en blanco es no_cumple."),
      firmaRL(), encabezado(),
      p("identificacion", "ley", "Empresa y trabajador identificados", "No identifica a la empresa o al trabajador", "Razón social de la empresa; nombre, RUT y cargo del trabajador. Un campo sin rellenar cuenta como faltante."),
      p("epp", "ley", "EPP entregados descritos", "No describe los EPP entregados", "Debe decir qué EPP se entregaron."),
      fechaVigente("Compara cada fecha de entrega con la fecha de hoy. Más de 12 meses es no_cumple. Excepción: EPP de mayor duración, como el arnés de altura (2 o 3 años según su checklist de inspección): por_confirmar y pide el checklist. Sin fecha de entrega, no_cumple."),
      p("acordes", "ley", "EPP acordes al rubro y al cargo", "Los EPP no calzan con el rubro o el cargo", "Solo si es evidente que falta un EPP básico para el cargo es no_cumple. Ante la duda, o si no se indica el cargo, por_confirmar."),
      p("marco", "ley", "Marco legal: DS 594, art. 184, DS 44 y Ley 16.744", "Marco legal incompleto", "Debe citar los cuatro: DS 594, artículo 184 del Código del Trabajo, DS 44 y Ley 16.744. En el detalle nombra los que faltan."),
      p("gratuito", "ley", "Entrega sin costo para el trabajador", "Cobra el EPP al trabajador", "no_cumple solo si el documento dice que el EPP se cobra o descuenta (DS 44 art. 13). Si no dice nada, no_aplica."),
      p("detalle_epp", "mej", "Detalle de cada EPP", "Falta detalle de los EPP", "Talla, cantidad, marca o modelo, N° de certificación ISP y motivo de entrega o recambio. En el detalle nombra lo que falta."),
      cambios("mej"), citas(),
    ],
  },
};

// Lista fija de artículos del DS 44 (texto oficial) para revisar las citas sin depender de la
// memoria de la IA.
export const ARTICULOS_DS44 = `4 obligaciones de la entidad empleadora · 5 obligaciones de las personas trabajadoras · 7 matriz de identificación de peligros y evaluación de riesgos (y su difusión) · 8 programa de trabajo preventivo · 9 prelación de las medidas preventivas · 10 máquinas, equipos y elementos de trabajo · 11 personas especialmente sensibles · 12 protección colectiva · 13 elementos de protección personal (entrega, certificación y capacitación en su uso) · 14 evaluación del programa · 15 información de los riesgos laborales (IRL) · 16 capacitación en prevención de riesgos (8 horas, cada 2 años como máximo) · 17 consulta y participación · 18 riesgo grave e inminente · 19 plan de emergencias, catástrofes o desastres · 20 coordinación entre empresas · 21 estructura preventiva · 22 sistema de gestión (incluye política) · 23 a 49 Comité Paritario (el 31 son los requisitos de los representantes de la empresa en el Comité) · 50 a 55 Departamento de Prevención de Riesgos · 56 a 61 Reglamento Interno (56 entrega de un ejemplar, 57 ingreso en SEREMI y DT, 58 contenido, 59 obligaciones, 60 prohibiciones, 61 sanciones) · 62 mapas de riesgos · 64 sistema de gestión en empresas de hasta 25 personas · 65 encargado de prevención · 66 delegado de seguridad · 67 a 70 vigilancia de la salud · 71 investigación de siniestros · 72 a 75 registros y estadísticas · 76 y 77 organismos administradores y fiscalización`;
