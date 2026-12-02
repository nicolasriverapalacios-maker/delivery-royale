// Diagramas (sintaxis Mermaid). Se dibujan al generar el PDF.
export const D = {}

D.sitio = `mindmap
  root((Delivery Royale))
    Público
      "/ Inicio"
      "/entrar"
      "/registro"
    Cliente sin cuenta
      "/seguimiento/:token"
    Negocio
      "/negocio Pedidos activos"
      "/negocio/pedidos/:id"
      "/negocio/nuevo"
      "/negocio/historial"
      "/negocio/pagos"
      "/negocio/incidencias"
      "/negocio/suscripcion"
      "/negocio/perfil"
    Repartidor
      "/repartidor"
      "/repartidor/historial"
      "/repartidor/ganancias"
      "/repartidor/cuenta"
    Administración
      "/admin Resumen"
      "/admin/pedidos"
      "/admin/incidencias"
      "/admin/verificaciones"
      "/admin/usuarios"
      "/admin/suscripciones"
      "/admin/parametros"
      "/admin/auditoria"`

D.arquitectura = `flowchart LR
  subgraph NAV["Navegador"]
    SPA["SPA React + Vite<br/>negocio, repartidor, cliente, admin"]
  end
  subgraph SRV["Servidor Node.js + Express"]
    MW["Middleware<br/>helmet, límites, sesión, CSRF, zod"]
    RT["Rutas REST /api"]
    SV["Servicios<br/>estados, asignación, PIN, rondas"]
    WS["Socket.IO<br/>solo avisos"]
    WK["Workers<br/>rondas, vigilancia, limpieza"]
  end
  DB[("MySQL<br/>InnoDB")]
  FS[("Carpeta privada<br/>documentos")]
  MAP["OpenFreeMap<br/>teselas del mapa"]
  SPA -- "fetch + cookie" --> MW --> RT --> SV
  SPA <-- "WebSocket" --> WS
  SV --> DB
  SV -- "bus de eventos" --> WS
  WK --> SV
  RT --> FS
  SPA -- "teselas" --> MAP`

D.estados = `stateDiagram-v2
  [*] --> buscando: el negocio publica
  buscando --> asignado: un repartidor acepta
  buscando --> sin_repartidor: se agotan las rondas
  buscando --> cancelado: cancela el negocio
  sin_repartidor --> buscando: el negocio relanza
  sin_repartidor --> cancelado
  asignado --> en_camino: PIN de recolección
  asignado --> buscando: el repartidor cancela o no llega
  asignado --> cancelado
  en_camino --> entregado: PIN de entrega
  en_camino --> no_entregado: no se pudo entregar
  no_entregado --> en_camino: reintento
  no_entregado --> devuelto: regresa al negocio
  entregado --> [*]
  devuelto --> [*]
  cancelado --> [*]`

D.asignacion = `sequenceDiagram
  participant A as Repartidor A
  participant B as Repartidor B
  participant API as Servidor
  participant DB as MySQL
  A->>API: POST /ofertas/12/aceptar
  B->>API: POST /ofertas/12/aceptar
  API->>DB: BEGIN y SELECT ... FOR UPDATE (pedido 12, petición de A)
  Note over DB: la petición de B espera el bloqueo
  API->>DB: UPDATE pedidos SET estado='asignado' WHERE estado='buscando' AND version=n
  DB-->>API: 1 fila afectada
  API->>DB: INSERT en eventos_pedido y COMMIT
  API-->>A: 200 asignado
  API->>DB: SELECT ... FOR UPDATE (petición de B)
  DB-->>API: el pedido ya está asignado
  API-->>B: 409 Otro repartidor ganó este pedido`

D.login = `sequenceDiagram
  participant N as Navegador
  participant API as Servidor
  participant DB as MySQL
  N->>API: POST /api/auth/login (correo, contraseña)
  API->>API: límite de intentos por IP y por cuenta
  API->>DB: SELECT usuario WHERE email = ?
  API->>API: bcrypt.compare (también si el correo no existe)
  alt credenciales correctas
    API->>API: session.regenerate()
    API->>DB: guarda la sesión y registra login.ok en auditoría
    API-->>N: 200 + cookie dr.sid (HttpOnly, SameSite=Lax)
  else incorrectas
    API->>DB: registra login.fallido
    API-->>N: 401 mismo mensaje para cualquier caso
  end`

D.tiempoReal = `sequenceDiagram
  participant R as Repartidor
  participant API as Servidor
  participant BUS as Bus de eventos
  participant WS as Socket.IO
  participant N as Negocio (navegador)
  R->>API: POST /ofertas/12/aceptar
  API->>API: transacción confirmada
  API->>BUS: publica pedido.actualizado
  BUS->>WS: evento interno
  WS-->>N: aviso { pedidoId: 12, tipo: "asignado" }
  N->>API: GET /api/negocio/pedidos/12 (con permisos)
  API-->>N: datos actualizados del pedido`

