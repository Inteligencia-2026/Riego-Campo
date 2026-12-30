// Motor de balance hídrico (FAO-56, coeficiente único de cultivo).
// Sin dependencias: corre en el navegador (window.Motor) y en Node (require).
(function (root) {
  const DIA = 864e5;
  const num = f => { const [y, m, d] = f.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / DIA); };
  const iso = n => new Date(n * DIA).toISOString().slice(0, 10);
  const hoyLocal = () => { const d = new Date(); return iso(Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DIA)); };
  const lim = (x, a, b) => Math.min(b, Math.max(a, x));
  const ok = x => typeof x === 'number' && isFinite(x);
  const media = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

  // Kc, etapas, p y Zr: FAO-56 tablas 11, 12 y 22. zi, z, agoste y ky son editables en la app.
  const CULTIVOS = {
    cana_soca:   { n: 'Caña de azúcar, soca',   et: [30, 50, 180, 60],  kc: [0.40, 1.25, 0.75], p: 0.65, zi: 0.4, z: 1.2, ky: 1.2,  agoste: 45 },
    cana_planta: { n: 'Caña de azúcar, planta', et: [35, 60, 190, 120], kc: [0.40, 1.25, 0.75], p: 0.65, zi: 0.3, z: 1.2, ky: 1.2,  agoste: 45 },
    maiz:        { n: 'Maíz, grano',            et: [20, 35, 40, 30],   kc: [0.30, 1.20, 0.60], p: 0.55, zi: 0.2, z: 1.0, ky: 1.25, agoste: 10 },
    frijol:      { n: 'Frijol',                 et: [20, 30, 40, 20],   kc: [0.40, 1.15, 0.35], p: 0.45, zi: 0.2, z: 0.6, ky: 1.15, agoste: 10 },
    melon:       { n: 'Melón',                  et: [25, 35, 40, 20],   kc: [0.50, 1.05, 0.75], p: 0.40, zi: 0.2, z: 0.8, ky: 1.1,  agoste: 5 }
  };
  // ef: eficiencia; min/max: lámina neta por aplicación (mm); fu: fracción del umbral a la que conviene regar.
  const SISTEMAS = {
    surco:     { n: 'Surcos / gravedad', ef: 0.60, min: 40, max: 120, fu: 1 },
    aspersion: { n: 'Aspersión',         ef: 0.75, min: 10, max: 50,  fu: 1 },
    canon:     { n: 'Cañón viajero',     ef: 0.70, min: 15, max: 50,  fu: 1 },
    pivote:    { n: 'Pivote central',    ef: 0.85, min: 6,  max: 20,  fu: 0.7 },
    goteo:     { n: 'Goteo',             ef: 0.90, min: 2,  max: 10,  fu: 0.4 }
  };
  const CFG = { lat: 10.4, alt: 20, zviento: 2, viento: 'm/s', pe: 0.8, inicial: 50, peso: 100 };

  function eto(d, fecha, cfg) {
    if (ok(d.eto) && d.eto > 0) return { v: d.eto, m: 'medida' };
    if (!ok(d.tmax) || !ok(d.tmin)) return null;
    const J = num(fecha) - num(fecha.slice(0, 4) + '-01-01') + 1, T = (d.tmax + d.tmin) / 2;
    const fi = cfg.lat * Math.PI / 180, dr = 1 + 0.033 * Math.cos(2 * Math.PI * J / 365), de = 0.409 * Math.sin(2 * Math.PI * J / 365 - 1.39);
    const ws = Math.acos(lim(-Math.tan(fi) * Math.tan(de), -1, 1));
    const Ra = 24 * 60 / Math.PI * 0.082 * dr * (ws * Math.sin(fi) * Math.sin(de) + Math.cos(fi) * Math.cos(de) * Math.sin(ws));
    const e0 = t => 0.6108 * Math.exp(17.27 * t / (t + 237.3));
    if (ok(d.rs) && ok(d.viento) && (ok(d.td) || ok(d.hr) || (ok(d.hrmax) && ok(d.hrmin)))) {
      const rs = d.rs > 45 ? d.rs * 0.0864 : d.rs;               // W/m² -> MJ/m²/día
      const ms = /k/i.test(cfg.viento || '') ? d.viento / 3.6 : d.viento; // cfg.viento: 'm/s' o 'km/h'
      const u2 = cfg.zviento === 2 ? ms : ms * 4.87 / Math.log(67.8 * cfg.zviento - 5.42);
      const P = 101.3 * Math.pow((293 - 0.0065 * cfg.alt) / 293, 5.26), g = 0.000665 * P;
      const D = 4098 * e0(T) / Math.pow(T + 237.3, 2), es = (e0(d.tmax) + e0(d.tmin)) / 2;
      const ea = ok(d.td) ? Math.min(e0(d.td), es) : ok(d.hrmax) && ok(d.hrmin) ? (e0(d.tmin) * d.hrmax + e0(d.tmax) * d.hrmin) / 200 : es * d.hr / 100;
      const rso = (0.75 + 2e-5 * cfg.alt) * Ra;
      const rnl = 4.903e-9 * (Math.pow(d.tmax + 273.16, 4) + Math.pow(d.tmin + 273.16, 4)) / 2 * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * lim(rs / rso, 0.3, 1) - 0.35);
      const rn = 0.77 * rs - rnl;
      return { v: Math.max(0, (0.408 * D * rn + g * 900 / (T + 273) * u2 * (es - ea)) / (D + g * (1 + 0.34 * u2))), m: 'Penman-Monteith' };
    }
    return { v: Math.max(0, 0.0023 * (T + 17.8) * Math.sqrt(Math.max(0, d.tmax - d.tmin)) * Ra * 0.408), m: 'Hargreaves' };
  }

  function kcDia(c, n) {
    const [a, b, m, l] = c.et, [ki, km, ke] = c.kc;
    if (n < a) return ki;
    if (n < a + b) return ki + (km - ki) * (n - a) / b;
    if (n < a + b + m) return km;
    return n < a + b + m + l ? km + (ke - km) * (n - a - b - m) / l : ke;
  }
  const etapa = (c, n) => { const [a, b, m] = c.et; return n < a ? 'inicial' : n < a + b ? 'desarrollo' : n < a + b + m ? 'media' : 'final'; };
  const raiz = (c, n, z) => Math.min(z, c.zi + Math.max(0, z - c.zi) * lim(n / (c.et[0] + c.et[1]), 0, 1));

  // Capas a % volumétrico. Si vienen en % gravimétrico se multiplican por la densidad aparente.
  function capas(s) {
    return s.capas.map(k => { const f = k.base === 'grav' ? k.da : 1; return { de: k.de, a: k.a, cc: k.cc * f, pmp: k.pmp * f, da: k.da }; }).sort((x, y) => x.de - y.de);
  }
  const capaEn = (cs, cm) => cs.find(k => cm >= k.de && cm < k.a) || (cm < cs[0].de ? cs[0] : cs[cs.length - 1]);
  function taw(cs, z) { let s = 0; for (let cm = 0; cm < z * 100 - 1e-9; cm += 5) { const h = Math.min(5, z * 100 - cm), k = capaEn(cs, cm + h / 2); s += (k.cc - k.pmp) / 100 * h * 10; } return s; }

  // Valor leído -> % volumétrico. Tensión (kPa): curva log-log entre CC (33 kPa) y PMP (1500 kPa).
  function aVol(v, metodo, k) {
    if (metodo === 'grav') return ok(k.da) ? v * k.da : null;
    if (metodo === 'kpa') { const b = Math.log(1500 / 33) / Math.log(k.cc / k.pmp); return k.cc * Math.pow(Math.max(v, 1) / 33, -1 / b); }
    return v;
  }
  // Déficit medido (mm) en la zona de raíces: cada punto representa el suelo más cercano a su profundidad.
  function deficit(puntos, cs, z) {
    let s = 0;
    for (let cm = 0; cm < z * 100 - 1e-9; cm += 5) {
      const h = Math.min(5, z * 100 - cm), c = cm + h / 2, k = capaEn(cs, c);
      const q = puntos.reduce((a, b) => Math.abs(b.p - c) < Math.abs(a.p - c) ? b : a);
      s += Math.max(0, k.cc - q.vol) / 100 * h * 10;
    }
    return s;
  }

  function balance({ lote, suelo, clima, lluvia, riegos, lecturas, cfg, cultivos, sistemas, hoy, dias = 21 }) {
    cfg = { ...CFG, ...cfg }; const falta = [], avisos = [];
    const c = (cultivos || CULTIVOS)[lote.cultivo], sis = (sistemas || SISTEMAS)[lote.sistema];
    if (!c) falta.push('cultivo reconocido'); if (!sis) falta.push('sistema de riego reconocido');
    if (!lote.inicio) falta.push('fecha de siembra o corte'); if (!(lote.area > 0)) falta.push('área');
    if (!suelo || !suelo.capas || !suelo.capas.length) falta.push('datos físicos de suelo');
    const fechas = Object.keys(clima || {}).sort();
    if (!fechas.length) falta.push('clima');
    if (falta.length) return { lote, falta };
    const cs = capas(suelo), H = num(hoy), ini = num(lote.inicio);
    if (ini > H) return { lote, falta: ['una fecha de siembra o corte que no sea futura'] };
    if (cs.some(k => !(k.cc > k.pmp) || !(k.pmp > 0))) return { lote, falta: ['CC mayor que PMP en todas las capas de suelo'] };
    const z = lote.prof > 0 ? lote.prof / 100 : c.z;

    const porDia = {}; for (const r of riegos || []) (porDia[r.f] ||= []).push(r);
    const lec = {}; for (const l of lecturas || []) (lec[l.f] ||= []).push(l);
    const ini0 = Math.max(ini, num(fechas[0])), ult = num(fechas[fechas.length - 1]);
    if (num(fechas[0]) > ini) avisos.push(`El clima empieza el ${fechas[0]}, después del inicio del cultivo: el balance arranca ahí.`);

    const serie = [], ult7 = []; let dr = null, huecos = 0, sinLl = 0, sEta = 0, sEtc = 0, sRiego = 0, metodo = '';
    for (let n = ini0; n <= H + dias; n++) {
      const f = iso(n), edad = n - ini, d = clima[f], e = d && eto(d, f, cfg);
      let et; if (e) { et = e.v; ult7.push(et); if (ult7.length > 7) ult7.shift(); metodo = e.m; } else { et = media(ult7) ?? 5; if (n < H && n <= ult) huecos++; }
      const zr = raiz(c, edad, z), T = taw(cs, zr), kc = kcDia(c, edad), etc = kc * et;
      const raw = lim(c.p + 0.04 * (5 - etc), 0.1, 0.8) * T, umbral = raw * sis.fu;
      if (dr === null) dr = T * cfg.inicial / 100;
      const ks = dr <= raw ? 1 : lim((T - dr) / (T - raw), 0, 1), eta = ks * etc;
      // Lluvia: manda el pluviómetro; si ese día no tiene lectura, la columna de lluvia del clima.
      const mmLl = lluvia && ok(lluvia[f]) ? lluvia[f] : d && ok(d.lluvia) ? d.lluvia : null;
      if (mmLl === null && n < H && n >= H - 30 && (d || lluvia)) sinLl++;
      const ll = n <= H && mmLl !== null ? mmLl : 0, pe = ll < 0.2 * et ? 0 : ll * cfg.pe;
      const neta = r => r.mm * sis.ef;
      const rs = n <= H ? porDia[f] || [] : [], ls = n <= H ? lec[f] || [] : [];
      // Riego sin lámina anotada (r.lleno): se supone que llenó la zona de raíces hasta CC, y se anota la lámina que eso equivale.
      const llenar = (a, d) => { const x = a.filter(r => r.lleno); x.forEach((r, i) => { r.mm = i ? 0 : +(Math.max(0, d - a.filter(q => !q.lleno).reduce((s, q) => s + neta(q), 0)) / sis.ef).toFixed(2); }); };
      llenar(rs, dr - pe);
      let med = null, ri = rs.reduce((s, r) => s + neta(r), 0);
      if (ls.length) {
        // Varias lecturas el mismo día: manda la hora más reciente; las de esa hora se promedian.
        const h = ls.map(l => l.h || '12:00').sort().pop(), pts = {};
        for (const l of ls) if ((l.h || '12:00') === h) for (const q of l.puntos) { const v = aVol(q.v, l.m, capaEn(cs, q.p)); if (v !== null) (pts[q.p] ||= []).push(v); }
        const ps = Object.entries(pts).map(([p, v]) => ({ p: +p, vol: media(v) }));
        if (ps.length) {
          const hh = +h.slice(0, 2) + h.slice(3, 5) / 60, m = lim(deficit(ps, cs, zr), 0, T), w = cfg.peso / 100;
          const antes = rs.filter(r => r.h && r.h <= h).reduce((s, r) => s + neta(r), 0);
          const modelo = lim(Math.max(0, dr - pe - antes) + eta * (1 - lim((18 - hh) / 12, 0, 1)), 0, T);
          med = m; const tras = rs.filter(r => !(r.h && r.h <= h)); if (tras.some(r => r.lleno)) { llenar(tras, m); ri = antes + tras.reduce((s, r) => s + neta(r), 0); }
          // Riegos sin hora se toman como posteriores a la lectura.
          dr = lim(w * m + (1 - w) * modelo - (ri - antes) + eta * lim((18 - hh) / 12, 0, 1), 0, T);
        }
      }
      if (med === null) dr = lim(Math.max(0, dr - pe - ri) + eta, 0, T);
      if (n <= H) { sEta += eta; sEtc += etc; sRiego += rs.reduce((s, r) => s + r.mm, 0); }
      serie.push({ f, edad, et, kc, etc, eta, ll, pe, ri, dr, T, raw, umbral, med, zr, proy: n > H, est: !e });
    }
    // Clima atrasado: desde el último dato, cada día usa el promedio de los últimos 7 días con datos de la estación.
    const etoMed = media(ult7), climaEst = H - ult > 1 && etoMed !== null ? { ultimo: iso(ult), eto: +etoMed.toFixed(2), dias: H - ult } : null;
    if (climaEst) avisos.push(`Clima estimado: el último dato completo es del ${climaEst.ultimo}. Desde entonces uso la ETo promedio de los últimos 7 días con datos (${etoMed.toFixed(1).replace('.', ',')} mm por día)${lluvia ? '' : ' y cero lluvia'}.`);
    if (huecos) avisos.push(`${huecos} día${huecos > 1 ? 's' : ''} sin clima: rellenados con la media de 7 días.`);
    if (sinLl) avisos.push(`${sinLl} de los últimos 30 días sin lectura de lluvia, tomados como 0 mm. Si llovió, el riego recomendado puede ser excesivo.`);
    const iH = serie.findIndex(s => s.f === hoy), S = serie[iH], res = { lote, serie, hoy: S, etapa: etapa(c, S.edad), avisos, metodo, sis, cul: c, climaEst };
    const ls = (lecturas || []).filter(l => l.f <= hoy).map(l => l.f).sort(); res.ultLec = ls[ls.length - 1] || null;
    if (!res.ultLec) avisos.push('Sin lecturas de humedad: el resultado depende solo del balance calculado.');
    else if (new Set(lecturas.filter(l => l.f === res.ultLec).flatMap(l => l.puntos.map(q => q.p))).size < 2 && S.zr > 0.4) avisos.push('La última lectura tiene una sola profundidad y se aplicó a toda la zona de raíces. Mida al menos a 20 y 40 cm.');
    else if (H - num(res.ultLec) > 15) avisos.push(`La última lectura de humedad tiene ${H - num(res.ultLec)} días.`);
    res.perdida = lote.rend > 0 && sEtc ? Math.max(0, c.ky * (1 - sEta / sEtc)) * lote.rend : null;
    res.riegoTotal = sRiego; res.disp = 100 * (1 - S.dr / S.T); res.umbralPct = 100 * (1 - S.umbral / S.T);

    const cos = lote.cosecha ? num(lote.cosecha) : null;
    if (cos !== null && H >= cos) return { ...res, estado: 'cosechado' };
    if (cos !== null && H >= cos - c.agoste) return { ...res, estado: 'agoste', reanuda: lote.cosecha };
    const j = serie.findIndex((s, i) => i >= iH && s.dr >= s.umbral);
    if (j < 0) return { ...res, estado: 'sin', dias };
    if (cos !== null && num(serie[j].f) >= cos - c.agoste) return { ...res, estado: 'agoste', reanuda: lote.cosecha };
    return { ...res, estado: j === iH ? 'hoy' : 'fecha', fecha: serie[j].f, en: j - iH, ...lamina(serie[j].dr, lote, sis, suelo) };
  }

  function lamina(neta, lote, sis, suelo) {
    const bruta = neta / sis.ef, m3 = bruta * 10 * lote.area;
    const n = Math.max(1, Math.ceil(neta / sis.max - 1e-9)), como = [];
    let horas = null;
    const porPos = lote.intensidad > 0 && !(lote.sistema === 'pivote' && lote.caudal > 0);
    if (porPos) horas = bruta / lote.intensidad; else if (lote.caudal > 0) horas = m3 / lote.caudal;
    const inf = suelo.infil;
    if (lote.sistema === 'goteo') como.push(n > 1 ? `Reparta en ${n} riegos, uno por día, para no mojar por debajo de las raíces.` : 'Aplique en un solo riego.');
    else if (n > 1) como.push(`Reparta en ${n} aplicaciones: el máximo por pasada en este sistema es ${sis.max} mm netos.`);
    else como.push('Aplique en una sola pasada.');
    if (neta < sis.min) como.push(`La lámina es menor que el mínimo práctico del sistema (${sis.min} mm netos): parte del agua se perderá por percolación.`);
    if (lote.intensidad > 0 && inf > 0 && lote.sistema !== 'goteo') {
      if (lote.intensidad > inf) como.push(`El sistema aplica ${lote.intensidad} mm/h y el suelo infiltra ${inf} mm/h: riegue en ${Math.ceil(lote.intensidad / inf)} pulsos con reposo para evitar escorrentía.`);
      else como.push('La intensidad no supera la infiltración del suelo, así que puede regar de corrido.');
    }
    if (lote.sistema === 'surco') como.push(inf > 0 && inf < 10 ? 'Suelo de infiltración lenta: caudal bajo por surco y tiempo largo.' : inf > 30 ? 'Suelo de infiltración rápida: surcos cortos y avance rápido.' : 'Corte el caudal cuando el agua llegue cerca del final del surco.');
    if (suelo.infil_ref && lote.sistema !== 'goteo') como.push(`Usa una infiltración de referencia por textura (${suelo.textura}: ${String(inf).replace('.', ',')} mm/h), no una medida en el lote.`);
    if (lote.sistema === 'aspersion' || lote.sistema === 'canon') como.push('Riegue de noche o temprano: con viento sobre 4 m/s la aplicación pierde uniformidad.');
    if (!porPos && horas > 24) como.push(`Con ese caudal el lote tarda unos ${(horas / 24).toFixed(1).replace('.', ',')} días de riego continuo: empiece por los sectores más secos y antes de la fecha indicada si puede.`);
    return { neta, bruta, m3, n, horas, porPos, como };
  }

  const M = { CULTIVOS, SISTEMAS, CFG, eto, kcDia, taw, capas, capaEn, aVol, deficit, balance, num, iso, hoyLocal };
  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.Motor = M;
})(typeof self !== 'undefined' ? self : this);
