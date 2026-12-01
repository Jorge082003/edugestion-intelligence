# Instalador y despliegue web

## Base de datos y API local

Requisitos: Node.js 24.11+, Docker Desktop con Compose, y un `.env` local.

```powershell
npm install
Copy-Item .env.example .env
docker compose up -d postgres
npm run db:generate
npm run db:migrate
```

Abre tres terminales para ejecutar el API (`npm run api`), la interfaz (`npm run frontend`) y, opcionalmente, la app de escritorio (`npm run desktop`). El API estará en `http://localhost:3001`; la interfaz en `http://localhost:8080`. En el menú de cuenta de la interfaz, guarda la dirección API local y crea la primera institución. Esa cuenta recibe el rol de propietario.

No uses las credenciales locales de `.env.example` fuera de tu computador. El API exige `DATABASE_URL` y un `JWT_SECRET` de 32 caracteres o más. Las tablas académicas aplican Row Level Security y las relaciones entre alumnos, grupos, matrículas, casos e intervenciones incluyen claves que mantienen el mismo `institutionId`.

## Instalador de Windows

El instalador empaqueta una app de escritorio Electron para Windows de 64 bits y crea accesos directos. Es una interfaz conectable al API; la base de datos se mantiene centralizada en el servicio web.

```powershell
npm install
npm run installer
```

El archivo instalador queda en `release/EduGestion-Setup-0.1.0-x64.exe`. Necesita el API desplegado para entrar a una institución. Sin conexión, se puede abrir como demo con datos ficticios. La desinstalación conserva el almacenamiento local del usuario.

## Desplegar la API y PostgreSQL en Render

`render.yaml` define el servicio Node y PostgreSQL gestionado. Conecta este repositorio privado en Render y crea un Blueprint desde el archivo. Render generará `JWT_SECRET`, conectará la base y publicará la API en una URL `onrender.com`. Antes de crear recursos, revisa el plan y el valor que aparecerá en tu cuenta; el Blueprint usa recursos de pago y puede generar cargos recurrentes. Define `CORS_ORIGIN` con el dominio exacto de Netlify, por ejemplo `https://tu-sitio.netlify.app`. El API tiene la ruta de salud `/api/health`.

Render explica los Blueprints y las referencias de conexión a PostgreSQL en su [documentación de Blueprint](https://render.com/docs/blueprint-spec), y la publicación de servicios Express en la [guía de Node/Express](https://render.com/docs/deploy-node-express-app). La plataforma crea y opera los recursos dentro de la cuenta que conecta el repositorio.

## Publicar la interfaz en Netlify

La configuración compila solamente `index.html`, `styles.css`, `auth.css`, `app.js`, `remote.js` y `config.js` a `site/`. No publica la API, migraciones, archivo `.env` ni credenciales.

1. Conecta el mismo repositorio en Netlify o inicia sesión con `npx netlify login` y vincula un sitio.
2. Configura la variable de build `EDUGESTION_API_URL` con la URL HTTPS del API Render, sin `/api` al final.
3. Configura en Render `CORS_ORIGIN` con el dominio de Netlify.
4. Publica un preview con `npm run deploy:preview` y, cuando la revisión esté lista, `npm run deploy:production`.

En la modalidad de Git, `netlify.toml` ejecuta `npm run build:web` y publica `site/`. La guía oficial explica [despliegues CLI](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/) y [variables seguras](https://docs.netlify.com/build/environment-variables/get-started/). La URL del frontend es pública y el código cliente no contiene secretos.

## Límites antes de producción con datos reales

La configuración de hosting, las migraciones, el API autenticado, los roles, el aislamiento por institución y las alertas ya están implementados. Antes de cargar información identificable, todavía hay que conectar las cuentas del propietario, crear los servicios, comprobar migraciones y restauración de backups en el entorno de despliegue, ajustar retención/consentimientos y revisar el tratamiento bajo la Ley 1581 de Colombia. El servicio PostgreSQL administrado debe tener copias automáticas y una prueba de restauración antes de operar. Este workspace no tiene credenciales de Netlify, Render o GitHub, por lo que la publicación con una URL pública requiere iniciar sesión con la cuenta del propietario.
