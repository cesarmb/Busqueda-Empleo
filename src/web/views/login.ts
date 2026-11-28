import { html, type SafeHtml } from "./html.js";

const MESSAGES: Readonly<Record<string, string>> = {
  denied:
    "No tienes acceso a este sitio. Si crees que es un error, pide a un administrador que te dé de alta.",
  cancelled: "Cancelaste el inicio de sesión con Google. Puedes intentarlo de nuevo cuando quieras.",
  expired: "El inicio de sesión tardó demasiado o ya se había usado. Vuelve a intentarlo.",
  error: "No pudimos completar el inicio de sesión con Google. Vuelve a intentarlo.",
};

export function loginPage(errorCode: string | null): SafeHtml {
  const message = errorCode === null ? undefined : MESSAGES[errorCode];
  return html`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Iniciar sesión · Búsqueda de empleo</title>
  <link rel="preload" href="/static/fonts/GeneralSans-Variable.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/static/css/app.css">
</head>
<body class="login">
  <main class="login-card">
    <h1>Búsqueda de empleo</h1>
    <p>Busca vacantes en varios portales desde un solo lugar.</p>
    ${message === undefined ? "" : html`<p class="alert" role="alert">${message}</p>`}
    <a class="button" href="/auth/google/start">Iniciar sesión con Google</a>
  </main>
</body>
</html>`;
}
