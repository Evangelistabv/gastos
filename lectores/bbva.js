// Estado de cuenta de tarjeta de crédito BBVA (PDF). Lógica pura: recibe renglones
// con posición y no sabe nada de pdf.js, para poder probarla con datos inventados.
import { MAX_DESCRIPCION, esFechaValida, formatearMXN, parsearMonto } from '../logica.js';

const TITULO_REGULARES = /^CARGOS\s*,\s*COMPRAS Y ABONOS REGULARES/i;
const TITULO_DIFERIDOS = /^COMPRAS Y CARGOS DIFERIDOS A MESES/i;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const FECHA = String.raw`\d{1,2}-[a-zA-Z]{3,4}-\d{4}`;
const MONTO = String.raw`\d[\d,]*\.\d{2}`;
const INICIO = new RegExp(`^(${FECHA})\\s+(${FECHA})\\s+(.+)$`);
const FINAL = new RegExp(`^(.*?)\\s*([+\\-−–])\\s*\\$\\s*(${MONTO})$`);

function leerFecha(texto) {
  const [dia, mes, anio] = texto.toLowerCase().split('-');
  const n = MESES.indexOf(mes.slice(0, 3)) + 1;
  const fecha = `${anio}-${String(n).padStart(2, '0')}-${dia.padStart(2, '0')}`;
  return esFechaValida(fecha) ? fecha : null;
}

const aCentavos = (texto) => (/[1-9]/.test(texto) ? parsearMonto(texto) : 0);

// La descripción forma parte de la identidad del movimiento: si se cambia esta
// limpieza, los estados ya importados dejarían de reconocerse como repetidos.
function limpiarDescripcion(texto) {
  return texto
    .replace(/\s*;\s*Tarjeta (Digital|Adicional|Titular|F[ií]sica)\s*\**\s*\d*/gi, '')
    // Nunca se guardan números de tarjeta, CLABE o teléfono completos.
    .replace(/\d(?:[ -]?\d){9,}/g, (n) => `***${n.replace(/\D/g, '').slice(-4)}`)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DESCRIPCION);
}

function tipoDe(signo, descripcion) {
  if (signo === 'abono') {
    return /\bPAGO (DE )?(TDC|TARJETA|T\.?D\.?C)|^(BMOVIL|SU PAGO|PAGO (SPEI|INTERBANCARIO|RECIBIDO|EN |POR |VENTANILLA|PRACTI))/i
      .test(descripcion) ? 'pago' : 'abono';
  }
  if (/\bA \d{1,2} M[SC]I\b/i.test(descripcion)) return 'msi';
  if (/^\d{1,2} DE \d{1,2}\b/i.test(descripcion)) return 'mensualidad';
  if (/^(INTERES(ES)?|COMISI[OÓ]N(ES)?|ANUALIDAD|IVA (DE |POR |S\/ ?)?(INTERES|COMISI)|PENALIZACI[OÓ]N|GASTOS? DE COBRANZA)/i
    .test(descripcion)) return 'interes';
  return 'compra';
}

const TOTAL = new RegExp(`Total (cargos|abonos)\\s*[+\\-−–]?\\s*\\$\\s*(${MONTO})`, 'i');
const SOLO_MONTO = new RegExp(`^[+\\-−–]\\s*\\$\\s*${MONTO}$`);
// Renglones que siguen a un movimiento pero no son parte de su descripción.
const ES_DETALLE = /\$|TIPO DE CAMBIO|^Descripci[oó]n del|^Capital$|^de promoci[oó]n/i;
const suma = (lista, filtro) => lista.filter(filtro).reduce((s, m) => s + m.centavos, 0);

function reconoce({ renglones }) {
  // Todos los bancos usan títulos parecidos, y otros estados pueden mencionar a
  // BBVA en un movimiento: se exige también su razón social.
  return renglones.some((r) => /BBVA M[EÉ]XICO\s*,?\s*S\.?\s?A/i.test(r.texto))
    && renglones.some((r) => TITULO_REGULARES.test(r.texto) || /Cargos regulares \(no a meses\)/i.test(r.texto));
}

function buscarUltimos4(renglones) {
  for (const patron of [
    /N[uú]mero de tarjeta:?\s*(?:[\d*x•]{4}[ -]?){3}(\d{4})\b/i,
    /Tarjeta titular:?\s*[\d*x•]*(\d{4})\b/i,
  ]) {
    for (const r of renglones) {
      const m = patron.exec(r.texto);
      if (m) return m[1];
    }
  }
  return '';
}

/** Monto de la carátula en centavos, o null. Puede llevar pegada la nota al pie ("1"). */
function buscarResumen(renglones, concepto) {
  const patron = new RegExp(`${concepto}\\s*\\d?\\s*[+\\-−–]\\s*\\$\\s*(${MONTO})`, 'i');
  for (const r of renglones) {
    const m = patron.exec(r.texto);
    if (m) return aCentavos(m[1]);
  }
  return null;
}

