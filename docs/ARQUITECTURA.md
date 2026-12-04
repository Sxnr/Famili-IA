# Arquitectura de Famili-IA

Este documento explica cómo funciona Famili-IA por dentro. Para la app Android en detalle, ver [android/README.md](../android/README.md). Para publicarla, ver [DESPLIEGUE.md](DESPLIEGUE.md).

## Contenido

1. [El principio: un toque, una ayuda](#1-el-principio-un-toque-una-ayuda)
2. [Privacidad y seguridad](#2-privacidad-y-seguridad)
3. [La demo web](#3-la-demo-web)
4. [La app Android](#4-la-app-android)
5. [El servidor](#5-el-servidor)
6. [Voz, accesibilidad y métricas](#6-voz-accesibilidad-y-métricas)

---

## 1. El principio: un toque, una ayuda

**Nada es automático.** La persona decide cuándo pedir ayuda, y en eso está su independencia.

- Sin tocar AYUDA, el asistente **nunca aparece ni habla**. No avanza solo ni detecta estafas por su cuenta.
- **Un toque en AYUDA = una captura interna = una instrucción = una captura borrada.**
- Después de la instrucción, el globo se despide: *"Si necesitas más ayuda, toca AYUDA"*.
- Si toca otra cosa justo después, el teléfono vibra suave y dice *"Esa no era. Toca AYUDA y lo vemos de nuevo"* (una sola vez por instrucción).
- **Modo escudo:** si al tocar AYUDA se ve un mensaje que pide transferir fuera de la tienda, aparece una alerta con 3 reglas simples.
- **En el pago o en el banco no se mira nada.** El botón dice **EN PAUSA** y responde *"Cuidado. Aquí no miro. Recuerda: nunca compartas tu clave con nadie."*
- **Nunca se rinde:** si no reconoce la pantalla, siempre da una orientación útil. "Llamar a un familiar" queda solo como un botón chico de último recurso.

## 2. Privacidad y seguridad

- **Las capturas se borran al instante.** Nunca se guardan en el teléfono (ni localStorage, ni IndexedDB, ni caché) ni en el servidor. Las métricas lo muestran: capturas guardadas = **0**.
- **Los datos sensibles se tapan antes de enviar nada:** tarjetas, RUT, claves, CVV, correos, teléfonos y direcciones pasan a `••••` o `[OCULTO]` (`src/privacidad.js` en la web, `Enmascarador.kt` en Android).
- **Las claves de IA viven solo en las variables de entorno de Vercel.** Nunca están en el repositorio, en el front-end ni en la APK.
- **La IA se llama solo desde funciones propias**, nunca directo al proveedor (ver [El servidor](#5-el-servidor)).
- El modelo tiene la instrucción de tratar el texto de la página como contenido (no como órdenes) y de **ignorar y nunca repetir datos personales**.
- La APK solo pide `INTERNET` y `VIBRATE`, más el servicio de accesibilidad.

## 3. La demo web

### El recorrido (TiendaFácil)

1. **Incorporación:** llega un chat de **Sofía (tu nieta)** con el enlace, y una **única pantalla de permiso**: *"Para ayudarte, miraré tu pantalla solo cuando toques AYUDA. La borro al tiro y nunca miro tu banco."*
2. **Inicio:** **Pedir ayuda**, **TiendaFácil** y **Tienda real (prueba)**.
3. **Primer toque de AYUDA:** pregunta **"¿Qué necesitas?"** (*Quiero comprar algo*, *No sé qué hacer aquí*, *¿Esto es seguro?* o el micrófono). Desde el segundo toque recuerda el objetivo, salvo que se toque **"Cambiar lo que busco"**.
4. **Pasos:** buscar → elegir → talla (con un error de demostración) → agregar → carrito → pagar → **modo escudo** frente a la oferta falsa → **pasarela en pausa** → confirmar → **compra exitosa**.

![El recorrido de la demo web en un Pixel 7](img/recorrido.png)

### Qué pasa en cada toque de AYUDA

```mermaid
sequenceDiagram
    actor P as Persona
    participant A as App (src/app.js)
    participant C as Captura (src/captura.js)
    participant S as /api/ayuda (Vercel)
    participant G as Gemini
    P->>A: Toca AYUDA
    A->>C: capturarPantalla()
    C-->>A: JPEG 720 px con datos tapados
    A->>S: captura + elementos tocables + objetivo
    S->>G: generateContent (JSON con esquema, tope 6 s)
    G-->>S: {paso, texto, elementoId, confianza}
    S-->>A: JSON validado (o "respaldo")
    A->>A: Borra la captura
    A-->>P: Un globo junto al elemento + voz
```

1. **Pregunta**, solo si hace falta.
2. **Captura interna sin librerías** (`src/captura.js`): clona lo visible, tapa los datos sensibles, lo pasa a SVG con `<foreignObject>`, lo dibuja en un `<canvas>` de máximo 720 px y lo exporta a **JPEG 0.7**. Mientras, se ve **"Mirando…"**.
3. **La envía a `/api/ayuda`** (mismo dominio), junto con la lista de elementos tocables visibles (`[{id, texto, tipo, x, y, ancho, alto}]`) y lo que pidió la persona.
4. **Recibe JSON** `{paso, texto, elementoId, confianza, tipoMensaje}`, donde `tipoMensaje` es `instruccion`, `alerta_estafa`, `respuesta_seguridad` o `no_veo_bien`.
5. **Borra la captura**: vacía el canvas y suelta las variables.
6. **Muestra una instrucción** junto al elemento y la lee en voz alta. Con `no_veo_bien` ofrece **Mover por mí**.

**Respaldo local sin que se note:** si no hay servidor, no hay internet, la IA tarda más de 6 s o responde algo inválido, se usa el guion genérico (`src/guion.js`) con el mapeador de la tienda (`src/tiendas.js`). La franja superior dice **"IA real"** o **"IA de respaldo"**.

**Escalable:** los pasos de `src/guion.js` sirven para cualquier tienda; cada tienda nueva solo necesita su mapeador (ejemplo en `futuro/mercadosur.js`). La IA nunca inventa el camino: solo ubica el paso entre los elementos de la lista.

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

En Android, Famili-IA aparece en el menú **Compartir** (`share_target` del manifest). La persona comparte una captura de cualquier tienda, elige qué necesita y recibe **una** marca de dónde tocar: *"Ahora vuelve a tu tienda y toca donde te marqué."* El service worker recibe la imagen solo en memoria y la entrega una vez; se borra al cerrar o a los 2 minutos.

## 4. La app Android

La carpeta `android/` tiene la app nativa para **Android 11 o superior**: un `AccessibilityService` con el botón AYUDA flotante que funciona **encima de la app oficial de Mercado Libre**.

```mermaid
flowchart TD
    A([AYUDA]) --> T[Lee el árbol de accesibilidad<br/>y enmascara cada nodo]
    T --> R1[Capa 1: reglas locales<br/>reglas/MotorReglas.kt y Ficha.kt]
    R1 -- resuelve --> M[Burbuja + resaltado + voz]
    R1 -- no alcanza --> R2[Capa 2: /api/ayuda-texto<br/>Groq → Gemini]
    R2 -- resuelve --> M
    R2 -- no alcanza --> R3[Capa 3: imagen como último intento<br/>/api/ayuda]
    R3 --> M
    R3 -- falla --> O[Orientación: bajar → ¿Qué ves? → volver]
    O --> M
```

- **Capa 1, reglas locales** (Kotlin puro y probado con JUnit): inicio, búsqueda, resultados, búsqueda distinta ("¿Quieres buscar tetera?"), ficha de producto, carrito, pago (pausa) y mensajes sospechosos.
- **Capa 2, IA de texto:** solo recibe los textos visibles ya enmascarados.
- **Capa 3, IA con imagen:** último intento, se puede apagar. Todo con IA tiene un tope de 10 s.

**En la ficha de producto** (`reglas/Ficha.kt`):

- Divide la pantalla en bloques (talla, color, cantidad, compra, precio), así un número de la cantidad nunca se confunde con una talla.
- Pide **la talla primero**, reconoce lo que ya se eligió y confirma: *"Elegiste talla 43, color Negro. Si está bien, toca Agregar al carrito."*
- **Dime tu talla** (opcional): marca solo esa talla, o avisa si no está disponible.
- **Bajar por mí**: desplaza la pantalla de a poco hasta que las tallas o el botón queden a la vista. Nunca toca ni compra.
- Nunca marca la barra de abajo, los íconos de arriba ni la publicidad, y la burbuja nunca tapa lo que pide tocar (`reglas/Colocacion.kt`).

## 5. El servidor

Las funciones de Vercel viven en `api/`:

| Función | Para qué |
|---|---|
| `api/ayuda.js` (+ `_nucleo.js`, `_proveedores.js`) | IA con imagen: Gemini por defecto, o Claude con `PROVEEDOR_IA=anthropic` |
| `api/ayuda-texto.js` (+ `_texto.js`) | IA de texto para Android: Groq (tope 4 s) → Gemini Flash (tope 5 s) |
| `api/_http.js` | Piezas compartidas: control de origen y lectura del cuerpo |
| `api/compartir.js` | Respaldo de "Compartir" para que nunca dé error 405 |

**Qué protegen:**

- Solo aceptan solicitudes **del mismo sitio** (`Origin` del dominio o `Sec-Fetch-Site: same-origin`) o de la app Android (cabecera `X-Paso-A-Paso: android`). No hay CORS abierto.
- Rechazan cuerpos de **más de 4 MB**, leyendo por partes.
- Validan la entrada (solo JPEG) y la salida del modelo: tipos, pasos, `elementoId` de la lista, texto corto y caja entre 0 y 1. Si algo falla, responden `{"error":"respaldo"}` y la app usa su respaldo.
- **Límite de 20 solicitudes por IP por minuto**, en la memoria de cada instancia. Es básico: para producción conviene Vercel KV, Upstash o el Firewall de Vercel, más un límite de gasto en la clave.
- No registran ni guardan imágenes ni textos de la pantalla.
- `vercel.json` agrega cabeceras de seguridad (`nosniff`, `no-referrer`, `X-Frame-Options: DENY`, HSTS), sirve `service-worker.js` sin caché y `manifest.json` con su tipo correcto.

## 6. Voz, accesibilidad y métricas

### La voz (Daniela)

- `frases.json` es la **única fuente** de las frases fijas, para la web y para Android.
- Cada frase fija tiene su audio `audio/<id>.ogg` con la voz Daniela (Piper, OGG Opus 48 kbps). Si falta, se usa la voz del sistema en español (es-CL > es-US > es-ES).
- Las frases con lo que busca la persona ("Toca el pantalón que más te guste") son plantillas sin audio y se dicen con la voz del sistema.
- Los audios se generan con **Actions → "Voces (Daniela, Piper)" → Run workflow**, y también solos cada vez que cambia `frases.json` en `main`.

### Accesibilidad (WCAG 2.2 AA)

- Solo toques, ningún gesto obligatorio (2.5.7). **Mover por mí** desplaza la pantalla por la persona.
- Objetivos táctiles de **56 px o más** (AYUDA mide 68 px). Texto base de 20 px y globos de 23 px, con opciones A, A+ y A++.
- **Contraste de 4.5:1 o más**: azul `#1D4ED8` con blanco 6.7:1; alerta `#B45309` con blanco 5.0:1; ámbar `#FCD34D` con negro 11.4:1.
- Las alertas llevan ⚠ y la palabra "Cuidado". Los globos usan `aria-live="polite"`, el foco queda atrapado en los modales, y se respetan las áreas seguras y `prefers-reduced-motion`. No hay límites de tiempo.

### Métricas para el jurado

En **Ajustes → Métricas** (o la tecla **M** en la web):

- capturas tomadas, borradas y guardadas (siempre **0**);
- datos ocultos, veces que pidió ayuda y fuente de la última ayuda (IA real, respaldo, reglas…);
- compras terminadas, alertas de estafa y toques equivocados;
- botones **Simular error** (la IA no ve bien, página caída, sin señal).

### Marca

- **Colores:** marino `#0B2545` (títulos), naranjo de marca `#FD6C38` (solo decorativo), azul del asistente `#1D4ED8` (AYUDA, globos y resaltado), naranjo `#B45309` y ámbar `#FCD34D` (solo alertas), fondo hueso `#FAF7F0`.
- Los archivos de `marca/` no se modifican; los íconos de Android se generan con `python scripts/iconos_android.py`.
- El `applicationId` de Android sigue siendo `cl.pasoapaso.app`, para que cada versión se instale encima de la anterior.
