export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });

  const codigoLinea = String((req.body && req.body.codigoLinea) || "");
  // IDs internos confirmados durante la investigación: 561 = 146.
  const lineasPermitidas = new Set(["146"]);
  if (!lineasPermitidas.has(codigoLinea)) {
    return res.status(400).json({ error: "Código de línea todavía no validado" });
  }

  const pageUrl = "https://cuandollega.smartmovepro.net/nuevedejulio/recorridos";
  try {
    const page = await fetch(pageUrl, { headers: { Accept: "text/html" }, cache: "no-store" });
    if (!page.ok) return res.status(502).json({ error: "No se pudo abrir Cuándo Llega", upstreamStatus: page.status });

    const html = await page.text();
    const tokenMatch =
      html.match(/name=["']CSRF-TOKEN-CL-FORM["'][^>]*value=["']([^"']+)["']/i) ||
      html.match(/value=["']([^"']+)["'][^>]*name=["']CSRF-TOKEN-CL-FORM["']/i) ||
      html.match(/name=["']__RequestVerificationToken["'][^>]*value=["']([^"']+)["']/i);
    if (!tokenMatch) return res.status(502).json({ error: "Cuándo Llega no entregó el token CSRF esperado" });

    const cookie = (page.headers.get("set-cookie") || "").split(",").map(v => v.split(";")[0]).filter(Boolean).join("; ");
    const upstream = await fetch(pageUrl + "?handler=RecuperarRecorridos", {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "RequestVerificationToken": tokenMatch[1],
        ...(cookie ? { Cookie: cookie } : {})
      },
      body: JSON.stringify({ codigoLinea })
    });

    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); }
    catch { return res.status(502).json({ error: "Cuándo Llega devolvió una respuesta no JSON", upstreamStatus: upstream.status }); }
    if (!upstream.ok) return res.status(502).json({ error: "Falló la recuperación del recorrido", upstreamStatus: upstream.status });
    if (!Array.isArray(data) || !data.every(r => Array.isArray(r.puntos) && Array.isArray(r.paradas))) {
      return res.status(502).json({ error: "La respuesta no contiene puntos y paradas en el formato esperado" });
    }
    return res.status(200).json({ codigoLinea, recorridos: data, fuente: "Cuándo Llega" });
  } catch (error) {
    return res.status(502).json({ error: "No se pudo conectar con Cuándo Llega", detail: error.message });
  }
}
