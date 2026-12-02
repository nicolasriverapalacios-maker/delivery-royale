// Aviso físico de una oferta nueva: vibración y un tono corto.
// Los navegadores solo permiten sonido después de que la persona tocó la página
// (por ejemplo, al activar "Disponible"); si no, se queda en silencio sin fallar.
let audio = null

export function alertarOferta() {
  try { navigator.vibrate?.([180, 90, 180]) } catch { /* sin vibración */ }
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
    const ahora = audio.currentTime
    for (const [i, f] of [880, 1175].entries()) {
      const osc = audio.createOscillator()
      const vol = audio.createGain()
      osc.frequency.value = f
      vol.gain.setValueAtTime(0.0001, ahora + i * 0.16)
      vol.gain.exponentialRampToValueAtTime(0.25, ahora + i * 0.16 + 0.02)
      vol.gain.exponentialRampToValueAtTime(0.0001, ahora + i * 0.16 + 0.14)
      osc.connect(vol).connect(audio.destination)
      osc.start(ahora + i * 0.16)
      osc.stop(ahora + i * 0.16 + 0.15)
    }
  } catch { /* sin audio */ }
}
