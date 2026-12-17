<p align="center"><img src="marca/logo-vertical-recortado.png" alt="Famili-IA, Paso a Paso" width="190"></p>

<h1 align="center">Famili-IA · Paso a Paso</h1>

<p align="center">
  <b>Un asistente con IA para que las personas mayores compren solas por internet.</b><br>
  Tocan <b>AYUDA</b> y Famili-IA les dice, con voz y en un globo, <b>dónde tocar</b>. Un paso a la vez.
</p>

<p align="center">
  <a href="https://hackaton-three-psi.vercel.app/"><img alt="Demo en vivo" src="https://img.shields.io/badge/demo-en%20vivo-1D4ED8?style=for-the-badge"></a>
  <a href="https://github.com/Sxnr/Famili-IA/releases"><img alt="Descargar APK" src="https://img.shields.io/badge/Android-descargar%20APK-0B2545?style=for-the-badge&logo=android&logoColor=white"></a>
  <a href="https://github.com/Sxnr/Famili-IA/actions/workflows/android.yml"><img alt="Build Android" src="https://github.com/Sxnr/Famili-IA/actions/workflows/android.yml/badge.svg"></a>
</p>

<p align="center">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-sin%20frameworks-F7DF1E?logo=javascript&logoColor=black">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-offline-5A0FC8?logo=pwa&logoColor=white">
  <img alt="Kotlin" src="https://img.shields.io/badge/Kotlin-Android%2011%2B-7F52FF?logo=kotlin&logoColor=white">
  <img alt="Vercel" src="https://img.shields.io/badge/Vercel-serverless-000000?logo=vercel&logoColor=white">
  <img alt="Gemini" src="https://img.shields.io/badge/Google%20Gemini-visión-4285F4?logo=googlegemini&logoColor=white">
  <img alt="Groq" src="https://img.shields.io/badge/Groq-texto-F55036">
  <img alt="Playwright" src="https://img.shields.io/badge/Playwright-e2e-2EAD33?logo=playwright&logoColor=white">
</p>

<p align="center"><sub>Proyecto de hackathon terminado (diciembre de 2026). La demo y la APK quedan publicadas como muestra; no está en desarrollo activo.</sub></p>

<p align="center"><img src="docs/img/tienda-real.png" alt="Famili-IA guiando una compra en capturas reales de Mercado Libre: buscar, elegir, bajar a la talla, continuar y la pausa en el pago"></p>

---

## El problema

Comprar por internet se volvió obligatorio, pero para muchas personas mayores es un laberinto: botones que no se entienden, pantallas que cambian y estafas que se aprovechan de la confusión. Hoy la única ayuda real es que un familiar les tome el teléfono, y eso les quita autonomía.

## La solución

Famili-IA **no compra por la persona**: le muestra **el siguiente paso** cuando ella lo pide.

1. La persona toca el botón azul **AYUDA**.
2. Famili-IA mira la pantalla **una sola vez**, tapando antes los datos sensibles.
3. Una IA (o reglas locales, si no hay internet) decide el paso siguiente.
4. Aparece **un globo con una instrucción simple**, el botón exacto resaltado y la voz de Daniela que la lee.
5. La captura **se borra al instante**.

En el pago nunca mira nada: el botón queda **EN PAUSA**. Y si ve un mensaje que pide transferir fuera de la tienda, muestra una **alerta de estafa**.

## Pruébalo

<table>
  <tr>
    <td align="center" width="170">
      <img src="docs/img/qr.svg" alt="Código QR de la demo de Famili-IA" width="140"><br>
      <sub>Lleva a <a href="https://hackaton-three-psi.vercel.app/">hackaton-three-psi.vercel.app</a></sub>
    </td>
    <td>
      <b>Demo web (PWA):</b> escanea el QR o abre <a href="https://hackaton-three-psi.vercel.app/">hackaton-three-psi.vercel.app</a> en el celular. Incluye una tienda simulada (TiendaFácil) con todo el recorrido y un modo con capturas reales de Mercado Libre. Se puede instalar y funciona sin internet.<br><br>
      <b>App Android nativa:</b> descarga el último <code>PasoAPaso-N.apk</code> desde <a href="https://github.com/Sxnr/Famili-IA/releases">Releases</a>. Funciona encima de la app oficial de Mercado Libre. La instalación está explicada en <a href="android/README.md">android/README.md</a>.
    </td>
  </tr>
