// Estado de cuenta de DiDi Card (tarjeta de crédito, PDF). Lógica pura: recibe
// renglones con posición, para poder probarla con datos inventados.
import { MAX_DESCRIPCION, esFechaValida, formatearMXN, parsearMonto, simplificar } from '../logica.js';
import { agruparRenglones } from './archivo-pdf.js';

// El título comparte renglón con "Unidades: MXN$".
const titulo = (texto) => new RegExp(`^${texto}\\s*(\\(|Unidades\\b|$)`, 'i');
const SECCIONES = {
  resumen: titulo('Resumen del estado de cuenta'),
  compras: titulo('Compras y retiros de efectivo'),
  intereses: titulo('Intereses y comisiones'),
  pagos: titulo('Pagos, reembolsos y otros ajustes'),
  diferidos: titulo('Pagos diferidos y mensualidades sin intereses'),
};
const NOMBRES = {
  compras: 'compras y retiros', intereses: 'intereses y comisiones', pagos: 'pagos y ajustes', diferidos: 'mensualidades',
};
const RESUMEN = {
  anterior: 'Saldo al corte del per[ií]odo anterior',
  pagos: 'Pagos y reembolsos del per[ií]odo actual',
  ajustes: 'Ajustes',
  movimientos: 'Movimientos',
  retiros: 'Retiros de efectivo',
  diferidos: 'Pagos diferidos pendientes y MSI del per[ií]odo',
  comisiones: 'Comisiones',
  intereses: 'Intereses',
  iva: 'IVA',
  saldo: 'Saldo de este per[ií]odo',
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const NUMERO = String.raw`\d[\d,]*\.\d{2}`;
const MONTO = `([+\\-−–]?)\\s*\\$?\\s*(${NUMERO})`;
const FILA = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?!\d)\s*(.*)$/;
// En las compras el signo debe ir pegado: un comercio puede terminar en guion.
const FINAL = new RegExp(`^(|.*?\\s)([+\\-−–]?)\\$?(${NUMERO})$`);
const DIFERIDO = new RegExp(`^(|.*?\\s)\\+?\\$?(${NUMERO})\\s.*?(\\d{1,2})\\s+de\\s+(\\d{1,2})\\s+\\+?\\$?(${NUMERO})$`, 'i');
const TOTAL = new RegExp(`^(?:Total\\b.*?)?(?:${NUMERO}\\s+)*${MONTO}$`, 'i');
const SOLO_DATOS = new RegExp(`^(?:(?:[+\\-−–]?\\s*\\$?\\s*${NUMERO}%?|\\d{1,2} de \\d{1,2})(?:\\s+|$))+$`, 'i');
const ES_MONTO = new RegExp(`^\\s*${MONTO}\\s*$`);
const SUFIJO_MSI = /\s*\(\s*MSI\s*\)\s*$/i;

const MISMO_RENGLON = 6; // puntos: un dato puede quedar algo arriba o abajo de su renglón
const INTERLINEA = 14; // entre los dos renglones de un comercio largo

function aCentavos(signo, texto) {
  let centavos = 0;
  try {
    if (/[1-9]/.test(texto)) centavos = parsearMonto(texto);
  } catch { /* 0: el renglón se cuenta como ilegible */ }
  return /[-−–]/.test(signo) ? -centavos : centavos;
}

function armarFecha(dia, mes, anio) {
  const fecha = `${anio}-${String(mes).padStart(2, '0')}-${dia.padStart(2, '0')}`;
  return esFechaValida(fecha) ? fecha : null;
}

// La descripción forma parte de la identidad del movimiento: si se cambia esta
// limpieza, los estados ya importados dejarían de reconocerse como repetidos.
const limpiar = (texto) => texto
  .replace(/\d(?:[ -]?\d){9,}/g, '***') // nunca se guardan números de tarjeta, contrato o teléfono
  .replace(/\s+/g, ' ')
  .slice(0, MAX_DESCRIPCION - 12) // deja lugar para "02 DE 03 " o " (MSI)"
  .trim();

function reconoce({ renglones }) {
  // Otro banco puede mencionar al emisor en un movimiento: esos renglones no valen.
  return renglones.some((r) => /Regigold/i.test(r.texto) && !FILA.test(r.texto))
    && renglones.some((r) => SECCIONES.compras.test(r.texto) || SECCIONES.pagos.test(r.texto));
}

