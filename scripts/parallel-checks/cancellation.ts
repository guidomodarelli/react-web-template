/**
 * Señales que cancelan los chequeos en paralelo. Ctrl+C manda SIGINT; un gestor de procesos, un IDE o `kill`
 * mandan SIGTERM. Las dos tienen que cortar los comandos con sus procesos hijos: en Unix cada comando corre en su
 * propio grupo de procesos (`detached`), así que no recibe la señal del script y quedaría huérfano.
 */

/** Código de salida de cada señal: 128 más su número, como hace una shell. */
export const CANCEL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143 } as const

export type CancelSignal = keyof typeof CANCEL_EXIT_CODES

const CANCEL_SIGNALS = Object.keys(CANCEL_EXIT_CODES) as CancelSignal[]

/**
 * Escucha SIGINT y SIGTERM: la primera que llega llama a `onCancel` con su nombre. Devuelve la función que deja
 * de escucharlas, para llamarla cuando los comandos terminan solos.
 */
export function listenForCancellation(
  onCancel: (signal: CancelSignal) => void,
) {
  const listeners = CANCEL_SIGNALS.map((signal) => {
    const listener = () => {
      stopListening()
      onCancel(signal)
    }
    process.once(signal, listener)
    return { signal, listener }
  })
  function stopListening() {
    for (const { signal, listener } of listeners) process.off(signal, listener)
  }
  return stopListening
}
