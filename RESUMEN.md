# Resumen del proyecto — Pokémon Champions Team Lab

Guía de referencia rápida: qué es cada carpeta y cada archivo, y para qué sirve.
Pensado para orientarte rápido sin tener que releer todo el código.

> Para cómo desplegar, secretos de Cloudflare y automatizaciones, mira el
> [README.md](README.md). Para migrar a una regulación nueva, mira
> [MIGRACION.md](MIGRACION.md). Esto es un mapa del código en sí.

---

## 1. Cómo está montada la app, en una frase

Es una **SPA de React** (Vite + JavaScript + Tailwind) que se despliega como
sitio estático en **Cloudflare Pages**. Los datos de Pokémon (roster, movimientos,
stats del meta, equipos de torneo…) **no vienen de una API en vivo**: se generan
antes del build con scripts en Node (`scripts/*.mjs`) y se guardan como JSON en
`public/data/`. Lo único dinámico en producción son las **cuentas de usuario**
(login, guardar equipos en la nube), que corren como funciones serverless en
`functions/` sobre una base de datos **D1** (SQL de Cloudflare).

```
Petición del navegador
        │
        ▼
 index.html + JS/CSS (React)  ←── generado por `vite build`
        │
        ├─→ fetch /data/*.json          (datos estáticos, precalculados)
        └─→ fetch /api/*                (Cloudflare Pages Functions + D1, solo cuentas)
```

---

## 2. Mapa de carpetas

| Carpeta | Qué hay |
|---|---|
| `src/` | Todo el código de la aplicación React (lo que ves y usas). |
| `src/views/` | Una página por cada sección del menú (Constructor, Pokédex, Speed Tier…). |
| `src/components/` | Piezas de UI reutilizables entre varias páginas (modales, buscadores, sprites…). |
| `src/lib/` | Lógica pura: cálculos, formato de datos, acceso a `localStorage`, traducciones. |
| `src/store/` | Estado global compartido (los equipos guardados). |
| `src/types/` | Constantes por defecto y fábricas de datos (`DEFAULT_EVS`, `createEmptyPokemon`, `createEmptyTeam`…). |
| `functions/` | Backend serverless (Cloudflare Pages Functions) para las cuentas de usuario. |
| `scripts/` | Scripts de Node que se ejecutan **antes** del build para generar los `.json` de datos. |
| `public/` | Archivos servidos tal cual: los `.json` generados, iconos, manifest de PWA. |

---

## 3. `src/views/` — una página por sección

Cada archivo es la pantalla completa de una entrada del menú.