function leerCorte(texto) {
  const m = /Fecha de corte:?\s*(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?[\s-]+(\d{4})/i.exec(texto);
  return m && armarFecha(m[1], MESES.indexOf(m[2].toLowerCase()) + 1, m[3]);
}

function buscarUltimos4(texto) {
  for (const cual of ['f[ií]sica', 'digital']) {
    const m = new RegExp(`N[uú]mero de tarjeta ${cual}:?\\s*(?:[\\d*x•]{4}[ -]?)*?(\\d{4})(?!\\d)`, 'i').exec(texto);
    if (m) return m[1];
  }
  return '';
}

const unir = (fragmentos, { pagina, y }) => agruparRenglones(fragmentos.map((f) => ({ ...f, y })), pagina)[0];
const cerca = (a, b) => a.pagina === b.pagina && Math.abs(a.y - b.y) <= MISMO_RENGLON;

/** Montos del resumen con signo, en centavos; null los que no se encuentran. */
function leerResumen(renglones) {
  const buscar = (etiqueta) => {
    const conMonto = new RegExp(`(?:^|\\s)${etiqueta}\\s*${MONTO}`);
    const sola = new RegExp(`(?:^|\\s)${etiqueta}$`);
    for (const r of renglones) {
      const m = conMonto.exec(r.texto) ?? (sola.test(r.texto) && renglones
        .filter((o) => cerca(o, r) && ES_MONTO.test(o.texto))
        .sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))
        .map((o) => ES_MONTO.exec(o.texto))[0]);
      if (m) return aCentavos(m[1], m[2]);
    }
    return null;
  };
  return Object.fromEntries(Object.entries(RESUMEN).map(([clave, etiqueta]) => [clave, buscar(etiqueta)]));
}

/** Filas con fecha de una sección, con su comercio completo, y el total de la sección. */
function leerTabla(clave, renglones) {
  const patron = clave === 'diferidos' ? DIFERIDO : FINAL;
  const contenido = (r) => {
    let texto = FILA.exec(r.texto)[4];
    if (clave !== 'diferidos') texto = texto.replace(/^[*•\s]*\d{4}(?=\s|$)\s*/, ''); // dígitos de la tarjeta
    if (clave === 'pagos') texto = texto.replace(new RegExp(`([+\\-−–])\\s+(?=\\$?${NUMERO}$)`), '$1');
    return patron.exec(texto);
  };

  // Primero, los datos que quedaron en un renglón aparte vuelven con su fecha.
  const lista = [...renglones];
  const datosDe = (r) => (SOLO_DATOS.test(r.texto) ? r.fragmentos : r.fragmentos.filter((f) => SOLO_DATOS.test(f.texto.trim())));
  for (let i = 0; i < lista.length; i++) {
    while (FILA.test(lista[i].texto) && !contenido(lista[i])) {
      const j = [i - 1, i + 1].find((n) => lista[n] && cerca(lista[n], lista[i])
        && !FILA.test(lista[n].texto) && datosDe(lista[n]).length);
      if (j === undefined) break;
      const datos = datosDe(lista[j]);
      const resto = lista[j].fragmentos.filter((f) => !datos.includes(f));
      lista[i] = unir([...lista[i].fragmentos, ...datos], lista[i]);
      lista.splice(j, 1, ...(resto.length ? [unir(resto, lista[j])] : []));
      if (j < i && !resto.length) i--;
    }
  }

  // El total va solo; puede estar en la página siguiente. Ahí termina la tabla.
  const fin = lista.findIndex((r) => TOTAL.test(r.texto));
  const total = fin < 0 ? null : aCentavos(...TOTAL.exec(lista[fin].texto).slice(1));
  const tabla = fin < 0 ? lista : lista.slice(0, fin);
  const fuera = lista.slice(tabla.length).filter((r) => FILA.test(r.texto)).length;

  const filas = tabla.map((r) => {
    if (!FILA.test(r.texto)) return null;
    const m = contenido(r);
    const [, dia, mes, anio] = FILA.exec(r.texto);
    return {
      m, fecha: armarFecha(dia, mes, anio), comercio: m?.[1].trim() ?? '', antes: '', esPago: false,
      pagina: r.pagina, y: r.y, ultimaY: r.y,
      izquierda: r.fragmentos[0].x + r.fragmentos[0].ancho,
      derecha: r.fragmentos.find((f) => ES_MONTO.test(f.texto))?.x ?? 0,
    };
  });
  tabla.forEach((r, i) => {
    if (filas[i]) return;
    const arriba = filas.slice(0, i).findLast((f) => f?.pagina === r.pagina);
    const abajo = filas.slice(i).find((f) => f?.pagina === r.pagina);
    if (/Gracias por tu/i.test(r.texto) && arriba && r.y - arriba.y <= 2 * INTERLINEA) arriba.esPago = true;
    // Solo lo que está entre la fecha y el monto es parte del comercio.
    const parte = (f) => unir(r.fragmentos.filter((p) => p.x >= f.izquierda && p.x + p.ancho <= f.derecha), r)?.texto ?? '';
    const alSiguiente = abajo && !abajo.comercio && abajo.y - r.y <= INTERLINEA
      && (!arriba || abajo.y - r.y < r.y - arriba.ultimaY);
    if (alSiguiente) {
      abajo.antes = parte(abajo); // el más cercano; los de más arriba son encabezados
    } else if (arriba && r.y - arriba.ultimaY <= INTERLINEA && parte(arriba)) {
      arriba.comercio += ` ${parte(arriba)}`;
      arriba.ultimaY = r.y;
    }
  });
  return { filas: filas.filter(Boolean), total, fuera };
}

