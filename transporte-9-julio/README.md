# Viajemos en Bondi

Aplicación independiente para consultar líneas, ramales, recorridos, paradas, arribos y favoritos del transporte público de La Plata y alrededores.

## Alcance
- Catálogo de líneas y ramales.
- Recorridos y paradas geolocalizadas.
- Consulta de arribos en tiempo real mediante los endpoints propios de esta aplicación.
- Favoritos locales con edición y eliminación.
- Mapa interactivo con controles de zoom y ubicación.

## Estructura
- `index.html`: interfaz de la aplicación.
- `lineas.json` y archivos `recorrido*.json` / `recorridos*.json`: datos de líneas, ramales y trazados.
- `api/arribos.js`: endpoint de consulta de arribos.
- `api/recorridos.js`: endpoint de consulta de recorridos.

## Separación de proyectos
Esta carpeta es la raíz de despliegue de **Viajemos en Bondi**. Los archivos de la raíz del repositorio y de `docs/` pertenecen a otros sitios/proyectos y no deben usarse como entrada de compilación de esta aplicación.

Los datos de recorridos y paradas deben conservar su fuente y estado de validación. No se deben inventar horarios, posiciones ni datos de servicio.
