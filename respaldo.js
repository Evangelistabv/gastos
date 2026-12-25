// Respaldo completo en un archivo. Lógica pura: sin DOM ni IndexedDB.
import {
  ID_VALIDO, MAX_CATEGORIA, MAX_DESCRIPCION, MAX_NOTA, TIPOS, TIPOS_CUENTA,
  esFechaValida, huella, mismaCuenta, mismosDatos, numeroDia,
} from './logica.js';

const APP = 'gastos-pwa';
const FORMATO = 1; // súbelo si cambia el contenido; los anteriores se deben seguir leyendo
const DIAS_AVISO = 15;
const MAX_CENTAVOS = 99999999999;
const DE_BANCO = ['cuentaId', 'fechaCargo', 'descripcion', 'signo', 'tipo', 'marca'];

// ---------- Cuándo avisar ----------
// `estado`: { cambios, respaldados, inicio, fecha, pospuesto }. `cambios` cuenta las
// escrituras y `respaldados`, hasta cuál de ellas incluye el último archivo.

export const hayCambios = (estado) => Boolean(estado) && estado.cambios > estado.respaldados;

/** Días desde el último respaldo o, si nunca hubo, desde el primer dato. */
export const diasSinRespaldo = (estado, hoy) => numeroDia(hoy) - numeroDia(estado.fecha ?? estado.inicio);

export const tocaAvisar = (estado, hoy) => hayCambios(estado)
  && estado.pospuesto !== hoy && diasSinRespaldo(estado, hoy) >= DIAS_AVISO;

// ---------- Archivo ----------

const elegirCampos = (objeto, campos) => Object.fromEntries(campos.map((c) => [c, objeto[c]]));
const CAMPOS_GASTO = ['id', 'fecha', 'categoria', 'centavos', 'nota'];
const CAMPOS_CUENTA = ['id', 'banco', 'nombre', 'tipo', 'ultimos4'];
const soloGasto = (g) => elegirCampos(g, g.cuentaId ? [...CAMPOS_GASTO, ...DE_BANCO] : CAMPOS_GASTO);

/** `todo`: { gastos, cuentas, presupuesto, reglas, borrados }. */
export function generarRespaldo(todo, hoy) {
  const datos = {
    gastos: todo.gastos.map(soloGasto),
    cuentas: todo.cuentas.map((c) => elegirCampos(c, CAMPOS_CUENTA)),
    presupuesto: todo.presupuesto ?? null,
    reglas: todo.reglas.map((r) => elegirCampos(r, ['comercio', 'categoria'])),
    borrados: todo.borrados,
  };
  return JSON.stringify({ app: APP, formato: FORMATO, creado: hoy, huella: huella(JSON.stringify(datos)), datos });
}

const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const esTexto = (v, max, min = 1) => typeof v === 'string' && v.length <= max && v.length >= min;
const esId = (v) => typeof v === 'string' && ID_VALIDO.test(v);
const esMonto = (v) => Number.isInteger(v) && v > 0 && v <= MAX_CENTAVOS;
const esFecha = (v) => typeof v === 'string' && esFechaValida(v);
const esOpcion = (v, opciones) => typeof v === 'string' && opciones.includes(v);

const REVISION_GASTO = {
  id: esId,
  fecha: esFecha,
  categoria: (v) => esTexto(v, MAX_CATEGORIA),
  centavos: esMonto,
  nota: (v) => esTexto(v, MAX_NOTA, 0),
};
const REVISION_BANCO = {
  cuentaId: esId,
  fechaCargo: esFecha,
  descripcion: (v) => esTexto(v, MAX_DESCRIPCION),
  signo: (v) => esOpcion(v, ['cargo', 'abono']),
  tipo: (v) => esOpcion(v, Object.keys(TIPOS)),
  marca: (v) => esOpcion(v, ['', 'traspaso', 'otro']),
};
const REVISION_CUENTA = {
  id: esId,
  banco: (v) => esTexto(v, MAX_CATEGORIA),
  nombre: (v) => esTexto(v, MAX_CATEGORIA),
  tipo: (v) => esOpcion(v, Object.keys(TIPOS_CUENTA)),
  ultimos4: (v) => typeof v === 'string' && /^(\d{4})?$/.test(v),
};
const REVISION_REGLA = {
  comercio: (v) => esTexto(v, MAX_DESCRIPCION, 0),
  categoria: (v) => esTexto(v, MAX_CATEGORIA),
};

/** Copia solo los campos conocidos de cada elemento; lanza Error con el primero que falle. */
function revisarLista(lista, nombre, revisionDe, clave) {
  if (!Array.isArray(lista)) throw new Error(`El respaldo está dañado: falta la lista de ${nombre}.`);
  const vistos = new Set();
  return lista.map((elemento, i) => {
    const fallar = (que) => { throw new Error(`El respaldo está dañado: ${nombre}, elemento ${i + 1}: ${que}.`); };
    if (!esObjeto(elemento)) fallar('no es válido');
    const revision = revisionDe(elemento);
    for (const [campo, sirve] of Object.entries(revision)) if (!sirve(elemento[campo])) fallar(`${campo} no válido`);
    if (vistos.has(elemento[clave])) fallar(`${clave} repetido`);
    vistos.add(elemento[clave]);
    return elegirCampos(elemento, Object.keys(revision));
  });
}

