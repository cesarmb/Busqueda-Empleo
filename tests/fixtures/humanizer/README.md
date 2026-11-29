# Corpus del humanizador (002, SC-002)

Textos para la prueba de aceptación `tests/acceptance/humanizer-corpus.test.ts`: al menos 8 de cada 10 textos
generados por IA deben quedar bajo 70, y al menos 8 de cada 10 escritos por personas en 70 o más.

| Carpeta | Qué contiene | Fuente |
|---|---|---|
| `es/ai/`, `en/ai/` | 5 y 5 posts de LinkedIn generados por IA, sin editar | Escritos por Claude (Anthropic) el 2026-11-29 con el estilo típico de un post generado por IA, para este proyecto. Uso libre en el proyecto. |
| `es/human/`, `en/human/` | 5 y 5 posts escritos por personas | Pendiente (tarea T036): posts publicados por la persona usuaria, con su permiso. |

## Comprobación (tarea T041, research R4)

Los textos `05-*` de cada carpeta son de comprobación: no se usan para ajustar los umbrales del detector y solo se
miden al final, para no ajustar el detector a los mismos textos con los que se le evalúa.

## Agregar textos

Un archivo `.txt` por post, en UTF-8, con el texto tal como se publicó. Si un texto trae datos personales de otras
personas (nombres de clientes, por ejemplo), cámbialos antes de guardarlo: este archivo se versiona.
