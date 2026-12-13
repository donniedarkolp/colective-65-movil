export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  // Nuevo modo genérico: consulta una parada de cualquier línea.
  // Se conserva el modo anterior por direction para no romper la línea 65.
  const requestedStop = typeof req.query?.idParada === "string" ? req.query.idParada.trim() : "";
  const direction = req.query?.direction;
  const stop = requestedStop || (direction === "ida" ? "LP1365" : direction === "vuelta" ? "LP1432" : "");

  if (!/^LP[0-9]{3,5}$/.test(stop)) {
    return res.status(400).json({ error: "Indicá una parada válida mediante idParada (por ejemplo LP1234)." });
  }

  try {
    const upstream = await fetch(
      "https://colectivo-65-la-plata-zarekuriel-5104.vercel.app/api/arribos?idParada=" + encodeURIComponent(stop),
      { cache: "no-store", headers: { Accept: "application/json" } }
    );
    const raw = await upstream.text();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return res.status(502).json({ error: "La respuesta del servicio original no fue JSON.", status: upstream.status });
    }
    if (!upstream.ok) {
      return res.status(502).json({ error: "Falló la consulta al servicio de arribos.", status: upstream.status });
    }
    return res.status(200).json(data);
  } catch (error) {
    return res.status(502).json({ error: "No se pudo conectar con el servicio de arribos.", detail: error.message });
  }
}