</table>

## Capturas

| La demo web, de punta a punta | La app Android en una ficha de producto |
|---|---|
| <img src="docs/img/pulido-final.png" alt="Demo web: invitación de la nieta, paso de la talla, compra exitosa y métricas"> | <img src="docs/img/apk-v5-maqueta.png" alt="Maqueta de la app Android: tallas, Dime tu talla y Subir por mí"> |
| Invitación, guía paso a paso, compra exitosa y métricas de privacidad. | *Maqueta dibujada en HTML, no captura del teléfono:* elegir la talla correcta, "Dime tu talla" y "Subir por mí". |

## Qué lo hace distinto

- **Un toque = una captura = una ayuda.** Nada pasa solo: la persona decide cuándo pedir ayuda, y en eso está su independencia.
- **Privacidad por diseño.** Tarjetas, RUT, claves, CVV, correos, teléfonos y direcciones se tapan *antes* de enviar nada. Las capturas nunca se guardan. Las métricas lo demuestran: **capturas guardadas = 0**.
- **Nunca mira el pago.** En el checkout y en el banco, el botón queda en pausa.
- **Escudo contra estafas.** Detecta mensajes que piden transferir fuera de la tienda y da 3 reglas simples.
- **Siempre responde.** Si la IA falla o no hay señal, un guion local da la misma ayuda sin que se note. En Android, unas reglas locales resuelven la mayoría de las pantallas sin internet.
- **Hecho para personas mayores.** WCAG 2.2 AA, textos grandes, botones de 56 px o más, sin gestos obligatorios, voz en español de Chile y botones como **"Bajar por mí"** que hacen el movimiento por ella.

## Cómo funciona

```mermaid
flowchart LR
    P([Persona toca AYUDA]) --> C[Captura interna<br/>con datos tapados]
    C --> R{¿Pantalla de pago?}
    R -- sí --> PA[EN PAUSA<br/>no se envía nada]
    R -- no --> L[Reglas locales<br/>sin internet]
    L -- resuelve --> I
    L -- no alcanza --> IA[IA en Vercel<br/>Groq → Gemini]
    IA -- falla o tarda --> G[Guion u orientación<br/>de respaldo]
    IA --> I[Un globo + resaltado + voz]
    G --> I
    I --> B[(Captura borrada)]
```

| | Demo web (PWA) | App Android nativa |
|---|---|---|
| **Dónde funciona** | Tienda simulada y capturas reales de Mercado Libre | Encima de la app oficial de Mercado Libre |
| **Cómo mira** | Captura propia DOM → SVG → canvas → JPEG 720 px | Árbol de accesibilidad (y una imagen solo como último intento) |
| **Quién decide** | Gemini con visión, con guion local de respaldo | Reglas en Kotlin → IA de texto (Groq → Gemini) → IA con imagen |
| **Dónde se muestra** | Globo y resaltado dentro de la página | Ventanas `TYPE_ACCESSIBILITY_OVERLAY` sobre Mercado Libre |

El detalle técnico de cada parte está en **[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)**.

## Stack

| Parte | Tecnología |
|---|---|
| **Web** | HTML, CSS y JavaScript sin frameworks ni dependencias; PWA con service worker y `share_target` |
| **Servidor** | Funciones serverless de Vercel (Node.js) que llaman a Google Gemini y Groq; las claves viven solo en variables de entorno |
| **Android** | Kotlin, `AccessibilityService`, vistas programáticas, motor de reglas en Kotlin puro; minSdk 30, targetSdk 35 |
| **Voz** | Daniela (Piper TTS) en OGG Opus, generada desde `frases.json`, con respaldo de TextToSpeech del sistema |
| **Calidad** | Playwright (20 pruebas e2e en un Pixel 7), `node --test` para el servidor y JUnit para el motor de reglas |
| **CI/CD** | GitHub Actions: genera las voces y compila y publica la APK en cada cambio; Vercel publica la web en cada push |

