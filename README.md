# Paso a Paso

> Prototipo de hackathon · datos ficticios · IA simulada

**Paso a Paso** es un asistente con IA, pensado como extensión de Chrome, para que **las personas mayores compren solas en cualquier tienda online**. Cuando la persona toca **PEDIR AYUDA**, el asistente le da **una instrucción a la vez**, por voz y con texto grande. Además la protege de estafas con el **modo escudo**.

El foco es la persona mayor, no la tienda. El asistente **nunca toca ni compra por ella**: solo le muestra dónde tocar.

## Para quién

Para personas mayores que se pierden en las tiendas online: no encuentran el buscador, no saben qué es el carrito o les da miedo equivocarse al pagar. También para sus familiares, que hoy las ayudan por teléfono.

## Por qué funciona en cualquier tienda: guion genérico + mapeador

| Pieza | Archivo | Qué hace |
|---|---|---|
| Guion genérico | `guion.js` | 8 pasos de compra que sirven en cualquier tienda: buscar, escribir, elegir producto, elegir talla, agregar, ir al carrito, pagar y confirmar. Cada paso tiene un texto de máximo 15 palabras y otra explicación más simple. |
| Mapeador por tienda | `tiendas.js` | Ubica en cada tienda el elemento de cada paso y adapta el texto al botón real: "Toca el botón morado, Agregar al carrito" o "Toca el botón verde, Añadir". |
| `interpretarPantalla()` | `app.js` | Hoy usa el mapeador. En la versión real lee la **estructura de la página** (el DOM o el árbol de accesibilidad, nunca capturas de pantalla), le quita los datos sensibles, se la pasa a un modelo de IA y recibe `{paso, texto, selector, confianza}`. Si `confianza < 0.7`, ofrece llamar a un familiar. **La IA nunca inventa el camino: solo ubica el paso del guion.** |

Las dos tiendas tienen diseños muy distintos, y aun así las dos usan **el mismo guion**:

- **TiendaFácil** (`tiendafacil.cl`): buscador arriba al centro, carrito arriba a la derecha y botón morado "Agregar al carrito".
- **MercadoSur** (`mercadosur.cl`): buscador en un menú lateral a la izquierda, carrito en la barra de abajo, botón verde "Añadir" y pago en una pasarela externa.

## Cómo abrirlo

Haz doble clic en `index.html`. Funciona en Chrome sin internet, sin instalar nada, sin compilar y sin CDNs.

## Recorrido de la demo

1. **Incorporación, en 2 toques.** Un chat genérico, tipo WhatsApp, donde la hija escribe: *"Abuela, te mando tu ayudante..."*. Primer toque: el enlace. Segundo toque: "Empezar". No hay registro, ni correo, ni contraseña: se usa la cuenta que ya está abierta en el teléfono (simulado).
2. **Saludo hablado**, sin tutorial: *"Hola, soy Paso a Paso..."*, con el botón Repetir.
3. Toca **PEDIR AYUDA**. El asistente pregunta *"¿Qué quieres comprar?"*. Se responde con el botón **Zapatillas** o con el micrófono (simulado).
4. En cada paso el objetivo se resalta con un borde azul animado, el resto se oscurece y la instrucción se lee en voz alta.
5. Si la persona toca el lugar equivocado, el asistente dice *"Esa no era. No pasa nada, volvamos un paso atrás"* y no avanza. Con 3 errores en el mismo paso ofrece llamar a un familiar.
6. **Modo escudo, en el pago de TiendaFácil.** Aparece una oferta falsa de "transferencia con 50% de descuento". El asistente se activa solo, con una alerta naranja y tres reglas. Si la persona toca el mensaje falso, el asistente lo bloquea y explica por qué.
7. **Pago externo, en MercadoSur.** En `pago-externo.cl` el asistente se pausa: *"Aquí no miro. Recuerda: nunca compartas tu clave con nadie"*.
8. Con la demo **Correo**, el botón aparece desactivado: *"Paso a Paso solo funciona en tiendas online"*.
9. **Métricas para el jurado:** botón "Métricas" o tecla **M**. Muestra la tienda usada, el tiempo total, los errores por paso, las veces que se tocó Repetir y No entiendo, si la persona cayó en el mensaje falso y cuántos datos se ocultaron. Tiene un botón "Reiniciar demo".

Las tiendas también se pueden usar **sin el asistente**, para comparar.

## Límites de privacidad

