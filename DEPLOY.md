# Despliegue de PlanIA en la VPS

PlanIA corre en la VPS de la Dirección (195.35.42.168, Ubuntu 24.04) con Node 22,
pm2 y nginx. **Desde el 27.11.2026 la base también está en la VPS**: un Supabase
propio en Docker (`/srv/plania/supabase`), con respaldo diario en
`/srv/respaldos/plania`. Cómo está armado y cómo se hizo el cambio:
[`deploy/migrar-base/MIGRAR-BASE.md`](deploy/migrar-base/MIGRAR-BASE.md).

| Qué | Dónde |
|---|---|
| Usuario de sistema | `plania` (sin privilegios) |
| Carpeta | `/srv/plania` (`versiones/`, `compartido/`, `registros/`, `actual` → versión viva) |
| Variables | `/srv/plania/compartido/.env` (dueño `plania`, modo 600) — plantilla en [`deploy/env.ejemplo`](deploy/env.ejemplo) |
| Proceso | pm2 `plania`, `next start -p 3014 -H 127.0.0.1`, levantado por systemd (`pm2-plania`) |
| Sitio | nginx `/etc/nginx/sites-available/plania`, HTTPS con certbot. Además de la app, pasa `/auth/v1/`, `/rest/v1/` y `/storage/v1/` al Supabase propio (`127.0.0.1:8003`): el navegador usa la API por la misma dirección de la app (`NEXT_PUBLIC_SUPABASE_MISMO_ORIGEN=1`) |
| Dominio | **`plania.smt.gob.ar`** (desde el 01.12.2026). Siguen andando `plania.195-35-42-168.sslip.io` y `plania-195-35-42-168.nip.io` (algunas redes no resuelven sslip.io). Los tres en un solo certificado, que certbot llama `plania.195-35-42-168.sslip.io` |
| Supabase | `/srv/plania/supabase` (Docker sin root del usuario `plania`). API pública `api-plania.195-35-42-168.sslip.io` (sitio nginx `plania-api`); Studio sólo por túnel SSH. Ver [`MIGRAR-BASE.md`](deploy/migrar-base/MIGRAR-BASE.md) |
| Respaldo | `/usr/local/sbin/respaldo-plania.sh`, todos los días a las 8:00, en `/srv/respaldos/plania` (14 copias; sin copia fuera del servidor) |
| Logs | `/srv/plania/registros/{salida,error}.log`, `/var/log/nginx/plania.*.log` |

Todo lo que sigue se corre **como root por SSH**. Desde PowerShell no mandes
comandos largos por `ssh "..."`: PowerShell se come las comillas. Entrá con
`ssh root@195.35.42.168` y escribilos ahí, o llamá a un script.

## Desplegar (lo de todos los días)

Se despliega lo que esté en `main` en GitHub. Primero mergear y pushear, después:

```bash
desplegar-plania
```

Clona `main` en una carpeta nueva, enlaza el `.env`, corre `npm ci` y
`npm run build`, mueve `actual`, hace `pm2 reload`, espera a que responda,
conserva las últimas 3 versiones y corre las pruebas de [`deploy/verificar.sh`](deploy/verificar.sh).
Si la compilación falla, `actual` no se mueve: sigue andando la versión anterior.

Otras formas:

```bash
desplegar-plania otra-rama                      # probar una rama
desplegar-plania --volver                       # volver a la versión anterior
desplegar-plania --volver 20261125-101500-abc1234
ls -t /srv/plania/versiones                     # qué versiones hay
```

Las migraciones SQL se siguen corriendo a mano, **antes** de desplegar el código
que las necesita, pero ahora en el editor SQL del Studio de la VPS, por túnel:
`ssh -L 8004:127.0.0.1:8003 root@195.35.42.168` y después http://localhost:8004
(usuario y contraseña `DASHBOARD_*` de `/srv/plania/supabase/.env`). El proyecto
de Supabase en la nube ya no es la base de PlanIA: no correr nada ahí.

