# Quickstart: validar la Fase 0 (Perfil)

## Pruebas automáticas

```powershell
npm test
```

Deben pasar todas: las nuevas y las de las funcionalidades 001 a 005. Las que importan aquí:

- `tests/unit/domain/studio/profile-rubric.test.ts`:
  - la rúbrica suma 100 y tiene 12 criterios;
  - las reglas de foto, banner y URL;
  - el orden "arreglar primero".
- `tests/unit/domain/studio/profile-review.test.ts`: `validateScore`, `validateProposals`, los límites y la huella.
- `tests/contract/ai/profile-*.test.ts`: los 4 adaptadores.
- `tests/integration/studio-profile.test.ts`: guardar, calificar, proponer, desactualizar y borrar.
- `tests/integration/costly-actions-guard.test.ts`: sin `confirm=yes` o sin consentimiento, no hay llamada a la IA en
  `/linkedin/profile/score` ni en `/linkedin/profile/propose`.
- `tests/integration/no-secrets-in-logs.test.ts`: el texto del perfil no aparece en los registros.
- `tests/integration/migration-009.test.ts`: la 009 sobre una base de la 008 no toca los datos existentes.

## Prueba manual en local (sin gasto)

1. Arranca el portal con la IA falsa de las pruebas, o sin IA conectada.
2. Abre `/linkedin`. Revisa que la barra muestra "0 Perfil" antes de "1 Estrategia", con el indicador "sin calificar".
3. Abre la Fase 0:
   - pega un perfil de ejemplo y marca 2 casillas de foto;
   - guarda;
   - revisa que no hubo llamada a la IA.
4. Sin consentimiento, "Calificar con IA" muestra el aviso y no llama a nada.

## Prueba real (gasta saldo de tu llave)

Necesita tu aprobación antes de correrla.

1. En producción, con tu IA conectada y el consentimiento `2026-12-11.1` aceptado:
   - pega tu perfil real y el objetivo "Java Senior backend, remoto";
   - pulsa "Calificar con IA".
   - **Esperado**: el total sobre 100, 12 tarjetas que suman el total y el orden de más a menos puntos perdidos, todo
     en menos de 3 minutos desde que pegas (SC-001).
2. Pulsa "Proponer cambios".
   - **Esperado**:
     - una comparativa por sección que pierde puntos;
     - cada propuesta dentro de su límite y con su puntuación humana;
     - "Copiar bloque" copia el texto exacto (SC-004 y SC-005).
3. Cambia el titular y guarda.
   - **Esperado**: "desactualizado" en la reseña y en la barra; "Proponer cambios" pide calificar de nuevo.
4. Revisa los registros del servidor: no debe aparecer ningún texto del perfil (SC-006).
5. Borra el perfil pegado.
   - **Esperado**: la Fase 0 vuelve al formulario vacío.
