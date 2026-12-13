export default async function handler(req, res) {
 res.setHeader("Cache-Control","no-store, max-age=0");
 const d=req.query&&req.query.direction, stop=d==="ida"?"LP1365":d==="vuelta"?"LP1432":null;
 if(!stop)return res.status(400).json({error:"direction inválida"});
 try{const u=await fetch("https://colectivo-65-la-plata-zarekuriel-5104.vercel.app/api/arribos?idParada="+stop,{cache:"no-store",headers:{Accept:"application/json"}});const raw=await u.text();let data;try{data=JSON.parse(raw)}catch{return res.status(502).json({error:"La respuesta no fue JSON del servicio original",status:u.status})}if(!u.ok)return res.status(502).json({error:"Falló la consulta al servicio de arribos",status:u.status});return res.status(200).json(data)}catch(e){return res.status(502).json({error:"No se pudo conectar",detail:e.message})}
}