| Archivo | Página | Qué hace |
|---|---|---|
| `TeamBuilder.jsx` | **Equipo** (`/`) | Editor del equipo activo: elegir Pokémon (con sugerencias de compañeros de Smogon), especie, habilidad, objeto, naturaleza, movimientos (con `%` de uso del meta), presets rápidos de EVs/SP y carga de build meta en 1 clic. Validación VGC en vivo, deshacer al borrar/importar, arrastrar y soltar, importar/exportar Showdown, **Poképaste** y tarjeta **PNG** estilo Team Sheet. |
| `PokedexView.jsx` | **Pokédex** (`/dex`) | Lista filtrable de todos los Pokémon legales del formato: por nombre, tipo, habilidad, movimientos y mínimos por estadística, ordenable por número, uso en Smogon, stat o BST. Clic en una card abre el detalle completo (stats, debilidades/resistencias, habilidades con descripción, megaevoluciones con sprite/habilidad/piedra, learnset buscable y botón para añadir al equipo). |
| `SpeedTier.jsx` | **Speed Tier** (`/speed`) | Tabla de velocidades basada en el Top X de uso en Smogon (configurable, con añadir/quitar manual) y tu equipo resaltado. Filtros de búsqueda, tipo y rango de velocidad; toggles para Tailwind, Trick Room, clima, Liviano, Choice Scarf. Las filas se reordenan con animación (FLIP) al cambiar un toggle. |
| `BuildsView.jsx` | **Builds Meta** (`/builds`) | Sets más usados (según Smogon) para cada Pokémon de tu equipo: habilidad, objeto, naturaleza, EVs, movimientos, compañeros. Aplicable con un clic. |
| `SavedSetsView.jsx` | **Mis Sets** (`/sets`) | Biblioteca personal de sets reutilizables: guarda Pokémon desde el Constructor o importando Showdown, filtra por texto/etiqueta y añádelos a cualquier equipo en un clic (sincronizado con D1). |
| `SharedTeamView.jsx` | **Equipo compartido** (`/share#<payload>`) | Vista pública de solo lectura para abrir equipos compartidos por enlace o QR, importarlos como equipo nuevo o al activo, copiar Showdown o descargar PNG. |
| `CoverageView.jsx` | **Cobertura** (`/coverage`) | Debilidades defensivas de tu equipo (incluye habilidades) y qué tipos golpeas supereficaz ofensivamente. |
| `DamageCalcView.jsx` | **Calculadora** (`/damage`) | Calculadora de daño Gen 9 dobles (`@smogon/calc`): tu Pokémon contra cualquiera del formato, con clima, terreno, pantallas, gravedad, crítico, aliados debilitados, barra arrastrable de HP actual, selector de golpes multigolpe, ajuste temporal de SP (con guardado al equipo) y hoja de cálculos guardados exportable a texto, PNG y PDF/imprimir. |
| `TeamAnalysisView.jsx` | **Análisis** (`/analysis`) | Dashboard del equipo: puntuación por categorías, arquetipo, roles de cada Pokémon, balance físico/especial y conteo de Protección, sinergias/anti-sinergias VGC dobles y amenazas del meta que tu equipo no cubre. |
| `OptimizerView.jsx` | **Optimizador** (`/optimizer`) | Diseño *Cara a cara (Versus)* en 3 pestañas (Velocidad con Unburden y barras comparativas, Defensa con barra de vida restante, Ataque con botones de movimiento y barra de daño), condiciones de campo unificadas (clima, terreno, pantallas, Velo Aurora, Refuerzo), sugerencia automática de naturaleza, botón «Aplicar al equipo» y **Combinador de objetivos** en 66 SP con asignación de puntos libres. |
| `ReplaysView.jsx` | **Repeticiones** (`/replays`) | Importa repeticiones de Pokémon Showdown (por URL o automáticamente por tu usuario) y calcula estadísticas: win rate, turnos medios, leads, matchups (clicables), uso de Pokémon/movimientos, notas editables por partida, filtros por resultado y rango de fechas (7d/30d/Todo) y exportación a CSV. |
| `TeamPreviewView.jsx` | **Team Preview** (`/preview`) | Simulador de Team Preview en modo **OTS (Torneo)** y **CTS (Ladder)** frente a equipos reales de torneo, con filtros por regulación/arquetipo/Pokémon, alertas de control rival y resumen táctico interactivo. |
| `TournamentTeamsView.jsx` | **Equipos de torneo** (`/tournament`) | Equipos reales usados en torneos (datos de VGCPastes), filtrables por jugador/evento/core de varios Pokémon/regulación/código de alquiler y ordenables por fecha o puesto. Clic abre el detalle completo (objeto, habilidad, movimientos, EVs, código de alquiler y copiar Showdown) e importa automáticamente creando un equipo nuevo si el activo ya está ocupado. |

---

## 4. `src/components/` — piezas reutilizables

