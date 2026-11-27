# Respuestas de los proveedores de IA

Armadas el 2026-11-27 con la forma que documentan las referencias vigentes, no grabadas en vivo: el
proyecto no tiene llaves de IA propias (cada usuario conecta la suya, FR-017d).

- OpenAI: Responses API (`POST /v1/responses`), `output[].content[]` con `output_text` o `refusal`,
  `status: "incomplete"` con `incomplete_details`. El cuerpo de error `{"error": {"code": ...}}` y el código
  `insufficient_quota` vienen de la documentación de errores conocida; la página leída no los mostraba.
- Gemini: `generateContent`, `candidates[].content.parts[].text`, `finishReason`, `promptFeedback.blockReason`.
  El error `API_KEY_INVALID` (400) y `RESOURCE_EXHAUSTED` (429) siguen el formato `google.rpc.Status`; la
  página leída no los mostraba.

Cuando un usuario conecte una llave real conviene grabar respuestas de verdad (sin datos personales) y
sustituir estas.
