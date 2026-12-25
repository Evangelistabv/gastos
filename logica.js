// Lógica pura: sin DOM ni IndexedDB, para poder probarla de forma aislada.
// Todos los montos son enteros en centavos.

export const CATEGORIAS = [
  'Comida', 'Restaurantes', 'Súper', 'Transporte', 'Casa', 'Servicios',
  'Salud', 'Entretenimiento', 'Ropa', 'Educación', 'Tecnología', 'Otros',
  'Sin clasificar',
];
export const SIN_CLASIFICAR = 'Sin clasificar';
/** Lo que el usuario puede elegir: "Sin clasificar" solo marca lo que falta. */
export const CONCEPTOS = CATEGORIAS.filter((c) => c !== SIN_CLASIFICAR);
export const MAX_NOTA = 500;
export const MAX_CATEGORIA = 40;

// ---------- Montos ----------

/** Convierte texto ("1,234.5", "$80") a centavos. Lanza Error si no es válido. */
export function parsearMonto(texto) {
  const limpio = String(texto).trim().replace(/^\$\s*/, '');
  if (!limpio) throw new Error('Escribe un monto.');
  if (/^-/.test(limpio)) throw new Error('El monto debe ser mayor que cero.');
  const m = /^(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d+))?$/.exec(limpio);
  if (!m || (!m[1] && !m[2])) {
    throw new Error('Monto no válido. Usa punto para los centavos, por ejemplo 125.50.');
  }
  const entero = m[1].replace(/,/g, '').replace(/^0+/, '');
  const decimales = m[2] || '';
  if (decimales.length > 2) throw new Error('Usa como máximo 2 decimales.');
  if (entero.length > 9) throw new Error('El monto es demasiado grande.');
  // Se unen los dígitos como texto: nunca hay fracciones de por medio.
  const centavos = Number(entero + decimales.padEnd(2, '0'));
  if (centavos === 0) throw new Error('El monto debe ser mayor que cero.');
  return centavos;
}

/** 123450 -> "1234.50" (para inputs y CSV). */
export function centavosATexto(centavos) {
  const digitos = String(Math.abs(centavos)).padStart(3, '0');
  return (centavos < 0 ? '-' : '') + digitos.slice(0, -2) + '.' + digitos.slice(-2);
}

/** 123450 -> "$1,234.50" */
export function formatearMXN(centavos) {
  const [entero, dec] = centavosATexto(Math.abs(centavos)).split('.');
  return (centavos < 0 ? '-$' : '$') + entero.replace(/\B(?=(\d{3})+$)/g, ',') + '.' + dec;
}

// ---------- Fechas ('YYYY-MM-DD' local; meses 'YYYY-MM') ----------

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const dos = (n) => String(n).padStart(2, '0');

export function fechaLocal(d = new Date()) {
  return `${String(d.getFullYear()).padStart(4, '0')}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

export function esFechaValida(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (anio < 1900 || mes < 1 || mes > 12 || dia < 1) return false;
  return dia <= new Date(anio, mes, 0).getDate();
}

/** Número de día, para restar fechas sin que influya el horario de verano. */
export const numeroDia = (fecha) => Date.parse(`${fecha}T00:00:00Z`) / 86400000;

export const mesDe = (fecha) => fecha.slice(0, 7);

export function moverMes(mes, cantidad) {
  const [anio, m] = mes.split('-').map(Number);
  const total = anio * 12 + (m - 1) + cantidad;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${dos((total % 12) + 1)}`;
}

