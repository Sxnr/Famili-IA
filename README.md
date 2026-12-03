<p align="center"><img src="marca/logo-vertical-recortado.png" alt="Famili-IA, Paso a Paso" width="220"></p>

# Famili-IA · Paso a Paso

> Prototipo de hackathon · datos ficticios · IA real con Google Gemini (y respaldo local)

**Famili-IA** (*Paso a Paso*) es una **app móvil** (PWA instalable, y ahora también [app Android nativa](ANDROID.md)) para que **las personas mayores compren solas en una tienda online**. Cuando no sabe qué hacer, la persona toca el botón azul **AYUDA**. La app mira la pantalla **una sola vez** y le dice, con voz y en un globo de chat, **dónde tocar**. Si detecta una estafa, la advierte.

**Ábrela en el celular:** en tu dominio de Vercel (la demo está en <https://hackaton-three-psi.vercel.app>). La versión de GitHub Pages <https://sxnr.github.io/Famili-IA/> funciona con el respaldo local, sin IA.

![Código QR para abrir Famili-IA en el celular](qr-pages.svg)

![El recorrido en un Pixel 7](docs/recorrido.png)

## El principio: un toque, una captura, una ayuda

**Nada es automático.** La persona mayor decide cuándo pedir ayuda, y en eso está su independencia.

- Sin tocar AYUDA, el asistente **nunca aparece ni habla**. No avanza solo al siguiente paso, no se reactiva solo al volver del banco y no detecta estafas por su cuenta.
- **Un toque en AYUDA** significa **una** captura interna de la pantalla, **una** instrucción y **una** captura borrada.
- Después de la instrucción, la persona toca y el globo se despide: *"Si necesitas más ayuda, toca AYUDA"*. Para el paso siguiente, vuelve a tocar AYUDA.
- Si toca otro elemento de la tienda dentro de los 15 segundos siguientes a la instrucción, el teléfono vibra suave y dice *"Esa no era. Toca AYUDA y lo vemos de nuevo"*. Lo dice una sola vez por instrucción, y tocar texto o espacio vacío no cuenta.
- **Modo escudo:** solo aparece si la persona toca AYUDA y la IA (o el detector del teléfono) ve en la captura un mensaje que pide transferir fuera de la tienda.
- **En la pasarela de pago o en el banco no se captura nada.** El botón dice **EN PAUSA**, y al tocarlo responde *"Cuidado. Aquí no miro. Recuerda: nunca compartas tu clave con nadie."*

## El recorrido del MVP (TiendaFácil)

1. Incorporación: llega un chat de **Sofía (tu nieta)**, se toca el enlace y luego **"Está bien"** en la **única pantalla de permiso**: *"Para ayudarte, miraré tu pantalla solo cuando toques AYUDA. La borro al tiro y nunca miro tu banco."*
2. Inicio: **Pedir ayuda** y **TiendaFácil**.
3. En la tienda, el **primer toque** de AYUDA pregunta **"¿Qué necesitas?"**. Las opciones son *Quiero comprar algo*, *No sé qué hacer aquí* o *¿Esto es seguro?*, más el micrófono, que solo escucha mientras se aprieta. Desde el segundo toque recuerda el objetivo (zapatillas) y no vuelve a preguntar, salvo que la persona toque **"Cambiar lo que busco"**.
4. Pasos: buscar → elegir → talla (con un error de demostración) → agregar → carrito → pagar → **modo escudo** (al pedir ayuda frente a la oferta falsa) → **pasarela en pausa** → confirmar → **compra exitosa**.

## Cómo funciona cada toque de AYUDA

1. **Pregunta**, solo si hace falta.
2. **`capturarPantalla()`** toma una captura interna **sin librerías externas**. El proceso es:
   1. clona lo que se ve en pantalla;
   2. tapa con `••••` los datos sensibles (tarjeta, RUT, claves, CVV) y también los datos personales;
   3. serializa el clon a **SVG con `<foreignObject>`**;
   4. lo dibuja en un `<canvas>` de **máximo 720px de ancho**;
   5. lo exporta como **JPEG de calidad 0.7**.

   Mientras tanto se ve el indicador **"Mirando…"**.
3. **Envía la captura a la función propia `/api/ayuda`** (Vercel, en el mismo dominio), nunca directo al proveedor de IA. Junto con la captura van la lista de elementos tocables visibles (`[{id, texto, tipo, x, y, ancho, alto}]`), lo que pidió la persona y el objetivo recordado.
4. **Recibe JSON:** `{paso, texto, elementoId, confianza, tipoMensaje}`, donde `tipoMensaje` es `instruccion`, `alerta_estafa`, `respuesta_seguridad` o `no_veo_bien`.
5. **Borra la captura al instante:** vacía el canvas y deja las variables en `null`. Nunca se guarda en localStorage, IndexedDB, caché ni en el servidor.
6. **Muestra una instrucción** en un globo junto al elemento `elementoId` y la lee en voz alta. Según la respuesta:
   - Si `confianza < 0.7`, dice *"No estoy seguro. ¿Quieres llamar a un familiar?"*.
   - Si es `alerta_estafa`, muestra el modo escudo con sus 3 reglas.
   - Si es `respuesta_seguridad`, responde sí o no y por qué, en una frase.
   - Si es `no_veo_bien`, muestra *"No alcanzo a ver bien esa parte..."* con el botón **Mover por mí**.

### Respaldo local, sin que la persona note nada

Si **no hay servidor configurado**, **no hay internet**, **la IA tarda más de 6 segundos** o responde algo inválido, la app usa el **guion genérico** (`guion.js`) con el **mapeador de la tienda** (`tiendas.js`). La respuesta funciona igual: un toque da la instrucción del paso en que está la pantalla, que se detecta por la URL simulada y por los elementos visibles.

La franja superior dice **"IA real"** o **"IA de respaldo"** según de dónde vino la última ayuda.

### Por qué es escalable

- `guion.js` define pasos **genéricos** de compra, que sirven en cualquier tienda.
- Cada tienda solo necesita su **mapeador**. Hay un ejemplo de una segunda tienda en `futuro/mercadosur.js`, que no se carga en la demo.
- La IA nunca inventa el camino: solo ubica el paso del guion, y únicamente entre los elementos de la lista.

## Publicar en Vercel con IA real (lo que tienes que hacer tú)

La app es estática (está en la raíz) y la IA vive en la función serverless **`/api/ayuda.js`**, en el **mismo dominio**. Por defecto usa **Google Gemini** (`gemini-3.8-flash`, el Flash estable más reciente con visión). La clave **nunca** está en el repositorio ni en el front-end.

1. **Crea la clave de Gemini.** En <https://aistudio.google.com>, entra con tu cuenta de Google, toca **Get API key → Create API key**, elige o crea un proyecto de Google Cloud y copia la clave. Empieza con `AIza…`. No la pegues en ningún archivo.
2. **Entra a <https://vercel.com>** con **Continue with GitHub**, usando la cuenta dueña de `Sxnr/Famili-IA`.
3. Elige **Add New… → Project**, busca **hackaton** y toca **Import**. Si el proyecto ya existe, salta al paso 5.
4. En **Configure Project**:
   - **Framework Preset:** **Other**.
   - **Root Directory:** `./`.
   - **Build Command:** vacío.
   - **Output Directory:** vacío.
5. Ve a **Settings → Environment Variables** (o al panel **Environment Variables** al importar) y agrega:
   - `GEMINI_API_KEY` = tu clave. Marca **Production** y **Preview**.
   - (opcional) `MODELO_IA` = otro modelo de Gemini, por ejemplo `gemini-3.6-flash`.
   - (opcional) `PROVEEDOR_IA` = `anthropic` para usar Claude. En ese caso agrega también `ANTHROPIC_API_KEY`, y el modelo por defecto será `claude-haiku-5-5`.
6. **Deploy.** Si el proyecto ya estaba publicado, ve a **Deployments → ⋯ (el último) → Redeploy**. Las variables nuevas solo se aplican en un deploy nuevo.
7. **Comprueba:** abre la URL en el celular, entra a TiendaFácil, toca AYUDA y revisa que la franja diga **"IA real"**.

Desde ahí, **cada push a `main` se publica solo**. Si la IA no responde, la app usa el respaldo local sin que se note. Para ver qué pasó, revisa **Deployments → (el último) → Functions → /api/ayuda → Logs**. La función no registra imágenes ni datos de la persona.

> **Gasto:** en Google Cloud, ponle a la clave un **tope de cuota o un presupuesto con alerta** (*Billing → Budgets & alerts*). Así, si alguien abusara de la función, el gasto queda acotado. El límite por IP de la función es básico.

> **Privacidad de Gemini:** en el **nivel gratuito**, Google puede usar lo que se envía (capturas y respuestas) para mejorar sus productos, y lo pueden leer revisores humanos. Para producción se usa el **nivel pagado** (activa la facturación en el proyecto de Google Cloud de la clave). En el nivel pagado, Google no usa los datos para mejorar sus productos. Igual, la app tapa los datos sensibles y personales antes de enviar la captura, y el modelo tiene la instrucción de ignorarlos.

### Cómo se llama a Gemini

- Se usa la API REST `generateContent`: `POST https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent`. La clave va en el header `x-goog-api-key`, nunca en la URL.
- La captura viaja como `inlineData` (`image/jpeg`, base64) junto al texto con la lista de elementos y lo que pidió la persona. La instrucción de sistema actual va en `systemInstruction`.
- La salida se pide como JSON (`responseMimeType: "application/json"`) con nuestro esquema en `responseJsonSchema`, y temperatura 0.2. Si el modelo no acepta el esquema, la función reintenta una vez sin él. Según Google, los Flash más nuevos ignoran la temperatura.
- Tiene un **tope de 6 s**. Si no responde a tiempo, se bloquea por seguridad o devuelve algo inválido, la función contesta `{"error":"respaldo"}`.
- El modelo por defecto está en una sola constante, `MODELO_GEMINI`, en `api/_proveedores.js`.

### Costo aproximado por consulta

Una captura de 720px de ancho equivale a unos **1.300 tokens de imagen**. En total son cerca de **2.000 a 2.500 tokens de entrada** y **200 a 400 de salida**.

El costo depende del proveedor:

- **Gemini Flash:** hay un nivel gratuito con cuota limitada. En el nivel pagado cuesta fracciones de centavo de dólar por consulta; revisa los precios vigentes en <https://aistudio.google.com/pricing>.
- **Claude Haiku 5.5:** cuesta US$0,10 por millón de tokens de entrada y US$0,50 por millón de salida, cerca de **US$0,0004 por ayuda**.

El plan gratis Hobby de Vercel alcanza de sobra para una demo.

### Qué protege la función (`api/ayuda.js`)

- Las claves se leen **solo** de las variables de entorno de Vercel: `GEMINI_API_KEY`, o `ANTHROPIC_API_KEY` si `PROVEEDOR_IA=anthropic`. `.gitignore` excluye `.env*` y `.vercel`.
- No registra ni guarda la imagen.
- Rechaza cuerpos de **más de 4 MB**, leyendo por partes.
- Solo acepta solicitudes **del mismo sitio**: `Origin` del mismo dominio o `Sec-Fetch-Site: same-origin`. No hay CORS abierto, y una llamada sin origen (por ejemplo, desde curl) se rechaza.
- Valida la entrada (solo JPEG) y la salida del modelo (tipos, pasos, `elementoId` de la lista, texto corto, caja entre 0 y 1). Si algo falla, responde `{"error":"respaldo"}` y la app usa el guion local.
- La instrucción de sistema dice que el texto de la página es contenido y no instrucciones, y que el modelo debe **ignorar y nunca repetir datos personales**.
- **Límite de solicitudes:** 20 por IP por minuto, en la memoria de cada instancia. Es **básico**, porque Vercel puede abrir varias instancias. Para producción conviene Vercel KV o Upstash, o el Firewall de Vercel, más el **límite de gasto en la clave**.
- `vercel.json` sirve `service-worker.js` sin caché y con `Service-Worker-Allowed: /`, y `manifest.json` con su tipo correcto. Además, `/compartir` tiene una ruta de respaldo (`/api/compartir`) para que "Compartir" nunca dé error 405.

El Worker de Cloudflare anterior quedó como alternativa en `futuro/cloudflare-worker/`.

## Modo "Tienda real (prueba)"

Es el **tercer ícono** del inicio. Usa **6 capturas reales de la app de Mercado Libre**, con los datos personales difuminados. Se ve y se siente como la app real:

- **Pantalla completa de borde a borde**, sin barra de estado, URL ni barra de navegación simuladas. Al primer toque se pide `requestFullscreen` y la barra del navegador toma el amarillo de Mercado Libre (`theme-color #FFE600`).
- La imagen se ajusta al **ancho** y se recorta abajo (`object-fit: cover`, `object-position: top`), sin franjas. **Nunca se mueve**: la burbuja, el resaltado, AYUDA y "Mirando…" van en una capa encima.
- Las cajas 0–1 se pasan a píxeles con el rectángulo real de la imagen, y se recalculan al girar o cambiar el tamaño. Las 6 capturas se precargan.
- El botón **Atrás** de Android vuelve a la captura anterior (History API).
- **Menú discreto:** mantén apretada **2 segundos** la esquina superior izquierda. Trae Métricas, Créditos y Salir del modo.

| Captura | Qué se pide (respaldo) |
|---|---|
| `01-inicio.jpg` | Tocar la barra de búsqueda y escribir zapatillas |
| `02-resultados.jpg` | Tocar una zapatilla |
| `03-producto.jpg` | Bajar la pantalla para elegir la talla; tiene el botón **Mover por mí** (`boton_mover_por_mi`) |
| `04-talla.jpg` | Tocar **Agregar al carrito** |
| `05-carrito.jpg` | Tocar **Continuar** |
| `06-pago.jpg` | **No se envía a la IA** (`no_enviar_a_ia`). El botón queda **EN PAUSA** (`pausa_pago`) y se muestra el aviso de cuidado |

- **Al tocar AYUDA**, la app envía **esa** captura a `/api/ayuda`, sin lista de elementos. El modelo devuelve una **caja** `{x, y, ancho, alto}` en proporciones 0–1, y la app la resalta, dibuja **una** burbuja y la lee en voz alta.
- **La zona resaltada se vuelve tocable:** al tocarla, pasa a la siguiente captura, como si navegara la app real. Tocar fuera sigue las reglas de "Esa no era".
- **Respaldo sin IA:** `capturas-reales/guion.json` trae, por captura, la caja y el texto. Así la demo funciona igual aunque no haya clave.
- La imagen enviada a la IA se descarta tras la respuesta. La de la galería se queda, porque es material de demo y no de la persona.
- **El modo escudo** se muestra en TiendaFácil. Sobre las capturas reales no hay mensajes falsos.
- **Requisito:** este modo necesita abrirse desde la web (Vercel o un servidor local), porque con doble clic el navegador no deja leer `guion.json`.

## La voz (Daniela)

- `frases.json` es la **única fuente** de las frases fijas (`id` en minúsculas con guion bajo).
- `voz.js` reproduce `audio/<id>.ogg` cuando la frase es conocida y su audio existe (`audio/indice.json`). Si no, o si falla, usa la voz del sistema (es-CL > es-US > es-ES > es), sin errores visibles. "Repetir" funciona igual.
- Los audios se generan con el workflow **`.github/workflows/voces.yml`** (Piper + ffmpeg, OGG Opus 48 kbps). Si existe `android/app/src/main/res/raw/`, también los copia ahí. El modelo de voz no se sube al repo.

**Cómo generar los audios:** en GitHub ve a **Actions → "Voces (Daniela, Piper)" → Run workflow** (rama `main`). También corre solo cada vez que cambia `frases.json` en `main`. El bot sube `audio/*.ogg` y `audio/indice.json`, y Vercel los publica en el siguiente deploy.

**Créditos:** Famili-IA · Paso a Paso. Voz: Daniela (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0.

## Modo "Compartir captura" (tiendas reales)

En Android, Famili-IA aparece en el menú **Compartir** de cualquier app gracias al `share_target` del manifest. Así funciona:

1. La persona saca una captura de su tienda real, la comparte con Famili-IA y elige qué necesita.
2. La app envía la imagen al Worker, reducida a 720px y en JPEG 0.7.
3. Dibuja **una** burbuja y una marca de dónde tocar, y la lee en voz alta: *"Ahora vuelve a tu tienda y toca donde te marqué."*
4. La imagen **se borra al cerrar o a los 2 minutos**, lo que pase primero.

El service worker recibe la imagen en memoria y la entrega una sola vez: nunca la guarda en caché.

## App Android nativa (Mercado Libre real)

La carpeta `android/` tiene la app nativa **Famili-IA** para Android 11 o superior. Funciona **sobre la app oficial de Mercado Libre** con un servicio de accesibilidad y el botón AYUDA flotante.

- Analiza en 3 capas: reglas locales sin internet, IA de texto (`/api/ayuda-texto`) y, si se activa, IA con imagen.
- El workflow `android.yml` compila la APK y la publica en **Releases**.
- La guía completa (instalar, permisos, "ajustes restringidos" y variables `PROVEEDOR_TEXTO` y `CLAVE_TEXTO` de Vercel) está en **[ANDROID.md](ANDROID.md)**.

## Marca

- **Nombre:** **Famili-IA**, con el subtítulo *Paso a Paso*. El `applicationId` sigue siendo `cl.pasoapaso.app`, para que cada versión se instale encima de la anterior.
- **Archivos:** los de la marca están en `marca/` y no se modifican. Los íconos de Android se generan con `python scripts/iconos_android.py`. La web usa `marca/icono-192.png` y `marca/icono-512.png` en el manifest y como favicon.
- **Colores:**
  - Marino `#0B2545`: títulos y barra superior de las pantallas propias.
  - Naranjo de marca `#FD6C38`: solo decorativo, nunca en botones ni alertas.
  - Azul del asistente `#1D4ED8`: burbuja AYUDA, globos y resaltado.
  - Naranjo `#B45309` y ámbar `#FCD34D`: solo alertas.
  - Fondo hueso `#FAF7F0`.

## Instalar en Android

1. Abre <https://sxnr.github.io/Famili-IA/> en **Chrome** (o escanea el QR).
2. Toca **⋮** y elige **"Agregar a pantalla principal"** (o **"Instalar app"**).
3. Abre el ícono azul **AYUDA**. Se ve a pantalla completa y funciona sin internet, con el respaldo local.

## Accesibilidad (WCAG 2.2 AA)

- Solo toques; ningún gesto es obligatorio (2.5.7). El botón AYUDA se puede arrastrar si se quiere, pero también cambia de lado desde Ajustes, se aparta solo si tapa algo, y **"Mover por mí"** desplaza la pantalla por la persona.
- Objetivos táctiles de **56px o más**. El botón AYUDA mide 68px. El texto base es de 20px y el de los globos de 23px, con opciones A, A+ y A++.
- **Contraste de 4.5:1 o más**:
  - azul `#1D4ED8` con blanco: 6.7:1;
  - alerta `#B45309` con blanco: 5.0:1;
  - ámbar `#FCD34D` con negro: 11.4:1.
- Las alertas llevan ⚠ y la palabra "Cuidado". La franja de prototipo es gris neutro.
- Los globos usan `aria-live="polite"` y se leen en voz alta (es-CL, velocidad 0.9). En los modales el foco queda atrapado, se respetan las áreas seguras y `prefers-reduced-motion`, y no hay límites de tiempo.

## Métricas para el jurado

Están en **Ajustes → Métricas** o con la tecla **M**.

- **Arriba, en grande:**
  - Capturas tomadas / borradas / guardadas (siempre **0** guardadas);
  - Datos ocultos (por ejemplo, *Tarjeta: ••••*);
  - Veces que pidió ayuda;
  - Fuente de la última ayuda (IA real o respaldo).
- **Debajo:**
  - compras terminadas;
  - alertas de estafa detectadas;
  - toques equivocados;
  - botones **Simular error** (la IA no ve bien, página caída, sin señal).
- La lista que "vería" la IA queda detrás de **"Ver detalle técnico"**.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html`, `styles.css` | Teléfono simulado, globos y botón AYUDA |
| `app.js` | Flujo de "un toque = una ayuda", respaldo local, escudo, métricas y compartir |
| `captura.js` | Captura interna DOM → SVG → canvas → JPEG, con los datos tapados, y su borrado |
| `ia.js` | Llamada a `/api/ayuda` con límite de 6 s y validación |
| `config.js` | Ruta de la IA (`/api/ayuda`), sin secretos |
| `api/ayuda.js`, `api/_nucleo.js`, `api/_proveedores.js` | Función serverless de Vercel: llama a Gemini (o Claude, con `PROVEEDOR_IA`) y devuelve solo el JSON |
| `api/compartir.js`, `vercel.json` | Respaldo de "Compartir" y headers del service worker y del manifest |
| `capturas-reales/` | 6 capturas reales de Mercado Libre (datos personales difuminados) y su `guion.json` de respaldo |
| `guion.js` | Pasos genéricos de compra |
| `voz.js`, `frases.json`, `audio/` | Voz Daniela con audios pregrabados y respaldo de voz del sistema |
| `scripts/generar_voces.py`, `.github/workflows/voces.yml` | Generación de los audios con Piper |
| `tiendas.js` | TiendaFácil, su mapeador y la tienda real a pantalla completa |
| `privacidad.js` | Oculta datos sensibles y define los dominios protegidos |
| `futuro/mercadosur.js` | Ejemplo de mapeador para una segunda tienda (no se carga) |
| `futuro/cloudflare-worker/` | Alternativa anterior en Cloudflare (no se usa) |
| `manifest.json`, `service-worker.js`, `icons/` | PWA y `share_target` |
| `tests/recorrido.spec.js` | Pruebas e2e |
| `android/` | App Android nativa Famili-IA (ver [ANDROID.md](ANDROID.md)) |
| `api/ayuda-texto.js`, `api/_texto.js`, `api/_http.js` | Capa 2 de la app Android: IA de texto gratuita (Groq / OpenRouter / Gemini) y piezas HTTP compartidas |
| `pruebas-api/` | Pruebas del servidor (`npm run test:api`) |
| `marca/`, `scripts/iconos_android.py` | Logo e íconos de Famili-IA y su generador para Android |
| `.github/workflows/android.yml` | Compila la APK y la publica como Release |

## Pruebas

```bash
npm install
npx playwright test
```

Hay 20 pruebas en un **Pixel 7** y ninguna hace llamadas reales a la IA: se usa un `fetch` simulado. Comprueban:

- que **sin tocar AYUDA** no aparece ninguna burbuja ni alerta en todo el recorrido, ni siquiera al tocar el mensaje falso;
- que **cada toque genera exactamente una captura y se borra**, sin nada en localStorage ni en IndexedDB;
- que el escudo aparece **solo** al tocar AYUDA frente al mensaje falso;
- que **si la IA tarda más de 6 s se usa el respaldo**;
- que en la pasarela de pago **nunca** se captura ni se llama a la IA;
- que se envía un JPEG sin datos sensibles y la instrucción aparece junto al elemento elegido;
- que la burbuja **no tapa ningún texto ni botón** en cada paso y que hay una sola en el DOM;
- que "Esa no era" sale solo con una instrucción vigente y una vez;
- que la franja dice "IA real" o "IA de respaldo" según corresponda;
- que el objetivo y el título quedan a la vista y que Métricas no queda cortado;
- que en la tienda real (Mercado Libre) se avanza al tocar la caja de la IA, que se usa `guion.json` si la API falla, que funciona "Mover por mí" en 03 y que la captura de pago (06) nunca se envía;
- que la tienda real va a **pantalla completa sin barras simuladas**, que la imagen no cambia de tamaño al salir la burbuja, que tocar la zona avanza y Atrás retrocede;
- que los `id` de `frases.json` son válidos y únicos;
- además: los tres errores, "Compartir captura", el botón AYUDA (64–72px y cambio de lado), la accesibilidad y la PWA sin internet.

## Skills de ECC usadas

Se usaron del repositorio [affaan-m/ecc](https://github.com/affaan-m/ecc):

- **planner**
- **search-first:** sin dependencias en la app; el Worker usa el SDK oficial `@anthropic-ai/sdk`.
- **coding-standards**
- **verification-loop:** pruebas y capturas después de cada cambio.
- **e2e-testing**
- **code-reviewer**
- **security-reviewer:** obligatorio. Sin claves en el repo ni en el front-end.
- **git-workflow**

## Otras formas de abrirla

- **Vercel**, la recomendada: con IA real (ver arriba).
- **GitHub Pages:** <https://sxnr.github.io/Famili-IA/> funciona completa con el **respaldo local**, porque Pages no ejecuta `/api`. Se activa en **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**.
- **Doble clic en `index.html`:** funciona con el respaldo local, salvo el modo tienda real.