| Archivo | Qué es |
|---|---|
| `Layout.jsx` | El armazón de toda la app: menú lateral, cabecera (selector de equipo, idioma), footer, y el `<Outlet>` donde se monta la vista activa según la ruta. |
| `PokemonEditor.jsx` | El editor de un Pokémon dentro del equipo (usado por `TeamBuilder`): especie, habilidad, objeto, movimientos, EVs. |
| `PokemonSprite.jsx` | `<PokemonSprite>` (imagen de un Pokémon, con fallback entre varias fuentes y opción de skeleton de carga) e `<ItemSprite>` (icono de objeto recortado de una hoja de sprites). |
| `Combobox.jsx` | Selector genérico con búsqueda por texto (base reutilizada por `MoveSearch`, habilidades, etc.). |
| `MoveSearch.jsx` | Selector de movimiento (envuelve `Combobox`). |
| `ItemSearch.jsx` | Selector de objeto, con icono, búsqueda por texto. |
| `Dropdown.jsx` | Desplegable con la estética oscura de la app (sustituye al `<select>` nativo). |
| `SegmentedControl.jsx` | Control de pestañas/opciones con una "pastilla" que se desliza a la opción activa (usado en el filtro de Mega, las pestañas del Optimizador…). |
| `Modal.jsx` | Ventana modal genérica (fondo oscurecido, cierre con Escape o clic fuera). La usan el detalle de la Pokédex, los equipos de torneo, crear/renombrar/eliminar equipo, etc. |
| `Toast.jsx` | Aviso flotante que aparece abajo a la derecha y se autooculta. |
| `InfoTooltip.jsx` | Icono (i) que muestra un texto explicativo al hacer hover o al recibir foco por teclado (accesible, tema oscuro, respeta `prefers-reduced-motion`). |
| `Icons.jsx` | Biblioteca de iconos SVG monocromos de trazo fino (`1.75px`) reutilizados en Optimizador, Análisis y Repeticiones. |
| `StatValue.jsx` | Muestra el valor de una estadística con destello breve verde (si sube) o rojo (si baja) al cambiar, manteniendo su animación original. |
| `FavoriteButton.jsx` | Icono `<StarIcon>` y botón `<FavoriteButton>` con animación de estallido dorado (`fav-burst`), reutilizado en Equipos de torneo y Mis Sets. |
| `TagPicker.jsx` | Selector de múltiples etiquetas (botones rápidos, pills eliminables e input personalizado), reutilizado al guardar/editar sets en Mis Sets y el Constructor. |
| `AccountMenu.jsx` | Menú de cuenta: login, registro, cerrar sesión, subir/bajar equipos, repeticiones, cálculos, optimizador y preferencias a la nube. |
| `MatchupSheetPanel.jsx` | Panel plegable dentro del Constructor para anotar planes de Matchup y Leads (2 leads + 2 atrás + equipo rival + notas) por equipo, sincronizado con D1. |
| `LeadBackPicker.jsx` | Selector visual reutilizable de 2 Leads + 2 Atrás (`toggleLeadBack` + rejilla con badges `L1`/`L2`/`B1`/`B2`), compartido entre `MatchupSheetPanel` y `TeamPreviewView`. |
| `TournamentTrends.jsx` | Bloque plegable de Tendencias del Meta (Top 10 Pokémon y Top 6 Cores) dentro de `TournamentTeamsView`, clicable para filtrar la lista. |
| `DoubleTargetPanel.jsx` | Sumador de daño combinado (2v1 / Double Target) en `DamageCalcView` que combina las 256 tiradas de 2 ataques (con soporte de Baya Zidra). |
| `TeamSnapshotsModal.jsx` | Modal de historial de versiones (snapshots) por equipo en `TeamBuilder`, con diff visual respecto al actual, restauración con deshacer y sincronización en D1. |
| `TeamCompareModal.jsx` | Modal comparador de 2 equipos propios (A vs B) en `TeamBuilder`: sprites exclusivos/comunes, velocidades, cobertura defensiva/ofensiva y diferencias de sets. |
| `TeamPreviewDebrief.jsx` | Panel de resumen táctico tras confirmar tus 4 Pokémon en `TeamPreviewView`: Speed Tier interactivo (Tailwind/TR), cobertura ofensiva sobre los 6 rivales con salto a Calculadora, amenazas STAB y notas de turno 1. |
| `TurnOneBanner.jsx` | Banner visual de Turno 1 (2 vs 2) en `TeamPreviewView`: enfrenta tus 2 Leads contra los 2 Leads esperados del rival y muestra el orden exacto de velocidad. |
| `CommandPalette.jsx` | Paleta rápida global (`Ctrl+K`) para saltar a cualquier vista, cambiar de equipo, alternar el tema o buscar Pokémon de la Pokédex. |
| `Logo.jsx` | El logo SVG de la app (una Poké Ball estilizada). |

