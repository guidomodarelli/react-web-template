# React Web Template

Starter reutilizable con TanStack Start, Cloudflare Workers, R2, Files SDK y ReUI.

## Inicio

1. En GitHub elegí **Use this template**. Cloná el repositorio nuevo.
2. Instalá Node.js 22.15 o posterior y la versión de Bun indicada en `.bun-version`. Esa versión incluye `bun check`, `bun lint` y `bun fmt`.
3. Ejecutá `bun install --frozen-lockfile` y `bun dev`. Abrí la URL que indique Vite.
4. Subí una imagen o un archivo de texto. La aplicación usa R2 local y permite descargar el mismo archivo.

El demo de archivos solo se habilita en desarrollo. Para exponer un flujo de archivos en producción, integrá el módulo de almacenamiento con la autenticación y los permisos de tu aplicación. El binding R2 opera sin claves S3. Para subir directamente desde el navegador con URLs firmadas, consultá el [modo híbrido de Files SDK](https://files-sdk.dev/docs/adapters/r2).

## Cloudflare

Ejecutá `bunx wrangler login` y `bunx wrangler r2 bucket create <nombre>`. Configurá el nombre del Worker y el bucket en `wrangler.jsonc`. Ejecutá `bun run cf:types` tras cambiar bindings y `bun run deploy` para compilar y publicar. El build y CI pueden ejecutarse sin iniciar sesión en Cloudflare.

## ReUI y bloques Pro

`components.json` configura el registro `@reui` con Base Nova. Para instalar bloques Pro, copiá `.env.example` a `.env.local` y completá `REUI_LICENSE_KEY` con la clave de tu cuenta. Ejecutá `bun run shadcn add @reui/<bloque>`. El registro admite componentes gratuitos con la misma configuración. Si el CLI genera imports de `cn`, reemplazalos por `cnfast` de `@/lib/utils`. La clave se usa al instalar bloques y queda fuera de Git y del build. [Registro de ReUI](https://reui.io/docs/registry)

## Skills

Instalá las skills en el agente que uses. La selección y los criterios de uso están en [AGENTS.md](AGENTS.md).

```sh
npx skills add GoogleChrome/modern-web-guidance
npx skills add pbakaus/impeccable --skill impeccable
```

Para **Better Interfaces**, consultá [aifroui.dev/skills](https://aifroui.dev/skills) para el origen y la instalación.

## Comandos

| Comando                 | Uso                                  |
| ----------------------- | ------------------------------------ |
| `bun dev`               | Servidor local en el runtime Workers |
| `bun run build`         | Build de cliente y servidor          |
| `bun run preview`       | Previsualizar el build de producción |
| `bun check`             | Verificar tipos                      |
| `bun lint --type-aware` | Bun con el preset de @golfo/lint     |
| `bun format`            | Aplicar formato con Bun              |
| `bun fmt --check`       | Verificar formato                    |
| `bun run test`          | Ejecutar Vitest                      |

Para proyectos con releases versionados, consultá [@golfo/rp](https://github.com/guidomodarelli/golfo-rp) y elegí la configuración de release según el despliegue del proyecto.
