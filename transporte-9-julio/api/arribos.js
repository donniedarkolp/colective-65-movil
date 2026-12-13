export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const stopId = String((req.query && req.query.idParada) || "");
  const allowedStops = new Set(["LP1094","LP1095","LP1097","LP1099","LP1101","LP1102","LP1104","LP1105","LP1106","LP1107","LP1108","LP1109","LP1110","LP1111","LP1114","LP1118","LP1120","LP1122","LP1124","LP1126","LP1128","LP1130","LP1131","LP1132","LP1134","LP1136","LP1141","LP1143","LP1145","LP1147","LP1149","LP1151","LP1155","LP1157","LP1159","LP1165","LP1197","LP1198","LP1286","LP1288","LP1290","LP1292","LP1294","LP1345","LP1346","LP1347","LP1348","LP1349","LP1350","LP1351","LP1352","LP1353","LP1354","LP1356","LP1358","LP1360","LP1361","LP1363","LP1365","LP1366","LP1367","LP1368","LP1370","LP1432","LP1737","LP1762","LP1915","LP2038","LP2055","LP2056","LP2067","LP2070","LP2079","LP2204","LP2207","LP2305","LP2308","LP2315","LP2350","LP2351","LP2353","LP2354","LP2500","LP2501","LP2502","LP2503","LP2504","LP2506","LP2507","LP2508","LP2509","LP2510","LP2511","LP2514","LP2517","LP2520","LP2521","LP2522","LP2523","LP2524","LP2525","LP2526","LP2527","LP3500","LP3501","LP3502","LP5002","LP5021","LP8062","LP8063","LP8064","LP8065","LP9009"]);
  if (!allowedStops.has(stopId)) {
    return res.status(400).json({ error: "Parada no válida para Oeste 65" });
  }
  try {
    const upstream = await fetch(
      "https://colectivo-65-la-plata-zarekuriel-5104.vercel.app/api/arribos?idParada=" + encodeURIComponent(stopId),
      { cache: "no-store", headers: { Accept: "application/json" } }
    );
    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); }
    catch { return res.status(502).json({ error: "La respuesta del servicio de arribos no fue JSON", status: upstream.status }); }
    if (!upstream.ok) return res.status(502).json({ error: "Falló la consulta al servicio de arribos", status: upstream.status });
    return res.status(200).json(data);
  } catch (error) {
    return res.status(502).json({ error: "No se pudo conectar con el servicio de arribos", detail: error.message });
  }
}
