# Respuestas de ejemplo de OpenRouter

Escritas para este proyecto a partir de la forma documentada en openrouter.ai/docs (2026-11-30). No son respuestas
reales de ninguna cuenta: el modelo `acme/lector-1` y sus servidores son inventados.

- `key.json`: `GET /key`.
- `endpoints-*.json`: `GET /models/{author}/{slug}/endpoints`. En `ok`, Acme y Nube soportan salida estricta y Barato no.
- `zdr*.json`: `GET /endpoints/zdr`. Acme no retiene nada; Nube tiene `safety_retention`.
- `completion-*.json`: `POST /chat/completions` sin streaming, incluidos los errores dentro de un 200.
- `error-*.json`: cuerpos de error HTTP.
