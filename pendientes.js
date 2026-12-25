// Gastos ya guardados que siguen "Sin clasificar": aviso y diálogo para darles concepto.
import * as L from './logica.js';
import * as db from './db.js';
import { agruparPendientes } from './reglas.js';
import { $, conBoton, crear, llenarConceptos } from './ui.js';

let grupos = []; // cada uno con su `select`
let alGuardar = null;

const conAnio = (fecha) => `${L.nombreDia(fecha)} de ${fecha.slice(0, 4)}`;

export function pintarAvisoPendientes(gastos) {
  const n = gastos.filter(L.porClasificar).length;
  $('seccion-pendientes').hidden = !n;
  $('pendientes-texto').textContent = n === 1 ? '1 gasto sin clasificar' : `${n} gastos sin clasificar`;
}

function pintarTotales() {
  const contar = (lista) => lista.reduce((n, g) => n + g.gastos.length, 0);
  const listos = contar(grupos.filter((g) => g.select.value));
  const faltan = contar(grupos) - listos;
  $('clasificar-conteo').textContent = faltan
    ? `${faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`}. Puedes guardar los demás y seguir después.`
    : 'Todos tienen concepto.';
  $('clasificar-guardar').disabled = !listos;
  $('clasificar-guardar').textContent = listos ? `Guardar ${listos}` : 'Guardar';
}

function crearGrupo(grupo) {
  const [reciente] = grupo.gastos;
  const n = grupo.gastos.length;
  const nombre = reciente.descripcion ?? (reciente.nota || 'Gasto hecho a mano');
  const detalle = n === 1 ? conAnio(reciente.fecha) : `${n} gastos, el último el ${conAnio(reciente.fecha)}`;
  const li = crear('li', 'movimiento');
  const fila = crear('div', 'fila');
  fila.append(crear('span', 'nombre', nombre), crear('span', 'monto', L.formatearMXN(grupo.centavos)));
  li.append(fila, crear('p', 'tenue', detalle));
  if (grupo.sugerencia) li.append(crear('p', 'etiqueta', 'Concepto sugerido; revísalo antes de guardar.'));
  grupo.select = crear('select');
  grupo.select.setAttribute('aria-label', `Concepto de ${nombre}, ${detalle}`);
  llenarConceptos(grupo.select, grupo.sugerencia);
  grupo.select.addEventListener('change', pintarTotales);
  li.append(grupo.select);
  return li;
}

async function abrir() {
  const [gastos, reglas] = await Promise.all([db.todosLosGastos(), db.leerReglas()]);
  grupos = agruparPendientes(gastos, new Map(reglas.map((r) => [r.comercio, r.categoria])));
  $('clasificar-lista').replaceChildren(...grupos.map(crearGrupo));
  $('clasificar-error').textContent = '';
  pintarTotales();
  $('dlg-clasificar').showModal();
  $('dlg-clasificar').scrollTop = 0;
}

async function guardar() {
  const elegidos = grupos.filter((g) => g.select.value);
  // Una sugerencia aceptada ya la reconocen las reglas: no hace falta aprenderla.
  const reglas = elegidos.filter((g) => g.comercio && g.select.value !== g.sugerencia)
    .map((g) => ({ comercio: g.comercio, categoria: g.select.value }));
  const cambios = elegidos.flatMap((g) => g.gastos.map(({ id }) => ({ id, categoria: g.select.value })));
  await db.clasificarGastos(cambios, reglas);
  $('dlg-clasificar').close();
  await alGuardar();
  $($('seccion-pendientes').hidden ? 'agregar' : 'clasificar').focus();
}

/** `despues()` se llama al terminar de guardar; `alFallar(error)`, si no se puede abrir. */
export function iniciarPendientes(despues, alFallar) {
  alGuardar = despues;
  $('clasificar').addEventListener('click', () => abrir().catch(alFallar));
  $('form-clasificar').addEventListener('submit', (ev) => {
    ev.preventDefault();
    conBoton($('clasificar-guardar'), $('clasificar-error'), guardar);
  });
}
