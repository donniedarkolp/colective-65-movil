export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const stopId = String((req.query && req.query.idParada) || "").trim().toUpperCase();
  if (!/^LP\d+$/.test(stopId)) return res.status(400).json({ error: "Identificador de parada inválido" });
  const pageUrl = "https://cuandollega.smartmovepro.net/nuevedejulio/recorridos";
  try {
    // Cuándo Llega puede rechazar solicitudes server-to-server sin cabeceras de navegador.
    // Reintentar errores transitorios/antibot leves; el token siempre se obtiene de esta sesión.
    const browserHeaders = {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Referer: "https://cuandollega.smartmovepro.net/nuevedejulio",
      "Upgrade-Insecure-Requests": "1"
    };
    let page;
    for (let attempt = 0; attempt < 3; attempt++) {
      page = await fetch(pageUrl, { headers: browserHeaders, cache: "no-store" });
      if (page.ok || ![403, 408, 429, 500, 502, 503, 504].includes(page.status)) break;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
    if (!page || !page.ok) {
      return res.status(502).json({
        error: "Cuándo Llega rechazó la apertura de la sesión para consultar arribos",
        upstreamStatus: page ? page.status : null,
        retryable: true
      });
    }
    const html = await page.text();
    const tokenMatch =
      html.match(/name=["']CSRF-TOKEN-CL-FORM["'][^>]*value=["']([^"']+)["']/i) ||
      html.match(/value=["']([^"']+)["'][^>]*name=["']CSRF-TOKEN-CL-FORM["']/i) ||
      html.match(/name=["']__RequestVerificationToken["'][^>]*value=["']([^"']+)["']/i);
    if (!tokenMatch) return res.status(502).json({ error: "Cuándo Llega no entregó el token CSRF esperado" });
    let cookies = [];
    if (typeof page.headers.getSetCookie === "function") cookies = page.headers.getSetCookie();
    else cookies = (page.headers.get("set-cookie") || "").split(/,(?=[^;]+=[^;]+)/).filter(Boolean);
    const cookieHeader = cookies.map(value => value.split(";")[0]).filter(Boolean).join("; ");
    const upstream = await fetch(pageUrl + "?handler=Arribos", {
      method: "POST",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
        "Content-Type": "application/json",
        "User-Agent": browserHeaders["User-Agent"],
        Origin: "https://cuandollega.smartmovepro.net",
        Referer: pageUrl,
        RequestVerificationToken: tokenMatch[1],
        ...(cookieHeader ? { Cookie: cookieHeader } : {})
      },
      body: JSON.stringify({ IdentificadorParada: stopId, CodigoLinea: "undefined" }),
      cache: "no-store"
    });
    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); }
    catch { return res.status(502).json({ error: "Cuándo Llega devolvió una respuesta no JSON", upstreamStatus: upstream.status }); }
    if (!upstream.ok) return res.status(502).json({ error: "Falló la consulta de arribos", upstreamStatus: upstream.status, detail: data });
    if (!data || !Array.isArray(data.arribos)) return res.status(502).json({ error: "La respuesta de Cuándo Llega no contiene la lista de arribos" });
    return res.status(200).json(data);
  } catch (error) {
    return res.status(502).json({ error: "No se pudo conectar con Cuándo Llega", detail: error.message });
  }
}