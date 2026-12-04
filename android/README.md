# Famili-IA · Paso a Paso — app Android

App nativa para Android 11 o superior que acompaña a una persona mayor **dentro de la app oficial de Mercado Libre**. Aparece un botón azul **AYUDA**. Cuando la persona lo toca, Famili-IA mira la pantalla **una vez**, le dice con voz y en una burbuja **dónde tocar**, y borra la captura al tiro.

- **Principio:** un toque = una captura interna = una ayuda. Nada pasa solo.
- No hay cuentas, ni inicio de sesión, ni publicidad, ni analítica.
- **Autonomía primero, nunca se rinde:** si nada reconoce la pantalla, siempre da una orientación útil ("Baja un poco la pantalla para ver más", "¿Qué ves ahora?", "Toca la flecha de arriba para volver atrás"). "Llamar a un familiar" solo aparece como botón chico después de 3 pedidos seguidos sin avance en la misma pantalla.
- **Sirve para cualquier producto:** la persona escribe o dice lo que quiere ("pantalón", "tetera") y Famili-IA lo usa en sus frases: "Escribe pantalón y toca la lupa", "Toca el pantalón que más te guste".
- **Nunca mira el pago:** solo en el checkout real ("Finaliza tu compra", "Pagar y finalizar", "Confirmar compra", campos de tarjeta o CVV, o una pantalla protegida con FLAG_SECURE) queda **EN PAUSA**. "Medios de pago", "cuotas", "Mercado Crédito" o "cashback" en la ficha de un producto **no** pausan.

## 1. Compilar la APK (GitHub Actions)

El workflow `.github/workflows/android.yml` compila y publica la APK.

- **Se lanza solo** cuando hay un push a `main` que cambia `android/**` o `frases.json`.
- **Para lanzarlo a mano:** en GitHub, ve a **Actions → "Android (APK Famili-IA)" → Run workflow** y elige `main`.

Esto es lo que hace:

1. Genera en el runner los audios de Daniela que faltan en `res/raw`, o los de frases cuyo texto cambió. Usa Piper y ffmpeg.
2. Corre las pruebas unitarias del motor de reglas (`gradle testDebugUnitTest`).
3. Compila con `gradle assembleDebug`, usando Gradle 8.14.3 instalado por `gradle/actions/setup-gradle`. No usa `gradle-wrapper.jar`.
4. Publica un **Release** *prerelease* con la tag `apk-<número>` y la APK `PasoAPaso-<número>.apk`.

**Si el paso "Publicar el Release" falla con un 403** ("Resource not accessible by integration"): pasa cuando, mientras se compilaba, alguien subió a `main` un cambio en `.github/workflows/`. GitHub no deja que el token de Actions cree una tag en un commit con workflows distintos a los de `main`. La APK sí compiló. Vuelve a correr el workflow con **Run workflow** sobre `main`.

Para compilar en tu computador necesitas JDK 17, el Android SDK 35 y Gradle 8.9 o superior:

```bash
cd android && gradle testDebugUnitTest assembleDebug
```

## 2. Descargar e instalar en el celular

1. En el celular, abre `https://github.com/Sxnr/Famili-IA/releases` en Chrome.
2. Abre el Release más nuevo (**Famili-IA N**) y toca **PasoAPaso-N.apk** en "Assets".
3. Chrome pregunta si quieres permitir la instalación desde esta fuente. Toca **Configuración → Permitir de esta fuente** y vuelve atrás.
4. Toca **Instalar**. Si aparece **Play Protect** ("App no reconocida"), toca **Más detalles → Instalar de todas formas**. Es normal: la app no viene de Play Store.
5. Las versiones nuevas se instalan **encima** de la anterior, porque todas usan la misma llave de demo (`android/keystore/`, que no es secreta).

## 3. Activar los permisos (una sola vez)

La app guía estos pasos con la voz de Daniela:

