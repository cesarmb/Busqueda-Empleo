# Quickstart: validar la segunda entrega del estudio

Cómo comprobar de punta a punta que funciona. Los detalles están en [data-model.md](data-model.md) y en
[contracts/](contracts/).

## Requisitos

- La 002 desplegada y la migración 006 aplicada (`npm run dev` la aplica sola en local).
- Una persona con las secciones `linkedin` y `linkedin_publish`.
- En Conectar: la llave de IA con el consentimiento del estudio en su versión nueva, el token de Apify y la llave de
  Publora con una cuenta de LinkedIn conectada en Publora.
- Para las pruebas reales: un post de prueba en tu propio perfil y la aprobación del gasto de Apify (unos centavos).

## Pruebas automáticas

```powershell
npm run typecheck
npm run lint
npm test
npm run test:coverage
```

Ninguna prueba usa red ni gasta saldo: Publora, Apify y la IA son falsos que cuentan llamadas.

## Recorrido manual

1. **Permiso**: con una persona sin `linkedin_publish`, el botón "Programar" no aparece, `POST
   /linkedin/drafts/:id/schedule` responde 403 y Comunidad ofrece "Copiar y abrir en LinkedIn".
2. **Conectar Publora**: guarda la llave y elige la cuenta. Una llave mala dice que no sirve y no se guarda.
3. **Programar** (historia 1): aprueba un borrador de una tarjeta del plan, elige "Programar" y comprueba que propone
   la fecha y hora del plan, muestra el texto y la cuenta, y no programa nada hasta "Confirmar". Programa para dentro
   de 15 minutos; reprograma a 20, cancela y vuelve a programar. Una hora a menos de 10 minutos se rechaza.
4. **Salida**: espera la hora y la siguiente revisión (o córrela a mano); la tarjeta pasa a Publicado con su enlace.
   Abre el enlace en LinkedIn.
5. **Comunidad** (historia 2): pega el enlace y el texto de un post de una cuenta del plan, pide comentarios (💲),
   revisa sus notas, edita uno y publícalo. Comprueba en LinkedIn que salió solo ese. Trae los comentarios de tu post
   (💲, con costo mostrado), responde uno y mira que la barra diga "2 de 15 interacciones".
6. **Métricas** (historia 3): pide las métricas de tu post publicado; ves impresiones, reacciones, comentarios y
   compartidos con su fecha, y la tarjeta pasa a Medido. Con dos posts medidos, revisa la comparación por fórmula.
7. **Quién interactuó** (historia 4): pide quién interactuó (💲, con costo mostrado), revisa la clasificación y su
   motivo, corrige una persona, clasifica las dudosas con la IA (💲) y agrega a alguien a las cuentas de la semana
   siguiente.
8. **Privacidad**: busca en los registros de Fly (`fly logs`) tu llave, el texto de tu post y el nombre de alguien que
   interactuó: no debe aparecer ninguno.
9. **Celular**: repite 3, 5 y 6 a 375 px de ancho, sin desplazamiento lateral fuera del tablero y las tablas.

## Medidas

- SC-002: cronometra del tablero a "Programado" (menos de 1 minuto).
- SC-004: cronometra una ronda de 10 interacciones (menos de 20 minutos).
- SC-006: la prueba de aceptación con los 50 titulares reporta 80 % o más bien clasificados por las reglas.
