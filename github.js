// Versión de prueba en GitHub Pages: sin servidor, el teléfono habla con GitHub usando la clave de la persona.
// Contesta lo mismo que servidor/index.mjs, para que app.js no cambie al migrar.
(() => {
  const limpio = s => String(s ?? '').replace(/[\r\n#<>@`]/g, ' ').trim().slice(0, 80);
  async function gh(ruta, clave, { metodo = 'GET', cuerpo, crudo, signal } = {}) {
    const r = await fetch(`https://api.github.com/repos/${RIEGO.repo}/${ruta}`, { method: metodo, cache: crudo ? 'no-cache' : 'no-store', signal, headers: { authorization: 'Bearer ' + clave, accept: crudo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }, body: cuerpo && JSON.stringify(cuerpo) });
    if (r.ok) return { estado: r.status, o: await r.json() };
    const espera = r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0');
    return { estado: r.status === 401 ? 401 : 502, o: { error: r.status === 401 ? 'La clave venció, fue retirada o está mal escrita.' : espera ? 'GitHub pidió esperar unos minutos.' : r.status === 403 || r.status === 404 ? (metodo === 'POST' ? 'La clave no tiene permiso para enviar registros. Avise al encargado.' : 'La clave no puede leer los datos, o todavía no se han calculado. Avise al encargado.') : `GitHub respondió ${r.status}. Se intentará de nuevo.` } };
  }
  const bien = r => r.estado < 400;
  self.GitHub = async (ruta, { metodo, cuerpo, clave, nombre, signal }) => {
    const datos = () => gh('contents/resultados/movil.json', clave, { crudo: true, signal });
    if (ruta === 'datos') return datos();
    if (ruta === 'yo') { const r = await datos(); return bien(r) ? { estado: 200, o: { nombre: limpio(nombre), admin: false } } : r; }
    if (ruta === 'registros' && metodo === 'POST') {
      const c = { ...cuerpo.campos, 'Registró': nombre, 'Envío': cuerpo.envio };
      const r = await gh('issues', clave, { metodo, signal, cuerpo: { title: cuerpo.campos.Cantidad !== undefined ? '[Campo] Riego aplicado' : '[Campo] Humedad de suelo', body: Object.entries(c).map(([k, v]) => `### ${k}\n\n${limpio(v) || '_No response_'}`).join('\n\n') } });
      return bien(r) ? { estado: 201, o: { numero: r.o.number } } : r;
    }
    const n = ruta.split('/')[1], i = await gh('issues/' + n, clave, { signal }); if (!bien(i)) return i;
    if (i.o.state !== 'closed' || i.o.state_reason !== 'not_planned') return { estado: 200, o: { rechazado: false } };
    const c = await gh(`issues/${n}/comments`, clave, { signal }); return bien(c) ? { estado: 200, o: { rechazado: true, motivo: String(c.o.at(-1)?.body || 'GitHub no aceptó el registro.').split('\n')[0] } } : c;
  };
})();