1. **Bienvenida:** "Para ayudarte, miraré tu pantalla solo cuando toques AYUDA…". Toca **Está bien**.
2. **Activar la ayuda:** toca **Abrir ajustes**. En **Accesibilidad**, busca **Famili-IA**, actívalo y acepta.
3. **Si el interruptor está gris o dice "Ajuste restringido"** (Android 13 o superior, con apps instaladas fuera de Play Store), la app lo detecta al volver y muestra la ayuda:
   - Toca **Abrir información de la app**.
   - Toca los **tres puntos ⋮** arriba a la derecha.
   - Elige **Permitir ajustes restringidos** y confirma con tu huella o PIN.
   - Vuelve a **Accesibilidad** y activa Famili-IA.
4. **¡Listo!** Toca **Abrir Mercado Libre**. El botón AYUDA aparece abajo a la derecha.

El único permiso especial es el servicio de accesibilidad. El manifiesto solo pide `INTERNET` y `VIBRATE`. La burbuja es una ventana `TYPE_ACCESSIBILITY_OVERLAY`, así que no necesita "mostrar sobre otras apps".

## 4. Configurar la IA de texto en Vercel (capa 2)

En Vercel, entra a tu proyecto → **Settings → Environment Variables** y agrega:

| Variable | Valor |
|---|---|
| `PROVEEDOR_TEXTO` | `groq` (por defecto), `openrouter` o `gemini` |
| `CLAVE_TEXTO` | La clave de ese proveedor: Groq en <https://console.groq.com/keys>, OpenRouter en <https://openrouter.ai/keys>, Gemini en <https://aistudio.google.com> |
| `MODELO_TEXTO` | Opcional. Por defecto: `llama-3.3-70b-versatile` (Groq), `meta-llama/llama-3.3-70b-instruct:free` (OpenRouter), el Flash de `api/_proveedores.js` (Gemini) |
| `GEMINI_API_KEY` | **Respaldo** (la misma de la capa 3). Si Groq falla, tarda más de 4 s, responde 429, manda JSON inválido o confianza menor a 0.6, se reintenta con Gemini Flash (salida JSON, tope 5 s). |
| `MODELO_TEXTO_RESPALDO` | Opcional: el modelo de Gemini para el respaldo. |

La respuesta trae `fuente`: `groq` o `gemini`. Si las dos fallan, el servidor responde `{"error":"respaldo"}` y la app da su propia orientación.

Después haz **Redeploy**. Ten en cuenta:

- La clave **nunca** va en el repo ni en la APK.
- Si el proveedor retira un modelo, cambia solo `MODELO_TEXTO`.
- **Capa 3 (con imagen):** usa `/api/ayuda`, que ya existe y lee `GEMINI_API_KEY` (ver [docs/DESPLIEGUE.md](../docs/DESPLIEGUE.md)). Es el **último intento**, solo cuando las reglas y la IA de texto no resuelven y la pantalla no es de pago. Sigue siendo un toque = una captura, borrada al instante. Se apaga en Ajustes → "Mirar con imagen como último intento".
- **Dominio:** la app llama a `https://hackaton-three-psi.vercel.app`. Si el tuyo es otro, cambia `pasoapaso.servidor` en `android/gradle.properties` y vuelve a correr el workflow.

## 5. Cómo funciona por dentro

- **`PasoAPasoService`** es un AccessibilityService que solo recibe eventos de `com.mercadolibre`.
  - La lista de apps permitidas está en `Paquetes.PERMITIDOS` y en `strings.xml`. Una prueba unitaria verifica que coincidan.
  - Fuera de Mercado Libre, el botón se oculta.
