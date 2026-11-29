# Quickstart: validar el estudio de LinkedIn (primera entrega)

Guía para comprobar de punta a punta que la funcionalidad cumple la spec. Los detalles de rutas y datos están en
[contracts/http-routes.md](contracts/http-routes.md), [contracts/studio-writer.md](contracts/studio-writer.md) y
[data-model.md](data-model.md).

## Requisitos

- El sitio de la 001 funcionando (`npm run dev`, http://localhost:3000) con una cuenta de administrador.
- Para las historias 2 y 4: una IA conectada en Conectar (Claude, ChatGPT o Gemini) con saldo.

## Puertas automáticas

```powershell
npm run typecheck
npm run lint
npm test
npm run test:coverage
```

Todas en verde. Además deben pasar, en particular:
- `tests/unit/shared/humanizer/*.test.ts`: los cinco calificadores, el idioma y "Limpiar lo mecánico".
- `tests/acceptance/humanizer-corpus.test.ts`: SC-002 con los 20 textos de `tests/fixtures/humanizer/`.
- `tests/integration/studio-*.test.ts`: rutas, permisos, consentimiento, cifrado, purga y que ninguna ruta sin 💲
  llame a la IA (SC-004).

## Recorrido manual

1. **Permiso (FR-001a)**: como administrador, ver "LinkedIn" en la barra lateral; un usuario existente no la ve hasta
   asignársela en Administrar usuarios; una cuenta nueva la ve desde el inicio.
2. **Humanizador (historia 1)**: en Calidad, pegar un texto en español con "en el mundo actual", una raya larga y un
   carácter invisible. Esperado: nota y 5 barras en menos de 1 s, idioma "ES", las tres marcas subrayadas. "Limpiar lo
   mecánico" quita la raya y el invisible sin cambiar palabras. Pegar un texto en inglés: idioma "EN".
3. **Aprobación (FR-025, FR-025a)**: con menos de 70, "Aprobar" se niega y dice qué falta; "Aprobar con excepción" sin
   motivo se niega y con motivo aprueba y marca la tarjeta. Copiar el texto aprobado.
4. **Plan (historia 3)**: llenar 3 días con post y las 10 cuentas; ver 3 tarjetas en Plan. Exportar `plan.md`, borrar
   el plan, importarlo y comprobar que quedó igual (SC-005).
5. **Creación (historia 2)**: abrir una tarjeta; sin consentimiento del estudio, "Generar" pide aceptarlo y no gasta
   saldo. Aceptarlo, generar, cambiar de gancho, ver el corte de "…ver más" y enviar a Calidad.
6. **Voz y Story Bank (historia 4)**: importar un `voice.md`, exportarlo; pedir 2 preguntas de entrevista, responder y
   generar un borrador que use una historia; comprobar que no aparece ningún "dato sin respaldo" inventado.
7. **Celular (SC-006)**: repetir 2 y 4 a 375 px de ancho sin desplazamiento horizontal fuera del tablero.
8. **Privacidad (FR-027, FR-028)**: revisar los registros del servidor: no aparecen voz, historias, ideas ni borradores.
