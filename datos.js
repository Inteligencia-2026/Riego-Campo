// Esquemas de las cuatro bases, lectura de CSV/Excel y datos de ejemplo.
(function (root) {
  const M = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./motor.js') : root.Motor;
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  // k: campo, t: tipo, n: título de columna, r: obligatorio, a: otros nombres aceptados
  const ESQUEMAS = {
    lotes: { n: 'Producción (lotes)', ay: 'Una fila por lote. El caudal es el que entra al lote completo. La intensidad en mm/h es opcional y sirve para aspersión, pivote o goteo.', c: [
      { k: 'lote', t: 'txt', n: 'Lote', r: 1, a: 'codigo lotes idlote parcela' }, { k: 'finca', t: 'txt', n: 'Finca', a: 'hacienda' },
      { k: 'cultivo', t: 'cul', n: 'Cultivo', r: 1 }, { k: 'variedad', t: 'txt', n: 'Variedad' },
      { k: 'inicio', t: 'fec', n: 'Fecha siembra o corte', r: 1, a: 'fechasiembra siembra fechacorte corte ultimocorte fechainicio inicio' },
      { k: 'cosecha', t: 'fec', n: 'Fecha cosecha prevista', a: 'cosecha fechacosecha' },
      { k: 'area', t: 'num', n: 'Área (ha)', r: 1, a: 'area ha hectareas' }, { k: 'sistema', t: 'sis', n: 'Sistema de riego', r: 1, a: 'sistema riego tiporiego' },
      { k: 'caudal', t: 'num', n: 'Caudal (m3/h)', a: 'caudal' }, { k: 'intensidad', t: 'num', n: 'Intensidad (mm/h)', a: 'intensidad pluviometria' },
      { k: 'prof', t: 'num', n: 'Prof. raíces (cm)', a: 'profundidadradicular profraices profundidadraices zr' },
      { k: 'rend', t: 'num', n: 'Rendimiento esperado (t/ha)', a: 'rendimiento rendimientotha tch tha' }, { k: 'estacion', t: 'txt', n: 'Estación clima', a: 'estacion estacionmeteorologica' }, { k: 'pluviometro', t: 'txt', n: 'Pluviómetro', a: 'pluviometros pluvio' }] },
    suelos: { n: 'Física de suelos', ay: 'Una fila por lote y capa. CC (capacidad de campo) y PMP (punto de marchitez) van en mm de agua del total de la capa, entre Desde y Hasta. No van en porcentaje ni en mm por metro.', c: [
      { k: 'lote', t: 'txt', n: 'Lote', r: 1, a: 'codigo idlote parcela' }, { k: 'de', t: 'num', n: 'Desde (cm)', r: 1, a: 'desde profinicial' }, { k: 'a', t: 'num', n: 'Hasta (cm)', r: 1, a: 'hasta proffinal' },
      { k: 'cc', t: 'num', n: 'CC (mm)', r: 1, a: 'capacidaddecampo capacidadcampo' }, { k: 'pmp', t: 'num', n: 'PMP (mm)', r: 1, a: 'puntodemarchitez puntodemarchitezpermanente' },
      { k: 'infil', t: 'num', n: 'Infiltración (mm/h)', a: 'infiltracion infiltracionbasica' }, { k: 'textura', t: 'txt', n: 'Textura' }] },
    clima: { n: 'Clima', pl: ['Fecha', 'Estacion', 'T', 'Tmin', 'Tmax', 'Hum_relat', 'Punto_Rocio', 'VeloCidad_Viento', 'Rad_Solar', 'Hora Luz', 'Rad_Solar_max', 'ETo', 'Indice Calor', 'Barómetro - mm Hg', 'Tasa de lluvia - mm/h', 'Year', 'Mes', 'Dia', 'Amplitud', 'Rad_MJ/m2'], ay: 'Una fila por día y estación. Si hay varias filas del mismo día, se resumen. La lluvia va aparte, en la base de pluviómetros. Con ETo se usa directa. Sin ETo se calcula con Penman-Monteith si hay humedad, viento y radiación, o con Hargreaves si solo hay temperaturas.', c: [
      { k: 'fecha', t: 'fec', n: 'Fecha', r: 1, a: 'date' }, { k: 'estacion', t: 'txt', n: 'Estación', a: 'estacionmeteorologica' },
      { k: 'lluvia', t: 'num', n: 'Lluvia (mm)', oculta: 1, a: 'lluvia precipitacion precipitacionmm pp' }, { k: 'eto', t: 'num', n: 'ETo (mm)', a: 'eto evapotranspiracion' },
      { k: 'tmax', t: 'num', n: 'Tmax (C)', a: 'tmax temperaturamaxima tempmax' }, { k: 'tmin', t: 'num', n: 'Tmin (C)', a: 'tmin temperaturaminima tempmin' },
      { k: 'hr', t: 'num', n: 'HR media (%)', a: 'hr humrelat humedadrelativa hrmedia' }, { k: 'td', t: 'num', n: 'Punto de rocío (C)', a: 'puntorocio puntoderocio' }, { k: 'hrmax', t: 'num', n: 'HR max (%)', a: 'hrmax' }, { k: 'hrmin', t: 'num', n: 'HR min (%)', a: 'hrmin' },
      { k: 'viento', t: 'num', n: 'Viento (m/s)', a: 'viento velocidadviento' }, { k: 'rs', t: 'num', n: 'Radiación (MJ/m2/d)', a: 'radiacion radiacionsolar rs radmjm2' }] },
    lluvia: { n: 'Lluvia (pluviómetros)', ay: 'Una fila por pluviómetro y día. Escriba 0 cuando no llovió: un día sin fila cuenta como falta de lectura. Dos lecturas del mismo pluviómetro y día se suman.', c: [
      { k: 'fecha', t: 'fec', n: 'Fecha', r: 1, a: 'dia fechalectura' }, { k: 'pluviometro', t: 'txt', n: 'Pluviómetro', r: 1, a: 'pluvio codigo codigopluviometro' },
      { k: 'mm', t: 'num', n: 'Lluvia (mm)', r: 1, a: 'lluvia precipitacion precipitacionmm mm milimetros pp' }, { k: 'nota', t: 'txt', n: 'Observaciones', a: 'observacion nota' }] },
    riegos: { n: 'Riegos aplicados', ay: 'Una fila por riego. Ponga la lámina bruta en mm o el volumen en m³; el volumen se pasa a lámina con el área del lote.', c: [
      { k: 'fecha', t: 'fec', n: 'Fecha', r: 1, a: 'dia fechariego' }, { k: 'lote', t: 'txt', n: 'Lote', r: 1, a: 'codigo idlote parcela' },
      { k: 'mm', t: 'num', n: 'Lámina bruta (mm)', a: 'lamina laminamm mm laminabruta' }, { k: 'm3', t: 'num', n: 'Volumen (m3)', a: 'volumen m3' }, { k: 'h', t: 'txt', n: 'Hora', a: 'horainicio' }] },
    lecturas: { n: 'Humedad de suelo', ay: 'Una fila por lote, hora y profundidad, por ejemplo la descarga de los sensores. Método: volumétrico (%) o kPa. De cada día se usa la hora más reciente.', c: [
      { k: 'fecha', t: 'fec', n: 'Fecha', r: 1, a: 'dia' }, { k: 'h', t: 'txt', n: 'Hora' }, { k: 'lote', t: 'txt', n: 'Lote', r: 1, a: 'codigo idlote parcela' },
      { k: 'prof', t: 'num', n: 'Profundidad (cm)', r: 1, a: 'profundidad prof' }, { k: 'valor', t: 'num', n: 'Lectura', r: 1, a: 'humedad valor vwc tension' }, { k: 'metodo', t: 'met', n: 'Método', a: 'unidad metodo' }] }
  };
  function numero(v) {
    if (typeof v === 'number') return v; let s = String(v ?? '').trim().replace(/\s/g, ''); if (!s || /^(-+|n\/?a|s\/?d|#n\/a|nan|null)$/i.test(s)) return null;
    if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''); else s = s.replace(',', '.');
    return /^-?\d*\.?\d+$/.test(s) ? +s : NaN;
  }
  function fecha(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(v)) { const n = Math.floor(+v); return n > 20000 && n < 80000 ? M.iso(n - 25569) : NaN; }
    const s = String(v).trim(); let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/), y, mo, d;
    if (m) [, y, mo, d] = m; else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) { [, d, mo, y] = m; if (y.length === 2) y = '20' + y; } else return NaN;
    const f = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return +mo >= 1 && +mo <= 12 && M.iso(M.num(f)) === f ? f : NaN;
  }
  const cultivo = v => { const s = norm(v); if (!s) return null; if (M.CULTIVOS[v]) return v; if (/cana/.test(s)) return /planta|virgen|nueva/.test(s) ? 'cana_planta' : 'cana_soca'; if (/soca|reton/.test(s)) return 'cana_soca'; if (/maiz/.test(s)) return 'maiz'; if (/frijol/.test(s)) return 'frijol'; if (/melon/.test(s)) return 'melon'; return NaN; };
  const sistema = v => { const s = norm(v); if (!s) return null; if (/surco|graved|compuerta|superfic/.test(s)) return 'surco'; if (/pivot|avance/.test(s)) return 'pivote'; if (/canon/.test(s)) return 'canon'; if (/goteo|cinta|micro/.test(s)) return 'goteo'; if (/asper/.test(s)) return 'aspersion'; return NaN; };
  // Infiltración básica de referencia (mm/h). FAO, Irrigation Methods, tabla 7, punto medio de cada rango:
  // arena 30 (límite), franco arenoso 20-30, franco 10-20, franco arcilloso 5-10, arcilla 1-5.
  // Las texturas que la tabla no trae se asimilan a la clase vecina más lenta.
  function infilTextura(v) {
    const s = norm(v).replace('migajon', 'franco'), F = /franc/.test(s), R = /arcill/.test(s), A = /aren/.test(s), L = /limo/.test(s);
    if (F && R) return L ? 5 : 7.5; if (F && A) return /^aren/.test(s) ? 30 : 25; if (F) return L ? 10 : 15;
    return R ? 3 : A ? 30 : L ? 10 : null;
  }
  const metodo = v => { const s = norm(v); return !s || /^(v|porcentaje)/.test(s) ? 'vol' : /^(g|peso)/.test(s) ? 'grav' : /kpa|cbar|tens/.test(s) ? 'kpa' : NaN; };
  const CONV = { met: metodo, num: numero, fec: fecha, cul: cultivo, sis: sistema, txt: v => v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim() };

  function csv(t) {
    t = t.replace(/^\ufeff/, ''); const l1 = t.split(/\r?\n/)[0], cta = c => l1.split(c).length, sep = ['\t', ';', ','].reduce((a, b) => cta(b) > cta(a) ? b : a);
    const out = []; let f = [], c = '', q = false;
    for (let i = 0; i < t.length; i++) { const x = t[i];
      if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; }
      else if (x === '"') q = true; else if (x === sep) { f.push(c); c = ''; } else if (x === '\n') { f.push(c); out.push(f); f = []; c = ''; } else if (x !== '\r') c += x; }
    if (c || f.length) { f.push(c); out.push(f); } return out;
  }
  const sinUni = s => norm(String(s).replace(/\(.*?\)|\[.*?\]/g, ''));
  function interpretar(tipo, filas, opc = {}) {
    const cols = ESQUEMAS[tipo].c; let hi = 0, mapa = [], mejor = -1;
    filas.slice(0, 15).forEach((f, i) => {
      const m = []; f.forEach((h, j) => { const x = norm(h), y = sinUni(h); if (!x) return;
        const c = cols.find(c => !m.includes(c) && [c.k, norm(c.n), sinUni(c.n), ...(c.a || '').split(' ')].some(n => n && (n === x || n === y))); if (c) m[j] = c; });
      const n = m.filter(Boolean).length; if (n > mejor) { mejor = n; hi = i; mapa = m; } });
    const hall = mapa.filter(Boolean), faltan = cols.filter(c => c.r && !hall.includes(c)).map(c => c.n);
    const extra = (filas[hi] || []).filter((h, j) => String(h ?? '').trim() && !mapa[j]).map(String), buenas = [], errores = [], omitidos = {}; let llenos = 0;
    if (tipo === 'suelos') (filas[hi] || []).forEach((h, j) => { if (mapa[j] && /^(cc|pmp)$/.test(mapa[j].k) && /%|por ?ciento|\/ ?m\b/i.test(h)) faltan.push(`${mapa[j].n} (la columna «${h}» no está en mm de la capa)`); });
    if (tipo === 'riegos' && !hall.some(c => c.k === 'mm' || c.k === 'm3')) faltan.push('Lámina bruta (mm) o Volumen (m3)');
    if (!faltan.length) filas.slice(hi + 1).forEach((f, i) => {
      if (!f.some(v => String(v ?? '').trim())) return; const o = {}; let err = '';
      if (tipo === 'lotes') { // En barbecho o sin riego no hay nada que recomendar: no son errores.
        const v = k => f[mapa.findIndex(c => c && c.k === k)], q = /^(barbecho|descanso)/.test(norm(v('cultivo'))) ? 'en barbecho' : /^(sinriego|secano|noriega|ninguno)$/.test(norm(v('sistema'))) ? 'sin riego' : '';
        if (q) { (omitidos[q] ||= []).push(String(v('lote') ?? '').trim()); return; }
      }
      mapa.forEach((c, j) => { if (!c) return; const v = CONV[c.t](f[j]); if (typeof v === 'number' && isNaN(v)) err ||= `${c.n}: «${f[j]}» no se entiende`; else if (v === null && c.r) err ||= `${c.n} vacío`; else if (v !== null) o[c.k] = v; });
      if (!err && c0(tipo, o)) err = c0(tipo, o);
      if (!err && tipo === 'riegos' && o.mm === undefined) { const l = (opc.lotes || {})[id(o.lote)]; if (o.m3 === undefined) { if (opc.sinLamina === 'llenar') { o.lleno = true; llenos++; } else err = 'sin lámina ni volumen'; } else if (!l) err = `volumen sin área: el lote ${o.lote} no está cargado`; else o.mm = o.m3 / (10 * l.area); }
      err ? errores.push(`Fila ${hi + i + 2}. ${err}`) : buenas.push(o);
    });
    const notas = Object.entries(omitidos).map(([q, a]) => `${a.length} lotes ${q}: no entran en el programa.`);
    if (llenos) notas.push(`${llenos} riegos sin lámina ni volumen: supuse que cada uno llenó el suelo hasta capacidad de campo. Anote los mm o m³ para un cálculo exacto.`);
    const rep = tipo === 'clima' ? Object.values(agr(buenas, o => (o.estacion || '') + '|' + o.fecha)).filter(a => a.length > 1).length : 0;
    if (rep) notas.push(`${rep} días con varias filas de la misma estación: se resumieron en una. Si los datos ya eran diarios, revise esas filas: la ETo queda sumada.`);
    if (tipo === 'suelos') for (const a of Object.values(agr(buenas, o => id(o.lote)))) if (!a.some(o => o.infil > 0)) {
      const t = [...a].sort((x, y) => x.de - y.de)[0].textura; if (!t) notas.push(`Lote ${a[0].lote}: sin infiltración ni textura en la primera capa.`); else if (infilTextura(t) === null) notas.push(`Lote ${a[0].lote}: no reconozco la textura «${t}». Escríbala completa, por ejemplo franco arcilloso, o ponga la infiltración.`);
    }
    return { notas, hall: hall.map(c => c.n), faltan, extra, buenas, errores, omitidos: Object.values(omitidos).flat() };
  }
  function c0(t, o) {
    if (t === 'suelos') {
      if (!(o.a > o.de) || o.de < 0) return 'Hasta debe ser mayor que Desde'; if (!(o.cc > o.pmp) || o.pmp <= 0) return 'CC debe ser mayor que PMP';
      const v = o.cc * 10 / (o.a - o.de); if (v > 65 || v < 5) return `CC de ${o.cc} mm en ${o.a - o.de} cm de suelo equivale a ${Math.round(v)} % de humedad: revise que sean mm de toda la capa`;
    }
    if (t === 'lecturas' && o.metodo === 'grav') return 'la humedad en % por peso no se puede usar sin densidad aparente: use % volumétrico o kPa';
    if (t === 'lotes' && !(o.area > 0)) return 'el área debe ser mayor que cero';
    if (t === 'lluvia' && (o.mm < 0 || o.mm > 600)) return 'lluvia fuera de rango';
    if (t === 'clima' && (o.lluvia < 0 || o.lluvia > 600)) return 'lluvia fuera de rango';
    if (t === 'clima' && o.eto === undefined && !(o.tmax !== undefined && o.tmin !== undefined)) return 'hace falta ETo, o Tmax y Tmin';
    if (t === 'clima' && (o.eto < 0 || o.eto > 15)) return 'ETo fuera de rango: va en mm por día';
    if (t === 'clima' && o.tmax < o.tmin) return 'Tmax menor que Tmin';
    if (t === 'lecturas' && (!(o.prof > 0 && o.prof <= 200) || o.valor < 0 || (o.metodo !== 'kpa' && (o.valor < 1 || o.valor > 70)))) return 'profundidad o lectura fuera de rango';
    if (t === 'riegos' && (o.mm < 0 || o.mm > 500)) return 'lámina fuera de rango';
    return '';
  }
  const id = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 80) || 'x';

  // Datos inventados, solo para ver la herramienta funcionando. Nunca se guardan.
  function ejemplo(hoy) {
    const H = M.num(hoy), f = n => M.iso(H - n); let s = 7; const az = () => (s = s * 16807 % 2147483647) / 2147483647;
    const dias = {}; for (let n = 240; n >= 1; n--) { const seco = n < 38; dias[f(n)] = { tmax: +(31.5 + az() * 3).toFixed(1), tmin: +(21.5 + az() * 2.5).toFixed(1), lluvia: seco ? (az() < .05 ? 3 : 0) : az() < .45 ? +(az() * 34).toFixed(1) : 0 }; }
    const L = (lote, cultivo, ed, cos, area, sistema, caudal, prof, rend, x) => ({ lote, finca: 'Ejemplo', cultivo, inicio: f(ed), cosecha: f(-cos), area, sistema, caudal, prof, rend, ...x });
    const lotes = [L('A-01', 'cana_soca', 150, 200, 18.5, 'surco', 180, 80, 95), L('A-02', 'cana_soca', 95, 250, 22, 'pivote', 210, 80, 100, { intensidad: 12 }), L('A-03', 'cana_planta', 60, 330, 12.4, 'goteo', 65, 60, 120, { intensidad: 1.6 }),
      L('B-01', 'cana_soca', 210, 110, 15.8, 'pivote', 140, 80, 88, { intensidad: 11 }), L('B-02', 'cana_soca', 235, 30, 20.1, 'surco', 190, 80, 92), L('C-01', 'cana_soca', 120, 220, 9.5, 'goteo', 55, 60, 90, { intensidad: 1.5 })];
    const S = (t, cc, pmp, infil) => ({ infil, textura: t, capas: [{ de: 0, a: 30, cc, pmp, da: 1.25, base: 'vol' }, { de: 30, a: 90, cc: cc + 1, pmp: pmp + 1, da: 1.32, base: 'vol' }] });
    const suelos = { 'a-01': S('Franco arcilloso', 36, 21, 8), 'a-02': S('Franco', 30, 15, 13), 'a-03': S('Franco arenoso', 22, 10, 28), 'b-01': S('Franco', 31, 16, 7), 'b-02': S('Arcilloso', 42, 28, 3), 'c-01': S('Franco', 30, 15, 14) };
    const R = (l, n, mm) => ({ lote: l, f: f(n), mm }), riegos = [R('a-01', 17, 105), R('a-02', 9, 23), R('a-02', 5, 23), R('a-02', 2, 23), R('b-01', 12, 23), R('b-01', 9, 23), R('c-01', 5, 11), R('c-01', 3, 11), ...[12, 10, 8, 6, 4, 2].map(n => R('a-03', n, 10))];
    const K = (l, n, a, b) => ({ id: 'ej' + l + n, lote: l, f: f(n), h: '07:30', m: 'vol', puntos: [{ p: 20, v: a }, { p: 40, v: b }], quien: 'Ejemplo' });
    return { lotes: Object.fromEntries(lotes.map(l => [id(l.lote), l])), suelos, clima: { ejemplo: dias }, riegos, lecturas: [K('a-01', 6, 29, 31.5), K('a-02', 3, 26, 28), K('a-03', 4, 19, 20.5), K('b-01', 5, 25.5, 28), K('c-01', 1, 25, 27)] };
  }

  const agr = (a, k) => a.reduce((o, x) => ((o[k(x)] ||= []).push(x), o), {});
