export default async function handler(req, res) {
 res.setHeader("Cache-Control","no-store, max-age=0");
 const stopId=String(req.query?.stopId||"");
 const direction=req.query?.direction;
 const stop=/^LP\\d{3,6}$/.test(stopId)?stopId:direction==="ida"?"LP1365":direction==="vuelta"?"LP1432":null;
 if(!stop)return res.status(400).json({error:"stopId inválido o direction inválida"});
 try{
  const upstream=await fetch("https://colectivo-65-la-plata-zarekuriel-5104.vercel.app/api/arribos?idParada="+encodeURIComponent(stop),{cache:"no-store",headers:{Accept:"application/json"}});
  const raw=await upstream.text();
  let data;
  try{data=JSON.parse(raw)}catch{return res.status(502).json({error:"La respuesta del servicio oficial no fue JSON",status:upstream.status})}
  if(!upstream.ok)return res.status(502).json({error:"Falló la consulta al servicio oficial",status:upstream.status});
  return res.status(200).json(data);
 }catch(error){
  return res.status(502).json({error:"No se pudo conectar con el servicio de arribos",detail:error.message});
 }
}