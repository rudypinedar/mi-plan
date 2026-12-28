# Mi plan en iPhone

La app es la misma para iPhone y Android: una página web que se instala como app. No hay que bajar nada del App Store.

## 1. Instalar la app

1. Abre **Safari** y entra a https://rudypinedar.github.io/mi-plan/. Tiene que ser Safari: desde otro navegador no se instala bien.
2. Toca **Compartir** (el cuadro con la flecha hacia arriba) → **Agregar a pantalla de inicio** → **Agregar**.
3. Abre la app **desde el ícono** y pega el **código de conexión** de Bitwarden (nota "Mi plan · claves", empieza con `miplan1:`).

### Si ya la tenías instalada (cambio del 28 de diciembre de 2026)

El ícono y la franja de la hora se quedan guardados desde el día en que la instalaste. Para ver los nuevos hay que quitar la app y volver a ponerla, una sola vez:

1. Abre la app **con internet** y revisa que no diga "Sin conexión" ni "No se pudo conectar". Así sabes que todo está guardado en tu Sheet.
2. Ten a mano el **código de conexión** de Bitwarden: al quitarla, el iPhone borra lo que la app guardó en el teléfono. Tu plan sigue en el Sheet.
3. Deja presionado el ícono → **Eliminar app** → **Eliminar de la pantalla de inicio**.
4. Repite los 3 pasos de arriba y vuelve a activar el bloqueo (parte 2) y los avisos (parte 4).

## 2. Bloqueo con Face ID

**Más** (tu foto o los tres puntos, arriba a la derecha) **→ Seguridad → Activar bloqueo**:

1. Crea un código de 6 números. Es el respaldo si Face ID falla.
2. Acepta guardar la **llave de acceso** con Face ID.

Al abrir la app, iOS pregunta "¿Usar llave de acceso?" antes de Face ID. Eso lo pone Safari y no se puede quitar desde la app: no deja usar Face ID sin un toque. Funciona igual tocar **Desbloquear con Face ID**.

## 3. Compras automáticas desde los SMS del banco (Atajos)

iPhone no deja que una app lea los SMS, pero la app **Atajos** sí puede reaccionar a un mensaje que llega y mandarlo al script. El script lo interpreta y lo deja en **Por clasificar**.

Se usa la **clave de ingreso** (`CLAVE_INGRESO` en Bitwarden): solo puede agregar cargos por clasificar, no puede leer tu plan.

### Automatización

Atajos → pestaña **Automatización** → **+** → **Mensaje**:

1. **Cuando:** el mensaje **contiene** `compra`. Deja "Remitente" vacío, porque los bancos usan varios números.
2. Marca **Ejecutar inmediatamente**. Si dejas "Ejecutar tras confirmar", te pide permiso con cada compra.
3. Toca **Siguiente** → **Nuevo atajo en blanco** → agrega la acción **Obtener contenido de URL**:
   - **URL:** la del Apps Script, la que termina en `/exec`.
   - Toca la flecha de la acción para ver más opciones:
     - **Método:** POST.
     - **Cuerpo de la solicitud:** Formulario, con 4 campos de texto:

       | Clave | Valor |
       |---|---|
       | `accion` | `ingresar` |
       | `origen` | `sms` |
       | `clave` | tu `CLAVE_INGRESO` |
       | `texto` | la variable **Entrada del atajo**: tócala y elige **Contenido** del mensaje |

Al enviarlo como formulario, ningún símbolo del mensaje (`&`, `=`, `+`, `%`) lo puede romper.

### Probar

Pide que te manden **desde otro teléfono** un SMS con "compra" y el formato del banco, o espera una compra real. En unos segundos debe aparecer en **Mes → Por clasificar**.

- Si el texto no se reconoce, igual entra como "sin interpretar".
- Si llega dos veces la misma alerta, no se duplica.
- Si la compra también llegó por correo, tampoco se duplica.

**Si cambias la clave de ingreso:** edita la automatización y cambia el campo `clave`.

## 4. Notificaciones

Funcionan desde iOS 16.4 y solo con la app abierta **desde su ícono**, no desde Safari.

1. En la app: **Más** (tu foto o los tres puntos, arriba a la derecha) **→ Notificaciones → Activar avisos** → **Permitir**.
2. Toca **Enviar una de prueba**. Tiene que llegar en unos segundos.
3. Elige qué avisos quieres, a qué hora y si se ocultan los montos en la pantalla bloqueada.

Al tocar un aviso se abre la pantalla que corresponde. iPhone no permite botones dentro de la notificación.

## 5. Recordatorios

Los pagos y cortes llegan por **Google Tasks**, en la lista "Mi plan · pagos", a las 9 a. m. (los pagos, el día antes; los cortes, ese día). En iPhone hay que tener instalada la app **Google Tasks** con las notificaciones activadas.
