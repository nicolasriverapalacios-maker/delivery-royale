import { Link } from 'react-router'

export function Logo({ tam = 34 }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#1e2433" />
      <circle cx="32" cy="32" r="21" fill="none" stroke="#2638d9" strokeWidth="3" />
      <circle cx="32" cy="32" r="13" fill="none" stroke="#5f6ff0" strokeWidth="3" />
      <circle cx="32" cy="32" r="6" fill="#f0a30a" />
    </svg>
  )
}

export default function Marca({ a = '/', subtitulo }) {
  return (
    <Link to={a} className="marca" aria-label="Delivery Royale, inicio">
      <Logo />
      <span className="marca-nombre">Delivery Royale{subtitulo && <small>{subtitulo}</small>}</span>
    </Link>
  )
}