Si cambia una variable `NEXT_PUBLIC_*` hay que volver a desplegar (se graban en
la compilación). Si cambia cualquier otra alcanza con:

```bash
cd /srv/plania && sudo -u plania -H pm2 reload plania --update-env
```

## Verificar

```bash
bash /srv/plania/actual/deploy/verificar.sh plania.smt.gob.ar
```

`desplegar-plania` la corre sola contra `plania.195-35-42-168.sslip.io` (el
dominio con el que se instaló); conviene repetirla con `plania.smt.gob.ar`.

También anda desde Git Bash en Windows (`bash deploy/verificar.sh <dominio>`).
Tiene que dar 200 en `/login`, 200 en su CSS, 404 en `/.env`, `/.env.local`,
`/.git/config` y `/package.json`, y 301 de http a https. Después abrir el sitio
en el navegador y **mirarlo**: un 200 no dice si se ve bien.

## Instalación desde cero (una sola vez)

1. **Copiar `deploy/` al servidor y preparar.** Desde Git Bash en la PC:

   ```bash
   scp -r deploy root@195.35.42.168:/root/plania-deploy
   ```

   En el servidor:

   ```bash
   bash /root/plania-deploy/preparar-servidor.sh
   ```

   Verifica que el puerto 3014 esté libre (que no escuche y que no lo reserve
   otro proyecto en nginx o en su `ecosystem.config.js`), crea usuario y carpetas
   (`/srv/plania` en 751: nginx tiene que atravesarla para servir los estáticos),
   el `.env` vacío, `/srv/plania/ecosystem.config.js`,
   `/usr/local/sbin/desplegar-plania` y el sitio nginx sólo HTTP. Otro puerto o
   dominio: `PUERTO=3015 DOMINIO=... bash preparar-servidor.sh`.

2. **Completar las variables** a mano, siguiendo `deploy/env.ejemplo`. Las de
   Supabase salen del Supabase propio (`/srv/plania/supabase/.env`, ver
   `MIGRAR-BASE.md`): `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY` = `SERVICE_ROLE_KEY`,
   `NEXT_PUBLIC_SUPABASE_URL=https://api-plania.195-35-42-168.sslip.io`,
   `SUPABASE_URL_INTERNA=http://127.0.0.1:8003` y
   `NEXT_PUBLIC_SUPABASE_MISMO_ORIGEN=1`. `PLANIA_URL` es la dirección
   definitiva (`https://plania.smt.gob.ar`) y `CORTE_TRIMESTRAL_SECRET` se genera:

   ```bash
   nano /srv/plania/compartido/.env      # guía: deploy/env.ejemplo
   openssl rand -base64 48               # para CORTE_TRIMESTRAL_SECRET
   ```

3. **Primer despliegue y arranque automático:**

   ```bash
   desplegar-plania
   cd /srv/plania
   sudo -u plania -H pm2 save
   pm2 startup systemd -u plania --hp /srv/plania
   sudo -u plania -H pm2 kill            # el demonio manual pelea con el de systemd
   systemctl enable --now pm2-plania
   ss -ltnp | grep ':3014 '              # tiene que decir 127.0.0.1:3014
   ```

4. **Certificado y sitio definitivo.** Primero los nombres nuevos tienen que
   estar en el `server_name` del sitio sólo HTTP (si no, certbot no los
   valida). Después:

   ```bash
   certbot certonly --nginx --cert-name plania.195-35-42-168.sslip.io \
     -d plania.smt.gob.ar -d plania.195-35-42-168.sslip.io -d plania-195-35-42-168.nip.io \
     --deploy-hook "systemctl reload nginx"   # que nginx tome el certificado renovado
   sed -e 's/__NOMBRES__/plania.smt.gob.ar plania.195-35-42-168.sslip.io plania-195-35-42-168.nip.io/g' \
       -e 's/__CERTIFICADO__/plania.195-35-42-168.sslip.io/g' -e 's/__PUERTO__/3014/g' \
     /srv/plania/actual/deploy/nginx-plania.conf > /etc/nginx/sites-available/plania
   nginx -t && systemctl reload nginx
   ```

   Si `nginx -t` falla, nginx sigue con la configuración vieja: no se cae nada,
   pero tampoco se aplicó. Nunca agregar `default_server`. La plantilla ya trae
   las rutas de la API (`/auth/v1/`, `/rest/v1/`, `/storage/v1/`) hacia el
   Supabase propio: el stack de `/srv/plania/supabase` tiene que estar andando.

