# Despliegue de Famili-IA

La web es estática (se sirve desde la raíz del repositorio) y la IA vive en funciones serverless de **Vercel**, en el mismo dominio. **Cada push a `main` se publica solo.** La demo pública está en <https://hackaton-three-psi.vercel.app/>.

Para compilar e instalar la app Android, ver [android/README.md](../android/README.md).

## Publicar en Vercel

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
7. **Comprueba:** abre la URL en el celular, entra a TiendaFácil, toca AYUDA y revisa que la franja diga **"IA real"**.

Si algo no responde, revisa **Deployments → (el último) → Functions → Logs**. Las funciones no registran imágenes ni datos de la persona.

> **Gasto:** ponle a cada clave un tope de cuota o un presupuesto con alerta (en Google Cloud: *Billing → Budgets & alerts*).

> **Privacidad de Gemini:** en el nivel gratuito, Google puede usar lo enviado para mejorar sus productos. Para producción se usa el nivel pagado. Igual, la app tapa los datos sensibles antes de enviar.

## Detalles técnicos de la IA

- **Gemini:** API REST `generateContent`, con la clave en el header `x-goog-api-key` (nunca en la URL). La captura va como `inlineData` JPEG y la salida se pide como JSON con esquema (`responseJsonSchema`), temperatura 0.2 y tope de 6 s. Si el modelo no acepta el esquema, se reintenta una vez sin él. El modelo por defecto está en `MODELO_GEMINI`, en `api/_proveedores.js`.
- **Cadena de texto (Android):** Groq (tope 4 s) → Gemini Flash (tope 5 s) si Groq falla, responde 429, manda JSON inválido o confianza menor a 0.6. La respuesta indica la `fuente`. Si todo falla, responde `{"error":"respaldo"}` y la app usa su propia orientación.
- **Costo aproximado:** una captura de 720 px son unos 1.300 tokens de imagen (2.000 a 2.500 de entrada y 200 a 400 de salida en total): fracciones de centavo de dólar por ayuda. El plan Hobby de Vercel alcanza para la demo.

## Dominio de la app Android

La APK llama a `https://hackaton-three-psi.vercel.app`. Si publicas en otro dominio, cambia `pasoapaso.servidor` en `android/gradle.properties` y vuelve a correr el workflow `android.yml`.

## El QR de la demo

`docs/img/qr.svg` lleva a <https://hackaton-three-psi.vercel.app/>. Para generarlo con otro link:

```bash
npm run qr -- https://tu-dominio.vercel.app/
```

## Otras formas de abrir la web

- **GitHub Pages:** <https://sxnr.github.io/Famili-IA/> funciona completa con el **respaldo local** (Pages no ejecuta `/api`). Se activa en **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
- **Servidor local:** `npx serve .` en la raíz. Funciona con el respaldo local.
- **Doble clic en `index.html`:** funciona con el respaldo local, salvo el modo tienda real.

## Alternativa anterior

El Worker de Cloudflare que se usaba antes de Vercel quedó en `futuro/cloudflare-worker/`. No se usa.
