import Marca from '../components/Marca.jsx'
import Zona from '../components/Zona.jsx'

// Marco compartido por "Entrar" y "Registro".
export default function Acceso({ children, titulo, texto }) {
  return (
    <div className="acceso">
      <aside className="acceso-lado">
        <Marca />
        <div className="pila">
          <h1>{titulo}</h1>
          <p>{texto}</p>
        </div>
        <div className="acceso-arte" aria-hidden="true">
          <Zona oscura ronda={2} radioKm={5} notificados={7} pendientes={6} estado="buscando" />
        </div>
      </aside>
      <section className="acceso-form">
        <div>{children}</div>
      </section>
    </div>
  )
}
