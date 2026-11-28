# Arquitectura hexagonal y aislamiento de datos

Cada proyecto parte con arquitectura hexagonal. Creá los módulos cuando aparezca el primer caso de uso y separalos por capacidad, por ejemplo archivos o facturación.

| Ubicación sugerida             | Responsabilidad                                                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/<capacidad>/`      | Entidades, decisiones y reglas de negocio en TypeScript.                                                                         |
| `src/application/<capacidad>/` | Casos de uso y puertos de repositorio, identidad o almacenamiento que necesitan esos casos.                                      |
| `src/adapters/inbound/`        | Traducción de HTTP, rutas y acciones de TanStack Start a comandos o consultas. `src/routes/` puede cumplir ese rol directamente. |
| `src/adapters/outbound/`       | Implementaciones de Drizzle/Neon, Better Auth y Files SDK/R2.                                                                    |
| `src/server/`                  | Composición de adaptadores y casos de uso por solicitud o por operación.                                                         |

Las dependencias apuntan hacia el dominio. Recibí adaptadores por los puertos del caso de uso. Mantené los esquemas SQL, las sesiones del proveedor, los bindings de Workers y los tipos HTTP en sus adaptadores.

## Persistencia con Drizzle y Neon

Para datos relacionales, usá Neon Postgres con Drizzle ORM. Versioná el esquema y las migraciones de Drizzle Kit y aplicalas en un paso de release por entorno. Usá proyectos o ramas de Neon separados para desarrollo, staging y producción con credenciales propias. Reservá una conexión con privilegios de migración para CI o para el operador y usá una conexión con permisos de aplicación en el Worker.

Elegí el driver según el contrato. `drizzle-orm/neon-http` sirve para consultas y transacciones no interactivas. Elegí `drizzle-orm/neon-serverless` con WebSocket cuando haya transacciones interactivas. En Workers, creá y cerrá el pool dentro de la solicitud que lo usa. [Drizzle con Neon](https://orm.drizzle.team/docs/connect-neon) · [Driver de Neon](https://github.com/neondatabase/serverless)

### Dejar que Neon se suspenda

Neon suspende el cómputo después de unos minutos sin consultas (5 por defecto) y cobra mientras está activo. Cada consulta periódica lo despierta, así que diseñá las lecturas de fondo para que la base pueda dormir cuando nadie la usa. [Escalado a cero en Neon](https://neon.com/docs/introduction/scale-to-zero)

- Abrí el socket con la primera consulta de la solicitud, no al empezarla. Si el adaptador verifica el rol o la configuración de la conexión, hacelo en el `onConnect` del pool: una solicitud que no consulta no despierta la base, ni siquiera para verificarla. Si la verificación falla, la consulta falla con un error tipado que conserva la causa.
- Con un canal en vivo abierto (WebSocket o Durable Object), bajá las lecturas de respaldo a un intervalo mayor que la ventana de suspensión, por ejemplo cada 20 minutos. Volvé al sondeo corto solo mientras el canal está desconectado.
- Si el canal se reautoriza periódicamente, abrí la conexión nueva antes de cerrar la anterior y mantené las dos unos segundos. Anteponé a cada aviso un identificador de difusión, igual en todas las conexiones, para procesar una sola vez el aviso que llega por las dos. Los avisos solo llevan el tipo de evento: el cliente vuelve a consultar con los permisos vigentes, así un permiso revocado no expone datos mientras la conexión vieja sigue abierta.
- Limitá los Cron Triggers a la franja horaria en que el producto se usa y mostrá la hora de la última actualización para que se pueda actualizar a mano fuera de ella.

## Elegir el alcance de los datos

- **Compartidos por empresa o equipo.** Usá una organización como tenant. Si Better Auth administra las membresías, usá su plugin Organization y el ID de la organización como referencia de tenant. Un usuario puede pertenecer a más de un tenant.
- **Privados por usuario.** Usá el ID de usuario de la sesión como `ownerUserId`. Creá una entidad tenant si el producto necesita cuentas personales transferibles o un modelo común con equipos.
- **Globales.** Reservá el alcance global para datos genuinamente compartidos, por ejemplo un catálogo público. Definí ese alcance explícitamente en el modelo.

### Aplicar el límite en cada capa

1. La ruta valida la sesión en el servidor. Para un tenant compartido, toma el identificador solicitado como candidato y comprueba membresía vigente y permiso para la acción. Una sesión o un tenant activo por sí solos no conceden acceso.
2. El caso de uso recibe un contexto autorizado que contiene el actor y el alcance. Los puertos para recursos aislados requieren ese contexto en lecturas, escrituras, búsquedas, listados y borrados.
3. El repositorio aplica el filtro de tenant o propietario en la consulta SQL. Incluí ese identificador en índices, restricciones únicas y relaciones que deban permanecer dentro del mismo alcance. Si activás RLS como defensa adicional, verificá que el rol de aplicación se someta a las políticas y que el contexto se establezca dentro de la transacción.
4. En R2, generá la clave del objeto en el servidor bajo el tenant o propietario autorizado. Guardá metadatos en Neon y verificá el acceso antes de descargar, borrar o emitir una URL firmada. Incluí el alcance también en claves de caché y cargas en segundo plano.
5. Probá dos tenants con usuarios y recursos separados. Ejercitá accesos cruzados, listas y cambios de membresía. Para datos personales, probá que un usuario autenticado no pueda operar sobre los archivos de otro.

Documentá la decisión de alcance al diseñar el primer recurso persistente. [Better Auth Organization](https://better-auth.com/docs/plugins/organization)