// Varias filas del mismo día (datos horarios): extremos de temperatura, medias, y suma de ETo, radiación y lluvia.
  const MODO = { tmax: 'max', tmin: 'min', eto: 'suma', rs: 'suma', lluvia: 'suma' };
  function resumir(z) {
    z = [...new Map(z.map(x => [JSON.stringify(x), x])).values()]; // una fila repetida idéntica cuenta una vez
    const o = {};
    for (const k of new Set(z.flatMap(Object.keys))) { if (k === 'fecha' || k === 'estacion') continue; const v = z.map(x => x[k]).filter(x => typeof x === 'number'), m = MODO[k]; if (v.length) o[k] = v.length === 1 ? v[0] : +(m === 'max' ? Math.max(...v) : m === 'min' ? Math.min(...v) : v.reduce((a, x) => a + x, 0) / (m ? 1 : v.length)).toFixed(3); }
    return o;
  }
  const plantilla = t => ESQUEMAS[t].pl || ESQUEMAS[t].c.filter(c => !c.oculta).map(c => c.n);
function documentos(t, filas) {
  const o = [];
  if (t === 'lotes') for (const l of filas) o.push(['lotes/' + id(l.lote), l]);
  // Suelo: de mm de agua por capa a % de volumen, que es lo que usa el cálculo.
  if (t === 'suelos') for (const [k, a] of Object.entries(agr(filas, x => id(x.lote)))) { a.sort((x, y) => x.de - y.de); const med = a.map(x => x.infil).find(x => x > 0), i = med || infilTextura(a[0].textura), tx = a.map(x => x.textura).find(Boolean); o.push(['suelos/' + k, { capas: a.map(x => ({ de: x.de, a: x.a, cc: +(x.cc * 10 / (x.a - x.de)).toFixed(3), pmp: +(x.pmp * 10 / (x.a - x.de)).toFixed(3) })), ...(i ? { infil: i } : {}), ...(i && !med ? { infil_ref: true } : {}), ...(tx ? { textura: tx } : {}) }]); }
  if (t === 'clima') for (const [k, a] of Object.entries(agr(filas, x => id(x.estacion || 'principal') + '_' + x.fecha.slice(0, 7)))) o.push(['clima/' + k, { est: id(a[0].estacion || 'principal'), dias: Object.fromEntries(Object.entries(agr(a, x => x.fecha)).map(([f, z]) => [f, resumir(z)])) }, 1]);
  if (t === 'lluvia') for (const [k, a] of Object.entries(agr(filas, x => id(x.pluviometro) + '_' + x.fecha.slice(0, 7)))) { const g = {}; for (const x of a) g[x.fecha] = +((g[x.fecha] || 0) + x.mm).toFixed(2); o.push(['lluvia/' + k, { est: id(a[0].pluviometro), dias: g }, 1]); }
  if (t === 'riegos') for (const [k, a] of Object.entries(agr(filas, x => id(x.lote) + '_' + x.fecha.slice(0, 7)))) { const g = {}; for (const [f, z] of Object.entries(agr(a, x => x.fecha))) g[f] = z.map(x => ({ ...(x.lleno ? { lleno: true } : { mm: x.mm }), ...(/^\d\d?:\d\d/.test(x.h || '') ? { h: x.h.slice(0, 5).padStart(5, '0') } : {}) })); o.push(['riegos/' + k, { lote: id(a[0].lote), dias: g }, 1]); }
  // Sensores: un documento por lote y día con la hora más reciente, para no llenar la base.
  if (t === 'lecturas') for (const [k, a] of Object.entries(agr(filas, x => id(x.lote) + '_' + x.fecha))) { const hh = x => (/^\d\d?:\d\d/.test(x.h || '') ? x.h.slice(0, 5).padStart(5, '0') : '12:00'), h = a.map(hh).sort().pop(), z = a.filter(x => hh(x) === h); o.push(['lecturas/sensor_' + k, { lote: id(a[0].lote), f: a[0].fecha, h, m: z[0].metodo || 'vol', quien: 'Sensor', puntos: z.map(x => ({ p: x.prof, v: x.valor })) }]); }
  return o;
}

  // Último día a medias: si la ETo del último dato es menos de la cuarta parte del promedio de los 7 anteriores, ese día no se usa.
  function diaParcial(dias) {
    const f = Object.keys(dias).sort(), v = f.slice(-8).map(x => M.eto(dias[x], x, M.CFG)?.v), u = v.pop(), a = v.filter(x => x > 0);
    return a.length >= 3 && u !== undefined && u < a.reduce((s, x) => s + x, 0) / a.length / 4 ? f[f.length - 1] : null;
  }
  // Documentos guardados {id: datos} -> forma que usa el cálculo.
  function armar(c, o) {
    if (c === 'clima' || c === 'lluvia') { const r = {}; for (const x of Object.values(o)) Object.assign(r[x.est] ||= {}, x.dias); if (c === 'clima') for (const k in r) { const f = diaParcial(r[k]); if (f) { const { lluvia } = r[k][f]; if (typeof lluvia === 'number') r[k][f] = { lluvia }; else delete r[k][f]; } } return r; }
    if (c === 'riegos') return Object.entries(o).flatMap(([k, x]) => x.dias ? Object.entries(x.dias).flatMap(([f, a]) => a.map(z => ({ id: k, lote: x.lote, f, ...z }))) : [{ ...x, id: k }]);
    if (c === 'lecturas') return Object.entries(o).map(([k, x]) => ({ ...x, id: k }));
    return o;
  }
  function parametros(cfg) {
    const cul = {}, sis = {};
    for (const k in M.CULTIVOS) { const c = M.CULTIVOS[k], o = (cfg.cul || {})[k] || {}; cul[k] = { ...c, p: o.p ?? c.p, z: o.z ?? c.z, agoste: o.agoste ?? c.agoste, kc: [o.k1 ?? c.kc[0], o.k2 ?? c.kc[1], o.k3 ?? c.kc[2]], et: [o.e1 ?? c.et[0], o.e2 ?? c.et[1], o.e3 ?? c.et[2], o.e4 ?? c.et[3]] }; }
    for (const k in M.SISTEMAS) { const o = (cfg.sis || {})[k] || {}, s = M.SISTEMAS[k]; sis[k] = { ...s, ...o, ef: o.ef ? o.ef / 100 : s.ef }; }
    return { cfg: { ...M.CFG, ...(cfg.gen || {}) }, cultivos: cul, sistemas: sis };
  }
  // Estación del lote. Si no se puede saber cuál es, usa la primera y lo avisa.
  function climaDe(b, l) {
    const k = Object.keys(b.clima).sort(), e = l.estacion && id(l.estacion); if (!k.length) return [{}, []];
    if (e && b.clima[e]) return [b.clima[e], []];
    return [b.clima[k[0]], e ? [`La estación «${l.estacion}» no aparece en el clima: uso «${k[0]}».`] : k.length > 1 ? [`El lote no tiene estación asignada y hay ${k.length}: uso «${k[0]}».`] : []];
  }
  // Lluvia del lote: su pluviómetro, o el promedio de varios separados por coma.
  function lluviaDe(b, l) {
    const P = b.lluvia || {}, todos = Object.keys(P); if (!todos.length) return [null, []];
    const pide = String(l.pluviometro || '').split(',').map(x => x.trim()).filter(Boolean), hay = pide.filter(x => P[id(x)]).map(id), av = [], faltan = pide.filter(x => !P[id(x)]);
    if (faltan.length) av.push(`Sin lecturas del pluviómetro ${faltan.map(x => `«${x}»`).join(', ')}${hay.length ? '.' : ': uso el promedio de los demás.'}`);
    else if (!pide.length && todos.length > 1) av.push(`El lote no tiene pluviómetro asignado: uso el promedio de los ${todos.length}.`);
    const usa = hay.length ? hay : todos, o = {};
    for (const f of new Set(usa.flatMap(k => Object.keys(P[k])))) { const v = usa.map(k => P[k][f]).filter(x => typeof x === 'number'); if (v.length) o[f] = v.reduce((a, x) => a + x, 0) / v.length; }
    return [o, av];
  }
  function calcular(b, cfg, hoy) {
    const P = parametros(cfg), R = {}, porL = (a, k) => a.filter(x => x.lote === k);
    for (const k in b.lotes) {
      const l = b.lotes[k];
      try {
        const [clima, a1] = climaDe(b, l), [lluvia, a2] = lluviaDe(b, l);
        R[k] = M.balance({ lote: l, suelo: b.suelos[k], clima, lluvia, riegos: porL(b.riegos, k), lecturas: porL(b.lecturas, k), hoy, ...P });
        if (R[k].avisos) R[k].avisos.unshift(...a1, ...a2);
      } catch (e) { R[k] = { lote: l, falta: ['datos válidos (' + e.message + ')'] }; }
    }
    return R;
  }
  const D = { diaParcial, infilTextura, plantilla, documentos, armar, parametros, calcular, ESQUEMAS, csv, interpretar, id, ejemplo, numero, fecha, cultivo, sistema };
  if (typeof module !== 'undefined' && module.exports) module.exports = D; else root.Datos = D;
})(typeof self !== 'undefined' ? self : this);