const claveComercio = (texto) => simplificar(texto).replace(/[^a-z0-9ñ]/g, '');

/**
 * Las compras pasadas a meses se vuelven informativas ('msi') para que solo cuenten sus
 * mensualidades. Normalmente cada una trae su ajuste "(MSI)" y su mensualidad 1.
 */
function marcarCompras(compras, ajustes, primeras, avisos) {
  const mismoComercio = (a, b) => claveComercio(a.comercio) === claveComercio(b.comercio);
  const exacta = (a, b) => a.fecha === b.fecha && mismoComercio(a, b);
  const buscar = (lista, x, ...criterios) => {
    for (const criterio of criterios) {
      const c = lista.find((o) => o.centavos === x.centavos && criterio(o, x));
      if (c) return c;
    }
    return undefined;
  };
  const texto = (x) => `${x.comercio}, ${formatearMXN(x.centavos)}`;
  const marcar = (compra, x) => {
    compra.mov.tipo = 'msi';
    if (!exacta(compra, x)) {
      avisos.push(`Tomamos como compra a meses ${texto(compra)}, aunque no coincide del todo con ${texto(x)}. Revísala.`);
    }
  };
  const libres = () => compras.filter((c) => c.mov.tipo === 'compra');
  const mismaFecha = (o, x) => o.fecha === x.fecha;
  const sueltos = [];

  // Las coincidencias exactas van primero para que una dudosa no les quite su compra.
  const pendientes = ajustes.filter((a) => {
    const c = buscar(libres(), a, exacta);
    if (c) marcar(c, a);
    return !c;
  });
  for (const a of pendientes) {
    const c = buscar(libres(), a, (o, x) => mismoComercio(o, x) && o.fecha <= x.fecha, mismaFecha);
    if (c) marcar(c, a);
    else sueltos.push(a);
  }

  const conAjuste = [...compras.filter((c) => c.mov.tipo === 'msi'), ...sueltos];
  const sinAjuste = primeras.filter((p) => {
    const c = buscar(conAjuste, p, exacta, mismoComercio, mismaFecha);
    if (c) conAjuste.splice(conAjuste.indexOf(c), 1);
    return !c;
  });
  for (const p of sinAjuste) {
    const c = buscar(libres(), p, exacta, mismaFecha);
    if (c) {
      c.mov.tipo = 'msi';
      avisos.push(`${texto(c)} aparece a meses, pero sin su ajuste "(MSI)". Solo contarán sus mensualidades; revísala.`);
    } else {
      sueltos.push(p);
    }
  }
  for (const x of sueltos) {
    avisos.push(`No encontramos en este estado la compra a meses ${texto(x)}. Si ya la guardaste completa`
      + ' como gasto, márcala como "No: otro motivo" para no contarla dos veces.');
  }
}

