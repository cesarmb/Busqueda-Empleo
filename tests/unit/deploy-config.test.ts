// Despliegue en Fly.io (plan Free): una sola máquina chica, siempre encendida, con volumen para SQLite.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const FLY = readFileSync("fly.toml", "utf8");
const DOCKERFILE = readFileSync("Dockerfile", "utf8");
const ENTRYPOINT = readFileSync("deploy/entrypoint.sh", "utf8");

describe("configuración de Fly.io", () => {
  it("una máquina de 512 MB siempre encendida, para no salir de los US$5 del plan Free", () => {
    assert.match(FLY, /auto_stop_machines\s*=\s*"off"/);
    assert.match(FLY, /min_machines_running\s*=\s*1/);
    assert.match(FLY, /size\s*=\s*"shared-cpu-1x"/);
    assert.match(FLY, /memory\s*=\s*"512mb"/);
  });

  it("guarda la base en un volumen montado en /data", () => {
    assert.match(FLY, /\[mounts\][\s\S]*?destination\s*=\s*"\/data"/);
    assert.match(FLY, /initial_size\s*=\s*"1gb"/);
    assert.match(FLY, /DATABASE_PATH\s*=\s*"\/data\/job-search\.sqlite"/);
  });

  it("lo que no es secreto va en fly.toml; las llaves y el correo del administrador, en los secretos de Fly", () => {
    assert.match(FLY, /PUBLIC_BASE_URL\s*=\s*"https:\/\/busqueda-empleo\.fly\.dev"/);
    assert.match(FLY, /GEMINI_RANKING_MODEL\s*=\s*"[^"]+"/);
    assert.match(FLY, /OPENAI_RANKING_MODEL\s*=\s*"[^"]+"/);
    for (const secret of [
      "GOOGLE_CLIENT_SECRET",
      "DATA_ENCRYPTION_KEY",
      "SEED_ADMIN_EMAIL",
      "BACKUP_PASSPHRASE",
    ])
      assert.doesNotMatch(FLY, new RegExp(`^\\s*${secret}\\s*=`, "m"), secret);
  });

  it("solo HTTPS y una prueba de salud que llega como HTTPS", () => {
    assert.match(FLY, /internal_port\s*=\s*3000/);
    assert.match(FLY, /force_https\s*=\s*true/);
    assert.match(FLY, /path\s*=\s*"\/login"/);
    assert.match(FLY, /X-Forwarded-Proto\s*=\s*"https"/);
  });
});

describe("arranque del contenedor", () => {
  it("si arranca como root ajusta el dueño de /data y corre el sitio como el usuario node", () => {
    // Fly monta el volumen como root; sin esto el usuario node no puede escribir el SQLite.
    assert.match(DOCKERFILE, /ENTRYPOINT \["\/usr\/local\/bin\/entrypoint\.sh"\]/);
    assert.doesNotMatch(DOCKERFILE, /^USER node/m);
    assert.match(ENTRYPOINT, /chown -R node:node \/data/);
    assert.match(ENTRYPOINT, /exec setpriv --reuid=node --regid=node --init-groups/);
  });
});
