// No guardar respuestas privadas ni interceptar solicitudes de API o escrituras.
self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.mode !== "navigate" || request.method !== "GET" ||
    url.origin !== self.location.origin || /^\/api(?:\/|$)/.test(url.pathname)
  ) return

  event.respondWith(
    fetch(request).catch(() =>
      new Response("Sin conexión. Volvé a cargar la página cuando tengas internet.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      }),
    ),
  )
})
