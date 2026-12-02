# Paso a Paso

> Prototipo de hackathon · datos ficticios · IA simulada

**Paso a Paso** es una **app móvil** (PWA instalable) con IA para que **las personas mayores compren solas en cualquier tienda online**. Se ve como una **burbuja flotante azul "PEDIR AYUDA"** encima de la app de la tienda. Al tocarla, guía a la persona con **una instrucción a la vez**, en **globos de chat** que apuntan al botón que hay que tocar, por voz y con texto grande. Además la protege de estafas con el **modo escudo**.

El foco es la persona mayor, no la tienda. El asistente **nunca toca ni compra por ella**: solo le muestra dónde tocar.

**Ábrela en el celular:** <https://sxnr.github.io/hackaton/>

![Código QR para abrir Paso a Paso en el celular](qr-pages.svg)

## Para quién

Para personas mayores que se pierden en las apps de compras: no encuentran el buscador, no saben qué es el carrito o les da miedo equivocarse al pagar. También para sus familiares, que hoy las ayudan por teléfono.

## Instalar en Android

1. Abre <https://sxnr.github.io/hackaton/> en **Chrome** (o escanea el QR de arriba).
2. Toca el menú **⋮** y elige **"Agregar a pantalla principal"** (o **"Instalar app"**).
3. Confirma. El ícono azul **AYUDA** aparece en el teléfono: ábrelo y se ve a pantalla completa. Funciona **sin internet** desde la primera vez que lo abras.

## Por qué funciona en cualquier tienda: guion genérico + mapeador

| Pieza | Archivo | Qué hace |
|---|---|---|
| Guion genérico | `guion.js` | 9 pasos de compra que sirven en cualquier tienda: abrir la tienda, buscar, escribir, elegir producto, elegir talla, agregar, ir al carrito, pagar y confirmar. Cada paso tiene un texto de máximo 15 palabras y otra explicación más simple. |
| Mapeador por app | `tiendas.js` | Ubica en cada tienda el elemento de cada paso y adapta el texto al botón real: "Toca el botón morado, Agregar al carrito" o "Toca el botón verde, Añadir". |
| `interpretarPantalla()` | `app.js` | Hoy usa el mapeador. En la versión real la IA recibe el árbol de accesibilidad de la pantalla y responde `{paso, texto, selector, confianza}`. Si `confianza < 0.7`, ofrece llamar a un familiar. **La IA nunca inventa el camino: solo ubica el paso del guion.** |

## Arquitectura real (lo que simula este prototipo)

La versión real sería una **app Android nativa**:

1. **Servicio de Accesibilidad** (`AccessibilityService`). Lee la **estructura** de la pantalla de la app de tienda que está abierta: el árbol de accesibilidad, con los nodos, su rol, su texto y su posición. **Nunca toma capturas de pantalla.**
2. **Lista permitida de tiendas.** El servicio solo se activa en las apps de tiendas que están en la lista. En correo no aparece y en bancos o pagos externos se pausa.
3. **Privacidad en el teléfono.** `ocultarCamposSensibles()` borra claves, tarjetas, RUT y CVV **antes** de enviar algo a la IA.
4. **IA.** Recibe el árbol limpio y el paso genérico del guion, y responde en JSON qué nodo resaltar y qué decir.
5. **Burbuja y resaltado encima de la tienda.** Usan el **permiso de superposición** (`SYSTEM_ALERT_WINDOW` / `TYPE_ACCESSIBILITY_OVERLAY`), como las burbujas de chat de Android.

En este prototipo todo eso se simula dentro de un **teléfono de mentira**, con una pantalla de inicio y apps ficticias.

## Cómo abrirlo

- **En el celular:** con el link o el QR. Ocupa toda la pantalla y respeta la muesca y la barra del sistema.
- **En la laptop:** con doble clic en `index.html`. Se ve dentro de un marco de teléfono centrado y funciona sin internet. El service worker y la instalación solo funcionan cuando se sirve por `https` (GitHub Pages).

## Recorrido de la demo

