// Acceso a IndexedDB. Cada escritura se da por buena hasta que termina su transacción.
import { mismosDatos, porClasificar } from './logica.js';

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
          db.createObjectStore('ajustes');
        }
        if (oldVersion < 2) {
          db.createObjectStore('cuentas', { keyPath: 'id' });
          db.createObjectStore('reglas', { keyPath: 'comercio' });
          // Ids de movimientos importados que el usuario borró.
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

// ---------- Gastos ----------


export const todosLosGastos = () => transaccion('gastos', 'readonly', (s) => s.getAll());

/** `regla` ({ comercio, categoria }) es opcional: el concepto que hay que recordar. */
export const guardarGasto = (gasto, regla) => transaccion(['gastos', 'reglas'], 'readwrite',
  (gastos, reglas) => {
    gastos.put(gasto);
    if (regla) reglas.put(regla);
  });

/**
 * Todo o nada. `cambios`: [{ id, categoria }]. Si un gasto se borró o se clasificó
 * mientras tanto en otra pestaña, se respeta. Devuelve { clasificados }.
 */
export const clasificarGastos = (cambios, nuevasReglas) => transaccion(['gastos', 'reglas'], 'readwrite',
  (gastos, reglas) => {
    const resultado = { clasificados: 0 };
    for (const regla of nuevasReglas) reglas.put(regla);
    for (const { id, categoria } of cambios) {
      const r = gastos.get(id);
      r.onsuccess = () => {
        if (!r.result || !porClasificar(r.result)) return;
        gastos.put({ ...r.result, categoria });
        resultado.clasificados++;
      };
    }
    return resultado;
  });

/** De los movimientos importados queda el id, para no revivirlos al reimportar. */
export const borrarGasto = (id) => transaccion(['gastos', 'borrados'], 'readwrite',
  (gastos, borrados) => {
    const r = gastos.get(id);
    r.onsuccess = () => {
      if (r.result?.cuentaId) borrados.put({ id });
      gastos.delete(id);
    };
  });

// ---------- Presupuesto ----------

export const leerPresupuesto = () => transaccion('ajustes', 'readonly', (s) => s.get('presupuesto'));

/** `null` quita el presupuesto. */
export const guardarPresupuesto = (centavos) => transaccion('ajustes', 'readwrite',
  (s) => (centavos === null ? s.delete('presupuesto') : s.put(centavos, 'presupuesto')));

// ---------- Cuentas, reglas y estados de cuenta ----------

export const leerCuentas = () => transaccion('cuentas', 'readonly', (s) => s.getAll());

export const guardarCuenta = (cuenta) => transaccion('cuentas', 'readwrite', (s) => s.put(cuenta));

/** Devuelve { borrada }: una cuenta con movimientos no se borra. */
export const borrarCuenta = (id) => transaccion(['cuentas', 'gastos'], 'readwrite',
  (cuentas, gastos) => {
    const resultado = { borrada: false };
    const r = gastos.getAll();
    r.onsuccess = () => {
      if (r.result.some((g) => g.cuentaId === id)) return;
      cuentas.delete(id);
      resultado.borrada = true;
    };
    return resultado;
  });

export const leerReglas = () => transaccion('reglas', 'readonly', (s) => s.getAll());

export const leerBorrados = () => transaccion('borrados', 'readonly', (s) => s.getAllKeys());

/** Todo o nada. Un movimiento que ya existe nunca se sobrescribe. */
export const guardarEstadoDeCuenta = (cuenta, movimientos, nuevasReglas) => transaccion(
  ['cuentas', 'gastos', 'reglas', 'borrados'], 'readwrite',
  (cuentas, gastos, reglas, borrados) => {
    const resultado = { agregados: 0, yaEstaban: 0 };
    cuentas.put(cuenta);
    for (const regla of nuevasReglas) reglas.put(regla);
    for (const m of movimientos) {
      const r = gastos.getKey(m.id);
      r.onsuccess = () => {
        if (r.result !== undefined) {
          resultado.yaEstaban++;
          return;
        }
        gastos.add(m);
        borrados.delete(m.id);
        resultado.agregados++;
      };
    }
    return resultado;
  },
);

// ---------- CSV ----------

/** Todo o nada: si falla una escritura, la transacción completa se revierte. */
export const importarGastos = (lista, listaCuentas = []) => transaccion(
  ['gastos', 'cuentas', 'borrados'], 'readwrite',
  (gastos, cuentas, borrados) => {
    const cuenta = { agregados: 0, actualizados: 0, sinCambios: 0 };
    for (const c of listaCuentas) {
      const r = cuentas.getKey(c.id);
      r.onsuccess = () => { if (r.result === undefined) cuentas.put(c); };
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
      };
    }
    return cuenta;
  },
);