- **Al tocar AYUDA:**
  1. Si todavía no sabe lo que la persona quiere, pregunta "¿Qué necesitas?", con 3 opciones y un micrófono. "Quiero comprar algo" abre **"¿Qué quieres comprar?"** (`ui/PedirActivity`): una pantallita abajo con un campo grande, **Listo**, **🎤 Decir** (el reconocimiento de voz del sistema, en es-CL; el texto queda en el campo para confirmarlo) y **Cancelar**. Al tocar Listo o la tecla de listo, el teclado se cierra y se vuelve a Mercado Libre.
  2. Lee el árbol de accesibilidad y **enmascara cada nodo al momento**: claves, tarjetas de 13 a 19 dígitos, RUT, CVV, correos, teléfonos y direcciones pasan a `[OCULTO]`.
  3. **Capa 1, reglas locales** (`reglas/MotorReglas.kt`, Kotlin puro, sin internet). Reconoce el inicio, la búsqueda, los resultados (antes que el inicio, si el buscador ya tiene texto y hay 2 o más precios), la búsqueda distinta a lo que quiere ("Estás viendo zapatillas. ¿Quieres buscar tetera?", con **Sí, buscar**), el producto con variantes sin elegir (talla, color, capacidad, tamaño, modelo: "Primero elige tu talla"), el carrito, el pago (pausa) y los mensajes sospechosos (alerta con las 3 reglas).
  4. **Capa 2, IA de texto**, si las reglas no alcanzan. Envía a `/api/ayuda-texto` solo los nodos visibles enmascarados, el objetivo, el estado probable de la capa 1 y si hay más contenido abajo. La IA elige UNA acción: tocar, bajar, subir, escribir en el buscador, volver atrás o elegir una variante. Nunca puede mandar a llamar a alguien.
  5. **Capa 3, IA con imagen**, como último intento (se puede apagar). Envía un JPEG de 720 px con calidad 0.7.
  6. Todo con IA tiene un tope total de 10 s, con los tres puntitos a la vista. Si nada resuelve: **orientación** (bajar → "¿Qué ves ahora?" con Productos, Un producto, El carrito y Un pago → volver atrás).
  - Lee el árbol **completo** de la ventana, también lo que está fuera de la pantalla (para saber que "Agregar al carrito" existe más abajo), pero solo resalta lo visible.
  - **Ficha de producto, paso a paso** (`reglas/Ficha.kt`), cada vez que se toca AYUDA:
    0. Primero divide la pantalla en **bloques** por sus etiquetas: TALLA (desde "Talla" hasta "Guía de tallas", "Llega", "Retira", "Cantidad", "Color"…), COLOR o variantes, CANTIDAD ("Cantidad" y todo lo de su fila: el número, "(+5 disponibles)", "unidades"), COMPRA (Comprar ahora, Agregar al carrito) y PRECIO ("$", cuotas, Mercado Crédito, cashback). Cada nodo pertenece a un solo bloque. Un número de la cantidad o del precio nunca es una talla.
       - Un botón de talla es un nodo tocable del bloque TALLA cuyo texto, unido al de sus hijos, calza con una talla ("7" + "39 CL" = "7 / 39 CL"; también "40.5 CL", "10 US", "27 cm", XS a XXL, 2XL). Las agotadas (deshabilitadas o con "Agotado", "Sin stock", "No disponible") no se cuentan ni se ofrecen.
       - Lo que está dentro de la pantalla cuenta como visible aunque esté bajo: si se ven las tallas, nunca dice "están más abajo".
    1. Lee las variantes ("Etiqueta: Valor" en uno o dos nodos). Está **elegida** si tiene un valor real ("Talla: 43", "Color y Diseño: Negro"), si una opción está marcada (isSelected, isChecked o "seleccionado") o si la persona tocó esa talla en esta misma ficha (memoria de la sesión: solo el texto de la opción, se borra al salir de la ficha).
    2. Si falta alguna, la pide con **la talla primero** y resalta el grupo de opciones: "Toca tu talla. Aquí están las tallas disponibles." ("Solo queda la talla 43" solo si hay exactamente una disponible).
       - Botón opcional **🎤 Dime tu talla** (teclado de números o micrófono, se recuerda solo en esta sesión): "Tu talla 41 está aquí. Tócala." resaltando solo esa; si no está: "Tu talla 41 no está disponible en este producto. Puedes volver y elegir otro."; si la fila sigue a la derecha: "Desliza la fila de tallas hacia la izquierda para ver más." con **Mostrar más tallas**, que desliza solo esa fila.
       - Si ya se ve la cantidad o el botón pero no las tallas (bajó de más): "Las tallas están un poco más arriba." con **⬆ Subir por mí**.
    3. Si todo está elegido, confirma y avanza: "Elegiste talla 43, color Negro. Si está bien, toca Agregar al carrito." (Comprar ahora solo si es lo único a la vista), con el botón chico **Cambiar talla**. La cantidad no se menciona si es 1; si es otra: "Vas a comprar 2 unidades. Si quieres solo una, toca Cantidad y elige 1.".
    4. Si no se ven ni las tallas ni los botones: "Las tallas están más abajo. Baja un poco la pantalla." con el botón grande **⬇ Bajar por mí**.
    5. "¿Esto es seguro?" en la ficha responde por la tienda visible ("Es Tienda oficial Lippi…") y da el paso siguiente.
    6. Si dos toques seguidos dan el mismo paso, agrega dónde está y de qué color es el botón.
  - **Nunca marca fuera del producto:** la barra de abajo (Inicio, Categorías, Carrito, Videos, Más), los íconos de arriba (volver, buscar, compartir, WhatsApp) y la publicidad no se resaltan. Si una regla o la IA los elige, o el nodo no calza con la frase, se orienta a bajar.
  - **Bajar por mí, de a poco:** un deslizamiento de ~35 % del alto (o un ACTION_SCROLL_FORWARD si no hay gestos), espera 600 ms y vuelve a mirar en silencio. Para en cuanto las tallas o el botón quedan a la vista; si las tallas quedaron muy abajo, un paso corto más; si se pasó (se ve la cantidad o Agregar al carrito pero no las tallas), sube ~20 %. Máximo 4 movimientos; después: "No encuentro las tallas. Baja tú un poco más y toca AYUDA.". Mientras se mueve no hay burbuja ni resaltado. Por eso el servicio declara `canPerformGestures`.
  - **Robustez:** los toques de AYUDA mientras se mira se ignoran; si la pantalla cambia o se desplaza durante el análisis, ese resultado se descarta y se mira de nuevo; si Mercado Libre deja de ser la app activa, la burbuja y el resaltado se van al tiro. Cada objetivo se valida: que exista, se vea, sea de su bloque y calce con la frase.
  - En la ficha con los botones más abajo dice "Baja un poco la pantalla para ver las tallas y el botón Agregar al carrito." con **⬇ Bajar por mí**, que solo desplaza la página (ACTION_SCROLL_FORWARD). Nunca toca ni compra.
  - Precios: "$ 37.990", "$" y "37.990" en nodos separados, o una descripción con "pesos". Resultados: también por "vendidos", "cuotas", "OFERTA", "Envío gratis", "Llega gratis", "Filtros", los chips "Género" y "Talla" o varios botones de carrito chicos.
  7. **Borrado:** se reciclan los nodos y se liberan el Bitmap y el HardwareBuffer. No se escribe nada a disco ni a los registros. Las métricas cuentan capturas tomadas, borradas y guardadas (siempre 0).
  8. Mientras mira, aparecen tres puntitos "escribiendo…" (0,6 a 0,9 s). Después muestra **una** instrucción:
     - un borde azul de 4 dp sobre el objetivo, que aparece con un pulso suave, y el resto oscurecido al 25 %;
     - una burbuja tipo chat (máximo 86 % del ancho, texto de 20 sp en 3 líneas como máximo) con el avatar de Famili-IA, que nace del botón AYUDA. Nunca tapa el objetivo ni el precio principal (`reglas/Colocacion.kt`): objetivo en la mitad de abajo → burbuja arriba; en la de arriba → abajo; si no cabe, versión compacta (solo Repetir y Ocultar). La colita siempre apunta al objetivo;
     - lo que la persona eligió o escribió, en una burbuja celeste a la derecha;
     - una fila de controles redondos de 48 dp: 🔊 Repetir · ? No entiendo · ✕ Ocultar · ↻ Cambiar.
     - En la pausa y en la alerta: "⚠ Cuidado" una sola vez, solo Repetir y Ocultar, y la burbuja se aparta del total y de "Pagar y finalizar".
     - Si el sistema tiene "Quitar animaciones", todo aparece sin animación.
     Al tocar fuera se cierra y queda "Si necesitas más ayuda, toca AYUDA.".