function leer({ renglones }) {
  const texto = renglones.map((r) => r.texto).join('\n');
  const corte = leerCorte(texto);
  if (!corte) {
    throw new Error('Es un estado de cuenta DiDi, pero no pudimos leer su fecha de corte. Sin ella no se sabe a qué mes van las mensualidades.');
  }

  const partes = {};
  let actual = null;
  for (const r of renglones) {
    const nueva = Object.keys(SECCIONES).find((s) => SECCIONES[s].test(r.texto));
    if (nueva) {
      actual = nueva;
      partes[actual] ??= [];
    } else if (actual) {
      partes[actual].push(r);
    }
  }

  const movimientos = [];
  const controles = [];
  const avisos = [];
  const compras = [];
  const ajustes = [];
  const primeras = [];
  const sumas = { compras: 0, intereses: 0, pagos: 0, diferidos: 0 }; // con signo
  let ilegibles = (partes.resumen ?? []).filter((r) => FILA.test(r.texto)).length;
  let cargosEnPagos = 0;

  for (const clave of Object.keys(sumas)) {
    const { filas, total, fuera } = leerTabla(clave, partes[clave] ?? []);
    ilegibles += fuera;
    for (const f of filas) {
      const monto = !f.m ? 0 : clave === 'diferidos' ? aCentavos('', f.m[5]) : aCentavos(f.m[2], f.m[3]);
      const comercio = limpiar(`${f.antes} ${f.comercio}`);
      const esAjuste = clave === 'pagos' && monto < 0 && SUFIJO_MSI.test(comercio);
      const nombre = comercio.replace(SUFIJO_MSI, '');
      const centavos = Math.abs(monto);
      const dato = { fecha: f.fecha, comercio: nombre, centavos };
      const mov = {
        fecha: f.fecha, fechaCargo: f.fecha, descripcion: nombre, centavos, signo: monto < 0 ? 'abono' : 'cargo', tipo: 'compra',
      };
      let valida = f.fecha && nombre && centavos;
      if (clave === 'diferidos' && valida) {
        const [numero, de] = [Number(f.m[3]), Number(f.m[4])];
        valida = numero >= 1 && numero <= de;
        const dos = (n) => String(n).padStart(2, '0');
        // Lleva la fecha de corte: la original es la misma en todas las mensualidades.
        Object.assign(mov, {
          fecha: corte, fechaCargo: corte, tipo: 'mensualidad', descripcion: `${dos(numero)} DE ${dos(de)} ${nombre}`,
        });
        if (valida && numero === 1) primeras.push({ ...dato, centavos: aCentavos('', f.m[2]) });
      }
      if (!valida) {
        ilegibles++;
        continue;
      }
      if (esAjuste) {
        // Informativo: solo cancela la compra completa. No es una devolución.
        Object.assign(mov, { tipo: 'msi', descripcion: `${nombre} (MSI)` });
        ajustes.push(dato);
      } else if (mov.signo === 'abono') {
        mov.tipo = clave === 'pagos' && (f.esPago || /^(PAGAR|(SU )?PAGO)\b/i.test(nombre)) ? 'pago' : 'abono';
      } else if (clave === 'intereses') {
        mov.tipo = 'interes';
      } else if (clave === 'compras') {
        compras.push({ ...dato, mov });
      } else if (clave === 'pagos') {
        cargosEnPagos++;
      }
      sumas[clave] += monto;
      movimientos.push(mov);
    }
    if (total !== null) {
      controles.push({ nombre: `Total de ${NOMBRES[clave]}`, esperado: Math.abs(total), leido: Math.abs(sumas[clave]) });
    } else if (filas.length && clave !== 'diferidos') {
      avisos.push(`No encontramos el total de ${NOMBRES[clave]} para comprobar la lectura.`);
    }
  }
  if (!movimientos.length && !ilegibles) {
    throw new Error('Es un estado de cuenta DiDi, pero no encontramos movimientos en él.');
  }

  marcarCompras(compras, ajustes, primeras, avisos);
  if (ilegibles) {
    avisos.push(ilegibles === 1 ? 'No se pudo leer 1 renglón con fecha.' : `No se pudieron leer ${ilegibles} renglones con fecha.`);
  }
  if (cargosEnPagos) avisos.push(`Hay ${cargosEnPagos} con monto a cargo entre los pagos y ajustes; revisa si son gasto.`);

  // Segunda comprobación, contra el resumen.
  const r = leerResumen(partes.resumen ?? []);
  const completo = !Object.values(r).includes(null);
  if (!completo) avisos.push('No se pudo leer completo el resumen del estado de cuenta para comprobar las sumas.');
  const contraResumen = (nombre, claves, leido) => {
    if (claves.some((c) => r[c] === null)) return;
    controles.push({ nombre: `Resumen: ${nombre}`, esperado: claves.reduce((s, c) => s + r[c], 0), leido });
  };
  contraResumen('compras y retiros', ['movimientos', 'retiros'], sumas.compras);
  const enAjustes = -ajustes.reduce((s, a) => s + a.centavos, 0);
  if (r.ajustes === enAjustes) {
    contraResumen('pagos y reembolsos', ['pagos'], sumas.pagos - enAjustes);
    contraResumen('ajustes', ['ajustes'], enAjustes);
  } else { // hay otros ajustes, y la tabla no los distingue de los reembolsos
    contraResumen('pagos, reembolsos y ajustes', ['pagos', 'ajustes'], sumas.pagos);
  }
  contraResumen('mensualidades', ['diferidos'], sumas.diferidos);
  const cobrados = (r.comisiones ?? 0) + (r.intereses ?? 0) + (r.iva ?? 0);
  if (cobrados > sumas.intereses) {
    avisos.push(`El resumen cobra ${formatearMXN(cobrados)} de intereses, comisiones e IVA, pero en la tabla`
      + ` solo aparecen ${formatearMXN(sumas.intereses)}. Registra la diferencia a mano.`);
  } else {
    contraResumen('intereses, comisiones e IVA', ['comisiones', 'intereses', 'iva'], sumas.intereses);
  }
  if (completo) {
    const { saldo, ...conceptos } = r;
    contraResumen('saldo de este periodo', ['saldo'], Object.values(conceptos).reduce((s, c) => s + c, 0));
  }

  return { banco: 'DiDi', tipoCuenta: 'credito', ultimos4: buscarUltimos4(texto), movimientos, controles, avisos };
}

export default { banco: 'DiDi', reconoce, leer };
