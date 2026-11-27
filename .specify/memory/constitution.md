<!--
Sync Impact Report
- Version change: (plantilla sin versión) → 1.0.0
- Principios definidos (antes eran marcadores de plantilla):
  - [PRINCIPLE_1_NAME] → I. TDD obligatorio (NO NEGOCIABLE)
  - [PRINCIPLE_2_NAME] → II. TypeScript estricto
  - [PRINCIPLE_3_NAME] → III. Cero frameworks pesados
  - [PRINCIPLE_4_NAME] → IV. Código limpio
  - [PRINCIPLE_5_NAME] → V. Simplicidad primero
- Secciones agregadas: Restricciones técnicas; Flujo de desarrollo y puertas de calidad
- Secciones eliminadas: ninguna
- Plantillas dependientes (no modificadas por este comando; leen la constitución al usarse):
  - .specify/templates/plan-template.md — su "Constitution Check" debe verificar los principios I–V
  - .specify/templates/tasks-template.md — las tareas de prueba van antes de las de implementación
  - .specify/templates/spec-template.md — sin cambios requeridos
- TODOs diferidos: ninguno
- Nota: este informe es material temporal de revisión; elimínalo antes de confirmar el archivo.
-->

# Job Search Constitution

## Core Principles

### I. TDD obligatorio (NO NEGOCIABLE)

- Todo código de producción MUST nacer de una prueba que falla antes: rojo → verde → refactor.
- Ninguna tarea de implementación puede empezar sin que exista y se haya visto fallar la prueba
  que la cubre; un cambio sin prueba que lo justifique se rechaza.
- Corregir un error MUST empezar con una prueba que lo reproduzca.
- Las pruebas MUST ser deterministas: sin red, reloj ni azar reales; estos se inyectan o se
  simulan.
- La suite completa MUST pasar antes de integrar cualquier cambio.

Razón: las pruebas escritas primero fijan el comportamiento esperado, permiten refactorizar sin
miedo y documentan el sistema de forma ejecutable.

### II. TypeScript estricto

- Todo el código de producción y de pruebas MUST estar escrito en TypeScript.
- El compilador MUST correr en modo `strict`, con `noImplicitAny`, `strictNullChecks` y
  `noUncheckedIndexedAccess` activos.
- `any` está prohibido; `@ts-ignore` y `@ts-expect-error` solo se permiten con un comentario que
  explique por qué y en qué condición se retira.
- Los datos externos (archivos, respuestas HTTP, entradas del usuario) MUST validarse en la
  frontera antes de tratarse como tipos confiables.
- La verificación de tipos sin errores es una puerta de calidad, igual que las pruebas.

Razón: los tipos estrictos detectan errores antes de ejecutar y hacen explícitos los contratos
entre módulos.

### III. Cero frameworks pesados

- Se prohíben frameworks que imponen arquitectura, ciclo de vida o inyección de dependencias
  propia (por ejemplo Angular, NestJS, Next.js, React con su ecosistema completo, ORMs completos).
- Se prefiere la biblioteca estándar de la plataforma y APIs nativas (`fetch`, módulos ES, el
  sistema de archivos) antes que cualquier dependencia.
- Una dependencia de producción nueva MUST justificarse por escrito en el plan: qué resuelve, por
  qué no basta lo nativo, su tamaño y número de dependencias transitivas.
- Las herramientas de desarrollo (compilador, ejecutor de pruebas, linter) MUST ser ligeras y
  reemplazables.

Razón: menos dependencias implican menos superficie de ataque, actualizaciones más simples y un
código que se entiende sin conocer un framework.

### IV. Código limpio

- Nombres descriptivos y en un solo idioma por proyecto; nada de abreviaturas crípticas.
- Funciones pequeñas con una sola responsabilidad; como guía, una función que no cabe en una
  pantalla o tiene más de tres niveles de anidamiento debe dividirse.
- La lógica de negocio MUST ser pura y estar separada de la E/S (red, archivos, consola), que se
  aísla en adaptadores delgados.
- Sin código muerto, sin código comentado y sin duplicación copiada-pegada.
- Los comentarios explican el porqué, no el qué; el qué lo dice el código.
- Formato y linter automáticos, sin advertencias pendientes.

Razón: el código se lee mucho más de lo que se escribe; la claridad reduce errores y el costo de
cambiarlo.

### V. Simplicidad primero

- Se implementa solo lo que pide una especificación aprobada (YAGNI).
- Ante dos soluciones válidas se elige la más simple; cualquier complejidad adicional MUST
  justificarse en la tabla de seguimiento de complejidad del plan.
- Nada de abstracciones especulativas: una interfaz o capa nueva necesita al menos dos usos
  reales o una necesidad clara de pruebas.

Razón: la simplicidad mantiene el sistema comprensible y hace que los principios I–IV sean
sostenibles.

## Restricciones técnicas

- Lenguaje: TypeScript en modo estricto sobre un entorno de ejecución en versión LTS soportada.
- Módulos ES nativos; sin empaquetadores salvo que el plan lo justifique.
- Ejecutor de pruebas ligero (el nativo de la plataforma o uno equivalente de bajo peso); la
  elección se documenta en el plan.
- Cobertura de líneas y ramas de la lógica de negocio de al menos 90 %; la cobertura no sustituye
  a TDD, solo lo verifica.
- Secretos y credenciales MUST venir de variables de entorno o del gestor del sistema; nunca en el
  código ni en el repositorio.
- Las dependencias se fijan a versiones exactas con archivo de bloqueo versionado.

## Flujo de desarrollo y puertas de calidad

- Cada cambio sigue el ciclo de Spec Kit: especificación → plan → tareas → implementación.
- En tareas, cada historia ordena primero sus pruebas y después la implementación que las hace
  pasar.
- Puertas antes de integrar un cambio, en este orden: verificación de tipos sin errores, linter
  sin advertencias, suite de pruebas completa en verde y cobertura mínima cumplida.
- La revisión de cada cambio MUST confirmar que hubo una prueba en rojo antes del código, que no
  se agregaron dependencias sin justificar y que no se introdujo `any`.
- Los commits son pequeños y cada uno deja el proyecto compilando y con pruebas en verde.

## Governance

- Esta constitución prevalece sobre cualquier otra práctica o guía del proyecto.
- Toda enmienda MUST documentarse en este archivo con su motivo, actualizar la versión y, si
  invalida código existente, incluir un plan de migración.
- Versionado semántico de la constitución: MAJOR al eliminar o redefinir un principio de forma
  incompatible; MINOR al agregar un principio o sección o ampliar materialmente una guía; PATCH
  para aclaraciones y redacción.
- Cada plan MUST pasar el "Constitution Check" antes de la fase de diseño y volver a pasarlo
  después; cualquier excepción se registra con su justificación en la tabla de complejidad.
- El cumplimiento se revisa en cada revisión de código y al cerrar cada funcionalidad.

**Version**: 1.0.0 | **Ratified**: 2026-11-26 | **Last Amended**: 2026-11-26