- **Sin tocar AYUDA**, el servicio solo hace dos cosas. Ninguna se guarda ni se envía:
  - muestra u oculta el botón según la app activa;
  - lo aparta del teclado, de los precios y de "Agregar al carrito", "Comprar ahora" o "Continuar": primero prueba el otro lado y después lo sube hasta que quede libre;
  - lo devuelve de "EN PAUSA" (ámbar) a AYUDA (azul) cuando ya no se ve el pago.
  - La primera vez que aparece en la sesión, el botón "respira" suavemente cada 6 s, hasta que la persona lo toca.
- **Voz:**
  - Las frases fijas suenan con la voz Daniela: `res/raw/<id>.ogg`, generados desde `frases.json`.
  - Las frases con lo que la persona busca son plantillas de `frases.json` (`{objetivo}`, `{el_objetivo}`, `{consulta}`). No llevan audio: se dicen completas con TextToSpeech, para que suenen naturales.
  - Las respuestas de la IA usan TextToSpeech en español (es-CL, luego es-US, luego es-ES), a velocidad 0.9, o 0.75 en "Voz más lenta".

## 6. Qué está probado y qué no

**Probado:**

- La APK compila con AGP 8.7.3 y Kotlin 2.0.21, con `minSdk` 30 y `targetSdk` 35.
- Las pruebas unitarias del motor de reglas y del enmascarado pasan. Usan listas de nodos falsas que imitan Mercado Libre: inicio, inicio con ofertas y precios, búsqueda, resultados (con y sin texto en el buscador), búsqueda distinta, producto sin talla, con talla, con color o capacidad sin elegir y sin variantes, la ficha New Balance (tallas "7 / 39 CL" bajas en la pantalla, bajó de más hasta "Cantidad: 1 (+5 disponibles)", cantidad junto a las tallas, talla agotada, "Dime tu talla", cantidad 2) y la burbuja que nunca tapa el objetivo, ficha con "Medios de pago", cuotas, Mercado Crédito y cashback (no pausa), carrito, pago y "Confirmar compra" (pausa), formulario de tarjeta, mensaje sospechoso, tarjeta, RUT, clave, CVV y direcciones.
- La APK solo pide `INTERNET` y `VIBRATE`, tiene la etiqueta "Famili-IA" y está firmada con la llave de demo.
- Las pruebas del servidor (`npm run test:api`) pasan: validación, nodo inventado, origen, sin clave, proveedores y enmascarado.