function leer({ renglones }) {
  const movimientos = [];
  const controles = [];
  const avisos = [];
  let ilegibles = 0;
  let enTabla = false;
  let huboTabla = false;
  let bloque = 0; // primer movimiento después de los últimos totales
  let abierto = null; // renglón con fechas cuyo texto puede seguir en el siguiente

  const cerrar = () => {
    if (!abierto) return;
    const { fecha, fechaCargo, texto, signo, monto } = abierto;
    abierto = null;
    const descripcion = limpiarDescripcion(texto);
    const centavos = monto ? aCentavos(monto) : 0;
    if (fecha && fechaCargo && descripcion && centavos) {
      movimientos.push({ fecha, fechaCargo, descripcion, centavos, signo, tipo: tipoDe(signo, descripcion) });
    } else {
      ilegibles++;
    }
  };
  const agregarTexto = (texto) => {
    const m = abierto.monto ? null : FINAL.exec(`${abierto.texto} ${texto}`.trim());
    if (m) {
      abierto.texto = m[1];
      abierto.signo = m[2] === '+' ? 'cargo' : 'abono';
      abierto.monto = m[3];
    } else {
      abierto.texto = `${abierto.texto} ${texto}`.trim();
    }
  };
  // Con varias tarjetas el total puede ser de una sola o de todas las anteriores.
  const comprobar = (nombre, signo, esperado) => {
    const deTarjeta = suma(movimientos.slice(bloque), (m) => m.signo === signo);
    const deTodas = suma(movimientos, (m) => m.signo === signo);
    controles.push({ nombre, esperado, leido: deTodas === esperado ? deTodas : deTarjeta });
  };

  for (const r of renglones) {
    if (TITULO_REGULARES.test(r.texto)) {
      cerrar();
      enTabla = true;
      huboTabla = true;
      continue;
    }
    if (TITULO_DIFERIDOS.test(r.texto)) {
      cerrar();
      enTabla = false;
      continue;
    }
    if (!enTabla) continue;

    const total = TOTAL.exec(r.texto);
    if (total) {
      cerrar();
      const esAbonos = /abonos/i.test(total[1]);
      comprobar(esAbonos ? 'Total abonos' : 'Total cargos', esAbonos ? 'abono' : 'cargo', aCentavos(total[2]));
      if (esAbonos) bloque = movimientos.length;
      continue;
    }

    const inicio = INICIO.exec(r.texto);
    if (inicio) {
      cerrar();
      abierto = {
        fecha: leerFecha(inicio[1]), fechaCargo: leerFecha(inicio[2]), texto: '',
        pagina: r.pagina, y: r.y, x: r.fragmentos[0].x,
      };
      agregarTexto(inicio[3]);
      continue;
    }

    // ¿Sigue el movimiento anterior? Solo si está justo debajo y en la columna
    // de la descripción; los pies y encabezados de página quedan fuera.
    if (!abierto) continue;
    const sigue = r.pagina === abierto.pagina && r.y - abierto.y <= 15
      && r.fragmentos[0].x > abierto.x + 60
      && (!ES_DETALLE.test(r.texto) || (!abierto.monto && SOLO_MONTO.test(r.texto)));
    if (sigue) {
      agregarTexto(r.texto);
      abierto.y = r.y;
    } else {
      cerrar();
    }
  }
  cerrar();

  if (!huboTabla || (!movimientos.length && !ilegibles)) {
    throw new Error('Es un estado de cuenta BBVA, pero no encontramos movimientos en él.');
  }

  if (!controles.length) avisos.push('El estado no muestra "Total cargos" ni "Total abonos" para comprobar la lectura.');
  else if (bloque < movimientos.length) avisos.push('Hay movimientos después del último total; revísalos con cuidado.');
  if (ilegibles) avisos.push(`No se pudieron leer ${ilegibles} renglones de la tabla de movimientos.`);

  // Segunda comprobación, contra el resumen de la carátula.
  const compras = suma(movimientos, (m) => m.tipo === 'compra');
  const intereses = suma(movimientos, (m) => m.tipo === 'interes');
  const contraResumen = (nombre, concepto, leido) => {
    const esperado = buscarResumen(renglones, concepto);
    if (esperado !== null) controles.push({ nombre: `Resumen: ${nombre}`, esperado, leido: leido(esperado) });
  };
  contraResumen('cargos regulares', 'Cargos regulares \\(no a meses\\)',
    (esperado) => (compras + intereses === esperado ? esperado : compras));
  contraResumen('mensualidades', 'Cargos compras a meses \\(capital\\)',
    () => suma(movimientos, (m) => m.tipo === 'mensualidad'));
  contraResumen('pagos y abonos', 'Pagos y abonos', () => suma(movimientos, (m) => m.signo === 'abono'));

  const cobrados = ['Monto de intereses', 'Monto de comisiones', 'IVA de intereses y comisiones']
    .reduce((s, c) => s + (buscarResumen(renglones, c) ?? 0), 0);
  if (cobrados > intereses) {
    avisos.push(`El resumen cobra ${formatearMXN(cobrados)} de intereses, comisiones e IVA, pero en la tabla`
      + ` solo aparecen ${formatearMXN(intereses)}. Registra la diferencia a mano.`);
  }

  return {
    banco: 'BBVA', tipoCuenta: 'credito', ultimos4: buscarUltimos4(renglones), movimientos, controles, avisos,
  };
}

export default { banco: 'BBVA', reconoce, leer };
