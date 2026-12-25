// Acceso a IndexedDB. Cada escritura se da por buena hasta que termina su transacción.
import { fechaLocal, mismaCuenta, mismosDatos, porClasificar } from './logica.js';
import { combinarRespaldo } from './respaldo.js';

const NOMBRE = 'gastos-pwa';
const VERSION = 2;
let conexion = null;

function abrir() {
  if (!conexion) {
    conexion = new Promise((resolver, rechazar) => {
      const r = indexedDB.open(NOMBRE, VERSION);
      // Cada versión solo agrega almacenes: los datos anteriores no se tocan.
      r.onupgradeneeded = ({ oldVersion }) => {
        const db = r.result;
        if (oldVersion < 1) {
          db.createObjectStore('gastos', { keyPath: 'id' }).createIndex('fecha', 'fecha');
          db.createObjectStore('ajustes'); // presupuesto y respaldo
        }
        if (oldVersion < 2) {
          db.createObjectStore('cuentas', { keyPath: 'id' });
          db.createObjectStore('reglas', { keyPath: 'comercio' });
          // Ids de gastos que el usuario borró.
          db.createObjectStore('borrados', { keyPath: 'id' });
        }
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); conexion = null; };
        db.onclose = () => { conexion = null; };
        resolver(db);
      };
      r.onerror = () => rechazar(r.error);
    });
    conexion.catch(() => { conexion = null; });
  }
  return conexion;
}

/** Ejecuta `accion(...almacenes)` en una transacción y resuelve al confirmarse. */
async function transaccion(almacenes, modo, accion) {
  const db = await abrir();
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(almacenes, modo);
    tx.onabort = () => rechazar(tx.error || new Error('No se pudieron guardar los datos.'));
    let resultado;
    try {
      resultado = accion(...[almacenes].flat().map((a) => tx.objectStore(a)));
    } catch (e) {
      rechazar(e);
      tx.abort(); // sin esto se confirmaría lo escrito antes del error
      return;
    }
    tx.oncomplete = () => resolver(resultado instanceof IDBRequest ? resultado.result : resultado);
  });
}

// ---------- Cambios sin respaldar ----------

const nuevoEstado = () => ({ cambios: 0, respaldados: 0, inicio: fechaLocal(), fecha: null, pospuesto: null });

/**
 * Devuelve `anotar()`, que registra en la misma transacción que hubo un cambio. Se
 * puede llamar varias veces: cuenta una.
 */
function anotador(ajustes) {
  let anotado = false;
  return () => {
    if (anotado) return;
    anotado = true;
    const r = ajustes.get('respaldo');
    r.onsuccess = () => {
      const estado = r.result ?? nuevoEstado();
      ajustes.put({ ...estado, cambios: estado.cambios + 1 }, 'respaldo');
    };
  };
}

/** Anota el cambio solo si lo que se va a guardar es distinto de lo que hay. */
function guardarSiCambia(almacen, valor, iguales, anotar) {
  const r = almacen.get(valor[almacen.keyPath]);
  r.onsuccess = () => {
    if (r.result && iguales(r.result, valor)) return;
    almacen.put(valor);
    anotar();
  };
}
const mismaRegla = (a, b) => a.categoria === b.categoria;

// ---------- Gastos ----------

export const todosLosGastos = () => transaccion('gastos', 'readonly', (s) => s.getAll());

/** `regla` ({ comercio, categoria }) es opcional: el concepto que hay que recordar. */
export const guardarGasto = (gasto, regla) => transaccion(['gastos', 'reglas', 'ajustes'], 'readwrite',
  (gastos, reglas, ajustes) => {
    const anotar = anotador(ajustes);
    guardarSiCambia(gastos, gasto, mismosDatos, anotar);
    if (regla) guardarSiCambia(reglas, regla, mismaRegla, anotar);
  });

/**
 * Todo o nada. `cambios`: [{ id, categoria }]. Si un gasto se borró o se clasificó
 * mientras tanto en otra pestaña, se respeta. Devuelve { clasificados }.
 */