**No se pudo probar sin un teléfono real con Mercado Libre:**

- Los textos y los `viewIdResourceName` reales de cada pantalla de Mercado Libre. Las reglas buscan textos visibles, como "Buscar en Mercado Libre", "Agregar al carrito" y "Continuar". Si Mercado Libre cambia sus textos, hay que ajustarlas.
- La posición exacta de la burbuja y del resaltado en distintos tamaños de pantalla, con barra de gestos o con teclado.
- Que Mercado Libre marque su pantalla de pago con FLAG_SECURE. Igual se pausa por sus textos.
- La detección de "ajustes restringidos" en cada fabricante (Samsung, Xiaomi, Motorola…).
- El comportamiento de TalkBack junto con Famili-IA.

**Modo diagnóstico:** en Ajustes, "Ver lo que lee Famili-IA" (apagado por defecto). Al tocar AYUDA, la burbuja muestra al final, en letra chica, el estado detectado, la fuente (reglas, groq, gemini, imagen u orientación) y los 15 primeros textos de la pantalla, ya enmascarados. No se guarda ni se envía. Las métricas muestran la fuente de la última ayuda.

**Créditos:** Famili-IA · Paso a Paso. Voz: Daniela (es_AR, Piper) por mathigatti, licencia CC BY-SA 4.0.
