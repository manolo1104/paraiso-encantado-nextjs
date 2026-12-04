#!/usr/bin/env node
/**
 * Parche de whatsapp-web.js 1.34.7: mandar ARCHIVOS (el PDF de la cotización) fallaba con
 * «Data passed to getter must include an id property (it's how we memoize) but got undefined».
 *
 * Pasó el 2 dic 2026 en la primera cotización real de Camila v2 (WA-MX681PYR): el texto llegó
 * y el PDF no. Causa: el objeto del archivo (MediaData) trae un campo interno `__x_id` que, al
 * copiarse dentro del mensaje, choca con el id del mensaje. La 1.34.8 lo arregla con estas
 * mismas líneas; aquí solo se copia ESE arreglo, sin subir de versión (la 1.34.8 completa
 * necesitó otro parche para arrancar en el bot de Tours).
 *
 * Corre en el Dockerfile después de `npm install`. Si la librería cambió y no encuentra dónde
 * va, FALLA el build a propósito: mejor enterarse que desplegar un bot que no manda PDF.
 * Uso: node scripts/parche-wwebjs.cjs [ruta de node_modules]
 */
const fs = require('fs');
const path = require('path');

const base = process.argv[2] || path.join(__dirname, '..', 'node_modules');
const archivo = path.join(base, 'whatsapp-web.js', 'src', 'util', 'Injected', 'Utils.js');
const MARCA = 'parche-paraiso: __x_id';
const ANCLA = '        // Bot\'s won\'t reply if canonicalUrl is set (linking)\n';
const ARREGLO =
  `        // ${MARCA} (copiado de whatsapp-web.js 1.34.8, ver scripts/parche-wwebjs.cjs)\n` +
  '        if (message.__x_id) {\n' +
  '            delete message.__x_id;\n' +
  '        }\n';

let src = fs.readFileSync(archivo, 'utf8');
if (src.includes(MARCA) || src.includes('delete message.__x_id')) {
  console.log('parche-wwebjs: ya estaba aplicado');
  process.exit(0);
}
if (src.split(ANCLA).length !== 2) {
  console.error('parche-wwebjs: NO encontré dónde aplicar el arreglo (¿cambió la versión de whatsapp-web.js?)');
  process.exit(1);
}
src = src.replace(ANCLA, ARREGLO + ANCLA);
fs.writeFileSync(archivo, src);
console.log('parche-wwebjs: aplicado en', archivo);