- `privacidad.js` → `ocultarCamposSensibles()` reemplaza contraseñas, números de tarjeta, RUT, claves y CVV por `[OCULTO]` **antes** de "enviar" la página a la IA. En el panel de métricas se ve exactamente lo que vería la IA.
- En las páginas de **pago externo y de bancos** (`pago-externo.cl`, `banco-ejemplo.cl`) el asistente se pausa y no lee la página.
- El **micrófono** solo escucha cuando se aprieta su botón, y mientras escucha se ve el aviso "Escuchando...".
- Solo se activa en **tiendas**.
- El prototipo no tiene claves de API, no usa datos reales y no hace llamadas externas.
- En la demo el campo de contraseña viene lleno con un valor ficticio solo para mostrar que se oculta. Una extensión real **nunca lee ni llena contraseñas**.

## Qué está simulado

| Simulado | Cómo |
|---|---|
| IA | `interpretarPantalla()` usa el mapeador de cada tienda |
| Voz a texto | El micrófono siempre "entiende" "zapatillas" |
| Llamada a un familiar | Solo muestra un aviso |
| Pagos y banco | Las pantallas son ficticias y los datos de tarjeta son de prueba |
| Cuenta del teléfono | La incorporación no crea ninguna cuenta |

La voz (texto a voz) **sí es real**: usa `speechSynthesis` con voz es-CL, o si no hay, es-ES o es-MX, a velocidad 0.9. Si el equipo no tiene voces, el asistente funciona solo con texto.

## Decisiones de accesibilidad (WCAG 2.2 AA)

- Texto base de 20px y texto de la tarjeta de 24px. Botones A, A+ y A++ para cambiar el tamaño a 20, 24 o 28px.
- Contraste de 4.5:1 o más en todas las combinaciones. Están verificadas una por una en `styles.css`, por ejemplo: azul marino `#1E3A8A` con blanco, 10.4:1; naranjo `#B45309` con blanco, 5.0:1; ámbar `#FCD34D` con negro, 11.4:1.
- Los colores tienen significado fijo. **Azul marino** es el asistente. **Naranjo o ámbar** son alertas, nunca rojo. Las tiendas no usan esos colores (TiendaFácil es morada y MercadoSur verde), para que nadie confunda la tienda con el asistente.
- Objetivos táctiles de 48×48px o más, y el botón PEDIR AYUDA de 72px o más.
- Todo se puede usar con teclado. El foco se ve sobre cualquier fondo, el orden es lógico y el asistente lleva el foco al elemento resaltado.
- La tarjeta tiene `aria-live="polite"`, el escudo usa `role="alertdialog"` y las métricas `role="dialog"`. Todos los campos tienen su etiqueta y las imágenes tienen texto alternativo.
- No hay límites de tiempo, se respeta `prefers-reduced-motion`, el lenguaje es simple y no hay contraseñas que memorizar.

## Pruebas

```bash
npm install
npx playwright test
```

Playwright es la única dependencia y es solo de desarrollo: la app no tiene dependencias. Las pruebas están en `tests/recorrido.spec.js` y abren `index.html` directo desde el disco:

0. La incorporación se completa en 2 toques o menos y no tiene campos de contraseña ni de correo.
1. Recorrido completo en TiendaFácil, con un error en la talla y el modo escudo, incluido el bloqueo del mensaje falso.
2. Recorrido completo en MercadoSur con el mismo guion, incluida la pausa en el pago externo.
3. En Correo el asistente no se activa.
4. Los campos sensibles aparecen como `[OCULTO]`.
5. Con 3 errores en el mismo paso, el asistente ofrece llamar a un familiar.
6. Accesibilidad: los botones tienen nombre accesible y miden 48px o más, los campos tienen etiqueta, la tarjeta es `aria-live` y funciona el tamaño A++.

## Skills de ECC usadas

Se usó el repositorio [affaan-m/ecc](https://github.com/affaan-m/ecc):

- **planner** (`/ecc:plan`): plan corto de archivos, máquina de estados y orden de construcción.
- **search-first**: no hay librería que cumpla la regla "sin dependencias", así que todo se construyó en vanilla JS.
- **coding-standards**: funciones pequeñas, nombres claros en español, estado inmutable en las tiendas y en las métricas.
- **verification-loop**: en cada pantalla se comprueba que el paso correcto avanza y que un toque incorrecto no.
- **e2e-testing**: pruebas con Playwright, con ayudantes tipo *page object*.
- **code-reviewer** y **security-reviewer**: revisión final. No hay claves, ni datos reales, ni llamadas externas, y el texto de la búsqueda se escapa antes de mostrarse.
- **git-workflow**: commits con el formato `tipo: descripción`.

No se usó `frontend-patterns`, porque es para React.

## Publicar con GitHub Pages

1. En GitHub, abre el repositorio y entra a **Settings → Pages**.
2. En **Source**, elige **Deploy from a branch**.
3. Elige la rama `main` y la carpeta `/ (root)`, y presiona **Save**.
4. En uno o dos minutos aparece el link público: `https://<usuario>.github.io/<repositorio>/`.
