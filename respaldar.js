// Interfaz del respaldo: aviso, crear el archivo y restaurarlo. Nada se envía desde
// aquí: el usuario elige en su celular a dónde compartir o guardar el archivo.
import * as L from './logica.js';
import * as db from './db.js';
import {
  combinarRespaldo, compararRespaldo, diasSinRespaldo, generarRespaldo, hayCambios, interpretarRespaldo, tocaAvisar,
} from './respaldo.js';
import { $, conBoton, crear, descargar } from './ui.js';

const MAX_BYTES = 50 * 1024 * 1024;
let preparado = null; // { archivo, cambios }: listo antes del toque que comparte
let porRestaurar = null; // { actual, respaldo }

const contar = (n, uno, varios) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);
const conAnio = (fecha) => `${L.nombreDia(fecha)} de ${fecha.slice(0, 4)}`;

export function pintarRespaldo(estado, hayDatos) {
  const hoy = L.fechaLocal();
  const avisar = hayDatos && tocaAvisar(estado, hoy);
  $('seccion-respaldo').hidden = !avisar;
  if (avisar) {
    const dias = diasSinRespaldo(estado, hoy);
    $('respaldo-aviso').textContent = estado.fecha
      ? `Tu último respaldo fue hace ${dias} días` : 'Aún no has respaldado tus gastos';
  }
  const ultimo = estado?.fecha ? `Último respaldo: ${conAnio(estado.fecha)}.` : 'Aún no has respaldado.';
  const cambios = hayDatos && hayCambios(estado) ? ' Hay cambios sin respaldar.'
    : estado?.fecha ? ' Sin cambios desde entonces.' : '';
  $('respaldo-estado').textContent = ultimo + cambios;
}

// ---------- Respaldar ----------

async function abrirRespaldo() {
  const todo = await db.leerTodo();
  const hoy = L.fechaLocal();
  // Chrome no permite compartir .json; .txt sí.
  const archivo = new File([generarRespaldo(todo, hoy)], `gastos-respaldo-${hoy}.txt`, { type: 'text/plain' });
  preparado = { archivo, cambios: todo.estado?.cambios ?? 0 };
  $('respaldo-contenido').textContent = `Un archivo con todo lo que hay en la app: ${contar(todo.gastos.length, 'movimiento', 'movimientos')}, `
    + `${contar(todo.cuentas.length, 'cuenta', 'cuentas')}, tu presupuesto y los conceptos aprendidos.`;
  $('respaldo-explicacion').hidden = false;
  $('respaldo-resultado').textContent = '';
  $('respaldo-error').textContent = '';
  $('respaldo-cerrar').textContent = 'Cancelar';
  const compartible = Boolean(navigator.canShare?.({ files: [archivo] }));
  $('respaldo-compartir').hidden = !compartible;
  $('respaldo-descargar').hidden = false;
  $('respaldo-descargar').className = compartible ? 'secundario' : 'primario';
  $('dlg-respaldo').showModal();
}

async function terminar(texto, alCambiar) {
  await db.registrarRespaldo(preparado.cambios);
  $('respaldo-explicacion').hidden = true;
  $('respaldo-compartir').hidden = true;
  $('respaldo-descargar').hidden = true;
  $('respaldo-cerrar').textContent = 'Cerrar';
  $('respaldo-resultado').textContent = texto;
  $('respaldo-cerrar').focus();
  await alCambiar();
}

/** El archivo ya está listo: se comparte de inmediato, dentro del toque del usuario. */
async function compartir(alCambiar) {
  $('respaldo-resultado').textContent = '';
  try {
    await navigator.share({ files: [preparado.archivo] });
  } catch (e) {
    if (e.name !== 'AbortError') throw new Error('No se pudo compartir. Prueba con "Descargar archivo".');
    $('respaldo-resultado').textContent = 'No se compartió. El respaldo sigue pendiente.';
    return;
  }
  await terminar('Se compartió el archivo; comprueba que esté en Drive.', alCambiar);
}

// ---------- Restaurar ----------

async function leerArchivo(archivo) {
  if (archivo.size > MAX_BYTES) throw new Error('El archivo es demasiado grande para ser un respaldo.');
  let texto;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(await archivo.arrayBuffer());
  } catch {
    throw new Error('El archivo no es un respaldo de esta app o está dañado.');
  }
  return interpretarRespaldo(texto);
}

