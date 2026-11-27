# Fixtures de LinkedIn (vía Apify)

`dataset.json`: 6 vacantes del dataset `b5bUtHXkjruPT06NQ` que dejó la prueba del actor
`curious_coder/linkedin-jobs-scraper` del 2026-11-26 (Java, Ciudad de México, último mes), leídas con
`get-dataset-items`. Las descripciones se recortaron para que el archivo sea pequeño; los demás campos van tal
cual. Se agregó al final una vacante inventada ("Mesero") para probar que el tema filtra el ruido y que
`applicantsCount` no numérico queda vacío.

El actor lee el listado público de LinkedIn sin iniciar sesión: el sitio nunca usa la cuenta de LinkedIn del
usuario.
