# Impala POS

Punto de venta web para una licorería, con precios en pesos colombianos. Registra ventas, consulta el historial y administra el catálogo y las existencias desde el navegador.

## Iniciar en Windows

Ejecuta `npm ci` desde la carpeta del proyecto con Node.js 20 (desde 20.10) o Node.js 22–25. Luego ejecuta `npm start` y abre [Impala POS](http://127.0.0.1:3000). La base se guarda en `data/impala-pos.db` y se abre desde el propio POS. Si no hay datos previos, el primer arranque carga un catálogo de demostración.

Si ya tienes `data/impala-pos.json`, cierra el POS anterior antes de arrancar esta versión. El primer arranque de SQLite importa automáticamente el catálogo, las existencias y el historial. El JSON se conserva y, desde ese momento, las operaciones se guardan en `data/impala-pos.db`. Una ruta `.json` que ya tengas asignada en `IMPALA_DATA_FILE` se migra al `.db` del mismo nombre y carpeta.

Para llevar el inventario de la tienda desde cero en su propio archivo, usa PowerShell desde la carpeta del proyecto.

```powershell
$env:IMPALA_DATA_FILE = '.\data\mi-tienda.db'
npm start -- --sin-demo
```

Usa la misma ruta en los arranques siguientes. `--sin-demo` inicia un catálogo vacío al crear la base si no existe un JSON anterior para importar.

## Desplegar en Coolify

1. Crea una aplicación desde `https://github.com/JeanGoP/impalapos.git`, elige la rama `main` y el método **Dockerfile**. Usa `/` como directorio base, `/Dockerfile` como ubicación del Dockerfile y `3000` en **Ports Exposes**. [Guía de Dockerfile en Coolify](https://coolify.io/docs/applications/builds/dockerfile)
2. En **Persistent Storage**, agrega un volumen llamado `impala-pos-data` con destino `/app/data`. Ahí se guarda `impala-pos.db` con el inventario, las fotos y el historial. Mantén una instancia del POS por volumen. [Volúmenes de Coolify](https://coolify.io/docs/core/persistent-storage/storage-mounts/volume-mounts)
3. Configura el dominio HTTPS en Coolify. Para el acceso desde Internet, activa **HTTP Basic Authentication** en **General → Security → Authentication** y define las credenciales en el panel. [Autenticación en Coolify](https://coolify.io/docs/core/networking/proxy/traefik/basic-auth)
4. Inicia el despliegue y revisa que el contenedor esté saludable. El Dockerfile comprueba `GET /healthz`. Usa esa comprobación dejando desactivada su sustitución en la sección **Healthcheck** de Coolify. [Comprobaciones de salud](https://coolify.io/docs/applications/configuration/health-checks)

La primera ejecución con un volumen vacío crea una base SQLite vacía. Los despliegues siguientes reutilizan el mismo volumen.

## Vender y administrar existencias

- En **Inventario**, crea o edita un producto. Puedes añadir, reemplazar o quitar su foto en JPG, PNG o WebP de hasta 5 MB. Usa **Agregar presentación** para indicar cuántas unidades trae y asignarle un precio. Usa 1 para vender por unidad.
- En **Proveedores**, registra el nombre de cada proveedor y, si los tienes, su NIT o documento y teléfono. Los proveedores activos se pueden elegir en las entradas.
- En **Entradas**, selecciona el proveedor, agrega los artículos recibidos e ingresa la factura o remisión si la tienes. Al guardar se suman las unidades al inventario. Puedes consultar el detalle en **Historial de entradas**.
- En **Punto de venta**, busca por nombre o código, elige una presentación y registra el medio de pago. La caja calcula el cambio en efectivo.
- En **Historial de ventas**, consulta el importe, medio de pago y las presentaciones de cada venta.

El inventario se cuenta en unidades. Si un producto tiene 50 unidades y vendes una caja de 24 y dos unidades sueltas, quedan 24 unidades. La venta y su descuento se guardan en una sola transacción de SQLite. El sistema verifica las existencias antes de registrar el cobro.

Las referencias adicionales se seleccionaron a partir de comercios de Cartagena. Se cargan con precios orientativos y cero existencias iniciales. [Cervezas en Cartagena Licores](https://www.cartagenalicores.com/importadas), [Carulla Cartagena](https://www.rappi.com.co/tiendas/6660634-carulla-cartagena-de-indias/cervezas) y [Costeñita en Tienda La Chiqui](https://sumerlabs.com/catalogo/tiendalachiquibg/producto/costenita-ret--ml-x--uns-smr-5833345fc44143c02f4eb6744e6b240e87d558a2).

Las imágenes incluidas son ilustrativas. [Catálogo inicial](public/assets/catalog.png) y [Catálogo ampliado](public/assets/cartagena-catalog.png).