5. **Verificar** (sección anterior) y reiniciar una vez el servidor en un
   horario tranquilo para confirmar que PlanIA vuelve sola.

## Fuera del servidor

- **GitHub Actions.** El corte trimestral llama a `PLANIA_URL/api/corte-trimestral`
  todas las noches. Los secrets `PLANIA_URL` (`https://plania.smt.gob.ar`, con
  https y sin barra final) y `CORTE_TRIMESTRAL_SECRET` (el mismo valor que el
  `.env` del servidor) se actualizaron el 01.12.2026. Para probar: *Run workflow*
  con `forzar` apagado; tiene que terminar en verde. Mirar de vez en cuando
  que las corridas diarias estén en verde: el corte falló todos los días del
  08.09 al 14.10.2026 y el cierre del 30.09 quedó sin foto (ya no se puede
  reconstruir); del 25 al 30.11 falló porque los secrets seguían en Vercel.
- **Keepalive de Supabase.** Sólo evita que la nube pause el proyecto viejo.
  Mientras ese proyecto se guarde como respaldo no molesta; al pausarlo,
  desactivar el flujo (*Actions → Supabase keepalive → Disable workflow*).
- **Supabase.** La configuración de Auth (dirección del sitio y direcciones
  permitidas para los enlaces) está en `/srv/plania/supabase/.env`: `SITE_URL`
  y `ADDITIONAL_REDIRECT_URLS`. No en la nube.
- **Vercel.** Apagado: responde `DEPLOYMENT_DISABLED` (por eso fallaba el
  corte desde el 25.11.2026). Se puede borrar el proyecto.

## Agregar otro nombre al sitio

Así se sumó `plania.smt.gob.ar` el 01.12.2026. Hace falta que el nombre ya
apunte a 195.35.42.168 (mejor un registro A que un alias a nip.io). Si no está
configurado, nginx responde con el certificado de otro proyecto y el navegador
dice "La conexión no es privada".

1. Agregar el nombre a los dos `server_name` de `/etc/nginx/sites-available/plania`
   (con un backup antes), `nginx -t` y `systemctl reload nginx`.
2. Ampliar el certificado con todos los nombres, el nuevo y los que ya tenía
   (el camino del certificado no cambia, así que el sitio no se toca):

   ```bash
   certbot certonly --nginx --cert-name plania.195-35-42-168.sslip.io --expand \
     -d <nuevo> -d plania.smt.gob.ar -d plania.195-35-42-168.sslip.io -d plania-195-35-42-168.nip.io \
     --deploy-hook "systemctl reload nginx"
   ```

3. Si pasa a ser la dirección principal: `PLANIA_URL` en
   `/srv/plania/compartido/.env` y `pm2 reload plania --update-env`, el secret
   `PLANIA_URL` de GitHub, y `SITE_URL` en `/srv/plania/supabase/.env`.
4. Sumarlo siempre a `ADDITIONAL_REDIRECT_URLS` en `/srv/plania/supabase/.env` y
   recrear auth (como root; `bash -l` no carga el `PATH` de Docker del usuario):

   ```bash
   cd /srv/plania/supabase && sudo -u plania -H env XDG_RUNTIME_DIR=/run/user/116 \
     DOCKER_HOST=unix:///run/user/116/docker.sock PATH=/srv/plania/bin:/srv/plania/.docker/cli-plugins:/usr/bin:/bin \
     docker compose up -d auth
   ```

5. `bash /srv/plania/actual/deploy/verificar.sh <nuevo>`.