export const clasificarGastos = (cambios, nuevasReglas) => transaccion(['gastos', 'reglas', 'ajustes'], 'readwrite',
  (gastos, reglas, ajustes) => {
    const anotar = anotador(ajustes);
    const resultado = { clasificados: 0 };
    for (const regla of nuevasReglas) guardarSiCambia(reglas, regla, mismaRegla, anotar);
    for (const { id, categoria } of cambios) {
      const r = gastos.get(id);
      r.onsuccess = () => {
        if (!r.result || !porClasificar(r.result)) return;
        gastos.put({ ...r.result, categoria });
        anotar();
        resultado.clasificados++;
      };
    }
    return resultado;
  });

/** Queda el id, para no revivirlo sin preguntar al reimportar o restaurar. */
export const borrarGasto = (id) => transaccion(['gastos', 'borrados', 'ajustes'], 'readwrite',
  (gastos, borrados, ajustes) => {
    const r = gastos.getKey(id);
    r.onsuccess = () => {
      if (r.result === undefined) return;
      gastos.delete(id);
      borrados.put({ id });
      anotador(ajustes)();
    };
  });

// ---------- Presupuesto ----------

export const leerPresupuesto = () => transaccion('ajustes', 'readonly', (s) => s.get('presupuesto'));

/** `null` quita el presupuesto. */
export const guardarPresupuesto = (centavos) => transaccion('ajustes', 'readwrite', (ajustes) => {
  const r = ajustes.get('presupuesto');
  r.onsuccess = () => {
    if ((r.result ?? null) === centavos) return;
    if (centavos === null) ajustes.delete('presupuesto');
    else ajustes.put(centavos, 'presupuesto');
    anotador(ajustes)();
  };
});

// ---------- Cuentas, reglas y estados de cuenta ----------

export const leerCuentas = () => transaccion('cuentas', 'readonly', (s) => s.getAll());

export const guardarCuenta = (cuenta) => transaccion(['cuentas', 'ajustes'], 'readwrite',
  (cuentas, ajustes) => guardarSiCambia(cuentas, cuenta, mismaCuenta, anotador(ajustes)));

/** Devuelve { borrada }: una cuenta con movimientos no se borra. */
export const borrarCuenta = (id) => transaccion(['cuentas', 'gastos', 'ajustes'], 'readwrite',
  (cuentas, gastos, ajustes) => {
    const resultado = { borrada: false };
    const r = gastos.getAll();
    r.onsuccess = () => {
      if (r.result.some((g) => g.cuentaId === id)) return;
      cuentas.delete(id);
      anotador(ajustes)();
      resultado.borrada = true;
    };
    return resultado;
  });

export const leerReglas = () => transaccion('reglas', 'readonly', (s) => s.getAll());

export const leerBorrados = () => transaccion('borrados', 'readonly', (s) => s.getAllKeys());

/** Todo o nada. Un movimiento que ya existe nunca se sobrescribe. */
export const guardarEstadoDeCuenta = (cuenta, movimientos, nuevasReglas) => transaccion(
  ['cuentas', 'gastos', 'reglas', 'borrados', 'ajustes'], 'readwrite',
  (cuentas, gastos, reglas, borrados, ajustes) => {
    const anotar = anotador(ajustes);
    const resultado = { agregados: 0, yaEstaban: 0 };
    guardarSiCambia(cuentas, cuenta, mismaCuenta, anotar);
    for (const regla of nuevasReglas) guardarSiCambia(reglas, regla, mismaRegla, anotar);
    for (const m of movimientos) {
      const r = gastos.getKey(m.id);
      r.onsuccess = () => {
        if (r.result !== undefined) {
          resultado.yaEstaban++;
          return;
        }
        gastos.add(m);
        borrados.delete(m.id);
        anotar();
        resultado.agregados++;
      };
    }
    return resultado;
  },
);

// ---------- CSV ----------