1. **Incorporación, en 2 toques.** Un chat genérico, tipo WhatsApp, donde la hija escribe: *"Abuela, te mando tu ayudante..."*. Primer toque: el enlace. Segundo toque: "Empezar". No hay registro, ni correo, ni contraseña (simulado).
2. **Saludo hablado**, sin tutorial: *"Hola, soy Paso a Paso..."*, en un globo de chat con el botón Repetir. La voz parte dentro del toque en "Empezar", como exige Chrome Android.
3. **Pantalla de inicio del teléfono.** Es una grilla de 2 columnas con íconos de 72px y nombres completos. **"Pedir ayuda"** (Paso a Paso) va primero, seguida de TiendaFácil, MercadoSur, Correo y Banco Ejemplo. En el inicio no hay burbuja flotante.
4. Toca **Pedir ayuda**. El asistente pregunta *"¿Qué quieres comprar?"*. La persona responde con el botón **Zapatillas** o con el micrófono (simulado), y su respuesta aparece como un **globo claro** al lado contrario, como en un chat. El paso 1 es tocar el ícono de TiendaFácil.
5. **Dentro de la tienda** aparece la burbuja flotante **PEDIR AYUDA**, abajo a la derecha. No se arrastra y tiene su propia franja, así que nunca tapa botones ni texto.
6. **Un globo azul en cada paso.** Aparece junto al objetivo, arriba o abajo según el espacio, **nunca lo tapa** y su **colita apunta** al botón. Hay un solo globo a la vez y cambia con una transición suave. El progreso se muestra con puntos y el texto "Paso 7 de 9". El resto de la pantalla se oscurece apenas un 28% y el objetivo lleva un borde azul de 4px con un pulso sutil. Al lado del globo van tres botones circulares: 🔊 **Repetir**, ? **No entiendo** y ✕ **Ocultar**. Ocultar responde *"Si me necesitas, toca Pedir ayuda"*.
7. Si la persona toca el lugar equivocado, el teléfono **vibra** y el asistente dice *"Esa no era. No pasa nada, volvamos un paso atrás"*. Con 3 errores en el mismo paso ofrece llamar a un familiar.
8. **Modo escudo, en el pago de TiendaFácil.** Aparece una oferta falsa de "transferencia con 50% de descuento". El asistente se activa solo, con una **vibración doble** y un **globo de alerta naranja** con ⚠ y la palabra "Cuidado", además de tres reglas. Si la persona toca el mensaje falso, el asistente lo bloquea.
9. **Pagos externos.** En MercadoSur se paga en `pago-externo.cl` y el asistente se pausa: *"Aquí no miro. Recuerda: nunca compartas tu clave con nadie"*.
10. **Banco Ejemplo.** La burbuja se pone **EN PAUSA**, con el mismo mensaje, y no lee nada.
11. **Correo.** La burbuja **no aparece**.
12. **Ajustes:** tamaño del texto (A, A+, A++), voz y vibración, cada una con sí o no.
13. **Métricas para el jurado:** se abren desde Ajustes o con la tecla **M**, y tienen un botón "Reiniciar demo".

## Límites de privacidad

- `privacidad.js` reemplaza contraseñas, tarjetas, RUT, claves y CVV por `[OCULTO]` **antes** de "enviar" a la IA. Los reconoce por la etiqueta, por el tipo de autocompletado y por el formato del valor. En Métricas se ve lo que vería la IA.
- En **bancos y pagos externos** (`banco-ejemplo.cl`, `pago-externo.cl`) el asistente se pausa y no lee nada.
- El **micrófono** solo escucha cuando se aprieta su botón, y mientras escucha se ve el aviso "Escuchando...".
- La burbuja solo se muestra en **tiendas**.
- El prototipo no tiene claves de API, no usa datos reales y no hace llamadas externas. El service worker solo guarda en caché los archivos propios de la app.
- En la demo el campo de contraseña viene lleno con un valor ficticio solo para mostrar que se oculta. Una app real **nunca lee ni llena contraseñas**.

## Qué está simulado

| Simulado | Cómo |
|---|---|
| IA | `interpretarPantalla()` usa el mapeador de cada tienda |
| Servicio de Accesibilidad y superposición | El teléfono simulado, con su burbuja y su resaltado |
| Voz a texto | El micrófono siempre "entiende" "zapatillas" |
| Llamada a un familiar | Solo muestra un aviso |
| Pagos y banco | Las pantallas son ficticias y los datos de tarjeta son de prueba |
| Cuenta del teléfono | La incorporación no crea ninguna cuenta |

La voz (texto a voz) **sí es real**: usa `speechSynthesis` con voz es-CL, o si no hay, es-ES o es-MX, a velocidad 0.9. La vibración también es real (`navigator.vibrate`). Si el equipo no tiene voces o no vibra, el asistente sigue funcionando con texto.

## Decisiones de accesibilidad (WCAG 2.2 AA)