function resumir({ actual, respaldo }) {
  const c = compararRespaldo(actual, respaldo);
  const partes = [
    `${contar(c.gastos.nuevos.length, 'movimiento nuevo', 'movimientos nuevos')} por agregar.`,
    `${contar(c.gastos.distintos.length, 'movimiento distinto', 'movimientos distintos')} en los dos lados.`,
    `${contar(c.gastos.iguales, 'movimiento ya es igual', 'movimientos ya son iguales')}.`,
  ];
  const otros = (nombre, { nuevos, distintos }) => {
    if (nuevos.length || distintos.length) partes.push(`${nombre}: ${contar(nuevos.length, 'nuevo', 'nuevos')} y ${contar(distintos.length, 'distinto', 'distintos')}.`);
  };
  otros('Registros de cuentas', c.cuentas);
  otros('Conceptos aprendidos', c.reglas);
  partes.push({
    ninguno: 'El respaldo no tiene presupuesto.',
    igual: 'El presupuesto es igual.',
    nuevo: `Presupuesto: se usará el del respaldo, ${L.formatearMXN(respaldo.presupuesto ?? 0)}.`,
    distinto: `Presupuesto: aquí ${L.formatearMXN(actual.presupuesto ?? 0)}, en el respaldo ${L.formatearMXN(respaldo.presupuesto ?? 0)}.`,
  }[c.presupuesto]);
  if (c.borradosAlla) {
    partes.push(`${contar(c.borradosAlla, 'movimiento de aquí aparece borrado', 'movimientos de aquí aparecen borrados')} en el respaldo; aquí no se borra nada.`);
  }
  return { c, partes };
}

const opciones = () => ({
  usarRespaldo: document.querySelector('[name="conflictos"]:checked').value === 'respaldo',
  revivir: $('revivir').checked,
});

function alElegir() {
  const { cambia } = combinarRespaldo(porRestaurar.actual, porRestaurar.respaldo, opciones());
  $('restaurar-nada').hidden = cambia;
  $('restaurar-confirmar').disabled = !cambia;
}

async function abrirRestaurar(archivo) {
  const respaldo = await leerArchivo(archivo);
  porRestaurar = { actual: await db.leerTodo(), respaldo };
  const { c, partes } = resumir(porRestaurar);
  $('form-restaurar').reset();
  $('restaurar-fecha').textContent = `Respaldo del ${conAnio(respaldo.creado)}. Se combina con lo que ya tienes; todavía no se ha guardado nada.`;
  $('restaurar-resumen').replaceChildren(...partes.map((t) => crear('li', '', t)));
  $('restaurar-conflictos').hidden = !c.gastos.distintos.length && !c.cuentas.distintos.length
    && !c.reglas.distintos.length && c.presupuesto !== 'distinto';
  $('restaurar-revivir').hidden = !c.borradosAqui.length;
  $('revivir-texto').textContent = `Recuperar también ${contar(c.borradosAqui.length, 'movimiento que borraste', 'movimientos que borraste')} en este dispositivo`;
  $('restaurar-error').textContent = '';
  alElegir();
  $('dlg-restaurar').showModal();
}

/**
 * `alCambiar()` vuelve a pintar la pantalla; `mostrarResultado(titulo, detalles, esError)`
 * escribe en "Mis datos" y `alFallar(error)` atiende lo inesperado.
 */
export function iniciarRespaldo(alCambiar, mostrarResultado, alFallar) {
  for (const id of ['respaldar', 'respaldo-ahora']) {
    $(id).addEventListener('click', () => abrirRespaldo().catch(alFallar));
  }
  $('respaldo-despues').addEventListener('click', async () => {
    try {
      await db.posponerRespaldo();
      await alCambiar();
      $('agregar').focus();
    } catch (e) {
      alFallar(e);
    }
  });
  $('respaldo-compartir').addEventListener('click', (ev) => {
    conBoton(ev.currentTarget, $('respaldo-error'), () => compartir(alCambiar));
  });
  $('respaldo-descargar').addEventListener('click', (ev) => {
    conBoton(ev.currentTarget, $('respaldo-error'), async () => {
      descargar(preparado.archivo);
      await terminar(`Se descargó ${preparado.archivo.name}; guárdalo en Drive o en otro lugar seguro.`, alCambiar);
    });
  });

  $('restaurar').addEventListener('click', () => $('archivo-respaldo').click());
  $('archivo-respaldo').addEventListener('change', async () => {
    const [archivo] = $('archivo-respaldo').files;
    if (!archivo) return;
    $('restaurar').disabled = true;
    try {
      await abrirRestaurar(archivo);
    } catch (e) {
      mostrarResultado(`No se restauró nada. ${e.message}`, [], true);
    } finally {
      $('archivo-respaldo').value = '';
      $('restaurar').disabled = false;
    }
  });
  $('form-restaurar').addEventListener('change', alElegir);
  $('form-restaurar').addEventListener('submit', (ev) => {
    ev.preventDefault();
    conBoton($('restaurar-confirmar'), $('restaurar-error'), async () => {
      const r = await db.restaurarRespaldo(porRestaurar.respaldo, opciones());
      $('dlg-restaurar').close();
      mostrarResultado('Respaldo restaurado.', [`Movimientos agregados o cambiados: ${r.gastos}`]);
      await alCambiar();
    });
  });
}
