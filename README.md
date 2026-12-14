# Animal Stack

Juego de equilibrio para **1 a 3 jugadores**. Apila animales con física, gira cada pieza y conserva tus tres vidas. Incluye salas online, modo local por turnos en el mismo equipo y práctica individual.

## Abrir en VS Code

Abre esta carpeta (`animal-stack`) en VS Code. Necesitas **Node.js 20 o superior**.

En la terminal integrada:

```powershell
npm install
npm start
```

Abre **http://localhost:3000**. También puedes pulsar **F5** con la configuración incluida. Para reiniciar el servidor automáticamente al editar: `npm run dev` y actualiza el navegador.

## Compartir con ngrok

Con el servidor del juego encendido, abre otra terminal:

```powershell
ngrok http 3000
```

1. Abre la dirección **HTTPS** que imprime ngrok.
2. Crea una sala desde esa dirección.
3. Pulsa **Copiar invitación** y envía el enlace a tus amigos.
4. Cada persona escribe su nombre y pulsa **Unirme**. Caben hasta tres personas, incluido el anfitrión.
5. El anfitrión pulsa **Empezar partida**.

Si ngrok muestra una pantalla de bienvenida, pulsa su botón para visitar el sitio. Usa un único túnel para el juego completo: el servidor sirve tanto la página como la conexión en tiempo real. Si copias la invitación desde localhost, el enlace solo funcionará en tu propio equipo; usa la dirección de ngrok para invitar por internet. Mantén abiertas las dos terminales mientras jugáis. No necesitas VS Code ni Node.js en los equipos de tus amigos.

Para usar otro puerto en PowerShell: `$env:PORT=4000` y luego `npm start`; apunta ngrok al mismo puerto.

## Controles y reglas

- **Ratón:** mueve sobre el tablero; clic para soltar.
- **Teclado:** ← → o A/D para mover; Q/E o ↑/↓ para girar; espacio para soltar.
- **Móvil:** arrastra sobre el tablero o usa las flechas; pulsa los botones de giro y **Soltar animal**.
- Hay **25 segundos por turno**. Si se agotan, el animal se suelta automáticamente desde su posición actual.
- Cada turno utiliza un animal aleatorio. Espera a que la torre se estabilice antes del siguiente turno.
- Si uno o varios animales caen en un turno, ese jugador pierde **una vida**. El último jugador con vidas gana.
- En solitario, intenta colocar tantos animales como puedas antes de perder tus tres vidas. El récord se guarda en ese navegador.
- En **En este equipo**, elige de 1 a 3 jugadores; compartís los controles por turnos.
- El sonido es opcional y se activa con ♪. La ayuda está disponible en **Cómo jugar**.

## Conexión y límites

La física se calcula en el servidor y se comparte con los jugadores. Las salas y partidas se guardan en memoria: reiniciar el servidor las borra. Al recargar o recuperar conexión se intenta restaurar la sesión en la misma pestaña. Hay 25 segundos de margen antes de perder el puesto en la sala de espera o las vidas en una partida. Si el anfitrión se desconecta, otro jugador conectado puede gestionar la sala. Una sala vacía se elimina después de 30 segundos.

Las salas admiten nuevos jugadores antes de comenzar. Para otra partida con los mismos jugadores, el anfitrión pulsa **Otra torre, otra oportunidad**. Para cambiar integrantes, salid y cread una sala nueva.

Las ilustraciones se dibujan en el navegador. No hay cuentas, fuentes remotas ni servicios de imágenes. El código de sala sirve para entrar; compártelo con quienes quieras jugar.

## Comprobación

```powershell
npm test
```

Prueba las reglas, los permisos de turno y las salas con clientes conectados al servidor. No hace falta ngrok para estas pruebas.

## Archivos

- `server.js`: servidor web, salas, reconexión y mensajes.
- `game.js`: física y reglas de la partida.
- `public/`: página, controles e ilustraciones.
- `test/`: pruebas de juego y multijugador.

Para detener el juego, pulsa **Ctrl+C** en la terminal del servidor.
