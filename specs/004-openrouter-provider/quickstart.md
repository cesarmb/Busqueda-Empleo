# Quickstart: validar OpenRouter de punta a punta

## Sin cuenta real (lo que corre en CI)

```powershell
npm test
```

Debe pasar, entre otras:
- `tests/contract/ai/openrouter.test.ts`: cuerpo exacto de cada petición, los errores de research R7 (también los que
  llegan dentro de un 200) y `checkModel` con cada resultado.
- `tests/integration/migration-007.test.ts`: los datos de la 006 (conexiones, consentimientos, búsquedas con vacantes y
  resultados) siguen todos después de migrar.
- `tests/integration/connect-routes.test.ts`: conectar con un modelo que cumple, con `:free`, con uno que no existe,
  con uno sin lectura de PDF y con uno sin servidores privados; cambiar solo el modelo.
- `tests/integration/costly-actions-guard.test.ts`: con OpenRouter como única IA, ninguna ruta 💲 llama a
  `openrouter.ai` sin `confirm=yes`.
- `tests/integration/accessibility.test.ts`: Conectar con la tarjeta y la guía de OpenRouter.

## Con la cuenta real (T-real, requiere tu aprobación de gasto)

1. En openrouter.ai: crea la cuenta, carga saldo, crea una llave y, en Settings → Privacy, activa la exclusión de
   proveedores que entrenan.
2. Copia el identificador de un modelo de pago que lea archivos. En la lista de modelos, filtra por entrada "file" y
   por "structured outputs".
3. En el portal, en Conectar → OpenRouter, pega la llave y escribe el modelo. Debe quedar "Conectado" con el modelo.
4. Prueba un modelo `:free` y uno sin lectura de archivos: deben salir sus mensajes sin guardar nada.
5. Acepta el consentimiento del CV para OpenRouter y lanza una búsqueda chica con ranking. Las vacantes deben tener
   puntaje.
6. En el estudio, pide un borrador de post: debe llegar con su calificación del humanizador.
7. En el panel de OpenRouter (Activity), revisa que las peticiones fueron a un servidor ZDR y que no hubo cobro de
   lectura de PDF.
