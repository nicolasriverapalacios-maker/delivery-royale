# Base de datos

MySQL 8/9, InnoDB, `utf8mb4`. Fechas en UTC (`DATETIME(3)`), dinero en MXN (`DECIMAL(10,2)`), coordenadas en grados (`DECIMAL(9,6)`).
Migraciones en [database/migrations](../database/migrations): `npm run db:migrate` aplica las pendientes y las registra en `schema_migraciones`.

## Diagrama entidad-relación

```mermaid
erDiagram
  usuarios ||--o| negocios : "es"
  usuarios ||--o| repartidores : "es"
  usuarios ||--o| suscripciones : "paga"
  usuarios ||--o{ codigos_verificacion : "verifica teléfono"
  planes ||--o{ suscripciones : ""
  suscripciones ||--o{ pagos_suscripcion : ""
  repartidores ||--o{ vehiculos : "uno activo"
  repartidores ||--o{ verificaciones : "documentos"
  negocios ||--o{ pedidos : "publica"
  repartidores ||--o{ pedidos : "atiende"
  pedidos ||--o{ ofertas : "se ofrece a"
  repartidores ||--o{ ofertas : "recibe"
  pedidos ||--o{ eventos_pedido : "historial"
  pedidos ||--|{ pins : "recolección / entrega"
  pedidos ||--o{ enlaces_seguimiento : "cliente"
  pedidos ||--o{ ubicaciones : "recorrido"
  pedidos ||--o| liquidaciones : "pago al repartidor"
  pedidos ||--o{ incidencias : ""
  incidencias ||--o{ evidencias : ""
  usuarios ||--o{ auditoria : "acciones"
```

## Tablas y por qué existe cada una

| Tabla | Por qué existe | Restricciones clave |
|---|---|---|
| `usuarios` | Credenciales y rol de quien tiene cuenta (el cliente no tiene) | Correo y teléfono únicos; rol y estado como ENUM |
| `codigos_verificacion` | Códigos de un solo uso para verificar el teléfono | Guarda el HMAC del código; vigencia; intentos |
| `negocios` | Datos y ubicación del establecimiento | 1:1 con `usuarios` |
| `repartidores` | Estado de verificación, disponibilidad y última ubicación autorizada | 1:1 con `usuarios`; índice para la búsqueda por cercanía |
| `vehiculos` | Lo que ven negocio y cliente para reconocer al repartidor | Un solo vehículo activo (columna generada + índice único) |
| `verificaciones` | Documentos subidos y su revisión | Ruta privada, quién revisó y cuándo |
| `pedidos` | La solicitud de entrega y su estado | Folio único por negocio; tarifa entre 0 y 5,000; `version` para concurrencia; **índice único `servicio_activo_de`**: un repartidor no puede tener dos servicios activos |
| `ofertas` | A quién se ofreció cada pedido, en qué ronda y qué respondió | Único (pedido, repartidor) |
| `eventos_pedido` | Historial completo e inmutable | Solo inserción (trigger) |
| `pins` | PIN de recolección y de entrega | Único (pedido, tipo); cifrado; vigencia; intentos; bloqueo |
| `ubicaciones` | Recorrido del repartidor **durante un servicio** | Se borra a los 30 días |
| `enlaces_seguimiento` | Enlace privado del cliente | HMAC del token único; caducidad; revocación |
| `planes` | Catálogo de precios ($299 negocio, $99 repartidor) | Código único |
| `suscripciones` | Mensualidad vigente de cada cuenta | Una por usuario; prueba, activa, vencida o cancelada |
| `pagos_suscripcion` | Cada cobro, manual o del proveedor | (proveedor, referencia) único para evitar dobles registros |
| `liquidaciones` | Lo que el negocio debe pagar al repartidor por entrega | 1:1 con el pedido |
| `incidencias` | Reportes de cualquier parte o del sistema | Tipo y estado como ENUM; quién la atendió |
| `evidencias` | Archivos ligados a un pedido o incidencia | Ruta privada (tabla lista; la subida desde la interfaz está pendiente) |
| `auditoria` | Acciones sensibles e inicios de sesión | Solo inserción (triggers) |
| `parametros` | Radios, tiempos, intentos y plazos editables por el admin | Valor JSON validado por clave |
| `idempotencia` | Respuestas guardadas por `Idempotency-Key` | PK (usuario, clave) |
| `sesiones` | Sesiones de Express | La crea `express-mysql-session` |

**Tablas que no se crearon y por qué:** no hay tabla de `roles` (son tres fijos y un ENUM basta), ni de `estados_pedido` (la máquina de estados vive en el código y un ENUM la refuerza), ni de `clientes` (el cliente final no tiene cuenta: sus datos mínimos viven en el pedido y se anonimizan a los 90 días).

## Bases de datos en uso

| Base | Para qué |
|---|---|
| `delivery_royale` | Desarrollo |
| `delivery_royale_test` | `npm test` (se recrea en cada corrida) |
| `delivery_royale_e2e_test` | `npm run test:e2e` (se recrea en cada corrida) |
