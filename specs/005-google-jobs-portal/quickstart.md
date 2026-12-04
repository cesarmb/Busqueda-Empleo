# Quickstart: validar Google Empleos

## Sin cuenta real (CI)

```powershell
npm test
```

Deben pasar, entre otras:
- `tests/contract/portals/google-jobs.test.ts`:
  - entrada al actor por plan y ventana;
  - conversión de cada campo;
  - enlace de la bolsa y respaldo;
  - vacante sin enlace;
  - errores.
- `tests/unit/domain/salary.test.ts`: "De $600 k a $900 k por año" con piso de 70,000 pasa, y con piso de 80,000 no pasa.
- `tests/integration/migration-008.test.ts`:
  - las selecciones, el historial de salud y las vacantes de la 007 siguen;
  - existe `google_jobs` sin elegir;
  - una cuenta nueva no lo recibe.
- `tests/integration/search-routes.test.ts` y `portals-routes`:
  - la tarjeta en Portales;
  - "vía JobLeads" y "buscar en Google" en la tabla;
  - el estimado de costo.

## Con la cuenta real (gasta Apify, requiere aprobación)

1. En Portales, elige Google Empleos (requiere Apify conectado).
2. Busca "java", 7 días, Ciudad de México. El estimado debe incluir a Google Empleos.
3. La consola muestra Google Empleos con su barra. Al terminar, la tabla trae vacantes "vía JobLeads": al menos 15
   (SC-001).
4. Revisa:
   - el enlace de una vacante con bolsa y su "buscar en Google";
   - una vacante sin enlace;
   - que ninguna aparezca dos veces;
   - que todas sean de los últimos 7 días.
5. En Apify Console, compara el costo de la corrida con el estimado (SC-004).