/** Todo o nada: si falla una escritura, la transacción completa se revierte. */
export const importarGastos = (lista, listaCuentas = []) => transaccion(
  ['gastos', 'cuentas', 'borrados', 'ajustes'], 'readwrite',
  (gastos, cuentas, borrados, ajustes) => {
    const anotar = anotador(ajustes);
    const cuenta = { agregados: 0, actualizados: 0, sinCambios: 0 };
    for (const c of listaCuentas) {
      const r = cuentas.getKey(c.id);
      r.onsuccess = () => {
        if (r.result !== undefined) return;
        cuentas.put(c);
        anotar();
      };
    }
    for (const g of lista) {
      const r = gastos.get(g.id);
      r.onsuccess = () => {
        if (r.result && mismosDatos(r.result, g)) {
          cuenta.sinCambios++;
          return;
        }
        if (r.result) cuenta.actualizados++;
        else cuenta.agregados++;
        gastos.put(g);
        borrados.delete(g.id);
        anotar();
      };
    }
    return cuenta;
  },
);

// ---------- Respaldo ----------

const TODOS = ['gastos', 'cuentas', 'reglas', 'borrados', 'ajustes'];

/** Lee todo en una sola transacción y llama a `listo(todo)` al tenerlo completo. */
function reunir([gastos, cuentas, reglas, borrados, ajustes], listo = () => {}) {
  const todo = {};
  const leer = (nombre, solicitud) => {
    solicitud.onsuccess = () => {
      todo[nombre] = solicitud.result;
      if (nombre === 'estado') listo(todo); // las solicitudes terminan en orden
    };
  };
  leer('gastos', gastos.getAll());
  leer('cuentas', cuentas.getAll());
  leer('reglas', reglas.getAll());
  leer('borrados', borrados.getAllKeys());
  leer('presupuesto', ajustes.get('presupuesto'));
  leer('estado', ajustes.get('respaldo'));
  return todo;
}

/** { gastos, cuentas, reglas, borrados, presupuesto, estado } del mismo instante. */
export const leerTodo = () => transaccion(TODOS, 'readonly', (...almacenes) => reunir(almacenes));

export const leerEstadoRespaldo = () => transaccion('ajustes', 'readonly', (s) => s.get('respaldo'));

/** Quien ya tenía datos antes de existir el respaldo empieza a contar hoy. */
export const prepararRespaldo = () => transaccion(TODOS, 'readwrite', (...almacenes) => {
  reunir(almacenes, (todo) => {
    const hayDatos = todo.gastos.length || todo.cuentas.length || todo.reglas.length || todo.presupuesto;
    if (!todo.estado && hayDatos) anotador(almacenes.at(-1))();
  });
});

const cambiarEstado = (cambio) => transaccion('ajustes', 'readwrite', (ajustes) => {
  const r = ajustes.get('respaldo');
  r.onsuccess = () => {
    const estado = r.result ?? nuevoEstado();
    ajustes.put({ ...estado, ...cambio(estado) }, 'respaldo');
  };
});

/** `incluidos`: los cambios que había al crear el archivo; lo posterior sigue pendiente. */
export const registrarRespaldo = (incluidos) => cambiarEstado(({ respaldados }) => ({
  fecha: fechaLocal(), respaldados: Math.max(respaldados, incluidos), pospuesto: null,
}));

export const posponerRespaldo = () => cambiarEstado(() => ({ pospuesto: fechaLocal() }));

/** Todo o nada. Combina un respaldo ya validado con lo que haya en este momento. */
export const restaurarRespaldo = (respaldo, opciones) => transaccion(TODOS, 'readwrite', (...almacenes) => {
  const [gastos, cuentas, reglas, borrados, ajustes] = almacenes;
  const resultado = { gastos: 0 };
  reunir(almacenes, (todo) => {
    const plan = combinarRespaldo(todo, respaldo, opciones);
    if (!plan.cambia) return;
    for (const c of plan.cuentas) cuentas.put(c);
    for (const r of plan.reglas) reglas.put(r);
    for (const id of plan.borrados) borrados.put({ id });
    for (const g of plan.gastos) {
      gastos.put(g);
      borrados.delete(g.id);
    }
    if (plan.presupuesto) ajustes.put(plan.presupuesto, 'presupuesto');
    resultado.gastos = plan.gastos.length;
    anotador(ajustes)();
  });
  return resultado;
});
