// Fórmulas de gancho del estudio de LinkedIn (002, FR-013, research R6).
//
// F1 a F20 son una adaptación al español de las fórmulas de `references/hook-formulas.md` de la skill
// linkedin-marketing, de Sergey Bulaev, publicada con licencia MIT (Copyright (c) 2026 Sergey Bulaev; el texto
// completo de la licencia está en el LICENSE de esa skill). Se resumieron y tradujeron; los ejemplos son propios.
// F21 y todos los ejemplos en español e inglés se escribieron para este proyecto (constitución 1.1.0).

/** Lo que la fórmula suele conseguir: comentarios, compartidos, reacciones o guardados. */
export type FormulaGoal = "comments" | "reposts" | "likes" | "saves";

export interface HookFormula {
  readonly id: string;
  readonly name: string;
  readonly purpose: string;
  readonly template: string;
  readonly exampleEs: string;
  readonly exampleEn: string;
  readonly trap: string;
  readonly goal: FormulaGoal;
}

export const HOOK_FORMULAS: readonly HookFormula[] = [
  {
    id: "F1",
    name: "Anáfora del riesgo",
    purpose: "Repetir una misma estructura para mostrar un riesgo que crece línea a línea.",
    template: "{Algo} puede {quitarte X}. {Otra cosa} puede {quitarte Y}. … No eres dueño de {Z}.",
    exampleEs:
      "LinkedIn puede ocultar tu perfil mañana. Un reclutador puede no abrir tu CV. No eres dueño de tu alcance.",
    exampleEn:
      "A platform can hide your profile tomorrow. A recruiter can skip your CV. You don't own your reach.",
    trap: "Es tu único recurso de repetición del post; no lo mezcles con listas de tres ni contrastes.",
    goal: "comments",
  },
  {
    id: "F2",
    name: "Obituario de una práctica",
    purpose:
      "Anunciar que una forma de hacer algo murió y qué la reemplaza, para quitar culpa a quien se quedó atrás.",
    template:
      "Q.E.P.D. {práctica} ({años}). La mató {cambio concreto}. Lo que funciona ahora: {nuevo enfoque}.",
    exampleEs:
      "Q.E.P.D. el CV de dos páginas para todo (2010 a 2025). Lo mató el filtro automático. Ahora gana el CV por vacante.",
    exampleEn:
      "R.I.P. the one-size-fits-all resume (2010 to 2025). Automated screening killed it. Tailored resumes win now.",
    trap: "Sin el dato del cambio que la mató, suena a opinión exagerada.",
    goal: "reposts",
  },
  {
    id: "F3",
    name: "Giro de un año a otro",
    purpose: "Contrastar dónde estabas hace un año con dónde estás hoy, con cifras.",
    template:
      "Hace un año: {situación con número}. Hoy: {situación con número}. Lo que cambió: {una decisión}.",
    exampleEs:
      "Hace un año: cero entrevistas en tres meses. Hoy: tres entrevistas en dos semanas. Cambié cómo elijo a qué aplicar.",
    exampleEn:
      "A year ago: zero interviews in three months. Today: three in two weeks. I changed how I pick what to apply to.",
    trap: 'No abras con la frase de puente "esto es lo que cambió": pon la cifra en la primera línea.',
    goal: "comments",
  },
  {
    id: "F4",
    name: "Confesión con fecha",
    purpose:
      "Contar un error o una incomodidad real, con fecha y costo, para ganarte la confianza del lector.",
    template: "El {fecha} {hice algo incómodo}. Me costó {cifra}. Esto aprendí: {lección concreta}.",
    exampleEs:
      "El 14 de octubre dejé de aplicar a ciegas. Llevaba 63 solicitudes sin respuesta. Ahora aplico a 5 por semana.",
    exampleEn:
      "On October 14 I stopped blind applying. I had sent 63 applications with no reply. Now I send 5 a week.",
    trap: 'No anuncies la honestidad ("seré sincero"): di directamente el hecho incómodo y su cifra.',
    goal: "comments",
  },
  {
    id: "F5",
    name: "Afirmación que se prueba sola",
    purpose: "Hacer una afirmación que los comentarios de los lectores terminan comprobando.",
    template: "Apuesto a que {afirmación}. Si me equivoco, dímelo en los comentarios: {cómo comprobarlo}.",
    exampleEs:
      "Apuesto a que tu última oferta llegó por un contacto y no por un portal. Cuéntame cuál fue la tuya.",
    exampleEn: "I bet your last offer came through a person, not a job board. Tell me which one it was.",
    trap: "Si la afirmación no se puede comprobar, se vuelve una pregunta vacía.",
    goal: "comments",
  },
  {
    id: "F6",
    name: "Recurso a cambio de comentario",
    purpose: "Ofrecer algo útil y real a quien comente una palabra.",
    template: 'Armé {recurso concreto} con {lo que contiene}. Comenta "{palabra}" y te lo mando.',
    exampleEs:
      'Armé la plantilla con la que reescribo mi CV para cada vacante. Comenta "plantilla" y te la comparto.',
    exampleEn:
      'I put together the template I use to rewrite my resume for each role. Comment "template" and I\'ll share it.',
    trap: "Solo funciona si el recurso existe y vale la pena; si no, se nota y baja tu credibilidad.",
    goal: "comments",
  },
  {
    id: "F7",
    name: "Cuentas con cifras exactas",
    purpose: "Mostrar números exactos, no redondeados, que se sienten como contabilidad real.",
    template: "{Cifra exacta} en {periodo}. Así se repartió: {cifra} en {x}, {cifra} en {y}.",
    exampleEs:
      "Gasté US$4.37 en buscar empleo este mes: US$3.12 en lecturas de portales y US$1.25 en la IA del ranking.",
    exampleEn:
      "I spent $4.37 on my job search this month: $3.12 on job board data and $1.25 on the ranking AI.",
    trap: 'Las cifras redondas ("unos 5 dólares") pierden el efecto; usa la exacta.',
    goal: "saves",
  },
  {
    id: "F8",
    name: "De pagado a gratis",
    purpose: "Regalar algo por lo que alguien pagaría, con nombre y pasos.",
    template: "Por {servicio} me cobraban {precio}. Aquí va gratis: {nombre del método} en {n} pasos.",
    exampleEs:
      "Una asesoría para mejorar mi perfil me costaba 2,000 pesos. Aquí va gratis lo que me enseñaron, en 4 pasos.",
    exampleEn: "A profile review cost me $100. Here is what I learned from it, free, in 4 steps.",
    trap: "Si los pasos son genéricos, el contraste con el precio se vuelve en tu contra.",
    goal: "saves",
  },
  {
    id: "F9",
    name: "Hueco de curiosidad",
    purpose: "Abrir con algo incompleto que obliga a seguir leyendo, y resolverlo pronto.",
    template: "{Situación concreta e inesperada}. No era lo que yo creía. {Resolución en la línea 2 o 3}.",
    exampleEs:
      "Un reclutador me rechazó por tener demasiada experiencia. No era lo que creía: el puesto era de otro nivel.",
    exampleEn:
      "A recruiter turned me down for having too much experience. It wasn't what I thought: the role was a different level.",
    trap: "Si tardas en resolver el misterio, el lector se siente engañado; dale la respuesta en las primeras líneas.",
    goal: "comments",
  },
  {
    id: "F10",
    name: "Contrario con pruebas",
    purpose: "Llevar la contraria a una idea popular y sostenerla con hechos.",
    template:
      "Todos dicen {idea popular}. Yo no estoy de acuerdo. {Prueba 1}. {Prueba 2}. ¿De qué lado estás?",
    exampleEs:
      "Todos dicen que hay que aplicar a muchas vacantes. Yo no. Con 5 bien elegidas por semana conseguí más entrevistas.",
    exampleEn:
      "Everyone says apply to as many jobs as you can. I disagree. Five well-picked roles a week got me more interviews.",
    trap: "Ser contrario sin pruebas es solo provocar; cada afirmación necesita su dato.",
    goal: "comments",
  },
  {
    id: "F11",
    name: "Empezar en el momento difícil",
    purpose: "Abrir en el punto más intenso de una historia real, sin introducción.",
    template: "{Frase del momento exacto}. {Qué sentiste}. {Qué pasó después}.",
    exampleEs:
      "Me llamaron a las 9 de la noche para decirme que no. Colgué y cerré la laptop. Al día siguiente cambié de estrategia.",
    exampleEn:
      "They called me at 9 p.m. to say no. I hung up and closed the laptop. The next day I changed my approach.",
    trap: "La emoción tiene que ser real y concreta; la fabricada se nota en seguida.",
    goal: "likes",
  },
  {
    id: "F12",
    name: "Dar permiso al lector",
    purpose: "Darle al lector permiso de sentir o hacer algo que le cuesta.",
    template: "Está bien si {situación difícil}. {Por qué está bien, con tu caso}.",
    exampleEs:
      "Está bien si llevas meses sin respuesta. A mí me pasó medio año, y no era por falta de talento.",
    exampleEn:
      "It's okay if you've gone months without a reply. It happened to me for half a year, and it wasn't about talent.",
    trap: "Sin tu experiencia concreta suena a frase motivacional.",
    goal: "comments",
  },
  {
    id: "F13",
    name: "Mala noticia que resulta buena",
    purpose: "Empezar con algo que parece una pérdida y revelar que es una mejora.",
    template: "Dejé {algo valioso}. {Pausa}. Fue lo mejor que hice porque {resultado}.",
    exampleEs:
      "Dejé de usar los portales grandes. Fue lo mejor que hice: el portal propio me ahorra 6 horas por semana.",
    exampleEn:
      "I stopped using the big job boards. Best decision I made: my own portal saves me 6 hours a week.",
    trap: "Si la mala noticia es falsa o exagerada, el lector se siente manipulado.",
    goal: "likes",
  },
  {
    id: "F14",
    name: "Agradecimiento con nombre",
    purpose: "Agradecer públicamente a personas reales por algo concreto que hicieron.",
    template: "Gracias, {nombre}, por {acción concreta}. Por eso {resultado}.",
    exampleEs:
      "Gracias, Laura, por revisar mi CV a las 11 de la noche. Por tus comentarios pasé a la segunda entrevista.",
    exampleEn:
      "Thank you, Laura, for reviewing my resume at 11 p.m. Your notes got me to the second interview.",
    trap: "Sin la acción concreta parece un saludo genérico; nombra qué hizo.",
    goal: "reposts",
  },
  {
    id: "F15",
    name: "Explicado para niños",
    purpose: "Simplificar algo técnico o confuso en pasos que cualquiera entienda.",
    template: "{Tema complicado}, explicado simple: 1. {paso}. 2. {paso}. 3. {paso}.",
    exampleEs:
      "Cómo funciona un filtro de CV, explicado simple: 1. Busca palabras de la vacante. 2. Las cuenta. 3. Ordena.",
    exampleEn:
      "How a resume filter works, simply: 1. It looks for words from the posting. 2. It counts them. 3. It ranks.",
    trap: "No subestimes al lector; simple no es infantil.",
    goal: "saves",
  },
  {
    id: "F16",
    name: "Humildad sin título",
    purpose: "Mostrar el lado humano detrás de un cargo o un logro.",
    template: "{Título o logro}, y aun así {algo humano y concreto}.",
    exampleEs:
      "Diez años programando en Java, y aun así la semana pasada tardé dos horas en un error de una sola línea.",
    exampleEn: "Ten years writing Java, and last week I still spent two hours on a one-line bug.",
    trap: "Si suena a falsa modestia, pierde el efecto; elige algo de verdad pequeño.",
    goal: "likes",
  },
  {
    id: "F17",
    name: "Comparación controlada",
    purpose: "Contar dos situaciones que difieren en una sola cosa, para que la conclusión sea evidente.",
    template:
      "Mismo {contexto}, misma {variable}. Solo cambié {una cosa}. Resultado: {antes} contra {después}.",
    exampleEs: "Mismo CV, mismas vacantes. Solo cambié el primer párrafo. Resultado: 1 respuesta contra 7.",
    exampleEn: "Same resume, same roles. I only changed the first paragraph. Result: 1 reply versus 7.",
    trap: "Si cambiaron varias cosas a la vez, la comparación deja de probar algo.",
    goal: "comments",
  },
  {
    id: "F18",
    name: "Ni una ni otra",
    purpose: "Descartar las dos respuestas obvias y proponer una tercera.",
    template: "¿{Opción A} o {opción B}? Ninguna. {Opción C con su razón}.",
    exampleEs:
      "¿Aplicar a todo o esperar al puesto perfecto? Ninguna: elige 5 vacantes por semana con criterio.",
    exampleEn:
      "Apply to everything or wait for the perfect role? Neither: pick five roles a week on purpose.",
    trap: "La tercera opción tiene que ser concreta, no un punto medio vago.",
    goal: "reposts",
  },
  {
    id: "F19",
    name: "De la anécdota a la evidencia",
    purpose: "Partir de algo que notaste y respaldarlo con datos.",
    template: "Noté {algo personal}. Revisé los datos: → {dato 1} → {dato 2} → {dato 3}.",
    exampleEs:
      "Noté que me llamaban más los martes. Revisé mis 63 solicitudes: 9 de 12 respuestas llegaron en martes.",
    exampleEn:
      "I noticed more calls on Tuesdays. I checked my 63 applications: 9 of 12 replies came on a Tuesday.",
    trap: "Los datos tienen que ser tuyos o con fuente; inventarlos destruye el post.",
    goal: "saves",
  },
  {
    id: "F20",
    name: "Curvas que se separan",
    purpose: "Mostrar dos caminos que se alejan con el tiempo y cerrar con una frase que se recuerde.",
    template:
      "{Enfoque A} se ve igual al principio que {enfoque B}. Al año, {A} {resultado} y {B} {resultado}.",
    exampleEs:
      "Aplicar a ciegas y aplicar con criterio se ven igual la primera semana. A los tres meses, uno cansa y el otro abre puertas.",
    exampleEn:
      "Blind applying and careful applying look the same in week one. Three months later, one burns you out and one opens doors.",
    trap: "Funciona mejor como cierre; si abres con ella, el lector no tiene contexto.",
    goal: "reposts",
  },
  {
    id: "F21",
    name: "Evidencia de proyecto",
    purpose: "Mostrar un resultado medible de algo que construiste, con la cifra en la primera línea.",
    template:
      "{Cifra del resultado} con {lo que construiste}. Cómo: {decisión técnica}. Qué aprendí: {lección}.",
    exampleEs:
      "215 vacantes calificadas en 6 minutos con un portal que hice en Java. Cómo: lotes de 50. Qué aprendí: medir antes.",
    exampleEn:
      "215 job posts ranked in 6 minutes with a portal I built in Java. How: batches of 50. Lesson: measure first.",
    trap: "Sin la cifra real del resultado, es solo un anuncio de tu proyecto.",
    goal: "saves",
  },
];

export function formulaById(id: string): HookFormula | undefined {
  return HOOK_FORMULAS.find((f) => f.id === id);
}