---

## 5. `src/lib/` — la lógica, sin interfaz

Aquí vive el "cerebro" de la app: cálculos y utilidades, sin JSX.

| Archivo | Qué hace |
|---|---|
| `championsData.js` | Carga `public/data/champions.json` y expone getters: `getSpecies`, `getSpeciesByName`, `searchSpecies`, `getLearnset`, `getSpriteUrls`, `localizeName` (traduce nombres EN→ES), megapiedras, etc. Es el punto de acceso a **todos los datos de Pokémon**. |
| `stats.js` | Cálculo de estadísticas: fórmula de stats Gen 9, conversión entre *stat points* (Champions) y EVs tradicionales, formateo de EVs, efecto de naturaleza. |
| `damageCalc.js` | Envoltorio sobre `@smogon/calc` para calcular daño: expone `calcMove` y las mecánicas propias de Champions que la librería no cubre. |
| `typeChart.js` | Efectividad de tipos: `getTypeEffectiveness`, análisis de cobertura defensiva y ofensiva del equipo. |
| `i18n.jsx` | Contexto de idioma (`LanguageProvider`/`useLang`): guarda `es`/`es-419`/`en`/`it` en `localStorage`, carga bajo demanda los packs `i18n-it.json`/`i18n-es419.json` y expone `t()` con *Title Case*. |
| `theme.jsx` | Contexto de tema (`ThemeProvider`/`useTheme`): alterna entre modo oscuro, diurno («Acero Frío») y automático según el sistema, sincronizado con D1 y `localStorage`. |
| `translations.js` | El diccionario ES→EN. La clave es el texto español tal cual aparece en el código; si falta una clave, se muestra en español. |
| `translationsIt.js` | Diccionario ES→IT de la interfaz para el modo italiano (`it`). |
| `shareTeam.js` | Codificación/decodificación Base64URL compacta de equipos para compartir por enlace directo (`/share#<payload>`) y QR sin cuenta. |
| `cloudStore.js` | Capa de almacenamiento dual: `localStorage` en modo invitado, o memoria + auto-guardado con *debounce* a `/api/sync` (D1) cuando hay sesión iniciada, sin pisar los datos locales de invitado. |
| `seo.js` | `useRouteSeo`: actualiza `<title>`, meta description, canonical y Open Graph según la ruta activa y el idioma (para que cada página tenga sus propios metadatos en una SPA). |
| `auth.jsx` | Contexto de autenticación (`AuthProvider`/`useAuth`): login, registro, logout, y subir/bajar equipos, repeticiones y datos extra a la nube. Habla con `/api/auth/*`, `/api/teams`, `/api/replays`, `/api/userdata`. |
| `devPages.js` | `canSeeDevPages`: helper minúsculo que decide si una página "oculta" se muestra (en local o si el usuario es admin). |
| `showdownImport.js` | `parseShowdownTeam`: convierte un pegado de texto en formato Showdown a una lista de Pokémon de equipo. |
| `savedSets.js` | Persistencia y helpers (`localStorage` + formato Showdown) de la biblioteca personal de sets reutilizables (**Mis Sets**). |
| `metaBuilds.js` | Carga `public/data/builds.json` (sets más usados por Pokémon, generados desde Smogon). |
| `smogonStats.js` | Descarga en vivo estadísticas de uso de Smogon (usado en algún cálculo puntual, no en la carga principal de datos). |
| `replay.js` | Parseo de una repetición de Showdown (log de batalla) a un registro resumido: equipos, leads, movimientos usados, ganador, mega/tera, etc. |
| `replayStats.js` | A partir de varios registros de partida, calcula agregados: win rate por equipo, uso de Pokémon, matchups contra rivales, leads más usados, uso de movimientos. |
| `useFlip.js` | Hook de animación **FLIP**: cuando una lista cambia de orden, los elementos que permanecen se deslizan a su nueva posición en vez de saltar (usado en Pokédex, Speed Tier, Equipos de torneo, Mis Sets). |
| `usePersistedState.js` | Hook `usePersistedState`: `useState` sincronizado con `localStorage`, compartido por Calculadora, Optimizador y Repeticiones. |
| `canvasUtils.js` | Helpers compartidos de Canvas 2D (`loadImage`, `loadSprite`, `roundRect`, `fitText`, `downloadCanvasPng`, `toFileSlug`) usados al exportar PNGs. |
| `teamSheetPng.js` | Genera y descarga en cliente (Canvas 2D) una imagen PNG estilo *Team Sheet* del equipo activo (modo Completo o Lista abierta). |
| `calcSheetExport.js` | Exporta los cálculos guardados de la Calculadora de Daño como texto plano, imagen PNG (Canvas 2D) o vista lista para imprimir / guardar como PDF. |

