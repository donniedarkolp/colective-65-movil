export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const stopId = String((req.query && req.query.idParada) || "").trim().toUpperCase();
  if (!/^LP\\d+$/.test(stopId)) return res.status(400).json({ error: "Identificador de parada inválido" });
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
    let cookies = [];
    if (typeof page.headers.getSetCookie === "function") cookies = page.headers.getSetCookie();
    else cookies = (page.headers.get("set-cookie") || "").split(/,(?=[^;]+=[^;]+)/).filter(Boolean);
    const cookieHeader = cookies.map(value => value.split(";")[0]).filter(Boolean).join("; ");
    const upstream = await fetch(pageUrl + "?handler=Arribos", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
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