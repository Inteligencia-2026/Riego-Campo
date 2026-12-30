// App de campo. Calcula en el teléfono con la última copia de los datos y guarda cada registro hasta poder enviarlo.
(() => {
  const M = Motor, D = Datos, directo = RIEGO.modo !== 'servidor';
  const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const n = (x, d = 0) => Number.isFinite(x) ? x.toLocaleString('es-CR', { maximumFractionDigits: d }) : '', dma = f => f.split('-').reverse().join('/');
  const hora = () => new Date().toTimeString().slice(0, 5), H = () => M.hoyLocal();

  // Almacén del teléfono (IndexedDB): conf, datos, cola.
  const abrir = new Promise((ok, no) => { const q = indexedDB.open('riego-campo', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const kv = async (modo, f) => { const db = await abrir; return new Promise((ok, no) => { const t = db.transaction('kv', modo), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
  const lee = k => kv('readonly', s => s.get(k)), pon = (k, v) => kv('readwrite', s => s.put(v, k));

  let conf = null, datos = null, cola = [], demo = false, L = {}, hechos = {}, ej = null, problema = '', ocupado = false, otra = false;
  const base = () => demo ? (ej ||= { b: D.ejemplo(H()), parametros: {}, enviados: [], fecha: H() }) : datos;
  const locales = () => { const d = base(); return cola.filter(q => !!q.demo === demo && q.estado !== 'rechazado' && !d.enviados.includes('app-' + q.id)); };

  // Resultado completo de un lote, con los registros de este teléfono que GitHub todavía no ha sumado.
  function lote(k) {
    const d = base(); if (!d || !Object.hasOwn(d.b.lotes, k)) return null; if (hechos[k]) return hechos[k];
    const de = a => a.filter(x => x.lote === k), b = { ...d.b, lotes: { [k]: d.b.lotes[k] }, riegos: de(d.b.riegos), lecturas: de(d.b.lecturas) };
    for (const q of locales()) if (q.reg.lote === k) { const x = Registro.aCalculo(q.reg); b[x.base].push(x.dato); }
    return hechos[k] = D.calcular(b, d.parametros, H())[k];
  }
  // Lista de lotes: el resultado que calculó GitHub, puesto al día de hoy, y recalculado donde este teléfono tiene registros nuevos.
  function calcular() {
    hechos = {}; L = {}; const d = base(); if (!d) return; const nuevos = new Set(locales().map(q => q.reg.lote)), hoy = M.num(H());
    for (const [k, l] of Object.entries(d.b.lotes)) {
      const x = d.lista?.[k];
      if (!x || nuevos.has(k)) { const r = lote(k); L[k] = { lote: l, falta: r.falta, estado: r.estado, en: r.en, dias: r.dias, disp: r.disp }; continue; }
      const en = x.f ? Math.max(0, M.num(x.f) - hoy) : undefined;
      L[k] = { lote: l, falta: x.falta, estado: x.e === 'fecha' && en === 0 ? 'hoy' : x.e, en, dias: x.n, disp: x.d };
    }
  }
  const cuando = r => r.falta ? 'Faltan datos' : { hoy: 'Regar hoy', fecha: r.en === 1 ? 'Regar mañana' : `Regar en ${r.en} días`, sin: `Sin riego en ${r.dias} días`, agoste: 'No regar: agoste', cosechado: 'Cosecha cumplida' }[r.estado];
  const clase = r => r.estado === 'hoy' ? 'hoy' : r.estado === 'fecha' ? (r.en <= 3 ? 'pronto' : 'bien') : r.estado === 'sin' ? 'bien' : '';
  const sistema = l => (M.SISTEMAS[l.sistema] || {}).n;

  // ---- Servidor (servidor/index.mjs) ----
  class SinAcceso extends Error {}
  async function api(ruta, { metodo = 'GET', cuerpo, clave = conf.clave, nombre = conf?.nombre } = {}) {
    let estado, o; const c = new AbortController(), t = setTimeout(() => c.abort(), 25000);
    try {
      if (directo) ({ estado, o } = await GitHub(ruta, { metodo, cuerpo, clave, nombre, signal: c.signal }));
      else { const r = await fetch('/api/' + ruta, { method: metodo, cache: ruta === 'datos' ? 'no-cache' : 'no-store', signal: c.signal, headers: { authorization: 'Bearer ' + clave }, body: cuerpo && JSON.stringify(cuerpo) }); estado = r.status; o = await r.json(); }
    }
    catch { throw new Error('Sin señal'); } finally { clearTimeout(t); }
    if (estado === 401) throw new SinAcceso(o.error); if (estado >= 400) throw new Error(o.error || 'Falló el servidor.'); return o;
  }

  // Envía lo pendiente, revisa lo enviado y baja los datos nuevos. Nunca corre dos veces a la vez.
  async function sincronizar() {
    if (!conf || demo) return; if (ocupado) { otra = true; return; } ocupado = true; estado(); problema = '';
    try {
      for (const q of cola.filter(q => q.estado === 'pendiente' && !q.demo)) {
        const i = await api('registros', { metodo: 'POST', cuerpo: { campos: q.campos, envio: q.id } });
        q.estado = 'enviado'; q.numero = i.numero; await pon('cola', cola); pintarSiLista();
      }
      datos = await api('datos'); await pon('datos', datos); await pon('bajado', Date.now());
      for (const q of cola.filter(q => q.estado === 'enviado')) {
        if (datos.enviados.includes('app-' + q.id)) { q.estado = 'guardado'; continue; }
        const i = await api('registros/' + q.numero); if (i.rechazado) { q.estado = 'rechazado'; q.motivo = i.motivo; }
      }
      const viejo = M.iso(M.num(H()) - 60); cola = cola.filter(q => q.estado !== 'guardado' || q.reg.filas[0][0] >= viejo); await pon('cola', cola);
    } catch (e) {
      problema = e.message;
      // Acceso retirado: se borran los datos de la finca y se conserva lo que falta enviar.
      if (e instanceof SinAcceso) { conf = datos = null; await pon('conf', null); await pon('datos', null); ocupado = otra = false; calcular(); pintar(); return; }
    }
    ocupado = false; calcular(); estado(); pintarSiLista();
    if (otra) { otra = false; sincronizar(); } else programar();
  }
  let reloj; function programar() { clearTimeout(reloj); const espera = cola.some(q => q.estado === 'enviado' || q.estado === 'pendiente') ? 45e3 : 6e5; reloj = setTimeout(() => document.hidden || sincronizar(), espera); }

  function estado() {
    const p = cola.filter(q => q.estado === 'pendiente' && !q.demo).length, dias = datos ? M.num(H()) - M.num(datos.fecha) : 0;
    $('#senal').textContent = !conf || demo ? '' : ocupado ? 'Actualizando' : problema === 'Sin señal' ? 'Sin señal' : problema ? 'Revisar' : 'Al día';
    const rech = cola.filter(q => q.estado === 'rechazado').length, av = demo ? 'Datos inventados. Nada de esto se envía.' : problema && problema !== 'Sin señal' ? problema : rech ? `${rech} registro${rech > 1 ? 's' : ''} sin guardar. Véalo en Registros.` : conf && dias > 1 ? `Datos calculados hace ${dias} días.` : '';
    $('#franja').textContent = av; $('#franja').hidden = !av; $('#cuenta').textContent = p; $('#cuenta').hidden = !p;
  }

  // ---- Pantallas ----
  let filtro = '', tope = 50;
  const pantallas = {
    entrada() {
      const p = cola.filter(q => q.estado === 'pendiente' && !q.demo).length;
      return ['Riego en campo', `<p>Mida la humedad del suelo y vea de una vez cuándo, cuánto y cómo regar cada lote. Funciona sin señal.</p>${p && !conf ? `<p class="hecho">Hay ${p} registro${p > 1 ? 's' : ''} sin enviar en este teléfono. Se enviará${p > 1 ? 'n' : ''} al entrar.</p>` : ''}
        <form id="f">${directo ? '<label>Su nombre<input name="nombre" autocomplete="name" maxlength="60" required></label>' : ''}<label>${directo ? 'Clave' : 'Código'} de acceso <small>${directo ? 'La' : 'Lo'} entrega el encargado</small><input name="clave" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
        <p class="error" role="alert"></p><button class="b">Entrar</button></form><button class="b s" id="demo">Probar con datos inventados</button>
        <p class="m">La primera vez necesita señal.</p>`, v => {
        v.querySelector('#demo').onclick = () => { demo = true; calcular(); ir('#/'); };
        v.querySelector('#f').onsubmit = async e => { e.preventDefault(); const f = e.target, b = f.querySelector('button'), er = f.querySelector('.error'), clave = f.clave.value.trim(), nombre = f.nombre?.value.trim(); er.textContent = '';
          if (directo && !nombre) { er.textContent = 'Escriba su nombre.'; return; }
          b.disabled = true; b.textContent = 'Entrando';
          try { const c = { ...await api('yo', { clave, nombre }), clave }; await pon('conf', c); conf = c; problema = ''; navigator.storage?.persist?.(); ir('#/'); sincronizar(); }
          catch (x) { er.textContent = x.message === 'Sin señal' ? 'No hay señal. La primera entrada necesita internet.' : x.message; b.disabled = false; b.textContent = 'Entrar'; } };
      }];
    },
    lotes() {
      const orden = { hoy: 0, fecha: 1, sin: 2, agoste: 3, cosechado: 4 }, T = Object.entries(L).sort(([, a], [, b]) => (orden[a.estado] ?? 5) - (orden[b.estado] ?? 5) || (a.en ?? 0) - (b.en ?? 0) || a.lote.lote.localeCompare(b.lote.lote, 'es', { numeric: true })), hoy = T.filter(([, r]) => r.estado === 'hoy').length;
      if (!T.length) return ['Lotes', '<p class="res">Todavía no hay lotes</p><p>Aparecerán aquí cuando el encargado suba la base de producción.</p><button class="b s" id="act">Actualizar</button>', v => { v.querySelector('#act').onclick = sincronizar; }];
      return ['Lotes', `<p class="res">${hoy ? `${n(hoy)} de ${n(T.length)} lotes por regar hoy` : 'Ningún lote por regar hoy'}</p><input id="buscar" type="search" placeholder="Buscar lote o finca" aria-label="Buscar lote o finca" autocomplete="off" value="${esc(filtro)}"><ul class="l"></ul><button class="b s" id="mas">Mostrar más</button>`, v => {
        const i = v.querySelector('#buscar'), mas = v.querySelector('#mas');
        const pinta = () => { filtro = i.value; const q = filtro.trim() && D.id(filtro), F = q ? T.filter(([k, r]) => k.includes(q) || D.id(r.lote.finca || '').includes(q)).sort(([a], [b]) => b.startsWith(q) - a.startsWith(q)) : T;
          v.querySelector('ul').innerHTML = F.slice(0, tope).map(([k, r]) => `<li><a href="#/lote/${encodeURIComponent(k)}"><b>${esc(r.lote.lote)}</b><span class="e ${clase(r)}">${cuando(r)}</span><span class="m">${[r.lote.finca && 'Finca ' + r.lote.finca, sistema(r.lote), r.falta ? '' : `${n(r.disp)} % de agua`].filter(Boolean).map(esc).join(', ')}</span></a></li>`).join('') || '<li><span class="f">Ningún lote con ese nombre.</span></li>'; mas.hidden = F.length <= tope; };
        i.oninput = () => { tope = 50; pinta(); }; mas.onclick = () => { tope += 100; pinta(); }; pinta();
      }];
    },
    lote(k, hecho) {
      const r = lote(k); if (!r) return ['Lote', '<p>Ese lote ya no está en la base de producción.</p>'];
      const ficha = `<p class="m">${esc([r.lote.finca && 'Finca ' + r.lote.finca, sistema(r.lote), n(r.lote.area, 1) + ' ha'].filter(Boolean).join(', '))}. Última humedad: ${r.ultLec ? dma(r.ultLec) : 'ninguna'}.</p>`;
      const form = `<form id="f" novalidate><h2>${hecho ? 'Medir otra vez' : 'Humedad del suelo, en %'}</h2><div class="tres">${[20, 40, 80].map(p => `<label>A ${p} cm<input name="p${p}" inputmode="decimal" autocomplete="off" maxlength="6"></label>`).join('')}</div><p class="m">Deje vacía la profundidad que no midió.</p><p class="error" role="alert"></p><button class="b">Guardar y ver resultado</button></form>`;
      const ok = hecho ? `<p class="hecho" role="status">${demo ? 'Medición de prueba, no se envía.' : 'Humedad guardada. Se envía sola cuando haya señal.'}</p>` : '';
      return ['Lote ' + r.lote.lote, hecho ? ok + resultado(r) + ficha + form : ficha + form + '<h2>Resultado actual</h2>' + resultado(r), v => { v.querySelector('#f').onsubmit = e => guardar(e, k, r.lote.lote); }];
    },
    registros() {
      const T = { pendiente: ['Por enviar', 'pronto'], enviado: ['Enviado', 'bien'], guardado: ['Guardado', 'bien'], rechazado: ['No guardado', 'hoy'] }, L = cola.filter(q => !!q.demo === demo).reverse();
      return ['Registros', `${L.length ? `<ul class="l">${L.map(q => `<li><div class="f"><b>${esc(q.reg.filas[0][2])}</b><span class="e ${T[q.estado][1]}">${demo ? 'De prueba' : T[q.estado][0]}</span><span class="m">${q.reg.archivo === 'riegos' ? `Riego de ${q.reg.filas[0][3]} mm` : 'Humedad: ' + q.reg.filas.map(x => `${x[4]}${x[5] === 'kPa' ? ' kPa' : ' %'} a ${x[3]} cm`).join(', ')}. ${dma(q.reg.filas[0][0])}, ${q.reg.filas[0][1]}</span>${q.motivo ? `<span class="m error">${esc(q.motivo)}</span>` : ''}${q.estado === 'pendiente' || q.estado === 'rechazado' ? `<button class="b x" data-id="${q.id}">Borrar</button>` : ''}</div></li>`).join('')}</ul>` : '<p class="res">Sin registros</p><p>Abra un lote y anote su humedad.</p>'}${demo ? '' : '<button class="b s" id="act">Enviar y actualizar ahora</button><p class="m">Los registros se envían cuando la app está abierta y hay señal.</p>'}`, v => {
        const a = v.querySelector('#act'); if (a) a.onclick = sincronizar;
        for (const b of v.querySelectorAll('[data-id]')) b.onclick = async () => { if (b.textContent === 'Borrar') { b.textContent = 'Toque otra vez para borrar'; return; } if (ocupado) return; cola = cola.filter(q => q.id !== b.dataset.id); await pon('cola', cola); calcular(); estado(); pintar(); };
      }];
    },
    ajustes() {
      if (demo) return ['Ajustes', '<p>Está viendo datos inventados.</p><button class="b" id="salir">Salir de la prueba</button>', v => { v.querySelector('#salir').onclick = async () => { demo = false; cola = cola.filter(q => !q.demo); await pon('cola', cola); calcular(); ir('#/'); }; }];
      const p = cola.filter(q => q.estado === 'pendiente').length;
      return ['Ajustes', `${conf.admin ? '<a class="b" href="#/personas">Dar o quitar accesos</a>' : ''}<p>Entró como <b>${esc(conf.nombre)}</b>.</p><p>Datos calculados el ${datos ? dma(datos.fecha) : 'nunca'}.</p><button class="b x" id="salir">Salir y borrar los datos del teléfono</button><p class="m">${p ? `Tiene ${p} sin enviar: se perderían.` : 'Lo ya enviado no se borra.'}</p>`, v => {
        const s = v.querySelector('#salir');
        s.onclick = async () => { if (!s.dataset.ok) { s.dataset.ok = 1; s.textContent = 'Toque otra vez para confirmar'; return; } if (ocupado) return; await kv('readwrite', x => x.clear()); conf = datos = null; cola = []; problema = ''; calcular(); ir('#/'); };
      }];
    },
    personas() {
      if (!conf?.admin) return ['Accesos', '<p>Solo el encargado puede dar o quitar accesos.</p>'];
      return ['Accesos', `<form id="f"><label>Nombre de la persona<input name="nombre" autocomplete="off" maxlength="60" required></label><p class="error" role="alert"></p><button class="b">Crear su código</button></form><div id="nuevo" role="status"></div><h2>Personas con acceso</h2><div id="lista"><p class="m">Cargando</p></div>`, v => {
        const er = v.querySelector('.error'), caja = v.querySelector('#nuevo'); let L = [];
        const lista = () => { v.querySelector('#lista').innerHTML = L.length ? `<ul class="l">${L.map(p => `<li><div class="f"><b>${esc(p.nombre)}</b><span class="m">Desde el ${dma(p.alta)}</span><button class="b x" data-id="${p.id}">Quitar acceso</button></div></li>`).join('')}</ul><p class="m">Al quitar un acceso, el teléfono borra los datos la próxima vez que se conecte. Puede tardar un minuto.</p>` : '<p>Todavía nadie.</p>';
          for (const b of v.querySelectorAll('[data-id]')) b.onclick = async () => { if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Toque otra vez para quitarlo'; return; } b.disabled = true; er.textContent = ''; try { await api('personas/' + b.dataset.id, { metodo: 'DELETE' }); L = L.filter(p => p.id !== b.dataset.id); } catch (x) { er.textContent = x.message; } lista(); }; };
        api('personas').then(x => { L = x; lista(); }, x => { v.querySelector('#lista').innerHTML = `<p class="error">${esc(x.message)}</p>`; });
        v.querySelector('#f').onsubmit = async e => { e.preventDefault(); const f = e.target, b = f.querySelector('button'); er.textContent = ''; b.disabled = true;
          try { const p = await api('personas', { metodo: 'POST', cuerpo: { nombre: f.nombre.value } }), texto = `App de riego: ${location.origin}\nSu código: ${p.codigo}`; L.push(p); lista(); f.reset();
            caja.innerHTML = `<div class="hecho">Código de ${esc(p.nombre)}: <span class="cod">${p.codigo}</span><span class="m">Envíelo ahora: no se vuelve a mostrar.</span><button class="b" id="env">${navigator.share ? 'Enviar' : 'Copiar'}</button></div>`;
            caja.querySelector('#env').onclick = async x => { try { if (navigator.share) await navigator.share({ text: texto }); else { await navigator.clipboard.writeText(texto); x.target.textContent = 'Copiado'; } } catch {} };
          } catch (x) { er.textContent = x.message; } b.disabled = false; };
      }];
    }
  };
  // Cuándo, cuánto y cómo. Si no hay que regar o falta un dato, dice por qué.
  function resultado(r) {
    const fila = (t, h) => `<div><dt>${t}</dt><dd>${h}</dd></div>`, avisos = r.avisos?.length ? `<details><summary>Tome en cuenta (${r.avisos.length})</summary><ul class="n">${r.avisos.map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>` : '';
    if (r.falta) return `<dl class="r">${fila('Cuándo', '<b>No se puede calcular</b>')}${fila('Falta', esc(r.falta.join(', ')) + '. La base correspondiente se corrige en la PC.')}</dl>`;
    const a = Math.max(0, Math.min(100, r.disp)), t = Math.max(0, Math.min(100, r.umbralPct)), cos = r.lote.cosecha && dma(r.lote.cosecha);
    const barra = `<svg class="agua" viewBox="0 0 328 66" role="img" aria-label="Agua disponible ${n(r.disp)} %. Se riega al llegar a ${n(r.umbralPct)} %."><text x="0" y="13">Agua disponible: ${n(r.disp)} %</text><rect class="t" y="22" width="328" height="18" rx="4"/><rect class="v" y="22" width="${a * 3.28}" height="18" rx="4"/><line x1="${t * 3.28}" x2="${t * 3.28}" y1="18" y2="46"/><text x="${Math.max(60, Math.min(268, t * 3.28))}" y="61" text-anchor="middle">Regar en ${n(r.umbralPct)} %</text></svg>`;
    const est = r.climaEst ? `<p class="est">Clima estimado desde el ${dma(r.climaEst.ultimo)}. La lluvia sin lectura cuenta como 0 mm.</p>` : '';
    const no = { sin: `El agua alcanza para más de ${r.dias} días, si se mantiene el clima reciente.`, agoste: `Está en agoste: la cosecha prevista es el ${cos}.`, cosechado: `La cosecha prevista era el ${cos}. Si ya se cortó, ponga la fecha de corte nueva en la base de producción.` }[r.estado];
    if (no) return `${est}<dl class="r">${fila('Cuándo', `<b>${r.estado === 'sin' ? cuando(r) : 'No regar'}</b>`)}${fila('Por qué', no)}</dl>${barra}${avisos}`;
    return `${est}<dl class="r">${fila('Cuándo', `<b>${cuando(r)}</b>${r.estado === 'fecha' ? `<br>${dma(r.fecha)}` : ''}`)}${fila('Cuánto', `<b>${n(r.bruta)} mm</b><br>${n(r.m3)} m³ en el lote${r.horas ? `, ${n(r.horas, 1)} horas ${r.porPos ? 'por turno o posición' : 'en total'}` : ''}`)}${fila('Cómo', `<ul>${r.como.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`)}</dl>${barra}${avisos}`;
  }
  async function guardar(e, k, nombre) {
    e.preventDefault(); const f = e.target, b = f.querySelector('.b'), er = f.querySelector('.error'); er.textContent = ''; b.disabled = true;
    const id = [...crypto.getRandomValues(new Uint8Array(10))].map(x => x.toString(16).padStart(2, '0')).join('');
    try {
      const c = { Lote: nombre, 'Cómo midió': 'Sensor, % volumétrico', 'Lectura a 20 cm': f.p20.value, 'Lectura a 40 cm': f.p40.value, 'Lectura a 80 cm': f.p80.value, Fecha: dma(H()), Hora: hora() };
      const reg = Registro.validar({ ...c, 'Envío': id }, base().b.lotes, { f: H(), h: hora() });
      const nueva = [...cola, { id, campos: c, reg, estado: 'pendiente', ...(demo ? { demo: true } : {}) }]; await pon('cola', nueva); cola = nueva;
    } catch (x) { er.textContent = x.message || 'No se pudo guardar en el teléfono.'; b.disabled = false; return; }
    document.activeElement?.blur(); calcular(); hecho = k; pintar(); scrollTo(0, 0); $('#vista').focus({ preventScroll: true }); sincronizar();
  }
  let hecho = null;
  const ir = h => { if (location.hash === h) pintar(); else location.hash = h; };
  function pintar() {
    const [, p = '', k = ''] = location.hash.split('/'), dentro = conf || demo, clave = decodeURIComponent(k);
    const v = !dentro ? 'entrada' : ['lote', 'registros', 'ajustes', 'personas'].includes(p) ? p : 'lotes';
    if (v !== 'lote' || hecho !== clave) hecho = null;
    const [t, h, f] = pantallas[v](clave, hecho), m = $('#vista'); $('#titulo').textContent = t; m.innerHTML = h; f?.(m);
    // Donde se escribe, el menú taparía «Guardar» al abrirse el teclado.
    $('#nav').hidden = !dentro || ['lote', 'personas'].includes(v); $('#atras').hidden = !dentro || ['lotes', 'registros', 'ajustes'].includes(v);
    $('#atras').onclick = () => ir(v === 'personas' ? '#/ajustes' : '#/');
    document.querySelectorAll('nav a').forEach((a, i) => { const s = ['lotes', 'registros', 'ajustes'][i] === (v === 'lote' ? 'lotes' : v === 'personas' ? 'ajustes' : v); s ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    estado();
  }
  // Al llegar datos nuevos se repinta, salvo que la persona esté escribiendo.
  const pintarSiLista = () => { const p = location.hash.split('/')[1], escribe = [...document.querySelectorAll('#vista input')].some(i => i === document.activeElement || (p === 'lote' && i.value)); if (p !== 'personas' && !escribe && conf) { const y = scrollY; pintar(); scrollTo(0, y); } };
  addEventListener('hashchange', () => { pintar(); scrollTo(0, 0); $('#vista').focus({ preventScroll: true }); });
  addEventListener('online', sincronizar); document.addEventListener('visibilitychange', () => { if (!document.hidden) { calcular(); pintarSiLista(); sincronizar(); } });
  (async () => {
    try { [conf, datos, cola] = [await lee('conf') || null, await lee('datos') || null, (await lee('cola') || []).filter(q => !q.demo)]; } catch { problema = 'Este navegador no deja guardar datos. Ábrala fuera del modo privado.'; }
    calcular(); pintar(); sincronizar(); if (RIEGO.modo !== 'apk' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
