#!/bin/sh
# Arranque del contenedor. Fly.io monta el volumen /data como root; Docker Compose, con el dueño de la imagen.
# Si arranca como root, deja /data al usuario node y corre el sitio como node (nunca como root).
set -eu

if [ "$(id -u)" = "0" ]; then
  mkdir -p /data
  chown -R node:node /data
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
