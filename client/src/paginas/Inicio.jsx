import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import Marca from '../components/Marca.jsx'
import Zona from '../components/Zona.jsx'
import { useSesion, inicioPorRol } from '../lib/sesion.jsx'

// Demostración del momento central: el radio se amplía hasta que un repartidor gana el pedido.
const ESCENAS = [
  { ronda: 1, radioKm: 2, notificados: 3, pendientes: 3 },
  { ronda: 2, radioKm: 5, notificados: 7, pendientes: 6 },
  { ganada: true, nombreGanador: 'Ana, en moto' }
]

function DemoZona() {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setI(2)
    const t = setInterval(() => setI((n) => (n + 1) % ESCENAS.length), 2800)
    return () => clearInterval(t)
  }, [])
  const e = ESCENAS[i]
  return (
    <div className="panel pila" style={{ borderRadius: 'var(--r-hoja)', padding: '1.5rem' }} aria-hidden="true">
      <div className="fila-entre">
        <div>
          <div className="suave diminuto">Taquería La Royale, pedido WA-1042</div>
          <div className="cifra" style={{ fontSize: 'var(--t-xl)' }}>Tarifa $40.00</div>
        </div>
        <span className={`estado estado-${e.ganada ? 'asignado' : 'buscando'}`}>{e.ganada ? 'Asignado' : 'Buscando'}</span>
      </div>
      <Zona key={i} {...e} estado="buscando" />
    </div>
  )
}

export default function Inicio() {
  const { usuario } = useSesion()
  return (
    <div className="publica" style={{ gridTemplateRows: 'auto 1fr auto' }}>
      <header className="publica-cabeza">
        <Marca />
        <nav className="fila">
          {usuario
            ? <Link className="btn btn-primario" to={inicioPorRol[usuario.rol]}>Ir a mi panel</Link>
            : <>
              <Link className="btn btn-fantasma" to="/entrar">Entrar</Link>
              <Link className="btn btn-primario" to="/registro">Crear cuenta</Link>
            </>}
        </nav>
      </header>

      <main>
        <section className="inicio-hero">
          <div>
            <h1>Un pedido. Varios repartidores. Un ganador.</h1>
            <p>Tus clientes te siguen pidiendo por WhatsApp, teléfono o redes. Tú publicas la entrega y el repartidor más cercano que acepte primero se la lleva.</p>
            <div className="fila" style={{ marginTop: '1.75rem' }}>
              <Link className="btn btn-primario btn-grande" to="/registro?rol=negocio">Registrar mi negocio</Link>
              <Link className="btn btn-secundario btn-grande" to="/registro?rol=repartidor">Quiero repartir</Link>
            </div>
          </div>
          <DemoZona />
        </section>

        <section className="inicio-banda" aria-labelledby="como">
          <div>
            <h2 id="como" className="solo-lector">Cómo funciona</h2>
            <div className="row g-4 row-cols-1 row-cols-md-3">
            <div>
              <h3>1. Publicas la entrega</h3>
              <p>Dirección de recolección, destino y la tarifa que pagarás al repartidor. Nada más.</p>
            </div>
            <div>
              <h3>2. Compiten por aceptarla</h3>
              <p>Los repartidores verificados más cercanos reciben el aviso. Si nadie acepta, el radio crece de 2 a 5 y a 10 km.</p>
            </div>
            <div>
              <h3>3. Entrega con dos PIN</h3>
              <p>Uno para entregar el paquete al repartidor correcto y otro, distinto, que solo tiene tu cliente.</p>
            </div>
            </div>
          </div>
        </section>

        <section className="inicio-precios" aria-labelledby="precios">
          <div>
            <h2 id="precios">Una mensualidad. Cero comisión por pedido.</h2>
            <p className="suave" style={{ marginTop: '0.5rem', maxWidth: '60ch' }}>
              Si tu cliente paga $250 de comida y $40 de envío, tú conservas los $250 y el repartidor recibe los $40 directo de ti. Delivery Royale no se queda con nada de ese pedido.
            </p>
          </div>
          <div className="row g-3 row-cols-1 row-cols-md-3">
            <div className="panel pila-s">
              <h3>Negocios</h3>
              <div className="cifra" style={{ fontSize: 'var(--t-2xl)' }}>$299 <span className="suave chico">MXN al mes</span></div>
              <p className="suave chico">Pedidos ilimitados, seguimiento para tus clientes e historial.</p>
            </div>
            <div className="panel pila-s">
              <h3>Repartidores</h3>
              <div className="cifra" style={{ fontSize: 'var(--t-2xl)' }}>$99 <span className="suave chico">MXN al mes</span></div>
              <p className="suave chico">Recibes pedidos cerca de ti y cobras el 100 % de cada tarifa.</p>
            </div>
            <div className="panel pila-s">
              <h3>Clientes</h3>
              <div className="cifra" style={{ fontSize: 'var(--t-2xl)' }}>Gratis</div>
              <p className="suave chico">Sin cuenta: siguen su pedido con el enlace que les manda el negocio.</p>
            </div>
          </div>
          <p className="suave diminuto">Las primeras cuentas incluyen 14 días de prueba. El cobro de mensualidades aún no está activo.</p>
        </section>
      </main>

      <footer className="publica-pie">Delivery Royale es un proyecto de la materia Aplicaciones Web.</footer>
    </div>
  )
}
