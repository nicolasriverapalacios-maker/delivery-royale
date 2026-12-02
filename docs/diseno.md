# Identidad visual de Delivery Royale

## Para quién y para qué

| Persona | Dónde la usa | Lo que necesita |
|---|---|---|
| Empleado del negocio | Computadora o tableta en el mostrador, con prisa | Publicar un pedido en menos de un minuto y ver de un vistazo cuál va dónde |
| Repartidor | Teléfono en la moto, a pleno sol, con una mano | Botones grandes, contraste alto, el siguiente paso siempre claro |
| Cliente | Teléfono, desde un enlace de WhatsApp | Saber en qué va su pedido sin crear cuenta |
| Administrador | Computadora | Tablas densas, filtros, historial completo |

## Decisiones

**Claro primero.** La app se usa en la calle y bajo el sol de Cancún; un tema oscuro con poco contraste se lee mal a mediodía. El modo oscuro queda como mejora.

**Paleta**

| Nombre | Hex | Uso |
|---|---|---|
| Asfalto | `#1E2433` | Texto principal, barra lateral |
| Papel | `#F5F6FA` | Fondo de la app |
| Royal | `#2638D9` | Marca, acciones principales |
| Corona | `#F0A30A` | **Solo** el momento de "asignado / ganador" |
| Menta | `#0E9F6E` | Entregado, confirmado |
| Chile | `#D63A2F` | Errores, cancelado, incidencias |

**Tipografía**
- *Bricolage Grotesque* para títulos, tarifas y PIN: grotesca con carácter, de cifras anchas y fáciles de leer.
- *Atkinson Hyperlegible* para el texto: diseñada para distinguir letras parecidas (1/l/I, 0/O), útil al leer direcciones y placas en movimiento.

**El único elemento llamativo: la Zona.** El nombre viene del *battle royale*, donde la zona marca quién sigue en juego. Aquí los anillos concéntricos son los radios de búsqueda (2, 5 y 10 km) y muestran cuántos repartidores recibieron el aviso. Cuando uno acepta, los anillos se cierran en un punto dorado: el ganador. Es la única animación que no provoca el usuario; todo lo demás es sobrio.

**Estructura**
- Negocio y admin: barra lateral oscura con la navegación y el contenido a la izquierda. El tablero de pedidos es una lista con su detalle a la derecha, como una consola de despacho.
- Repartidor: barra superior con el interruptor de disponibilidad y una barra de pestañas abajo, en la zona del pulgar. Cuando hay un servicio activo, la pantalla principal es ese servicio, paso a paso.
- Cliente: una sola columna, con el estado en grande arriba.

**Accesibilidad básica:** contraste AA, foco visible, objetivos táctiles de al menos 44 px, `prefers-reduced-motion` respetado, mensajes de error que dicen qué pasó y cómo resolverlo.
