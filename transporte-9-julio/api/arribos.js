const arrivalCache = globalThis.__viajemosArrivalCache || (globalThis.__viajemosArrivalCache = new Map());

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const allowedOrigins = new Set(["https://donniedarkolp.github.io"]);
  const origin = req.headers.origin || "";
  if (allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });
  const stopId = String((req.query && req.query.idParada) || "").trim().toUpperCase();
  const codigoLinea = String((req.query && req.query.codigoLinea) || "").trim();
  const lineasPermitidas = new Set(["141", "144", "146", "147", "148"]);
  if (!/^L(?:P)?\d+$/.test(stopId)) return res.status(400).json({ error: "Identificador de parada inválido" });
  if (!lineasPermitidas.has(codigoLinea)) return res.status(400).json({ error: "Código de línea inválido o faltante" });

  const cacheKey = codigoLinea + ":" + stopId;
  const cached = arrivalCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 20 * 1000) {
    res.setHeader("X-Data-Cache", "HIT");
    return res.status(200).json({ ...cached.data, cache: true, cacheAgeMs: Date.now() - cached.at });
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

  // Cada intento crea una sesión nueva y obtiene su propio token y cookies.
  // Nunca se reutilizan tokens CSRF entre consultas ni entre reintentos.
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
          lastError = { stage: "csrf", message: "Cuándo Llega no entregó el token CSRF esperado" };
        } else {
          let cookies = [];
          if (typeof page.headers.getSetCookie === "function") cookies = page.headers.getSetCookie();
          else cookies = (page.headers.get("set-cookie") || "").split(/,(?=[^;]+=[^;]+)/).filter(Boolean);
          const cookieHeader = cookies.map(value => value.split(";")[0]).filter(Boolean).join("; ");

          const upstream = await fetch(pageUrl + "?handler=Arribos", {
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
            body: JSON.stringify({ IdentificadorParada: stopId, CodigoLinea: codigoLinea }),
            cache: "no-store",
            signal: AbortSignal.timeout(12000)
          });
          const raw = await upstream.text();
          let data;
          try { data = JSON.parse(raw); }
          catch {
            lastError = { stage: "response", status: upstream.status, message: "Cuándo Llega devolvió una respuesta no JSON" };
            if (!retryable.has(upstream.status) && upstream.ok) break;
            data = null;
          }
          if (data && upstream.ok && Array.isArray(data.arribos)) {
            arrivalCache.set(cacheKey, { at: Date.now(), data });
            return res.status(200).json({ ...data, cache: false });
          }
          if (data && !upstream.ok) {
            lastError = { stage: "arrivals", status: upstream.status, detail: data };
            if (!retryable.has(upstream.status)) break;
          } else if (data && upstream.ok) {
            lastError = { stage: "format", message: "La respuesta no contiene la lista de arribos" };
          }
        }
      }
    } catch (error) {
      lastError = { stage: "network", message: error && error.message ? error.message : "Error de conexión" };
    }

    if (attempt < 1) await new Promise(resolve => setTimeout(resolve, 400));
  }

  const limited = lastError && lastError.status === 429;
  if (limited && cached && Date.now() - cached.at < 2 * 60 * 1000) {
    res.setHeader("X-Data-Cache", "STALE");
    return res.status(200).json({ ...cached.data, cache: true, stale: true, cacheAgeMs: Date.now() - cached.at });
  }
  if (limited) res.setHeader("Retry-After", "60");
  return res.status(limited ? 429 : 502).json({
    error: limited ? "Cuándo Llega está limitando temporalmente las consultas de arribos" : "No se pudieron recuperar los arribos de Cuándo Llega",
    retryable: true,
    attempts: 2,
    detail: lastError
  });
}
