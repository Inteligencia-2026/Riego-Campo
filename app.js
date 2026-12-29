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

  let conf = null, datos = null, cola = [], demo = false, R = {}, problema = '', ocupado = false, otra = false;
  const base = () => demo ? { b: D.ejemplo(H()), parametros: {}, enviados: [], fecha: H() } : datos;

  function calcular() {
    const d = base(); if (!d) { R = {}; return; }
    const b = { ...d.b, riegos: [...d.b.riegos], lecturas: [...d.b.lecturas] };
    for (const q of cola) if (!!q.demo === demo && q.estado !== 'rechazado' && !d.enviados.includes('app-' + q.id)) { const x = Registro.aCalculo(q.reg); b[x.base].push(x.dato); }
    R = D.calcular(b, d.parametros, H());
  }
  const cuando = r => r.falta ? 'Faltan datos' : { hoy: 'Regar hoy', fecha: r.en === 1 ? 'Regar mañana' : `Regar en ${r.en} días`, sin: `Sin riego en ${r.dias} días`, agoste: 'No regar: agoste', cosechado: 'Cosecha cumplida' }[r.estado];
  const clase = r => r.estado === 'hoy' ? 'hoy' : r.estado === 'fecha' ? (r.en <= 3 ? 'pronto' : 'bien') : r.estado === 'sin' ? 'bien' : '';

  // ---- Servidor (servidor/index.mjs) ----
  class SinAcceso extends Error {}
  async function api(ruta, { metodo = 'GET', cuerpo, clave = conf.clave, nombre = conf?.nombre } = {}) {
    let estado, o; const c = new AbortController(), t = setTimeout(() => c.abort(), 25000);
    try {
      if (directo) ({ estado, o } = await GitHub(ruta, { metodo, cuerpo, clave, nombre, signal: c.signal }));
      else { const r = await fetch('/api/' + ruta, { method: metodo, cache: 'no-store', signal: c.signal, headers: { authorization: 'Bearer ' + clave }, body: cuerpo && JSON.stringify(cuerpo) }); estado = r.status; o = await r.json(); }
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
  let filtro = '';
  const pantallas = {
    entrada() {
      const p = cola.filter(q => q.estado === 'pendiente' && !q.demo).length;
      return ['Riego en campo', `<p>Registre la humedad del suelo y los riegos, y vea cuándo y cuánto regar cada lote. Funciona sin señal.</p>${p && !conf ? `<p class="hecho">Hay ${p} registro${p > 1 ? 's' : ''} sin enviar en este teléfono. Se enviará${p > 1 ? 'n' : ''} al entrar.</p>` : ''}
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
      const orden = { hoy: 0, fecha: 1, sin: 2, agoste: 3, cosechado: 4 }, L = Object.entries(R).sort(([, a], [, b]) => (orden[a.estado] ?? 5) - (orden[b.estado] ?? 5) || (a.en ?? 0) - (b.en ?? 0) || a.lote.lote.localeCompare(b.lote.lote, 'es', { numeric: true })), hoy = L.filter(([, r]) => r.estado === 'hoy').length;
      if (!L.length) return ['Lotes', '<p class="res">Todavía no hay lotes</p><p>Aparecerán aquí cuando el encargado suba la base de producción.</p><button class="b s" id="act">Actualizar</button>', v => { v.querySelector('#act').onclick = sincronizar; }];
      return ['Lotes', `<p class="res">${hoy ? `${hoy} de ${L.length} lotes por regar hoy` : 'Ningún lote por regar hoy'}</p><input id="buscar" type="search" placeholder="Buscar lote o finca" aria-label="Buscar lote o finca" autocomplete="off" value="${esc(filtro)}"><ul class="l"></ul>`, v => {
        const i = v.querySelector('#buscar'), pinta = () => { const q = D.id(i.value || ' ').replace(/^x$/, ''); filtro = i.value; const Q = filtro.trim() ? q : ''; const F = L.filter(([k, r]) => k.includes(Q) || D.id(r.lote.finca || '').includes(Q));
          v.querySelector('ul').innerHTML = F.map(([k, r]) => `<li><a href="#/lote/${encodeURIComponent(k)}"><b>${esc(r.lote.lote)}</b><span class="e ${clase(r)}">${cuando(r)}</span><span class="m">${[r.lote.finca, r.sis?.n, r.falta ? '' : `${n(r.disp)} % de agua`].filter(Boolean).map(esc).join(', ')}</span></a></li>`).join('') || '<li><span class="f">Ningún lote con ese nombre.</span></li>'; };
        i.oninput = pinta; pinta();
      }];
    },
    lote(k, hecho) {
      const r = R[k]; if (!r) return ['Lote', '<p>Ese lote ya no está en la base de producción.</p>'];
      const u = encodeURIComponent(k), bot = `<a class="b" href="#/humedad/${u}">Registrar humedad</a><a class="b s" href="#/riego/${u}">Registrar riego</a>`;
      const ok = hecho ? `<p class="hecho" role="status">${demo ? 'Registro de prueba, no se envía.' : 'Registro guardado en el teléfono. Se envía solo cuando haya señal.'} Este es el resultado:</p>` : '';
      if (r.falta) return ['Lote ' + r.lote.lote, `${ok}<p class="res">Faltan datos</p><p>Para calcular este lote falta: ${esc(r.falta.join(', '))}.</p>${bot}`];
      const a = Math.max(0, Math.min(100, r.disp)), t = Math.max(0, Math.min(100, r.umbralPct));
      return ['Lote ' + r.lote.lote, `${ok}<p class="res">${cuando(r)}${r.estado === 'fecha' ? `, el ${dma(r.fecha).slice(0, 5)}` : ''}</p>
        <svg class="agua" viewBox="0 0 328 66" role="img" aria-label="Agua disponible ${n(r.disp)} %. Se riega al llegar a ${n(r.umbralPct)} %."><text x="0" y="13">Agua disponible: ${n(r.disp)} %</text><rect class="t" y="22" width="328" height="18" rx="4"/><rect class="v" y="22" width="${a * 3.28}" height="18" rx="4"/><line x1="${t * 3.28}" x2="${t * 3.28}" y1="18" y2="46"/><text x="${Math.max(60, Math.min(268, t * 3.28))}" y="61" text-anchor="middle">Regar en ${n(r.umbralPct)} %</text></svg>
        ${r.m3 ? `<dl><div><dt>Lámina bruta</dt><dd>${n(r.bruta)} mm</dd></div><div><dt>Volumen</dt><dd>${n(r.m3)} m³</dd></div>${r.horas ? `<div><dt>${r.porPos ? 'Por turno' : 'Tiempo total'}</dt><dd>${n(r.horas, 1)} h</dd></div>` : ''}</dl><h2>Cómo regar</h2><ul class="n">${r.como.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
        ${bot}<p class="m">Última lectura de humedad: ${r.ultLec ? dma(r.ultLec) : 'ninguna'}. ${esc([r.lote.finca, r.sis.n, n(r.lote.area, 1) + ' ha'].filter(Boolean).join(', '))}.</p>
        ${r.avisos.length ? `<h2>Tome en cuenta</h2><ul class="n">${r.avisos.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}`];
    },
    humedad(k) {
      return formulario(k, 'Humedad de suelo', `<fieldset><legend>Cómo midió</legend><div class="op"><label><input type="radio" name="met" value="Sensor, % volumétrico" checked><span>Sensor, %</span></label><label><input type="radio" name="met" value="Tensiómetro, kPa"><span>Tensiómetro, kPa</span></label></div></fieldset>
        <div class="tres">${[20, 50, 80].map(p => `<label>A ${p} cm<input name="p${p}" inputmode="decimal" autocomplete="off" maxlength="7"></label>`).join('')}</div><p class="m">Deje vacía la profundidad que no midió.</p>`,
        f => ({ 'Cómo midió': f.met.value, 'Lectura a 20 cm': f.p20.value, 'Lectura a 50 cm': f.p50.value, 'Lectura a 80 cm': f.p80.value }));
    },
    riego(k) {
      const cau = R[k]?.lote.caudal > 0, U = [['mm brutos', 'mm'], ['m³ en el lote', 'm³'], ...(cau ? [['horas de riego', 'Horas']] : [])];
      return formulario(k, 'Riego aplicado', `<label>Cantidad<input name="cant" inputmode="decimal" autocomplete="off" maxlength="9"></label><fieldset><legend>Unidad</legend><div class="op">${U.map(([v, t], i) => `<label><input type="radio" name="uni" value="${v}"${i ? '' : ' checked'}><span>${t}</span></label>`).join('')}</div></fieldset>${cau ? '' : '<p class="m">Este lote no tiene caudal cargado, por eso no se puede anotar en horas.</p>'}`,
        f => ({ Cantidad: f.cant.value, Unidad: f.uni.value }));
    },
    registros() {
      const T = { pendiente: ['Por enviar', 'pronto'], enviado: ['Enviado', 'bien'], guardado: ['Guardado', 'bien'], rechazado: ['No guardado', 'hoy'] }, L = cola.filter(q => !!q.demo === demo).reverse();
      return ['Registros', `${L.length ? `<ul class="l">${L.map(q => `<li><div class="f"><b>${esc(q.reg.filas[0][2])}</b><span class="e ${T[q.estado][1]}">${demo ? 'De prueba' : T[q.estado][0]}</span><span class="m">${q.reg.archivo === 'riegos' ? `Riego de ${q.reg.filas[0][3]} mm` : 'Humedad: ' + q.reg.filas.map(x => `${x[4]}${x[5] === 'kPa' ? ' kPa' : ' %'} a ${x[3]} cm`).join(', ')}. ${dma(q.reg.filas[0][0])}, ${q.reg.filas[0][1]}</span>${q.motivo ? `<span class="m error">${esc(q.motivo)}</span>` : ''}${q.estado === 'pendiente' || q.estado === 'rechazado' ? `<button class="b x" data-id="${q.id}">Borrar</button>` : ''}</div></li>`).join('')}</ul>` : '<p class="res">Sin registros</p><p>Abra un lote y anote una lectura de humedad o un riego.</p>'}${demo ? '' : '<button class="b s" id="act">Enviar y actualizar ahora</button><p class="m">Los registros se envían cuando la app está abierta y hay señal.</p>'}`, v => {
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
  function formulario(k, titulo, campos, toma) {
    const r = R[k]; if (!r) return [titulo, '<p>Ese lote ya no está en la base de producción.</p>'];
    return [titulo, `<p>Lote <b>${esc(r.lote.lote)}</b></p><form id="f" novalidate>${campos}<div class="dos"><label>Fecha<input name="fecha" type="date" max="${H()}" value="${H()}"></label><label>Hora<input name="hora" type="time" value="${hora()}"></label></div><p class="error" role="alert"></p><button class="b">Guardar y ver resultado</button></form>`, v => {
      v.querySelector('#f').onsubmit = async e => { e.preventDefault(); const f = e.target, b = f.querySelector('.b'), er = f.querySelector('.error'); er.textContent = ''; b.disabled = true;
        const id = [...crypto.getRandomValues(new Uint8Array(10))].map(x => x.toString(16).padStart(2, '0')).join('');
        try {
          if (!f.fecha.value || !f.hora.value) throw new Error('Ponga la fecha y la hora.');
          const c = { Lote: r.lote.lote, ...toma(f), Fecha: dma(f.fecha.value), Hora: f.hora.value.slice(0, 5) };
          if (f.fecha.value === H() && f.hora.value > hora()) throw new Error('La hora todavía no llega. Revísela.');
          const reg = Registro.validar({ ...c, 'Envío': id }, base().b.lotes, { f: H(), h: hora() });
          const nueva = [...cola, { id, campos: c, reg, estado: 'pendiente', ...(demo ? { demo: true } : {}) }]; await pon('cola', nueva); cola = nueva;
        } catch (x) { er.textContent = x.message || 'No se pudo guardar en el teléfono.'; b.disabled = false; return; }
        calcular(); estado(); hecho = k; history.replaceState(null, '', '#/lote/' + encodeURIComponent(k)); pintar(); sincronizar(); };
    }];
  }
  let hecho = null;
  const ir = h => { if (location.hash === h) pintar(); else location.hash = h; };
  function pintar() {
    const [, p = '', k = ''] = location.hash.split('/'), dentro = conf || demo, clave = decodeURIComponent(k);
    const v = !dentro ? 'entrada' : ['lote', 'humedad', 'riego', 'registros', 'ajustes', 'personas'].includes(p) ? p : 'lotes';
    if (v !== 'lote' || hecho !== clave) hecho = null;
    const [t, h, f] = pantallas[v](clave, hecho), m = $('#vista'); $('#titulo').textContent = t; m.innerHTML = h; f?.(m);
    // En los formularios el menú taparía «Guardar» al abrirse el teclado.
    $('#nav').hidden = !dentro || ['humedad', 'riego', 'personas'].includes(v); $('#atras').hidden = !dentro || ['lotes', 'registros', 'ajustes'].includes(v);
    $('#atras').onclick = () => ir(v === 'lote' ? '#/' : v === 'personas' ? '#/ajustes' : '#/lote/' + k);
    document.querySelectorAll('nav a').forEach((a, i) => { const s = ['lotes', 'registros', 'ajustes'][i] === (['lote', 'humedad', 'riego'].includes(v) ? 'lotes' : v === 'personas' ? 'ajustes' : v); s ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    estado();
  }
  // Al llegar datos nuevos se repinta, salvo que la persona esté escribiendo.
  const pintarSiLista = () => { const a = document.activeElement, p = location.hash.split('/')[1]; if (!['humedad', 'riego', 'personas'].includes(p) && !(a && a.id === 'buscar') && conf) { const y = scrollY; pintar(); scrollTo(0, y); } };
  addEventListener('hashchange', () => { pintar(); scrollTo(0, 0); $('#vista').focus({ preventScroll: true }); });
  addEventListener('online', sincronizar); document.addEventListener('visibilitychange', () => { if (!document.hidden) { calcular(); pintarSiLista(); sincronizar(); } });
  (async () => {
    try { [conf, datos, cola] = [await lee('conf') || null, await lee('datos') || null, (await lee('cola') || []).filter(q => !q.demo)]; } catch { problema = 'Este navegador no deja guardar datos. Ábrala fuera del modo privado.'; }
    calcular(); pintar(); sincronizar(); if (RIEGO.modo !== 'apk' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
