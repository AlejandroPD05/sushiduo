---
name: sushiDuo
description: Una caja de cerillas que guarda sushi. Cada comida imprime su etiqueta.
colors:
  gari: "#ffc6c1"
  gari-up: "#ffd8d4"
  berenjena: "#32113b"
  berenjena-soft: "#54305d"
  noche: "#241029"
  noche-up: "#3b1c43"
  papel: "#fff6ee"
  papel-shade: "#f6e2d6"
  tamago: "#ffc22e"
  tamago-deep: "#f0a911"
  salmon: "#ff5c36"
  nori: "#0f5a48"
  text-soft: "#6a3a66"
  danger: "#a3122a"
typography:
  display:
    fontFamily: "Dela Gothic One, Arial Black, sans-serif"
    fontWeight: 400
    lineHeight: 1.12
  body:
    fontFamily: "Zen Maru Gothic, ui-rounded, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 500
    lineHeight: 1.5
rounded:
  sm: "8px"
  md: "14px"
  lg: "22px"
components:
  button-primary:
    backgroundColor: "{colors.tamago}"
    textColor: "{colors.berenjena}"
    rounded: "{rounded.md}"
    padding: "12px 22px"
    height: "52px"
  button-primary-hover:
    backgroundColor: "{colors.tamago-deep}"
  button-ink:
    backgroundColor: "{colors.berenjena}"
    textColor: "{colors.papel}"
    rounded: "{rounded.md}"
  input:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.berenjena}"
    rounded: "{rounded.md}"
    height: "52px"
---

# DESIGN.md

## Overview

La referencia son las etiquetas litografiadas de cajas de cerillas japonesas: tintas planas, pocas y saturadas, con contorno. El objeto de la app es una caja de cerillas que guarda sushi. Al empezar se abre; al terminar se cierra con la etiqueta de esa comida.

El dibujo sale del dato. En cada etiqueta hay tantas piezas como se comieron, en la tinta de quien se las comió. No hay ilustraciones de relleno.

Los tokens viven en `src/styles/tokens.css`.

## Colors

- **Gari** es el fondo. **Berenjena** es la tinta de todo el texto y los contornos. **Tamago** es la acción principal y la cabeza de la cerilla ganadora.
- **Salmón** es siempre la primera persona (`seat a`) y **nori** siempre la segunda (`seat b`), gane quien gane y en el teléfono que sea.
- Sobre salmón, texto berenjena. Sobre nori, texto papel.
- El tema oscuro cambia el fondo a **noche**. Papel, jugadores y tamago no cambian: los datos siempre van impresos sobre papel.
- Salmón y papel no llegan a 3:1 entre sí: cualquier marca de color lleva contorno, posición o etiqueta además del tono.

## Typography

Dela Gothic One para titulares, cifras y códigos. Zen Maru Gothic (500, 700 y 900) para todo lo demás. El marcador usa el mayor tamaño que cabe y baja un escalón con tres cifras.

## Layout

- Móvil primero, a una mano: lo propio abajo, con +1 a todo el ancho del pulgar; el rival arriba y más pequeño.
- La costura entre los dos campos se mueve con la ventaja. Los botones están anclados a su borde y no se mueven nunca.
- Cuatro pestañas: abajo en móvil, columna a la izquierda desde 900 px. Apaisado y escritorio, los campos pasan a izquierda y derecha.

## Elevation & Depth

La interfaz es plana: sin sombras ni degradados. La única profundidad es la de la caja 3D, con su luz y su sombra propias.

## Shapes

Contorno de 2 a 2,5 px en berenjena y esquinas de 8, 14 o 22 px. Dos palos con la punta de color son, a la vez, palillos, cerillas y pareja: aparecen en el logotipo, el icono de Duelo, la gráfica y la celebración.

## Components

- **Botones** (`src/ui/controls.tsx`): `primary`, `ink` para lo definitivo, `quiet` para lo secundario y `text`.
- **Etiqueta** (`src/art/compose.ts`): cuatro composiciones elegidas por el id del duelo. La misma función dibuja el SVG y la textura de la caja.
- **Caja** (`src/three/BoxScene.tsx`): tres planos, `peek`, `open` y `closed`. Siempre hay un fotograma antes y en lugar de la escena.
- **Movimiento**: GSAP para la caja y el resultado; CSS para el resto, entre 140 y 620 ms, con salida exponencial. Con movimiento reducido todo llega a su estado final sin animar.

## Do's and Don'ts

- Sí: que cada color de jugador vaya junto a su nombre o en su lado.
- Sí: decir siempre en el mismo sitio si el marcador está al día.
- No: tarjetas con sombra, degradados, cristales ni emojis como iconos.
- No: el sol naciente con rayos ni otros emblemas. La referencia son las etiquetas comerciales, no las insignias.
- No: cifras de ejemplo. Sin datos, la pantalla explica qué aparecerá.