---

## 6. `src/store/` y `src/types/`

| Archivo | Qué hace |
|---|---|
| `store/teamStore.jsx` | Contexto de equipos (`TeamProvider`/`useTeam`): crear, renombrar, eliminar equipos, cambiar el equipo activo, editar un Pokémon de un slot. Todo persiste en `localStorage`. |
| `types/pokemon.js` | Constantes por defecto (`DEFAULT_EVS`, `DEFAULT_IVS`, `MAX_EVS`, `MAX_SINGLE_EV`) y fábricas (`createEmptyPokemon`, `createEmptyTeam`) usadas por el resto del proyecto. |

---

## 7. `src/App.jsx` y `src/main.jsx` — el arranque

- **`main.jsx`**: punto de entrada real; monta `<App>` en el `#root` del `index.html`.
- **`App.jsx`**: define las rutas (`react-router-dom`) — qué vista se muestra en
  cada URL —, envuelve todo en los providers (`LanguageProvider`, `AuthProvider`,
  `TeamProvider`), carga `champions.json` al arrancar y muestra un skeleton de
  carga mientras tanto.

---

## 8. `functions/` — backend de cuentas (Cloudflare Pages Functions)

Solo corren en producción (o con `wrangler pages dev`), nunca con `vite dev`.
Cada archivo es un endpoint; el nombre de archivo/carpeta define la URL.

| Archivo | Endpoint | Qué hace |
|---|---|---|
| `_lib/auth.js` | *(no es endpoint)* | Utilidades compartidas: hash de contraseña (PBKDF2), cookies de sesión, rate limiting de login, y `isAdminEmail` (para las páginas ocultas). |
| `api/auth/register.js` | `POST /api/auth/register` | Crea una cuenta nueva. |
| `api/auth/login.js` | `POST /api/auth/login` | Inicia sesión. |
| `api/auth/logout.js` | `POST /api/auth/logout` | Cierra sesión. |
| `api/auth/me.js` | `GET /api/auth/me` | Devuelve el usuario de la sesión actual (o `null`). |
| `api/teams.js` | `GET`/`PUT /api/teams` | Lee o reemplaza los equipos guardados en la nube del usuario. |
| `api/replays.js` | `GET`/`PUT /api/replays` | Lee o guarda el historial de repeticiones del usuario. |
| `api/userdata.js` | `GET`/`PUT /api/userdata` | Lee o guarda los datos extra del usuario (cálculos guardados, combinador del optimizador, favoritos de torneo y personalización del Speed Tier). |
| `api/share.js` | `GET`/`POST /api/share` | Crea y resuelve enlaces cortos en D1 (`/share/<id>`) para compartir equipos con URLs y QR compactos sin requerir cuenta. |
| `api/sync.js` | `GET`/`PUT /api/sync` | Sincronización unificada en D1 (`teams` + `user_replays` + `user_data`): soporta `?since=<ms>` para actualizaciones ligeras entre dispositivos y escrituras parciales solo de las secciones modificadas. |
| `api/auth/password.js` | `POST /api/auth/password` | Cambia la contraseña del usuario autenticado verificando la actual y re-hasheando con PBKDF2 + `SESSION_SECRET`. |
| `api/pokepaste.js` | `GET /api/pokepaste?url=…` | Proxy que descarga un Poképaste (evita el bloqueo de CORS al importar por URL). |

