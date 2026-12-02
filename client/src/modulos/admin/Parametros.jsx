import { useState } from 'react'
import { put } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Boton, Encabezado, Cargando, ErrorCarga } from '../../components/ui.jsx'

function Rondas({ valor, alGuardar, ocupado }) {
  const [rondas, setRondas] = useState(valor)
  const cambiar = (i, campo, v) => setRondas(rondas.map((r, j) => (j === i ? { ...r, [campo]: Number(v) } : r)))
  return (
    <div className="pila-s">
      {rondas.map((r, i) => (
        <div key={i} className="fila">
          <span style={{ width: 70 }}>Ronda {i + 1}</span>
          <label className="fila chico" style={{ gap: 4 }}>
            <input className="entrada" type="number" min="0.5" step="0.5" style={{ width: 90 }} value={r.radio_km} onChange={(e) => cambiar(i, 'radio_km', e.target.value)} aria-label={`Radio de la ronda ${i + 1} en km`} /> km
          </label>
          <label className="fila chico" style={{ gap: 4 }}>
            <input className="entrada" type="number" min="15" step="5" style={{ width: 90 }} value={r.segundos} onChange={(e) => cambiar(i, 'segundos', e.target.value)} aria-label={`Duración de la ronda ${i + 1} en segundos`} /> s
          </label>
          {rondas.length > 1 && <Boton variante="fantasma" tam="chico" onClick={() => setRondas(rondas.filter((_, j) => j !== i))}>Quitar</Boton>}
        </div>
      ))}
      <div className="fila">
        {rondas.length < 6 && <Boton variante="secundario" tam="chico" onClick={() => setRondas([...rondas, { radio_km: (rondas.at(-1)?.radio_km ?? 0) + 5, segundos: 120 }])}>Agregar ronda</Boton>}
        <Boton tam="chico" cargando={ocupado} onClick={() => alGuardar(rondas)}>Guardar rondas</Boton>
      </div>
      <span className="campo-ayuda">Cada radio debe ser mayor que el anterior.</span>
    </div>
  )
}

function Numero({ p, alGuardar, ocupado }) {
  const [v, setV] = useState(String(p.valor))
  return (
    <form className="fila" onSubmit={(e) => { e.preventDefault(); alGuardar(Number(v)) }}>
      <input className="entrada" type="number" min="1" style={{ width: 120 }} value={v} onChange={(e) => setV(e.target.value)} aria-label={p.descripcion} />
      <Boton type="submit" tam="chico" variante="secundario" cargando={ocupado} disabled={String(p.valor) === v}>Guardar</Boton>
    </form>
  )
}

export default function Parametros() {
  const { datos, error, cargando, recargar } = usarDatos('/admin/parametros')
  const [ejecutar, ocupado] = usarAccion()
  const guardar = (clave) => (valor) => ejecutar(async () => { await put(`/admin/parametros/${clave}`, { valor }); await recargar({ silencioso: true }) }, { exito: 'Parámetro guardado' })
  if (cargando) return <Cargando />
  if (error) return <ErrorCarga error={error} reintentar={recargar} />
  return (
    <>
      <Encabezado titulo="Parámetros del sistema">Los cambios se aplican en menos de 15 segundos y quedan en la auditoría.</Encabezado>
      <div className="pila" style={{ maxWidth: 820 }}>
        {datos.map((p) => (
          <div key={p.clave} className="panel pila-s">
            <div className="fila-entre">
              <strong>{p.descripcion}</strong>
              <span className="suave diminuto">Actualizado {fecha(p.actualizado_en)}</span>
            </div>
            {p.clave === 'busqueda.rondas'
              ? <Rondas valor={p.valor} alGuardar={guardar(p.clave)} ocupado={ocupado} />
              : <Numero p={p} alGuardar={guardar(p.clave)} ocupado={ocupado} />}
          </div>
        ))}
      </div>
    </>
  )
}