- **Solo toques.** Ningún gesto de deslizar, arrastrar ni pellizcar es obligatorio (WCAG 2.5.7). La burbuja no se arrastra, el menú lateral se abre con un botón y el asistente desplaza solo la pantalla hasta el objetivo.
- Objetivos táctiles de **56×56px o más** en toda la app. La burbuja mide 72px o más.
- Texto base de 20px y texto de la hoja de 24px. Botones A, A+ y A++ para 20, 24 o 28px.
- **Áreas seguras.** Se usa `env(safe-area-inset-*)`, así que nada queda bajo la muesca ni bajo la barra de navegación.
- **Globos de chat con contraste de 4.5:1 o más.** Asistente: blanco sobre `#1E3A8A`, 10.4:1. Persona: `#1F1F1F` sobre `#DCE6F0`, 13.0:1. Alerta: blanco sobre `#B45309`, 5.0:1. Avisos: negro sobre ámbar `#FCD34D`, 11.4:1. Los globos tienen `role="status"` / `aria-live="polite"` y se leen en voz alta. **Nada depende solo del color:** las alertas llevan ⚠ y la palabra "Cuidado". La franja de prototipo es gris neutro, para que el ámbar quede solo para alertas.
- **Contraste de 4.5:1 o más**, verificado en `styles.css`. **Azul marino** `#1E3A8A` es el asistente. **Naranjo** `#B45309` o **ámbar** `#FCD34D` son alertas, nunca rojo. Las tiendas no usan esos colores (TiendaFácil es morada y MercadoSur verde).
- Todo se puede usar con teclado y el foco se ve sobre cualquier fondo. La hoja tiene `aria-live="polite"`, el escudo usa `role="alertdialog"` y en los modales el foco queda atrapado.
- No hay límites de tiempo, se respeta `prefers-reduced-motion`, el lenguaje es simple y no hay contraseñas que memorizar.

## Archivos

`index.html`, `styles.css`, `app.js` (asistente), `guion.js`, `tiendas.js` (apps y mapeadores), `privacidad.js`, `manifest.json`, `service-worker.js`, `icons/` (SVG, 192 y 512 px), `qr-pages.svg` y `tests/recorrido.spec.js`.

Hay dos scripts solo de desarrollo: `scripts/generar-iconos.js` (crea los PNG del ícono a partir del SVG) y `scripts/generar-qr.js` (crea el QR en el propio repo, sin servicios externos). La app no tiene dependencias, ni frameworks, ni compilación.

## Pruebas

```bash
npm install
npx playwright test
```

Las pruebas corren con el viewport de un **Pixel 7**:

0. La incorporación se completa en 2 toques o menos y no tiene campos de contraseña ni de correo.
1. Recorrido completo en TiendaFácil, con un error en la talla, el modo escudo, el bloqueo del mensaje falso y la vibración.
2. Recorrido completo en MercadoSur con el mismo guion. La hoja sube para no tapar el carrito y el asistente se pausa en el pago externo.
3. En Correo la burbuja no aparece.
4. En Banco Ejemplo la burbuja está **en pausa** y no envía nada a la IA.
5. Los campos sensibles aparecen como `[OCULTO]`.
6. Con 3 errores en el mismo paso, el asistente ofrece llamar a un familiar.
7. Una búsqueda sin resultados no salta pasos.
Además, en cada paso de las dos tiendas se comprueba que **el globo no se superpone con el objetivo**, comparando sus bounding boxes.

8. Accesibilidad: ningún nombre de app se trunca, botones con nombre accesible y de 56px o más, campos con etiqueta, `aria-live`, A++, vibración desactivable y pantalla completa sin scroll horizontal.
9. PWA: el manifest y los íconos son correctos, y la app funciona **sin internet** gracias al service worker, con un servidor local y luego desconectada.
10. PEDIR AYUDA no tapa ningún botón en ninguna pantalla de las tiendas ni del banco, y no aparece en el inicio.

## Skills de ECC usadas

Se usó el repositorio [affaan-m/ecc](https://github.com/affaan-m/ecc):

- **planner:** plan corto de la migración a la app móvil.
- **search-first:** la app no lleva dependencias. Solo en desarrollo se usa `qrcode` para generar el QR.
- **coding-standards:** funciones pequeñas, nombres claros en español y estado inmutable.
- **verification-loop:** después de cada cambio se corren las pruebas y se revisan capturas en el móvil.
- **e2e-testing:** pruebas con Playwright en un Pixel 7.
- **code-reviewer** y **security-reviewer**: revisión final.
- **git-workflow**: commits con el formato `tipo: descripción`.

## Publicar con GitHub Pages

1. En GitHub, abre el repositorio y entra a **Settings → Pages**.
2. En **Source**, elige **Deploy from a branch**.
3. Elige la rama `main` y la carpeta `/ (root)`, y presiona **Save**.
4. En uno o dos minutos queda publicada en <https://sxnr.github.io/hackaton/>. Todas las rutas son relativas.