export function nombreMes(mes) {
  const [anio, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} de ${anio}`;
}

export const nombreMesCorto = (mes) => MESES[Number(mes.slice(5)) - 1].slice(0, 3);

export function nombreDia(fecha) {
  const [anio, m, d] = fecha.split('-').map(Number);
  return `${DIAS[new Date(anio, m - 1, d).getDay()]} ${d} de ${MESES[m - 1]}`;
}

// ---------- Movimientos de estados de cuenta ----------
// Un gasto manual solo tiene id, fecha, categoria, centavos y nota. Un movimiento
// importado agrega cuentaId, fechaCargo, descripcion, signo, tipo y marca.

export const TIPOS = {
  compra: 'Compra',
  mensualidad: 'Mensualidad',
  msi: 'Compra a meses',
  pago: 'Pago de tarjeta',
  abono: 'Abono o devolución',
  interes: 'Interés o comisión',
};
export const TIPOS_CUENTA = { credito: 'Crédito', debito: 'Débito' };
export const MAX_DESCRIPCION = 200;

/** Por qué un movimiento nunca es gasto, lo marque o no el usuario; '' si puede serlo. */
export function motivoFijo(g) {
  if (g.tipo === 'pago') return 'Pago de tarjeta';
  if (g.tipo === 'msi') return 'Compra a meses: solo cuentan sus mensualidades';
  if (g.signo === 'abono') return 'Abono o devolución';
  return '';
}

export function motivoNoCuenta(g) {
  if (motivoFijo(g)) return motivoFijo(g);
  if (g.marca === 'traspaso') return 'Traspaso entre mis cuentas';
  return g.marca ? 'Marcado como no gasto' : '';
}

export const cuentaComoGasto = (g) => !motivoNoCuenta(g);

/** Solo lo que cuenta como gasto necesita concepto. */
export const porClasificar = (g) => g.categoria === SIN_CLASIFICAR && cuentaComoGasto(g);

export const nombreCuenta = (c) => `${c.banco} · ${c.nombre}${c.ultimos4 ? ` ···${c.ultimos4}` : ''}`;

/** Con los últimos 4 dígitos el id es siempre el mismo, también en otro dispositivo. */
export function idDeCuenta({ banco, tipo, ultimos4 }) {
  if (!ultimos4) return `c${crearId()}`;
  return `c-${huella(simplificar(banco))}-${tipo}-${ultimos4}`;
}

/** Totales por banco de lo que cuenta como gasto; lo capturado a mano va aparte. */
export function resumirBancos(gastos, cuentas) {
  const porId = new Map(cuentas.map((c) => [c.id, c]));
  const bancos = new Map();
  for (const g of gastos.filter(cuentaComoGasto)) {
    const cuenta = porId.get(g.cuentaId);
    const nombre = cuenta?.banco ?? 'Sin cuenta (manual)';
    const b = bancos.get(nombre) ?? { banco: nombre, centavos: 0, cuentas: new Map() };
    b.centavos += g.centavos;
    if (cuenta) b.cuentas.set(cuenta.id, (b.cuentas.get(cuenta.id) || 0) + g.centavos);
    bancos.set(nombre, b);
  }
  return [...bancos.values()]
    .map((b) => ({
      ...b,
      cuentas: [...b.cuentas].map(([id, centavos]) => ({ nombre: nombreCuenta(porId.get(id)), centavos })),
    }))
    .sort((a, b) => b.centavos - a.centavos || a.banco.localeCompare(b.banco, 'es'));
}

// ---------- Totales y presupuesto ----------

/** Suma solo lo que cuenta como gasto. */
export function resumir(gastos) {
  const mapa = new Map();
  let total = 0;
  for (const g of gastos.filter(cuentaComoGasto)) {
    total += g.centavos;
    mapa.set(g.categoria, (mapa.get(g.categoria) || 0) + g.centavos);
  }
  const categorias = [...mapa]
    .map(([categoria, centavos]) => ({ categoria, centavos }))
    .sort((a, b) => b.centavos - a.centavos || a.categoria.localeCompare(b.categoria, 'es'));
  return { total, categorias };
}

/** Los gastos que suman el total de una categoría, del más reciente al más antiguo. */
export const gastosDeCategoria = (gastos, categoria) => gastos
  .filter((g) => g.categoria === categoria && cuentaComoGasto(g)).sort(compararGastos);

/** 'sin' | 'ok' | 'alerta' (>= 80 %) | 'excedido' (> 100 %). Solo compara enteros. */
export function estadoPresupuesto(total, presupuesto) {
  if (!presupuesto) return 'sin';
  if (total > presupuesto) return 'excedido';
  return total * 100 >= presupuesto * 80 ? 'alerta' : 'ok';
}

/** Porcentaje hacia abajo, para no mostrar "80 %" antes de llegar. */
export const porcentaje = (parte, todo) => (todo ? Math.floor((parte * 100) / todo) : 0);

// ---------- Gráfica de evolución ----------

function sumarPor(gastos, clave) {
  const sumas = new Map();
  for (const g of gastos.filter(cuentaComoGasto)) {
    sumas.set(clave(g), (sumas.get(clave(g)) || 0) + g.centavos);
  }
  return sumas;
}

/** [{ mes, centavos }] de los meses que terminan en `mes`; sin gastos valen 0. */
export function serieMensual(gastos, mes, cantidad = 6) {
  const sumas = sumarPor(gastos, (g) => mesDe(g.fecha));
  return Array.from({ length: cantidad }, (_, i) => {
    const m = moverMes(mes, i - cantidad + 1);
    return { mes: m, centavos: sumas.get(m) || 0 };
  });
}

/** [{ fecha, centavos }] de todos los días de `mes`. */
export function serieDiaria(gastos, mes) {
  const sumas = sumarPor(gastos, (g) => g.fecha);
  const [anio, m] = mes.split('-').map(Number);
  return Array.from({ length: new Date(anio, m, 0).getDate() }, (_, i) => {
    const fecha = `${mes}-${dos(i + 1)}`;
    return { fecha, centavos: sumas.get(fecha) || 0 };
  });
}

/**
 * [{ categoria, centavos }] de mayor a menor; suman el total. Si hay más de `maximo`,
 * la última junta las menores: { categoria: null, centavos, cuantas }.
 */
export function serieCategorias(gastos, maximo) {
  const { categorias } = resumir(gastos);
  if (categorias.length <= maximo) return categorias;
  const menores = categorias.slice(maximo - 1);
  return [...categorias.slice(0, maximo - 1), {
    categoria: null,
    centavos: menores.reduce((s, c) => s + c.centavos, 0),
    cuantas: menores.length,
  }];
}

/** Marcas redondas del eje, en centavos: de 0 a un tope que cubre `maximo`, máximo 5. */
export function marcasEje(maximo) {
  const pesos = Math.max(1, Math.ceil(maximo / 100));
  let paso;
  for (let base = 1; !paso; base *= 10) paso = [1, 2, 5].map((n) => n * base).find((p) => pesos <= p * 4);
  return Array.from({ length: Math.ceil(pesos / paso) + 1 }, (_, i) => i * paso * 100);
}

const separarMiles = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/** "$2,000", "$20 mil" o "$2 M", con la misma unidad en todo el eje. */
export function textoEje(centavos, tope) {
  const pesos = centavos / 100;
  if (!pesos) return '$0';
  if (tope >= 100000000) return `$${separarMiles(pesos / 1000000)} M`;
  if (tope >= 1000000) return `$${pesos / 1000} mil`;
  return `$${separarMiles(pesos)}`;
}

/** Monto breve para una etiqueta: exacto hasta $999.99 y en pesos cerrados después. */
export function formatearBreve(centavos) {
  if (centavos < 100000) return formatearMXN(centavos);
  if (centavos >= 1000000000) return `$${separarMiles(Math.round(centavos / 100000000))} M`;
  return `$${separarMiles(Math.round(centavos / 100))}`;
}

// ---------- Gastos ----------

export function crearId() {
  // El prefijo de tiempo permite ordenar por captura; empieza con letra para
  // que Excel no lo convierta en número.
  const azar = crypto.getRandomValues(new Uint32Array(2));
  return `g${Date.now().toString(36)}-${[...azar].map((n) => n.toString(36)).join('')}`;
}

/** Más reciente primero; dentro del mismo día, el último capturado primero. */
export function compararGastos(a, b) {
  if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

const CAMPOS = ['fecha', 'categoria', 'centavos', 'nota',
  'cuentaId', 'fechaCargo', 'descripcion', 'signo', 'tipo', 'marca'];

export const mismosDatos = (a, b) => CAMPOS.every((c) => (a[c] ?? '') === (b[c] ?? ''));

export const mismaCuenta = (a, b) => ['id', 'banco', 'nombre', 'tipo', 'ultimos4']
  .every((c) => (a[c] ?? '') === (b[c] ?? ''));

// ---------- CSV ----------

const COLUMNAS = ['id', 'fecha', 'categoria', 'monto', 'nota'];
// Vacías en los gastos manuales; los CSV de la versión 1 no las traen.
const COLUMNAS_BANCO = ['cuenta_id', 'banco', 'cuenta', 'tipo_cuenta', 'ultimos4',
  'fecha_cargo', 'descripcion', 'movimiento', 'tipo', 'marca'];
const TODAS = [...COLUMNAS, ...COLUMNAS_BANCO];

// Excel ejecuta como fórmula las celdas que empiezan con estos caracteres. Se
// antepone un apóstrofo; si el texto ya traía apóstrofos antes del carácter
// peligroso también se agrega uno, y así siempre se puede deshacer.
const PELIGROSO = /^'*[=+\-@＝＋－＠\t\r\n]/;
export const protegerCelda = (t) => (PELIGROSO.test(t) ? `'${t}` : t);
export const desprotegerCelda = (t) => (t[0] === "'" && PELIGROSO.test(t) ? t.slice(1) : t);

const escaparCelda = (t) => (/[",;\t\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

export function generarCSV(gastos, cuentas = []) {
  const porId = new Map(cuentas.map((c) => [c.id, c]));
  const filas = [...gastos].sort(compararGastos).map((g) => {
    const c = porId.get(g.cuentaId);
    return [
      g.id, g.fecha, protegerCelda(g.categoria), centavosATexto(g.centavos), protegerCelda(g.nota),
      ...(c ? [
        c.id, protegerCelda(c.banco), protegerCelda(c.nombre), c.tipo, c.ultimos4,
        g.fechaCargo, protegerCelda(g.descripcion), g.signo, g.tipo, g.marca,
      ] : COLUMNAS_BANCO.map(() => '')),
    ];
  });
  return '\uFEFF' + [TODAS, ...filas]
    .map((fila) => fila.map(escaparCelda).join(',') + '\r\n').join('');
}

/** UTF-8 y, si el archivo no lo es, la codificación con la que guarda Excel en Windows. */
export function decodificarCSV(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Devuelve [{ linea, celdas }]. Respeta comillas, separadores y saltos dentro de celdas. */
export function leerFilas(texto, separador = ',') {
  const filas = [];
  let celdas = [];
  let celda = '';
  let entreComillas = false;
  let linea = 1;
  let inicio = 1;
  const cerrarFila = () => {
    celdas.push(celda);
    if (celdas.some((c) => c !== '')) filas.push({ linea: inicio, celdas });
    celdas = [];
    celda = '';
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    const finDeLinea = c === '\n' || (c === '\r' && texto[i + 1] !== '\n');
    if (finDeLinea) linea++;
    if (entreComillas) {
      if (c !== '"') celda += c;
      else if (texto[i + 1] === '"') { celda += '"'; i++; }
      else entreComillas = false;
    } else if (c === '"' && celda === '') {
      entreComillas = true;
    } else if (c === separador) {
      celdas.push(celda);
      celda = '';
    } else if (finDeLinea) {
      cerrarFila();
      inicio = linea;
    } else if (c !== '\r') {
      celda += c;
    }
  }
  if (entreComillas) {
    throw new Error(`El archivo está incompleto o dañado: hay comillas sin cerrar desde la línea ${inicio}.`);
  }
  if (celda !== '' || celdas.length) cerrarFila();
  return filas;
}

export const simplificar = (t) => t.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Huella estable (cyrb53): reimportar lo mismo produce el mismo id y no lo duplica.
export function huella(texto) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const ID_VALIDO = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/** Lee las columnas de banco de una fila; null si es un gasto manual. */
function leerDatosDeBanco(leer, leerFecha) {
  if (COLUMNAS_BANCO.every((c) => !leer(c).trim())) return null;
  const texto = (c, max) => {
    const t = desprotegerCelda(leer(c)).trim();
    if (!t || t.length > max) throw new Error(`falta o no es válida la columna ${c}`);
    return t;
  };
  const opcion = (c, validas) => {
    const t = leer(c).trim();
    if (!validas.includes(t)) throw new Error(`falta o no es válida la columna ${c}`);
    return t;
  };
  let ultimos4 = leer('ultimos4').trim();
  if (ultimos4) ultimos4 = ultimos4.padStart(4, '0'); // Excel quita los ceros iniciales
  if (!/^(\d{4})?$/.test(ultimos4)) throw new Error('ultimos4 no válido');
  const id = leer('cuenta_id').trim();
  if (!ID_VALIDO.test(id)) throw new Error('cuenta_id no válido');
  return {
    cuenta: {
      id,
      banco: texto('banco', MAX_CATEGORIA),
      nombre: texto('cuenta', MAX_CATEGORIA),
      tipo: opcion('tipo_cuenta', Object.keys(TIPOS_CUENTA)),
      ultimos4,
    },
    datos: {
      cuentaId: id,
      fechaCargo: leerFecha('fecha_cargo'),
      descripcion: texto('descripcion', MAX_DESCRIPCION),
      signo: opcion('movimiento', ['cargo', 'abono']),
      tipo: opcion('tipo', Object.keys(TIPOS)),
      marca: opcion('marca', ['', 'traspaso', 'otro']),
    },
  };
}

/**
 * Valida un CSV completo. Lanza Error si el archivo no sirve; los problemas de
 * filas sueltas se devuelven en `errores` y no impiden importar las demás.
 */
export function interpretarCSV(texto) {
  const contenido = texto.replace(/^\uFEFF/, '');
  const encabezado = contenido.split(/[\r\n]/, 1)[0];
  const separador = !encabezado.includes(',') && encabezado.includes(';') ? ';' : ',';
  const filas = leerFilas(contenido, separador);
  if (!filas.length) throw new Error('El archivo está vacío.');

  const nombres = filas[0].celdas.map(simplificar);
  const pos = Object.fromEntries(TODAS.map((c) => [c, nombres.indexOf(c)]));
  const faltan = COLUMNAS.filter((c) => c !== 'id' && pos[c] === -1);
  if (faltan.length) throw new Error(`Faltan columnas en el archivo: ${faltan.join(', ')}.`);

  const datos = filas.slice(1);
  // Excel en español reescribe las fechas como día/mes/año. Si alguna solo tiene
  // sentido como mes/día, el orden es dudoso y no se adivina ninguna.
  const fechaConDiagonal = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
  const ordenDudoso = datos.some(({ celdas }) => [pos.fecha, pos.fecha_cargo].some((p) => {
    const m = fechaConDiagonal.exec((celdas[p] || '').trim());
    return m && Number(m[2]) > 12;
  }));

  const gastos = [];
  const cuentas = new Map();
  const errores = [];
  const vistos = new Set();
  const repeticiones = new Map();

  for (const { linea, celdas } of datos) {
    try {
      if (celdas.slice(nombres.length).some((c) => c !== '')) {
        throw new Error('tiene más columnas que el encabezado');
      }
      const leer = (c) => (pos[c] === -1 ? '' : celdas[pos[c]] ?? '');

      const leerFecha = (c) => {
        let fecha = leer(c).trim();
        const m = fechaConDiagonal.exec(fecha);
        if (m) {
          if (ordenDudoso) throw new Error('fecha ambigua; usa el formato AAAA-MM-DD');
          fecha = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        }
        if (!esFechaValida(fecha)) throw new Error('fecha no válida; usa el formato AAAA-MM-DD');
        return fecha;
      };
      const fecha = leerFecha('fecha');

      const escrita = desprotegerCelda(leer('categoria')).trim();
      if (!escrita) throw new Error('falta la categoría');
      if (escrita.length > MAX_CATEGORIA) throw new Error('la categoría es demasiado larga');
      const categoria = CATEGORIAS.find((c) => simplificar(c) === simplificar(escrita)) || escrita;

      const centavos = parsearMonto(leer('monto'));

      const nota = desprotegerCelda(leer('nota'));
      if (nota.length > MAX_NOTA) throw new Error(`la nota pasa de ${MAX_NOTA} caracteres`);

      const banco = leerDatosDeBanco(leer, leerFecha);

      let id = leer('id').trim();
      if (!id) {
        const base = JSON.stringify([fecha, categoria, centavos, nota,
          ...(banco ? Object.values(banco.datos) : [])]);
        const n = repeticiones.get(base) || 0;
        repeticiones.set(base, n + 1);
        id = `csv-${huella(`${base}#${n}`)}`;
      }
      if (!ID_VALIDO.test(id)) throw new Error('id no válido');
      if (vistos.has(id)) throw new Error('id repetido en el archivo');
      vistos.add(id);

      gastos.push({ id, fecha, categoria, centavos, nota, ...banco?.datos });
      if (banco && !cuentas.has(banco.cuenta.id)) cuentas.set(banco.cuenta.id, banco.cuenta);
    } catch (e) {
      errores.push({ linea, motivo: e.message });
    }
  }
  return { gastos, cuentas: [...cuentas.values()], errores };
}
