export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Método no permitido" });
  }

  const codigoLinea = String(
    req.method === "GET"
      ? (req.query && req.query.codigoLinea) || ""
      : (req.body && req.body.codigoLinea) || ""
  );
  const lineasPermitidas = new Set(["141", "142", "143", "144", "145", "146", "147"]);
  if (!lineasPermitidas.has(codigoLinea)) {
    return res.status(400).json({ error: "Código de línea no permitido" });
  }

  const pageUrl = "https://cuandollega.smartmovepro.net/nuevedejulio/recorridos";
  try {
    const page = await fetch(pageUrl, {
      headers: { Accept: "text/html" },
      cache: "no-store"
    });
    if (!page.ok) {
      return res.status(502).json({
        error: "No se pudo abrir Cuándo Llega",
        upstreamStatus: page.status
      });
    }

    const html = await page.text();
    const tokenMatch =
      html.match(/name=["']CSRF-TOKEN-CL-FORM["'][^>]*value=["']([^"']+)["']/i) ||
      html.match(/value=["']([^"']+)["'][^>]*name=["']CSRF-TOKEN-CL-FORM["']/i) ||
      html.match(/name=["']__RequestVerificationToken["'][^>]*value=["']([^"']+)["']/i);
    if (!tokenMatch) {
      return res.status(502).json({
        error: "No se encontró el token de validación esperado en Cuándo Llega"
      });
    }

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
        Accept: "application/json",
        "Content-Type": "application/json",
        RequestVerificationToken: tokenMatch[1],
        ...(cookieHeader ? { Cookie: cookieHeader } : {})
      },
      body: JSON.stringify({ codigoLinea }),
      cache: "no-store"
    });

    const raw = await upstream.text();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return res.status(502).json({
        error: "Cuándo Llega devolvió una respuesta que no es JSON",
        upstreamStatus: upstream.status,
        responsePreview: raw.slice(0, 350)
      });
    }

    if (!upstream.ok) {
      return res.status(502).json({
        error: "Cuándo Llega rechazó la solicitud de recorridos",
        upstreamStatus: upstream.status,
        response: data
      });
    }

    if (!Array.isArray(data)) {
      return res.status(502).json({
        error: "La respuesta no es una lista de recorridos",
        responseType: typeof data,
        responseKeys: data && typeof data === "object" ? Object.keys(data) : []
      });
    }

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

    return res.status(200).json({
      codigoLinea,
      recorridos: data,
      fuente: "Cuándo Llega"
    });
  } catch (error) {
    return res.status(502).json({
      error: "No se pudo conectar con Cuándo Llega",
      detail: error && error.message ? error.message : "Error desconocido"
    });
  }
}