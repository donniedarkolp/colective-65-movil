const routeCache = globalThis.__viajemosRouteCache || (globalThis.__viajemosRouteCache = new Map());

export default async function handler(req, res) {
  const allowedOrigins = new Set([
    "https://donniedarkolp.github.io"
  ]);
  const origin = req.headers.origin || "";
  if (allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, RequestVerificationToken");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Método no permitido" });
  }

  const codigoLinea = String(
    req.method === "GET"
      ? (req.query && req.query.codigoLinea) || ""
      : (req.body && req.body.codigoLinea) || ""
  );
  const lineasPermitidas = new Set(["141", "144", "146", "147", "148"]);
  if (!lineasPermitidas.has(codigoLinea)) {
    return res.status(400).json({ error: "Código de línea no permitido" });
  }

  const cacheKey = codigoLinea;
  const cached = routeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) {
    res.setHeader("X-Data-Cache", "HIT");
    return res.status(200).json({ codigoLinea, recorridos: cached.data, fuente: "Cuándo Llega · caché reciente", cache: true, cacheAgeMs: Date.now() - cached.at });
  }

  const pageUrl = "https://cuandollega.smartmovepro.net/nuevedejulio/recorridos";
  const browserHeaders = {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Referer: "https://cuandollega.smartmovepro.net/nuevedejulio",
    "Upgrade-Insecure-Requests": "1"
  };
  const retryable = new Set([408, 425, 500, 502, 503, 504]);
  let lastError = null;

  // Cada intento obtiene una sesión nueva, con su propio token CSRF y cookies.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const page = await fetch(pageUrl, {
        headers: browserHeaders,
        cache: "no-store",
        signal: AbortSignal.timeout(12000)
      });

      if (!page.ok) {
        lastError = { stage: "session", status: page.status };
        if (!retryable.has(page.status)) break;
      } else {
        const html = await page.text();
        const tokenMatch =
          html.match(/name=["']CSRF-TOKEN-CL-FORM["'][^>]*value=["']([^"']+)["']/i) ||
          html.match(/value=["']([^"']+)["'][^>]*name=["']CSRF-TOKEN-CL-FORM["']/i) ||
          html.match(/name=["']__RequestVerificationToken["'][^>]*value=["']([^"']+)["']/i);

        if (!tokenMatch) {
          lastError = { stage: "csrf", message: "No se encontró el token de validación esperado en Cuándo Llega" };
        } else {
          let cookies = [];
          if (typeof page.headers.getSetCookie === "function") {
            cookies = page.headers.getSetCookie();
          } else {
            cookies = (page.headers.get("set-cookie") || "")
              .split(/,(?=[^;]+=[^;]+)/)
              .filter(Boolean);
          }
          const cookieHeader = cookies
            .map(value => value.split(";")[0])
            .filter(Boolean)
            .join("; ");

          const upstream = await fetch(pageUrl + "?handler=RecuperarRecorridos", {
            method: "POST",
            headers: {
              Accept: "application/json, text/plain, */*",
              "Accept-Language": browserHeaders["Accept-Language"],
              "Content-Type": "application/json",
              "User-Agent": browserHeaders["User-Agent"],
              Origin: "https://cuandollega.smartmovepro.net",
              Referer: pageUrl,
              RequestVerificationToken: tokenMatch[1],
              ...(cookieHeader ? { Cookie: cookieHeader } : {})
            },
            body: JSON.stringify({ codigoLinea }),
            cache: "no-store",
            signal: AbortSignal.timeout(12000)
          });

          const raw = await upstream.text();
          let data;
          try {
            data = JSON.parse(raw);
          } catch {
            lastError = {
              stage: "response",
              status: upstream.status,
              message: "Cuándo Llega devolvió una respuesta que no es JSON",
              responsePreview: raw.slice(0, 250)
            };
            if (upstream.ok) break;
            data = null;
          }

          if (data && upstream.ok && Array.isArray(data)) {
            const valid = data.every(
              route => route && Array.isArray(route.puntos) && Array.isArray(route.paradas)
            );
            if (!valid) {
              return res.status(200).json({
                codigoLinea,
                fuente: "Cuándo Llega",
                diagnostico: "La petición respondió, pero el formato de los recorridos difiere del esperado",
                cantidad: data.length,
                muestra: data.slice(0, 4).map(route => ({
                  keys: route && typeof route === "object" ? Object.keys(route) : [],
                  descripcion: route && (route.descripcion || route.abreviaturaBanderaSMP || route.nombre),
                  puntos: Array.isArray(route && route.puntos) ? route.puntos.length : null,
                  paradas: Array.isArray(route && route.paradas) ? route.paradas.length : null
                }))
              });
            }
            routeCache.set(cacheKey, { at: Date.now(), data });
            return res.status(200).json({
              codigoLinea,
              recorridos: data,
              fuente: "Cuándo Llega",
              cache: false
            });
          }

          if (data && !upstream.ok) {
            lastError = { stage: "recorridos", status: upstream.status, detail: data };
            if (!retryable.has(upstream.status)) break;
          } else if (data && upstream.ok) {
            lastError = {
              stage: "format",
              message: "La respuesta no es una lista de recorridos",
              responseKeys: data && typeof data === "object" ? Object.keys(data) : []
            };
            break;
          }
        }
      }
    } catch (error) {
      lastError = {
        stage: "network",
        message: error && error.message ? error.message : "Error de conexión"
      };
    }

    if (attempt < 1) {
      await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }

  const limited = lastError && lastError.status === 429;
  if (limited && cached && Date.now() - cached.at < 30 * 60 * 1000) {
    res.setHeader("X-Data-Cache", "STALE");
    return res.status(200).json({ codigoLinea, recorridos: cached.data, fuente: "Copia temporal · proveedor limitado", cache: true, stale: true, cacheAgeMs: Date.now() - cached.at });
  }
  if (limited) res.setHeader("Retry-After", "60");
  return res.status(limited ? 429 : 502).json({
    error: limited ? "Cuándo Llega está limitando temporalmente las consultas de recorridos" : "No se pudieron recuperar los recorridos de Cuándo Llega",
    retryable: true,
    attempts: 2,
    detail: lastError
  });
}