/** Valida el archivo completo. Lanza Error si algo no sirve: nada se restaura a medias. */
export function interpretarRespaldo(texto) {
  let archivo;
  try {
    archivo = JSON.parse(texto.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('El archivo no es un respaldo de esta app o está incompleto.');
  }
  if (!esObjeto(archivo) || archivo.app !== APP) throw new Error('El archivo no es un respaldo de esta app.');
  if (!Number.isInteger(archivo.formato) || archivo.formato < 1) throw new Error('El respaldo está dañado: formato no válido.');
  if (archivo.formato > FORMATO) {
    throw new Error('Este respaldo se hizo con una versión más nueva de la app. Actualiza la app y vuelve a intentarlo.');
  }
  const { datos, creado } = archivo;
  if (!esObjeto(datos) || !esFecha(creado) || archivo.huella !== huella(JSON.stringify(datos))) {
    throw new Error('El respaldo está dañado o se modificó después de crearlo.');
  }
  const gastos = revisarLista(datos.gastos, 'gastos',
    (g) => (g.cuentaId === undefined ? REVISION_GASTO : { ...REVISION_GASTO, ...REVISION_BANCO }), 'id');
  const cuentas = revisarLista(datos.cuentas, 'cuentas', () => REVISION_CUENTA, 'id');
  const reglas = revisarLista(datos.reglas, 'conceptos aprendidos', () => REVISION_REGLA, 'comercio');
  if (datos.presupuesto !== null && !esMonto(datos.presupuesto)) throw new Error('El respaldo está dañado: presupuesto no válido.');
  if (!Array.isArray(datos.borrados) || !datos.borrados.every(esId)) throw new Error('El respaldo está dañado: lista de borrados no válida.');
  const ids = new Set(cuentas.map((c) => c.id));
  if (gastos.some((g) => g.cuentaId && !ids.has(g.cuentaId))) throw new Error('El respaldo está dañado: hay movimientos sin su cuenta.');
  return { creado, gastos, cuentas, reglas, presupuesto: datos.presupuesto, borrados: [...new Set(datos.borrados)] };
}

// ---------- Restaurar ----------

/** Separa lo que trae el respaldo en nuevo, distinto e igual a lo de este dispositivo. */
function separar(aqui, alla, clave, iguales) {
  const porClave = new Map(aqui.map((x) => [x[clave], x]));
  const nuevos = alla.filter((x) => !porClave.has(x[clave]));
  const comunes = alla.filter((x) => porClave.has(x[clave]));
  const distintos = comunes.filter((x) => !iguales(porClave.get(x[clave]), x));
  return { nuevos, distintos, iguales: comunes.length - distintos.length };
}

/** `actual` tiene la misma forma que lo que devuelve interpretarRespaldo. */
export function compararRespaldo(actual, respaldo) {
  const borradosAqui = new Set(actual.borrados);
  const borradosAlla = new Set(respaldo.borrados);
  const gastos = separar(actual.gastos, respaldo.gastos, 'id', mismosDatos);
  let presupuesto = 'distinto';
  if (respaldo.presupuesto === null) presupuesto = 'ninguno';
  else if (!actual.presupuesto) presupuesto = 'nuevo';
  else if (actual.presupuesto === respaldo.presupuesto) presupuesto = 'igual';
  return {
    gastos: { ...gastos, nuevos: gastos.nuevos.filter((g) => !borradosAqui.has(g.id)) },
    borradosAqui: gastos.nuevos.filter((g) => borradosAqui.has(g.id)), // no reviven sin preguntar
    borradosAlla: actual.gastos.filter((g) => borradosAlla.has(g.id)).length, // se conservan
    cuentas: separar(actual.cuentas, respaldo.cuentas, 'id', mismaCuenta),
    reglas: separar(actual.reglas, respaldo.reglas, 'comercio', (a, b) => a.categoria === b.categoria),
    presupuesto,
  };
}

/** Lo que hay que escribir para combinar. `cambia` es false si no hay nada que hacer. */
export function combinarRespaldo(actual, respaldo, { usarRespaldo = false, revivir = false } = {}) {
  const c = compararRespaldo(actual, respaldo);
  const elegir = ({ nuevos, distintos }) => [...nuevos, ...(usarRespaldo ? distintos : [])];
  const gastos = [...elegir(c.gastos), ...(revivir ? c.borradosAqui : [])];
  const cuentas = elegir(c.cuentas);
  const reglas = elegir(c.reglas);
  const usaPresupuesto = c.presupuesto === 'nuevo' || (c.presupuesto === 'distinto' && usarRespaldo);
  // Un gasto que existe no se anota como borrado.
  const omitir = new Set([...actual.borrados, ...actual.gastos.map((g) => g.id), ...gastos.map((g) => g.id)]);
  const borrados = respaldo.borrados.filter((id) => !omitir.has(id));
  return {
    gastos,
    cuentas,
    reglas,
    presupuesto: usaPresupuesto ? respaldo.presupuesto : null,
    borrados,
    cambia: Boolean(gastos.length || cuentas.length || reglas.length || borrados.length || usaPresupuesto),
  };
}
