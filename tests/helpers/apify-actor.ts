// Simula una corrida de un actor de Apify en el FakeHttpClient: arranca terminada y su dataset trae `items`.
import { type FakeHttpClient, response } from "./fakes.js";

const API = "https://api.apify.com/v2";

export function apifyActor(http: FakeHttpClient, actor: string, items: unknown[]): FakeHttpClient {
  const id = actor.replace(/[^a-z0-9]/gi, "").slice(-12);
  return http
    .on(
      `${API}/acts/${actor.replace("/", "~")}/runs?waitForFinish=15`,
      response(
        201,
        JSON.stringify({ data: { id: `run${id}`, status: "SUCCEEDED", defaultDatasetId: `ds${id}` } }),
      ),
    )
    .on(
      `${API}/datasets/ds${id}/items?clean=true&format=json&offset=0&limit=100`,
      response(200, JSON.stringify(items)),
    );
}

/** Las peticiones que arrancaron una corrida de un actor. */
export const apifyRuns = (http: FakeHttpClient) =>
  http.requests.filter((r) => r.url.includes("/runs?waitForFinish"));