## Desafíos técnicos

- **Capturar la pantalla sin librerías y sin filtrar datos.** La web clona lo visible, tapa los campos sensibles en el clon y lo convierte a imagen con `<foreignObject>`. Nada sensible sale del teléfono.
- **Entender una app que no es tuya.** En Android, Mercado Libre no expone una API: Famili-IA lee el árbol de accesibilidad, lo divide en bloques (talla, color, cantidad, compra, precio) y valida que cada botón que resalta exista, se vea y corresponda a lo que dice.
- **Que la IA nunca invente.** La IA solo puede elegir entre los elementos que se le envían. Si responde algo inválido, de baja confianza o fuera de tiempo, se descarta y se usa el respaldo.
- **No tapar lo que hay que tocar.** La burbuja se coloca con una función pura (`Colocacion.kt`) probada para que nunca quede encima del objetivo ni del precio.
- **Seguridad del servidor.** Solo se aceptan solicitudes del mismo sitio o de la app, con límite de tamaño, validación de entrada y salida, límite por IP y sin registrar imágenes ni textos.

## Correr en local

```bash
git clone https://github.com/Sxnr/Famili-IA.git
cd Famili-IA
npm install
npx serve .            # o cualquier servidor estático; abre http://localhost:3000
```

Sin claves de IA, la web funciona igual con el guion local. Para la IA real, publica en Vercel con las variables de **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)**.

```bash
npm test               # 20 pruebas e2e de la web (Playwright)
npm run test:api       # pruebas del servidor
```

```bash
cd android && gradle testDebugUnitTest assembleDebug     # motor de reglas y APK (JDK 17 + Android SDK 35)
```

Ninguna prueba llama a la IA real.

## Estructura

```
├── index.html, manifest.json, service-worker.js   La PWA (Vercel y GitHub Pages la sirven desde la raíz)
├── src/                  JavaScript y CSS de la web: app, captura, IA, voz, guion, tiendas, privacidad
├── api/                  Funciones de Vercel: /api/ayuda (imagen), /api/ayuda-texto (Android), /api/compartir
├── android/              App Android nativa en Kotlin (con su propio README)
├── frases.json, audio/   Frases fijas y voz Daniela, compartidas por la web y Android
├── capturas-reales/      Capturas reales de Mercado Libre (datos difuminados) para la demo
├── marca/                Logo e íconos de Famili-IA
├── docs/                 Arquitectura, despliegue, imágenes y one-pager
├── scripts/              Generadores de voces, íconos de Android y del QR
├── tests/                e2e/ (Playwright) y api/ (node --test)
├── futuro/               Ideas no usadas en la demo: segunda tienda y Worker de Cloudflare
└── .github/workflows/    voces.yml y android.yml
```

## Documentación

- **[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md):** cómo funciona cada toque de AYUDA, la privacidad, los modos de la demo, la voz, la accesibilidad y las métricas.
- **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md):** publicar en Vercel con IA real, variables de entorno, costos y GitHub Pages.
- **[android/README.md](android/README.md):** compilar, instalar y activar la app Android, y cómo decide por dentro.
- **[docs/one-pager.html](docs/one-pager.html):** resumen de una página para presentar el proyecto.

## Si el proyecto siguiera

- Probar con personas mayores reales y ajustar las frases según lo que entienden.
- Sumar más tiendas con nuevos mapeadores (ya hay un ejemplo en `futuro/mercadosur.js`).
- Publicar la app Android en Play Store.
- Límite de solicitudes persistente (Vercel KV o Upstash) para producción.

## Créditos

- Proyecto creado por **[Sxnr](https://github.com/Sxnr)** para una hackathon.
- Voz **Daniela** (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0.
- Las capturas de Mercado Libre se usan solo como demostración, con los datos personales difuminados. Mercado Libre es marca de sus dueños; este proyecto no está afiliado a ellos.

## Licencia

El código está bajo [MIT](LICENSE). La voz Daniela conserva su licencia CC BY-SA 4.0 y las capturas de Mercado Libre no quedan cubiertas por la licencia del proyecto.