D.rondas = `flowchart LR
  A["El negocio publica el pedido"] --> B["Ronda 1: radio 2 km"]
  B --> C{"¿Hay repartidores elegibles?"}
  C -- sí --> D["Se crean ofertas y se avisa por Socket.IO"]
  C -- no --> E
  D --> E{"¿Alguien aceptó antes<br/>de que venza la ronda?"}
  E -- sí --> F["Asignado: se retiran las demás ofertas"]
  E -- no --> G{"¿Quedan rondas?"}
  G -- sí --> H["El worker amplía el radio<br/>(5 km y luego 10 km)"] --> C
  G -- no --> I["Estado: sin_repartidor<br/>el negocio decide si relanza"]`

D.pin = `flowchart TD
  A["El repartidor o el cliente captura el PIN"] --> B{"¿Existe un PIN vigente<br/>y sin bloquear para este pedido?"}
  B -- no --> X["Rechazo: vencido, usado o bloqueado"]
  B -- sí --> C{"¿Coincide con el PIN guardado?<br/>(se descifra y se compara en tiempo constante)"}
  C -- sí --> D["Se marca como usado y avanza el estado"]
  C -- no --> E["Intentos + 1"]
  E --> F{"¿Llegó al máximo (5)?"}
  F -- no --> G["Error: indica cuántos intentos quedan"]
  F -- sí --> H["Se bloquea el PIN, se abre una<br/>incidencia y se registra en auditoría"]`

D.suscripcion = `stateDiagram-v2
  [*] --> prueba: registro (14 días)
  prueba --> activa: pago manual del administrador
  activa --> activa: nuevo pago
  prueba --> vencida: termina el periodo y los días de gracia
  activa --> vencida: termina el periodo y los días de gracia
  vencida --> activa: pago manual del administrador
  note right of vencida
    No puede publicar pedidos (negocio)
    ni recibir ofertas (repartidor)
  end note`

D.er = `erDiagram
  usuarios ||--o| negocios : "es"
  usuarios ||--o| repartidores : "es"
  usuarios ||--o| suscripciones : "tiene"
  usuarios ||--o{ codigos_verificacion : "verifica teléfono"
  planes ||--o{ suscripciones : "define"
  suscripciones ||--o{ pagos_suscripcion : "recibe"
  repartidores ||--o{ vehiculos : "usa"
  repartidores ||--o{ verificaciones : "sube documentos"
  negocios ||--o{ pedidos : "publica"
  repartidores ||--o{ pedidos : "atiende"
  pedidos ||--o{ ofertas : "se ofrece"
  repartidores ||--o{ ofertas : "recibe"
  pedidos ||--o{ eventos_pedido : "historial"
  pedidos ||--o{ pins : "recolección y entrega"
  pedidos ||--o{ enlaces_seguimiento : "cliente"
  pedidos ||--o{ ubicaciones : "recorrido"
  pedidos ||--o| liquidaciones : "pago"
  pedidos ||--o{ incidencias : "reportes"
  incidencias ||--o{ evidencias : "archivos"
  usuarios ||--o{ auditoria : "acciones"
  usuarios ||--o{ idempotencia : "peticiones"`

// Mapa de sitio como árbol de texto (sin colores)
D.sitioArbol = `Delivery Royale
├── Público (sin sesión)
│   ├── /                        Inicio
│   ├── /entrar                  Inicio de sesión
│   └── /registro                Crear cuenta
├── Cliente (sin cuenta, con enlace)
│   └── /seguimiento/:token      Estado, repartidor, mapa y PIN de entrega
├── Negocio
│   ├── /negocio                 Pedidos activos
│   ├── /negocio/pedidos/:id     Detalle de un pedido
│   ├── /negocio/nuevo           Nueva entrega
│   ├── /negocio/historial       Historial
│   ├── /negocio/pagos           Pagos a repartidores
│   ├── /negocio/incidencias     Incidencias
│   ├── /negocio/suscripcion     Suscripción
│   └── /negocio/perfil          Datos del negocio
├── Repartidor
│   ├── /repartidor              Requisitos, ofertas o servicio activo
│   ├── /repartidor/historial    Servicios anteriores
│   ├── /repartidor/ganancias    Ganancias y pagos
│   └── /repartidor/cuenta       Vehículo, documentos y suscripción
└── Administración
    ├── /admin                   Resumen
    ├── /admin/pedidos           Pedidos y su detalle (/:id)
    ├── /admin/incidencias       Incidencias
    ├── /admin/verificaciones    Verificación de repartidores
    ├── /admin/usuarios          Usuarios y su detalle (/:id)
    ├── /admin/suscripciones     Suscripciones
    ├── /admin/parametros        Parámetros del sistema
    └── /admin/auditoria         Auditoría`
