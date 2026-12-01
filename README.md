# EduGestión Intelligence

### ¿Para qué sirve?

EduGestión ayuda a instituciones educativas a detectar riesgos académicos a tiempo y coordinar el acompañamiento de cada estudiante. Reúne seguimiento, alertas explicables, responsables, intervenciones e informes en un solo espacio.

### Idea del proyecto

Convertir datos académicos cotidianos —como asistencia, promedios y actividades pendientes— en señales claras para que docentes y equipos de apoyo puedan actuar temprano y dar seguimiento a sus decisiones.

### Misión

Facilitar el acompañamiento académico oportuno mediante herramientas comprensibles que ayuden a las instituciones a identificar necesidades, coordinar intervenciones y revisar sus resultados.

### Visión

Ser una plataforma educativa confiable y accesible que fortalezca la permanencia y el progreso estudiantil, poniendo los datos al servicio de decisiones humanas y responsables.

### Estado

MVP en desarrollo con interfaz web/escritorio, API autenticada, PostgreSQL, importación CSV, alertas e informes. No se debe usar todavía con datos personales reales; consulta la sección de seguridad antes de desplegarlo.
Aplicación para seguimiento académico en instituciones de formación. Incluye interfaz web y de escritorio, API autenticada, PostgreSQL, importación CSV validada, alertas por reglas, asignación de responsables, intervenciones, informes y auditoría.

## Desarrollo local

Requisitos: Node.js 24.11 o superior y Docker Desktop con Docker Compose.

```powershell
npm install
Copy-Item .env.example .env
docker compose up -d postgres
npm run db:generate
npm run db:migrate
npm run api
```

En otra terminal, abre el frontend con un servidor estático (por ejemplo `npx serve .`) y entra a la dirección local. El API usa `http://localhost:3001`; define la misma dirección en `EDUGESTION_API_URL` al compilar el sitio para que aparezca el acceso institucional. También puedes abrir `index.html` directamente para explorar la demo sin backend.

El primer usuario que se registre crea una institución y queda como propietario. Las contraseñas se guardan con bcrypt, las sesiones duran 12 horas, los permisos se asignan por rol y las consultas del API se limitan a la institución autenticada. PostgreSQL aplica políticas RLS además del filtrado del API y claves foráneas compuestas para evitar relaciones entre instituciones.

## Importación de estudiantes

Columnas CSV: `nombre`, `email`, `grupo`, `promedio`, `asistencia`, `responsable`. `nombre` y `grupo` son obligatorios. Promedio acepta 0–5 y asistencia 0–100. La interfaz muestra errores antes de confirmar la carga. El servidor vuelve a validar los datos y evalúa las reglas institucionales. Las alertas de actividades pendientes se generan con actividades vencidas registradas en la API.

## Instalador de Windows

Consulta [DEPLOY.md](DEPLOY.md). El instalador Electron conserva la sesión de forma segura durante la ejecución; para usar el backend, cada instalación se conecta a la URL HTTPS de la API.

## Despliegue

El frontend publica únicamente `site/` en Netlify. API y PostgreSQL se configuran en Render con `render.yaml`. El Blueprint crea una base Postgres y un servicio web de pago. Antes de crearlo, verifica las condiciones y el costo vigente en Render; publicar una demo estática en Netlify por sí solo no crea un SaaS. Las instrucciones están en [DEPLOY.md](DEPLOY.md).

## Seguridad y alcance

Esta versión no debe tratarse todavía como sistema listo para producción con datos personales reales. La conexión a servicios de correo para invitaciones, copias de seguridad/restauración ensayadas, monitorización, rotación de credenciales, términos/consentimientos y revisión legal de protección de datos deben completarse antes de cargar datos identificables de estudiantes. No almacenes secretos de producción en el frontend ni en Git.

