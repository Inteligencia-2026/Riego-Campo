// Valida un registro de campo. Lo usan GitHub (campo.js) y la app del teléfono, para que acepten y rechacen lo mismo.
(function (root) {
  const D = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./datos.js') : root.Datos;
  // c: respuestas del formulario {título: valor}; a: fecha y hora de hoy {f, h}; numero: identificador si el registro no trae «Envío».
  // Devuelve { archivo, filas, lote } o lanza un error con el motivo para la persona.
  function validar(c, lotes, a, numero) {
    const k = D.id(c.Lote || ''), l = lotes[k];
    if (!l) throw new Error('El lote no está en la base de producción. Revise el código.');
    const f = c.Fecha ? D.fecha(c.Fecha) : a.f; if (typeof f !== 'string' || f > a.f) throw new Error('La fecha no se entiende o es futura. Use día/mes/año.');
    if (c.Hora && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(c.Hora)) throw new Error('La hora va como 07:30.');
    const h = c.Hora ? c.Hora.padStart(5, '0') : f === a.f ? a.h : '12:00';
    // La app reenvía si se corta la señal: con el mismo «Envío» el registro se guarda una sola vez.
    const id = /^[a-z0-9]{12,32}$/.test(c['Envío'] || '') ? 'app-' + c['Envío'] : numero;
    if (c.Cantidad !== undefined) {
      const v = D.numero(c.Cantidad), u = c.Unidad || ''; if (!(v > 0)) throw new Error('La cantidad de riego debe ser un número mayor que cero.');
      if (/hora/i.test(u) && !(l.caudal > 0)) throw new Error('El lote no tiene caudal cargado: registre el riego en mm o m³.');
      const mm = /hora/i.test(u) ? v * l.caudal / (10 * l.area) : /m³|m3/i.test(u) ? v / (10 * l.area) : v; if (mm > 400) throw new Error(`Eso equivale a ${Math.round(mm)} mm. Revise la cantidad o la unidad.`);
      return { archivo: 'riegos', lote: k, filas: [[f, h, l.lote, String(+mm.toFixed(2)).replace('.', ','), id]] };
    }
    const met = c['Cómo midió'] || '', kpa = /kpa/i.test(met), filas = [];
    if (/grav/i.test(met)) throw new Error('La humedad en % por peso no se puede usar sin densidad aparente. Mida en % volumétrico o kPa.');
    for (const [t, v] of Object.entries(c)) { const p = t.match(/^Lectura a (\d+) cm/); if (!p || !v) continue; const x = D.numero(v); if (!(x >= (kpa ? 0 : 1) && x <= (kpa ? 1500 : 70))) throw new Error(kpa ? 'La tensión va entre 0 y 1500 kPa.' : 'La humedad va en porcentaje, entre 1 y 70.'); filas.push([f, h, l.lote, p[1], String(x).replace('.', ','), kpa ? 'kPa' : 'volumétrica', id]); }
    if (!filas.length) throw new Error('Falta al menos una lectura.');
    return { archivo: 'humedad', lote: k, filas };
  }
  // Registro validado -> lo que usa el cálculo, para dar el resultado en el teléfono antes de que GitHub responda.
  function aCalculo({ archivo, lote, filas }) {
    const [f, h] = filas[0]; if (archivo === 'riegos') return { base: 'riegos', dato: { lote, f, h, mm: D.numero(filas[0][3]) } };
    return { base: 'lecturas', dato: { lote, f, h, m: filas[0][5] === 'kPa' ? 'kpa' : 'vol', puntos: filas.map(x => ({ p: +x[3], v: D.numero(x[4]) })) } };
  }
  const R = { validar, aCalculo };
  if (typeof module !== 'undefined' && module.exports) module.exports = R; else root.Registro = R;
})(typeof self !== 'undefined' ? self : this);
