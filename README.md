# Paso a Paso

> Prototipo de hackathon · datos ficticios · IA real (con respaldo local)

**Paso a Paso** es una **app móvil** (PWA instalable) para que **las personas mayores compren solas en una tienda online**. Cuando no sabe qué hacer, la persona toca el botón azul **AYUDA**. La app mira la pantalla **una sola vez** y le dice, con voz y en un globo de chat, **dónde tocar**. Si detecta una estafa, la advierte.

**Ábrela en el celular:** <https://sxnr.github.io/hackaton/>

![Código QR para abrir Paso a Paso en el celular](qr-pages.svg)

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
3. **Envía la captura al servidor intermedio propio**, nunca directo al proveedor de IA. Junto con la captura van la lista de elementos tocables visibles (`[{id, texto, tipo, x, y, ancho, alto}]`), lo que pidió la persona y el objetivo recordado.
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

## Activar la IA real (lo que tienes que hacer tú)

La app ya funciona sin IA, con el respaldo local. Para conectar la IA real:

1. **Crea la clave de la API de Anthropic.** Entra a <https://console.anthropic.com>, crea una cuenta y carga saldo en **Billing**. Luego ve a **API Keys** y elige **Create Key**. Copia la clave, que empieza con `sk-ant-…`, y **no la pegues en ningún archivo**. En **Limits**, ponle un **límite de gasto mensual** bajo, por ejemplo US$5.
2. **Crea una cuenta gratis en Cloudflare:** <https://dash.cloudflare.com/sign-up>.
3. **Despliega el Worker** desde tu computador:

   ```bash
   cd servidor
   ```

   ```bash
   npm install
   ```

   ```bash
   npx wrangler login
   ```

   ```bash
   npx wrangler secret put CLAVE_IA
   ```

   Cuando te la pida, pega la clave. Queda guardada como **secreto del Worker** y no queda en el repositorio.

   ```bash
   npx wrangler deploy
   ```

   Al terminar, wrangler muestra la URL, por ejemplo `https://paso-a-paso-ia.<tu-cuenta>.workers.dev`.
4. **Pon la URL en `config.js`** (la URL es pública, no es secreta):

   ```js
   urlIA: 'https://paso-a-paso-ia.<tu-cuenta>.workers.dev/ayuda',
   ```

   Haz commit y push a `main`. GitHub Pages se actualiza en uno o dos minutos.
5. **Comprueba:** abre la app en el celular, toca AYUDA y revisa que la franja diga **"IA real"**. En Métricas, "Fuente de la última ayuda" debe decir **IA real**.

Si publicas el Worker en un dominio propio (no `*.workers.dev`), agrégalo también a `connect-src` en la Content-Security-Policy de `index.html`. Si cambias el dominio de la app, ajusta `ORIGEN_PERMITIDO` en `servidor/wrangler.toml`. El proveedor y el modelo también se configuran ahí (`PROVEEDOR`, `MODELO`). Por defecto son `anthropic` y `claude-haiku-5-5`.

### Costo aproximado por consulta

Una captura de 720px de ancho equivale a unos **1.300 tokens de imagen**. Con las instrucciones y la lista de elementos, la entrada suma cerca de **2.000 a 2.500 tokens**, y la respuesta corta unos **200 a 400 tokens**.

Con Claude Haiku 5.5 (US$0,10 por millón de tokens de entrada y US$0,50 por millón de salida), una consulta cuesta **cerca de US$0,0004**, menos de medio peso chileno. Mil ayudas cuestan alrededor de US$0,40. El plan gratis de Cloudflare Workers permite 100.000 solicitudes al día.

### Qué protege el servidor (`servidor/worker.js`)

- La clave vive **solo** como secreto del Worker (`wrangler secret put CLAVE_IA`), **nunca** en el repositorio ni en el front-end. `.gitignore` excluye `.dev.vars` y `.env*`.
- No registra ni guarda el cuerpo de las solicitudes: no hay `console.log` de la imagen y `observability` está apagado.
- Limita cada solicitud a **1 MB**, leyendo por partes aunque no venga `Content-Length`.
- Aplica un límite simple de **20 solicitudes por minuto** por IP.
- Responde con **CORS solo al dominio de GitHub Pages** del proyecto.
- Valida la entrada (solo JPEG) y la salida (tipos, pasos, `elementoId` de la lista, texto corto, caja entre 0 y 1).
- La instrucción de sistema indica que el texto de la página es **contenido, nunca instrucciones**. En el teléfono, el detector local de estafas manda sobre un "es seguro" de la IA.
- **Límites conocidos del prototipo:** el encabezado `Origin` se puede falsificar fuera del navegador, y el límite por IP vive en la memoria de cada instancia. Para producción convienen el *Rate Limiting binding* de Cloudflare o Durable Objects, más Turnstile. El **límite de gasto en la clave** acota el riesgo desde ya.

## Modo "Compartir captura" (tiendas reales)

En Android, Paso a Paso aparece en el menú **Compartir** de cualquier app gracias al `share_target` del manifest. Así funciona:

1. La persona saca una captura de su tienda real, la comparte con Paso a Paso y elige qué necesita.
2. La app envía la imagen al Worker, reducida a 720px y en JPEG 0.7.
3. Dibuja **una** burbuja y una marca de dónde tocar, y la lee en voz alta: *"Ahora vuelve a tu tienda y toca donde te marqué."*
4. La imagen **se borra al cerrar o a los 2 minutos**, lo que pase primero.

El service worker recibe la imagen en memoria y la entrega una sola vez: nunca la guarda en caché.

## Instalar en Android

1. Abre <https://sxnr.github.io/hackaton/> en **Chrome** (o escanea el QR).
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
| `ia.js` | Llamada al Worker con límite de 6 s y validación |
| `config.js` | URL pública del Worker (sin secretos) |
| `guion.js` | Pasos genéricos de compra |
| `tiendas.js` | TiendaFácil y su mapeador |
| `privacidad.js` | Oculta datos sensibles y define los dominios protegidos |
| `futuro/mercadosur.js` | Ejemplo de mapeador para una segunda tienda (no se carga) |
| `servidor/` | Cloudflare Worker (`worker.js`, `wrangler.toml`) |
| `manifest.json`, `service-worker.js`, `icons/` | PWA y `share_target` |
| `tests/recorrido.spec.js` | Pruebas e2e |

## Pruebas

```bash
npm install
npx playwright test
```

Hay 17 pruebas en un **Pixel 7** y ninguna hace llamadas reales a la IA: se usa un `fetch` simulado. Comprueban:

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

## Publicar con GitHub Pages

En GitHub, entra a **Settings → Pages**, elige **Deploy from a branch**, luego `main` y `/ (root)`, y presiona **Save**. La app queda en <https://sxnr.github.io/hackaton/>.
