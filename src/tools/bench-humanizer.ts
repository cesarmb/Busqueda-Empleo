// `npm run bench`: mide en tiempo real cuánto tarda el humanizador en calificar un post del largo máximo de
// LinkedIn (002, SC-001). Va fuera de `npm test` porque usa el reloj real (constitución I).
import { performance } from "node:perf_hooks";
import { MAX_POST_LENGTH, scoreText } from "../shared/humanizer/score.js";

const LIMIT_MS = 50;
const RUNS = 50;
const SAMPLE =
  "En marzo de 2026 migré 12 servicios a Java 25 en Acme. Fue duro — muy duro. ¿Valió la pena? " +
  "Sin lugar a dudas, bajamos 40% el tiempo de despliegue y nadie volvió a quedarse de noche. ";
const text = SAMPLE.repeat(Math.ceil(MAX_POST_LENGTH / SAMPLE.length)).slice(0, MAX_POST_LENGTH);

scoreText(text); // calentamiento
const times: number[] = [];
for (let i = 0; i < RUNS; i += 1) {
  const start = performance.now();
  scoreText(text);
  times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
const median = times[Math.floor(RUNS / 2)] ?? 0;
const worst = times[RUNS - 1] ?? 0;
console.log(
  `Humanizador, ${text.length} caracteres, ${RUNS} corridas: mediana ${median.toFixed(2)} ms, peor ${worst.toFixed(2)} ms (límite ${LIMIT_MS} ms)`,
);
if (median > LIMIT_MS) {
  console.error("Demasiado lento para calificar mientras se escribe (SC-001).");
  process.exit(1);
}
