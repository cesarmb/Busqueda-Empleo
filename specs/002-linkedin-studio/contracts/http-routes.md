# Contract: rutas HTTP del estudio de LinkedIn

Mismas reglas que `specs/001-job-search-portal/contracts/http-routes.md`: sesión obligatoria (sin sesión → 302 a
`/login`), sección `linkedin` (sin ella → 403 "Sin acceso"), CSRF en todo `POST` (sin token → 403). Solo se ven y
cambian datos propios: un id de otra persona responde 404. Las respuestas `POST` exitosas redirigen (303) a la pantalla
con la fase y el elemento abiertos; los errores de validación vuelven a pintar la pantalla con 422 y el mensaje.

**Gasto de saldo**: solo las rutas marcadas 💲 llaman a la IA. Ninguna ruta publica nada (SC-004).

## Pantalla

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/linkedin` | Estudio completo: fases con indicadores, la fase activa (`?fase=estrategia\|creacion\|calidad`, por defecto la primera con trabajo pendiente) y el tablero de la semana (`?semana=YYYY-MM-DD`, lunes; por defecto la actual). `?borrador=:id` abre un borrador. Comunidad y Métricas muestran "Próximamente" |

## Fase 1: Estrategia

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/linkedin/voz` | Guarda el perfil de voz (FR-005) |
| POST | `/linkedin/voz/importar` | `multipart/form-data` con un `voice.md` (≤ 100 KB); informa lo no reconocido (FR-006) |
| GET | `/linkedin/voz.md` | Descarga el perfil como `voice.md` (`text/markdown; charset=utf-8`) |
| POST | `/linkedin/entrevista` 💲 | "Siguiente pregunta": pide a la IA una pregunta y la muestra (FR-007). Exige consentimiento del estudio vigente; si falta → 409 con el formulario de consentimiento |
| POST | `/linkedin/historias` | Guarda la respuesta a la pregunta mostrada como historia (FR-007) |
| POST | `/linkedin/historias/:id` | Edita una historia (FR-008) |
| POST | `/linkedin/historias/:id/borrar` | Borra una historia (FR-008) |
| POST | `/linkedin/plan` | Guarda el plan de la semana `semana` y crea o actualiza sus tarjetas (FR-009, FR-010, FR-012) |
| POST | `/linkedin/plan/importar` | `multipart/form-data` con un `plan.md` (≤ 100 KB) para la semana indicada (FR-011) |
| GET | `/linkedin/plan.md?semana=YYYY-MM-DD` | Descarga el plan como `plan.md` |
| POST | `/linkedin/consentimiento` | Acepta el consentimiento del estudio para el proveedor preferido (FR-015a) |
| POST | `/linkedin/consentimiento/retirar` | Lo retira sin tocar el del ranking (FR-015b) |

## Fase 2: Creación

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/linkedin/borradores` | Crea un borrador suelto o abre el de una tarjeta del plan (`tarjeta`), con idea, fórmula e idioma |
| POST | `/linkedin/borradores/:id/generar` 💲 | Pide a la IA 3 ganchos y el borrador (FR-014); exige consentimiento del estudio; marca los datos sin respaldo (R11) |
| POST | `/linkedin/borradores/:id` | Guarda cambios hechos a mano: idea, fórmula, idioma, gancho elegido o texto (FR-017). Si estaba aprobado y cambia el texto, vuelve a `quality` |
| POST | `/linkedin/borradores/:id/a-calidad` | Pasa el borrador a la columna Calidad (FR-019) |

## Fase 3: Calidad

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/linkedin/calificar` | Califica un texto pegado sin guardarlo; responde JSON con el `Score` (respaldo cuando no hay JavaScript o para la verificación del servidor). No llama a la IA |
| POST | `/linkedin/borradores/:id/limpiar` | Aplica "Limpiar lo mecánico" y guarda (FR-024) |
| POST | `/linkedin/borradores/:id/aprobar` | Recalcula en el servidor; aprueba si total ≥ 70 y ninguna < 55; si no, 422 con lo que falta (FR-025) |
| POST | `/linkedin/borradores/:id/aprobar-excepcion` | Aprueba con `motivo` de 5–200 caracteres (FR-025a); sin motivo válido → 422 |
| POST | `/linkedin/borradores/:id/estado` | Marca a mano `published` o `measured` (historia 3, escenario 5) |
| POST | `/linkedin/borradores/:id/borrar` | Borra el borrador |

## JSON de `POST /linkedin/calificar`

```json
{
  "total": 64, "burstiness": 78, "specificity": 82, "slop": 41, "fingerprint": 52, "voice": 70,
  "language": "es", "mixed": false, "approvable": false,
  "missing": ["Slop density debe ser 55 o más", "Fingerprint debe ser 55 o más"],
  "marks": [{ "start": 41, "end": 59, "kind": "cliche", "reason": "Frase de relleno típica", "suggestion": "Empieza por el dato" }]
}
```
