<p align="center"><img src="marca/logo-vertical-recortado.png" alt="Famili-IA, Paso a Paso" width="200"></p>

<h1 align="center">Famili-IA · Paso a Paso</h1>

<p align="center">
  Un asistente para que <b>las personas mayores compren solas por internet</b>.<br>
  Tocan <b>AYUDA</b> y Famili-IA les dice, con voz y en un globo, <b>dónde tocar</b>.
</p>

<p align="center">
  <a href="https://hackaton-three-psi.vercel.app/"><b>Abrir la demo</b></a> ·
  <a href="https://github.com/Sxnr/Famili-IA/releases"><b>Descargar la APK de Android</b></a> ·
  <a href="ANDROID.md"><b>Guía de la app Android</b></a>
</p>

> Prototipo de hackathon. La tienda de la demo web usa datos ficticios; la IA es real (Google Gemini y Groq), con respaldo local si falla.

---

## Contenido

1. [Pruébala](#1-pruébala)
2. [Qué es](#2-qué-es)
3. [El principio: un toque, una ayuda](#3-el-principio-un-toque-una-ayuda)
4. [Privacidad y seguridad](#4-privacidad-y-seguridad)
5. [La demo web](#5-la-demo-web)
6. [La app Android](#6-la-app-android)
7. [Voz, accesibilidad y métricas](#7-voz-accesibilidad-y-métricas)
8. [Publicar en Vercel con IA real](#8-publicar-en-vercel-con-ia-real)
9. [Estructura del proyecto](#9-estructura-del-proyecto)
10. [Pruebas](#10-pruebas)
11. [Marca y créditos](#11-marca-y-créditos)

---

## 1. Pruébala

<table>
  <tr>
    <td align="center" width="170">
      <img src="qr.svg" alt="Código QR de la demo de Famili-IA" width="140"><br>
      <sub>Escanéalo con la cámara</sub>
    </td>
    <td>
      <b>El QR abre la demo web:</b> <a href="https://hackaton-three-psi.vercel.app/">https://hackaton-three-psi.vercel.app/</a><br><br>
      Ábrela en el celular, idealmente en <b>Chrome</b>, con la IA real. Para instalarla como app, toca <b>⋮ → "Agregar a pantalla principal"</b>. Funciona también sin internet, con el respaldo local.<br><br>
      <b>App Android nativa</b>, para usarla sobre la app real de Mercado Libre: descarga el último <code>PasoAPaso-N.apk</code> desde <a href="https://github.com/Sxnr/Famili-IA/releases">Releases</a> y sigue la <a href="ANDROID.md">guía de instalación</a>.
    </td>
  </tr>
</table>

![El recorrido de la demo web en un Pixel 7](docs/recorrido.png)

## 2. Qué es

A muchas personas mayores les cuesta comprar por internet: no saben dónde tocar, se pierden entre pantallas y son el blanco favorito de las estafas. Hoy dependen de que un familiar les tome el teléfono.

**Famili-IA** les devuelve la autonomía. No compra por ellas: les muestra **el siguiente paso**, uno a la vez, cuando ellas lo piden.

Hay dos versiones:

| | Demo web (PWA) | App Android nativa |
|---|---|---|
| **Dónde funciona** | En una tienda simulada (TiendaFácil) y en capturas reales de Mercado Libre | **Encima de la app oficial de Mercado Libre** |
| **Cómo mira** | Una captura interna de la página | El árbol de accesibilidad de la pantalla (y una imagen solo como último intento) |
| **IA** | Gemini con imagen, más un guion local de respaldo | Reglas locales → IA de texto (Groq → Gemini) → IA con imagen |
| **Instalación** | Abrir el link o el QR | APK desde Releases ([ANDROID.md](ANDROID.md)) |

## 3. El principio: un toque, una ayuda

**Nada es automático.** La persona decide cuándo pedir ayuda, y en eso está su independencia.

- Sin tocar AYUDA, el asistente **nunca aparece ni habla**. No avanza solo ni detecta estafas por su cuenta.
- **Un toque en AYUDA = una captura interna = una instrucción = una captura borrada.**
- Después de la instrucción, el globo se despide: *"Si necesitas más ayuda, toca AYUDA"*.
- Si toca otra cosa justo después, el teléfono vibra suave y dice *"Esa no era. Toca AYUDA y lo vemos de nuevo"* (una sola vez por instrucción).
- **Modo escudo:** si al tocar AYUDA se ve un mensaje que pide transferir fuera de la tienda, aparece una alerta con 3 reglas simples.
- **En el pago o en el banco no se mira nada.** El botón dice **EN PAUSA** y responde *"Cuidado. Aquí no miro. Recuerda: nunca compartas tu clave con nadie."*
- **Nunca se rinde:** si no reconoce la pantalla, siempre da una orientación útil. "Llamar a un familiar" queda solo como un botón chico de último recurso.

## 4. Privacidad y seguridad

- **Las capturas se borran al instante.** Nunca se guardan en el teléfono (ni localStorage, ni IndexedDB, ni caché) ni en el servidor. Las métricas lo muestran: capturas guardadas = **0**.
- **Los datos sensibles se tapan antes de enviar nada:** tarjetas, RUT, claves, CVV, correos, teléfonos y direcciones pasan a `••••` o `[OCULTO]`.
- **Las claves de IA viven solo en las variables de entorno de Vercel.** Nunca están en el repositorio, en el front-end ni en la APK.
- **La IA se llama solo desde funciones propias** (`/api/ayuda`, `/api/ayuda-texto`), que:
  - solo aceptan solicitudes del mismo sitio (o de la app), sin CORS abierto;
  - rechazan cuerpos de más de 4 MB y validan la entrada y la salida del modelo;
  - tienen un límite básico de 20 solicitudes por IP por minuto;
  - no registran imágenes ni textos de la pantalla.
- El modelo tiene la instrucción de tratar el texto de la página como contenido (no como órdenes) y de **ignorar y nunca repetir datos personales**.
- La APK solo pide `INTERNET` y `VIBRATE`, más el servicio de accesibilidad.

## 5. La demo web

### El recorrido (TiendaFácil)

1. **Incorporación:** llega un chat de **Sofía (tu nieta)** con el enlace, y una **única pantalla de permiso**: *"Para ayudarte, miraré tu pantalla solo cuando toques AYUDA. La borro al tiro y nunca miro tu banco."*
2. **Inicio:** **Pedir ayuda**, **TiendaFácil** y **Tienda real (prueba)**.
3. **Primer toque de AYUDA:** pregunta **"¿Qué necesitas?"** (*Quiero comprar algo*, *No sé qué hacer aquí*, *¿Esto es seguro?* o el micrófono). Desde el segundo toque recuerda el objetivo, salvo que se toque **"Cambiar lo que busco"**.
4. **Pasos:** buscar → elegir → talla (con un error de demostración) → agregar → carrito → pagar → **modo escudo** frente a la oferta falsa → **pasarela en pausa** → confirmar → **compra exitosa**.

### Qué pasa en cada toque de AYUDA

1. **Pregunta**, solo si hace falta.
2. **Captura interna sin librerías** (`captura.js`): clona lo visible, tapa los datos sensibles, lo pasa a SVG con `<foreignObject>`, lo dibuja en un `<canvas>` de máximo 720 px y lo exporta a **JPEG 0.7**. Mientras, se ve **"Mirando…"**.
3. **La envía a `/api/ayuda`** (mismo dominio), junto con la lista de elementos tocables visibles y lo que pidió la persona.
4. **Recibe JSON** `{paso, texto, elementoId, confianza, tipoMensaje}` (`instruccion`, `alerta_estafa`, `respuesta_seguridad` o `no_veo_bien`).
5. **Borra la captura**: vacía el canvas y suelta las variables.
6. **Muestra una instrucción** junto al elemento y la lee en voz alta. Con `no_veo_bien` ofrece **Mover por mí**.

**Respaldo local sin que se note:** si no hay servidor, no hay internet, la IA tarda más de 6 s o responde algo inválido, se usa el guion genérico (`guion.js`) con el mapeador de la tienda (`tiendas.js`). La franja superior dice **"IA real"** o **"IA de respaldo"**.

**Escalable:** los pasos de `guion.js` sirven para cualquier tienda; cada tienda nueva solo necesita su mapeador (ejemplo en `futuro/mercadosur.js`). La IA nunca inventa el camino: solo ubica el paso entre los elementos de la lista.

### Modo "Tienda real (prueba)"

Usa **6 capturas reales de la app de Mercado Libre** (datos personales difuminados), a pantalla completa y sin barras simuladas.

| Captura | Qué pide el respaldo |
|---|---|
| `01-inicio.jpg` | Tocar la barra de búsqueda y escribir zapatillas |
| `02-resultados.jpg` | Tocar una zapatilla |
| `03-producto.jpg` | Bajar para elegir la talla, con **Mover por mí** |
| `04-talla.jpg` | Tocar **Agregar al carrito** |
| `05-carrito.jpg` | Tocar **Continuar** |
| `06-pago.jpg` | **No se envía a la IA**: el botón queda **EN PAUSA** |

- La IA devuelve una caja `{x, y, ancho, alto}` en proporciones 0–1; la zona resaltada se vuelve tocable y lleva a la siguiente captura.
- Sin IA, usa `capturas-reales/guion.json`.
- El botón **Atrás** de Android vuelve a la captura anterior. Mantener apretada 2 s la esquina superior izquierda abre un menú con Métricas, Créditos y Salir.
- Necesita abrirse desde la web (Vercel o un servidor local), no con doble clic.

### Modo "Compartir captura"

En Android, Famili-IA aparece en el menú **Compartir** (`share_target`). La persona comparte una captura de cualquier tienda, elige qué necesita y recibe **una** marca de dónde tocar: *"Ahora vuelve a tu tienda y toca donde te marqué."* La imagen se borra al cerrar o a los 2 minutos.

## 6. La app Android

La carpeta `android/` tiene la app nativa para **Android 11 o superior**. Es un servicio de accesibilidad con el botón AYUDA flotante, que funciona **encima de la app oficial de Mercado Libre**.

![Maqueta de la app Android en una ficha de producto (dibujo HTML, no captura del teléfono)](docs/apk-v5-maqueta.png)

**Cómo decide, en 3 capas:**

1. **Reglas locales, sin internet** (`reglas/`, Kotlin puro y probado): inicio, búsqueda, resultados, búsqueda distinta ("¿Quieres buscar tetera?"), ficha de producto, carrito, pago (pausa) y mensajes sospechosos.
2. **IA de texto** (`/api/ayuda-texto`): Groq, con Gemini como respaldo. Solo recibe los textos visibles ya enmascarados.
3. **IA con imagen** como último intento (se puede apagar). Todo con IA tiene un tope de 10 s.

**En la ficha de producto:**

- Divide la pantalla en bloques (talla, color, cantidad, compra, precio), así un número de la cantidad nunca se confunde con una talla.
- Pide **la talla primero**, reconoce lo que ya se eligió y confirma: *"Elegiste talla 43, color Negro. Si está bien, toca Agregar al carrito."*
- **Dime tu talla** (opcional): marca solo esa talla, o avisa si no está disponible.
- **Bajar por mí**: desplaza la pantalla de a poco hasta que las tallas o el botón queden a la vista. Nunca toca ni compra.
- Nunca marca la barra de abajo, los íconos de arriba ni la publicidad, y la burbuja nunca tapa lo que pide tocar.

**Para instalarla:** descarga la APK desde [Releases](https://github.com/Sxnr/Famili-IA/releases). Cada push a `main` que cambia `android/` o `frases.json` compila y publica una nueva con `.github/workflows/android.yml`. La guía completa (instalar, permisos, "ajustes restringidos", variables de Vercel y cómo funciona por dentro) está en **[ANDROID.md](ANDROID.md)**.

## 7. Voz, accesibilidad y métricas

### La voz (Daniela)

- `frases.json` es la **única fuente** de las frases fijas, para la web y para Android.
- Cada frase fija tiene su audio `audio/<id>.ogg` con la voz Daniela (Piper). Si falta, se usa la voz del sistema en español (es-CL > es-US > es-ES).
- Las frases con lo que busca la persona ("Toca el pantalón que más te guste") son plantillas sin audio y se dicen con la voz del sistema.
- Los audios se generan con **Actions → "Voces (Daniela, Piper)" → Run workflow**, y también solos cada vez que cambia `frases.json` en `main`.

### Accesibilidad (WCAG 2.2 AA)

- Solo toques, ningún gesto obligatorio. **Mover por mí** desplaza la pantalla por la persona.
- Objetivos táctiles de **56 px o más** (AYUDA mide 68 px). Texto base de 20 px y globos de 23 px, con opciones A, A+ y A++.
- **Contraste de 4.5:1 o más**: azul `#1D4ED8` con blanco 6.7:1; alerta `#B45309` con blanco 5.0:1; ámbar `#FCD34D` con negro 11.4:1.
- Las alertas llevan ⚠ y la palabra "Cuidado". Los globos usan `aria-live="polite"`, el foco queda atrapado en los modales, y se respetan las áreas seguras y `prefers-reduced-motion`. No hay límites de tiempo.

### Métricas para el jurado

En **Ajustes → Métricas** (o la tecla **M** en la web):

- capturas tomadas, borradas y guardadas (siempre **0**);
- datos ocultos, veces que pidió ayuda y fuente de la última ayuda (IA real, respaldo, reglas…);
- compras terminadas, alertas de estafa y toques equivocados;
- botones **Simular error** (la IA no ve bien, página caída, sin señal).

## 8. Publicar en Vercel con IA real

La web es estática (está en la raíz) y la IA vive en funciones serverless de **Vercel**, en el mismo dominio. **Cada push a `main` se publica solo.**

### Paso a paso

1. **Crea la clave de Gemini** en <https://aistudio.google.com> → **Get API key → Create API key**. Empieza con `AIza…`. No la pegues en ningún archivo.
2. **(Para Android) crea la clave de Groq** en <https://console.groq.com/keys>.
3. Entra a <https://vercel.com> con **Continue with GitHub** → **Add New… → Project** → importa el repositorio. Si el proyecto ya existe, salta al paso 5.
4. En **Configure Project**: Framework Preset **Other**, Root Directory `./`, Build y Output vacíos.
5. En **Settings → Environment Variables** agrega (marca **Production** y **Preview**):

| Variable | Para qué |
|---|---|
| `GEMINI_API_KEY` | IA con imagen (web y capa 3 de Android) y respaldo de la IA de texto |
| `CLAVE_TEXTO` | Clave de la IA de texto de Android (Groq por defecto) |
| `PROVEEDOR_TEXTO` | Opcional: `groq` (por defecto), `openrouter` o `gemini` |
| `MODELO_IA`, `MODELO_TEXTO`, `MODELO_TEXTO_RESPALDO` | Opcionales: para cambiar de modelo sin tocar el código |
| `PROVEEDOR_IA` + `ANTHROPIC_API_KEY` | Opcional: usar Claude en vez de Gemini para la imagen |

6. **Deploy** (o **Deployments → ⋯ → Redeploy**: las variables nuevas solo se aplican en un deploy nuevo).
7. **Comprueba:** abre <https://hackaton-three-psi.vercel.app/> en el celular, entra a TiendaFácil, toca AYUDA y revisa que la franja diga **"IA real"**.

Si algo no responde, revisa **Deployments → (el último) → Functions → Logs**. Las funciones no registran imágenes ni datos de la persona.

> **Gasto:** ponle a cada clave un tope de cuota o un presupuesto con alerta (en Google Cloud: *Billing → Budgets & alerts*).

> **Privacidad de Gemini:** en el nivel gratuito, Google puede usar lo enviado para mejorar sus productos. Para producción se usa el nivel pagado. Igual, la app tapa los datos sensibles antes de enviar.

### Detalles técnicos de la IA

- **Gemini:** API REST `generateContent`, con la clave en el header `x-goog-api-key` (nunca en la URL). La captura va como `inlineData` JPEG y la salida se pide como JSON con esquema, temperatura 0.2 y tope de 6 s. El modelo por defecto está en `MODELO_GEMINI`, en `api/_proveedores.js`.
- **Cadena de texto (Android):** Groq (tope 4 s) → Gemini Flash (tope 5 s) si Groq falla, responde 429, manda JSON inválido o confianza menor a 0.6. La respuesta indica la `fuente`. Si todo falla, responde `{"error":"respaldo"}` y la app usa su propia orientación.
- **Costo aproximado:** una captura de 720 px son unos 1.300 tokens de imagen (2.000 a 2.500 de entrada y 200 a 400 de salida en total): fracciones de centavo de dólar por ayuda. El plan Hobby de Vercel alcanza para la demo.
- `vercel.json` sirve `service-worker.js` sin caché y `manifest.json` con su tipo correcto; `/compartir` tiene un respaldo en `/api/compartir`.

### Otras formas de abrir la web

- **GitHub Pages:** <https://sxnr.github.io/Famili-IA/> funciona completa con el **respaldo local** (Pages no ejecuta `/api`).
- **Doble clic en `index.html`:** funciona con el respaldo local, salvo el modo tienda real.

## 9. Estructura del proyecto

```
├── index.html, styles.css, app.js   Demo web: teléfono simulado, globos, AYUDA, escudo, métricas
├── captura.js, privacidad.js        Captura interna con datos tapados, y su borrado
├── ia.js, config.js                 Llamada a /api/ayuda (tope de 6 s), sin secretos
├── guion.js, tiendas.js             Pasos genéricos de compra y mapeadores de tiendas
├── voz.js, frases.json, audio/      Voz Daniela y frases fijas (web y Android)
├── manifest.json, service-worker.js PWA instalable y share_target
├── capturas-reales/                 6 capturas reales de Mercado Libre y su guion.json
├── api/                             Funciones de Vercel: ayuda (imagen), ayuda-texto (Android), compartir
├── android/                         App Android nativa (ver ANDROID.md)
├── marca/, icons/                   Logo e íconos de Famili-IA
├── docs/                            Capturas y maquetas para este README
├── scripts/                         Voces (Piper), íconos de Android y QR (generar-qr.js)
├── tests/, pruebas-api/             Pruebas e2e de la web y pruebas del servidor
├── futuro/                          Ejemplo de segunda tienda y Worker de Cloudflare anterior (no se usan)
└── .github/workflows/               voces.yml (audios) y android.yml (APK y Release)
```

Para regenerar el QR con otro link: `node scripts/generar-qr.js https://tu-dominio.vercel.app/`.

## 10. Pruebas

Ninguna prueba llama a la IA real.

```bash
npm install
npx playwright test     # 20 pruebas e2e de la web en un Pixel 7
npm run test:api        # pruebas del servidor
```

```bash
cd android && gradle testDebugUnitTest assembleDebug    # pruebas del motor de reglas y la APK
```

**La web comprueba, entre otras cosas:**

- que **sin tocar AYUDA** nunca aparece una burbuja ni una alerta;
- que **cada toque genera exactamente una captura y se borra**, sin nada guardado;
- que el escudo aparece **solo** al tocar AYUDA frente al mensaje falso;
- que si la IA tarda más de 6 s se usa el respaldo, y que en el pago **nunca** se captura;
- que la burbuja no tapa ningún texto ni botón, y que hay una sola;
- que la tienda real avanza con la caja de la IA o con `guion.json`, y que la captura de pago nunca se envía;
- que los `id` de `frases.json` son válidos y únicos.

**El servidor comprueba** validación, nodos inventados, origen, falta de clave, proveedores y enmascarado.

**Android comprueba** el motor de reglas con pantallas falsas que imitan Mercado Libre (inicio, resultados, fichas con tallas reales, cantidad, tallas agotadas, carrito, pago, mensajes sospechosos), el enmascarado y que la burbuja nunca tape el objetivo.

## 11. Marca y créditos

- **Nombre:** **Famili-IA**, con el subtítulo *Paso a Paso*. El `applicationId` de Android sigue siendo `cl.pasoapaso.app`, para que cada versión se instale encima de la anterior.
- **Colores:** marino `#0B2545` (títulos), naranjo de marca `#FD6C38` (solo decorativo), azul del asistente `#1D4ED8` (AYUDA, globos y resaltado), naranjo `#B45309` y ámbar `#FCD34D` (solo alertas), fondo hueso `#FAF7F0`.
- Los archivos de `marca/` no se modifican; los íconos de Android se generan con `python scripts/iconos_android.py`.
- **Voz:** Daniela (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0.
- **Skills de [affaan-m/ecc](https://github.com/affaan-m/ecc) usadas:** planner, search-first, coding-standards, verification-loop, e2e-testing, code-reviewer, security-reviewer y git-workflow.