La base de datos es **D1** (SQL de Cloudflare), con tablas `users`, `sessions`,
`teams`, `user_replays`, `user_data`, `login_attempts` (el binding se llama `DB`).

---

## 9. `scripts/` — generación de datos (se ejecutan antes del build)

Todo lo que ves en la app (roster, movimientos, equipos de torneo…) sale de
aquí, no de una API en tiempo real.

| Archivo | Genera | Qué hace |
|---|---|---|
| `generate-data.mjs` | `public/data/champions.json`, `learnsets.json`, `builds.json` | El más importante. Usa `@pkmn/dex` + `@pkmn/mods/champions` para sacar el roster legal (filtrado por `allowed-nums.txt`), learnsets (separados en `learnsets.json` para carga bajo demanda), movimientos, habilidades, objetos; añade nombres en español (PokeAPI) y descarga estadísticas de uso de Smogon. |
| `generate-tournament-teams.mjs` | `public/data/tournament-teams.json` | Descarga el Google Sheet público de VGCPastes (una pestaña por regulación) y lo convierte en la lista de equipos de torneo. |
| `generate-og.mjs` | `public/og-image.png`, iconos de la PWA | Convierte SVGs a PNG (con `sharp`) para la tarjeta de Open Graph y los iconos de la PWA. |
| `translateDesc.mjs` | *(usado por `generate-data.mjs`)* | Traduce las descripciones de efecto de los movimientos al español (diccionario + traductor por reglas para los que no están listados). |
| `allowed-nums.txt` | *(dato, no script)* | Lista de números de Pokédex legales en la regulación actual. |
| `tiers.json` | *(dato, no script)* | Tier ("nota") de cada Pokémon, por número de Pokédex. |

---

## 10. `public/` — lo que se sirve tal cual

- `data/champions.json`, `data/learnsets.json`, `data/builds.json`, `data/tournament-teams.json` — los
  datos generados por los scripts de arriba; la app los pide con `fetch` al cargar (`learnsets.json` se carga bajo demanda / en idle).
- Iconos, `favicon.svg`, manifest de la PWA, `_headers` (cabeceras HTTP, p. ej.
  que `/data/*` no se cachee de más), `_redirects` (enrutado SPA).

---

## 11. Otros archivos de raíz

| Archivo | Qué es |
|---|---|
| `index.html` | HTML base: fuente (Inter), metadatos SEO/Open Graph por defecto, monta `src/main.jsx`. |
| `vite.config.js` | Configuración de Vite: plugin de React, Tailwind, PWA (`vite-plugin-pwa`, con las reglas de caché de cada tipo de recurso), separación de chunks. |
| `src/index.css` | Tema visual: colores de la marca (`--color-poke-*`), clases de tipo (`.type-fire`, etc.), todas las animaciones (`@keyframes`) y utilidades compartidas (`.panel`, `.btn-primary`…). |
| `package.json` | Dependencias y scripts (`npm run dev`, `build`, `generate-data`…). |
| `.github/workflows/refresh-data.yml` | Action de GitHub que corre a diario y dispara el redeploy (para que los datos se refresquen solos). |
| `README.md` | Documentación de referencia: cómo desplegar, dónde están los secretos, fuentes de datos. |
| `MIGRACION.md` | Checklist paso a paso para cuando salga una regulación nueva (Reg M-C…). |
