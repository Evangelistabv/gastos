// Importación de estados de cuenta: elegir archivo, revisar y guardar.
// El archivo se lee en memoria y nunca se guarda, se registra ni se envía.
import * as L from './logica.js';
import * as db from './db.js';
import { clasificar, comercio } from './reglas.js';
import { interpretar } from './lectores/indice.js';
import { leerPDF } from './lectores/archivo-pdf.js';
import { $, conBoton, crear, llenarConceptos, llenarSelect } from './ui.js';

const MAX_BYTES = 25 * 1024 * 1024;

export const MARCAS = [
  ['', 'Sí, es gasto'],
  ['traspaso', 'No: traspaso entre mis cuentas'],
  ['otro', 'No: otro motivo'],
];

// ---------- Lógica (sin DOM) ----------

/** Filas de la vista previa, ya clasificadas. */
export const crearFilas = (movimientos, reglas) => movimientos.map((m) => ({
  mov: m, categoria: clasificar(m, reglas), corregida: false, marca: '',
}));

/**
 * Identidad de cada movimiento: cuenta, fechas, descripción, monto, signo y número
 * de repetición. Así dos compras idénticas del mismo día se conservan ambas y
 * reimportar el archivo no duplica ninguna.
 */
export function identificar(movimientos, cuentaId) {
  const repeticiones = new Map();
  return movimientos.map((m) => {
    const base = JSON.stringify([cuentaId, m.fecha, m.fechaCargo, m.descripcion, m.centavos, m.signo]);
    const n = repeticiones.get(base) || 0;
    repeticiones.set(base, n + 1);
    return `m-${L.huella(`${base}#${n}`)}`;
  });
}

const dias = (fecha) => Date.parse(`${fecha}T00:00:00Z`) / 86400000;

/** Compara las filas con lo guardado: pone id, estado, incluir y parecido. */
export function cotejar(filas, cuentaId, { guardados, borrados }) {
  const porId = new Map(guardados.map((g) => [g.id, g]));
  const manuales = guardados.filter((g) => !g.cuentaId);
  const ids = identificar(filas.map((f) => f.mov), cuentaId);
  filas.forEach((f, i) => {
    f.id = ids[i];
    f.guardado = porId.get(f.id) ?? null;
    const estado = f.guardado ? 'guardado' : borrados.has(f.id) ? 'borrado' : 'nuevo';
    if (estado !== f.estado) f.incluir = estado === 'nuevo';
    f.estado = estado;
    f.parecido = estado !== 'guardado' && !L.motivoFijo(f.mov)
      ? manuales.find((g) => g.centavos === f.mov.centavos
        && Math.abs(dias(g.fecha) - dias(f.mov.fecha)) <= 1) ?? null
      : null;
  });
}

/** Aplica la corrección a las demás filas del mismo comercio que no se tocaron a mano. */
export function corregirConcepto(filas, fila, categoria) {
  fila.categoria = categoria;
  fila.corregida = true;
  const clave = comercio(fila.mov.descripcion);
  for (const f of filas) {
    if (!f.corregida && comercio(f.mov.descripcion) === clave) f.categoria = categoria;
  }
  return { comercio: clave, categoria };
}

/** Filas que se guardarían como gasto sin tener concepto. */
export const sinConcepto = (filas) => filas.filter((f) => f.estado !== 'guardado' && f.incluir
  && L.porClasificar({ ...f.mov, categoria: f.categoria, marca: f.marca }));

/** Salida rápida: no cuenta como corrección, así que no enseña ninguna regla. */
export function ponerEnOtros(filas) {
  for (const f of sinConcepto(filas)) f.categoria = 'Otros';
}

export const aMovimiento = (f, cuentaId) => ({
  id: f.id, categoria: f.categoria, nota: '', cuentaId, marca: f.marca, ...f.mov,
});

export function totalesDe(filas) {
  const incluidas = filas.filter((f) => f.estado !== 'guardado' && f.incluir);
  const cuentan = incluidas.filter((f) => L.cuentaComoGasto({ ...f.mov, marca: f.marca }));
  return {
    incluidas: incluidas.length,
    cuentan: cuentan.length,
    gasto: cuentan.reduce((s, f) => s + f.mov.centavos, 0),
    guardadas: filas.filter((f) => f.estado === 'guardado').length,
    borradas: filas.filter((f) => f.estado === 'borrado').length,
    parecidas: incluidas.filter((f) => f.parecido).length,
  };
}

// ---------- Interfaz ----------

const NUEVA = 'nueva';
let vista = null; // lo que muestra el diálogo; ver abrirVista
let alGuardar = null;

function informar(texto, esError = false) {
  $('estado-resultado').replaceChildren(crear('p', esError ? 'error' : '', texto));
}

async function leerArchivo(archivo) {
  if (archivo.size > MAX_BYTES) throw new Error('El archivo es demasiado grande para ser un estado de cuenta.');
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
    throw new Error('El archivo no es un PDF. Por ahora solo se pueden leer estados de cuenta en PDF.');
  }
  return interpretar(await leerPDF(bytes));
}

async function abrirVista(estado) {
  const [guardados, borrados, cuentas, reglas] = await Promise.all([
    db.todosLosGastos(), db.leerBorrados(), db.leerCuentas(), db.leerReglas(),
  ]);
  const aprendidas = new Map(reglas.map((r) => [r.comercio, r.categoria]));
  vista = {
    estado,
    guardados,
    borrados: new Set(borrados),
    idsDeCuentas: new Set(cuentas.map((c) => c.id)),
    cuentas: cuentas.filter((c) => c.banco === estado.banco && c.tipo === estado.tipoCuenta),
    filas: crearFilas(estado.movimientos, aprendidas),
    nuevasReglas: new Map(),
  };

  // La misma tarjeta; si no, la única cuenta del banco registrada sin sus dígitos.
  const sinDigitos = vista.cuentas.filter((c) => !c.ultimos4);
  const exacta = vista.cuentas.find((c) => c.ultimos4 && c.ultimos4 === estado.ultimos4);
  const propuesta = exacta ?? (sinDigitos.length === 1 ? sinDigitos[0] : null);
  llenarSelect($('vista-cuenta'), [
    ...vista.cuentas.map((c) => [c.id, L.nombreCuenta(c)]),
    ...(exacta ? [] : [[NUEVA, 'Registrar como cuenta nueva']]),
  ], propuesta?.id ?? NUEVA);
  $('vista-nombre').value = 'Tarjeta de crédito';
  $('vista-detectada').textContent = `Detectada: ${estado.banco}, ${L.TIPOS_CUENTA[estado.tipoCuenta].toLowerCase()}`
    + (estado.ultimos4 ? `, terminación ${estado.ultimos4}` : '');
  $('vista-error').textContent = '';
  pintarControles();
  alCambiarCuenta();
  $('dlg-vista').showModal();
  $('dlg-vista').scrollTop = 0;
}

const noCuadran = () => vista.estado.controles.filter((c) => c.esperado !== c.leido);

function pintarControles() {
  const { controles, avisos } = vista.estado;
  const malos = noCuadran();
  const alerta = $('vista-alerta');
  alerta.hidden = !malos.length && !avisos.length;
  alerta.className = `aviso ${malos.length ? 'excedido' : 'alerta'}`;
  const lista = crear('ul');
  lista.append(
    ...malos.map((c) => crear('li', '',
      `${c.nombre}: el estado dice ${L.formatearMXN(c.esperado)} y se leyeron ${L.formatearMXN(c.leido)}.`)),
    ...avisos.map((a) => crear('li', '', a)),
  );
  alerta.replaceChildren(
    crear('p', '', malos.length
      ? '⛔ Las sumas no cuadran. Puede faltar o sobrar algún movimiento.'
      : '⚠️ Revisa esto antes de guardar:'),
    lista,
  );
  const bien = controles.length - malos.length;
  $('vista-cuadra').textContent = controles.length && !malos.length
    ? `✓ Las sumas cuadran con el estado de cuenta (${bien} comprobaciones).` : '';
}

function cuentaElegida() {
  const { estado, cuentas } = vista;
  const elegida = cuentas.find((c) => c.id === $('vista-cuenta').value);
  if (elegida) return elegida.ultimos4 ? elegida : { ...elegida, ultimos4: estado.ultimos4 };
  const nueva = { banco: estado.banco, tipo: estado.tipoCuenta, ultimos4: estado.ultimos4 };
  if (!vista.idNuevo) {
    const id = L.idDeCuenta(nueva);
    vista.idNuevo = vista.idsDeCuentas.has(id) ? L.idDeCuenta({}) : id;
  }
  return { id: vista.idNuevo, nombre: $('vista-nombre').value.trim(), ...nueva };
}

function alCambiarCuenta() {
  $('vista-nueva').hidden = $('vista-cuenta').value !== NUEVA;
  cotejar(vista.filas, cuentaElegida().id, vista);
  pintarFilas();
}

function pintarTotales() {
  const t = totalesDe(vista.filas);
  $('vista-gasto').textContent = L.formatearMXN(t.gasto);
  const partes = [`${t.cuentan} cuentan como gasto`, `${t.incluidas - t.cuentan} no cuentan`];
  if (t.guardadas) partes.push(`${t.guardadas} ya estaban guardados`);
  if (t.borradas) partes.push(`${t.borradas} los habías borrado`);
  if (t.parecidas) partes.push(`${t.parecidas} se parecen a gastos hechos a mano`);
  $('vista-conteo').textContent = `${partes.join(' · ')}.`;
  const faltan = sinConcepto(vista.filas).length;
  $('vista-faltan').hidden = !faltan;
  $('vista-faltan').textContent = `${faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`} por clasificar. Ver`;
  $('vista-otros').disabled = !faltan;
  const boton = $('vista-guardar');
  boton.disabled = !t.incluidas;
  boton.textContent = !t.incluidas ? 'Nada que guardar'
    : `Guardar ${t.incluidas}${noCuadran().length ? ' de todos modos' : ''}`;
}

function irAlPrimero() {
  const faltan = new Set(sinConcepto(vista.filas));
  const { concepto } = vista.enPantalla.find((f) => faltan.has(f));
  concepto.scrollIntoView({ block: 'center' }); // el pie fijo taparía el borde inferior
  concepto.focus({ preventScroll: true });
}

/** Actualiza lo que depende de las correcciones, sin perder el foco. */
function refrescarFila(f) {
  if (!f.el) return;
  const motivo = L.motivoNoCuenta({ ...f.mov, marca: f.marca });
  f.el.className = `movimiento${!f.incluir ? ' excluido' : motivo ? ' no-cuenta' : ''}`;
  f.casilla.checked = f.incluir;
  f.motivo.textContent = motivo ? `No cuenta · ${motivo}` : '';
  if (!f.concepto) return;
  // Lo que no cuenta como gasto no lleva concepto.
  f.concepto.disabled = Boolean(motivo);
  f.concepto.options[0].textContent = motivo ? 'Sin concepto' : 'Elige un concepto…';
  f.concepto.value = motivo || f.categoria === L.SIN_CLASIFICAR ? '' : f.categoria;
  f.el.classList.toggle('pendiente', f.incluir && !f.concepto.value && !motivo);
}

function crearFila(f) {
  const { mov } = f;
  const li = crear('li');
  f.el = li;

  const etiqueta = crear('label', 'casilla');
  f.casilla = crear('input');
  f.casilla.type = 'checkbox';
  f.casilla.addEventListener('change', () => {
    f.incluir = f.casilla.checked;
    refrescarFila(f);
    pintarTotales();
  });
  const texto = crear('span');
  texto.append(
    crear('span', 'nombre', mov.descripcion),
    crear('span', 'tenue', `${L.nombreDia(mov.fecha)} · ${L.TIPOS[mov.tipo]}`),
  );
  etiqueta.append(f.casilla, texto, crear('span', 'monto', L.formatearMXN(mov.centavos)));

  f.motivo = crear('p', 'etiqueta');
  li.append(etiqueta, f.motivo);
  if (f.estado === 'borrado') {
    li.append(crear('p', 'nota-fila', 'Ya lo habías importado y lo borraste. Márcalo solo si quieres recuperarlo.'));
  }
  if (f.parecido) {
    li.append(crear('p', 'nota-fila', `Posible repetido: registraste a mano ${L.formatearMXN(f.parecido.centavos)}`
      + ` en ${f.parecido.categoria} el ${L.nombreDia(f.parecido.fecha)}.`));
  }

  f.concepto = null;
  if (!L.motivoFijo(mov)) {
    const campos = crear('div', f.arriba ? 'campos amplios' : 'campos');
    f.concepto = crear('select');
    f.concepto.setAttribute('aria-label', `Concepto de ${mov.descripcion}`);
    llenarConceptos(f.concepto, f.categoria);
    f.concepto.addEventListener('change', () => {
      const regla = corregirConcepto(vista.filas, f, f.concepto.value);
      vista.nuevasReglas.set(regla.comercio, regla);
      vista.filas.forEach(refrescarFila);
      pintarTotales();
    });
    const marca = crear('select');
    marca.setAttribute('aria-label', `¿Cuenta como gasto? ${mov.descripcion}`);
    llenarSelect(marca, MARCAS, f.marca);
    marca.addEventListener('change', () => {
      f.marca = marca.value;
      refrescarFila(f);
      pintarTotales();
    });
    campos.append(f.concepto, marca);
    li.append(campos);
  }
  refrescarFila(f);
  return li;
}

/** Lo que falta clasificar va primero y junto por comercio. Al elegir no se reordena. */
function pintarFilas() {
  const guardadas = vista.filas.filter((f) => f.estado === 'guardado');
  const visibles = vista.filas.filter((f) => f.estado !== 'guardado');
  for (const f of sinConcepto(visibles)) f.arriba = true; // y ahí se queda aunque se cambie de cuenta
  const grupos = new Map();
  for (const f of visibles.filter((v) => v.arriba)) {
    const clave = comercio(f.mov.descripcion);
    grupos.set(clave, [...(grupos.get(clave) ?? []), f]);
  }
  const demas = visibles.filter((f) => !f.arriba);
  vista.enPantalla = [...[...grupos.values()].flat(), ...demas];

  $('vista-pendientes').hidden = !grupos.size;
  $('vista-demas').hidden = !grupos.size || !demas.length;
  $('vista-pendientes-lista').replaceChildren(...[...grupos.values()].flatMap((filas) => [
    ...(filas.length > 1
      ? [crear('li', 'grupo', `${filas[0].mov.descripcion} · ${filas.length} movimientos`)] : []),
    ...filas.map(crearFila),
  ]));
  $('vista-lista').replaceChildren(...demas.map(crearFila));
  $('vista-guardados').hidden = !guardadas.length;
  $('vista-guardados-titulo').textContent = `Ya guardados, no se tocan (${guardadas.length})`;
  $('vista-guardados-lista').replaceChildren(...guardadas.map((f) => {
    f.el = null;
    const li = crear('li', 'fila');
    li.append(
      crear('span', '', `${f.mov.descripcion} · ${L.motivoNoCuenta(f.guardado) || f.guardado.categoria}`),
      crear('span', '', L.formatearMXN(f.guardado.centavos)),
    );
    return li;
  }));
  pintarTotales();
}

async function guardar() {
  if (sinConcepto(vista.filas).length) {
    irAlPrimero();
    return;
  }
  const cuenta = cuentaElegida();
  if (!cuenta.nombre) {
    $('vista-nombre').focus();
    throw new Error('Escribe un nombre para la cuenta.');
  }
  const elegidas = vista.filas.filter((f) => f.estado !== 'guardado' && f.incluir);
  const r = await db.guardarEstadoDeCuenta(
    cuenta, elegidas.map((f) => aMovimiento(f, cuenta.id)), [...vista.nuevasReglas.values()],
  );
  const ultima = elegidas.map((f) => f.mov.fecha).sort().at(-1);
  cerrarVista();
  informar(`Se guardaron ${r.agregados} movimientos en ${L.nombreCuenta(cuenta)}.`
    + (r.yaEstaban ? ` ${r.yaEstaban} ya estaban.` : ''));
  navigator.storage?.persist?.().catch(() => {});
  await alGuardar(L.mesDe(ultima));
}

function cerrarVista() {
  vista = null;
  $('dlg-vista').close();
  $('vista-pendientes-lista').replaceChildren();
  $('vista-lista').replaceChildren();
  $('vista-guardados-lista').replaceChildren();
}

function puedeDescartar() {
  const hayCambios = vista?.nuevasReglas.size || vista?.filas.some((f) => f.marca);
  return !hayCambios || confirm('¿Descartar las correcciones? No se guardará nada.');
}

/** `despues(mes)` se llama al terminar de guardar. */
export function iniciarImportacion(despues) {
  alGuardar = despues;
  $('importar-estado').addEventListener('click', () => $('archivo-estado').click());

  $('archivo-estado').addEventListener('change', async () => {
    const [archivo] = $('archivo-estado').files;
    if (!archivo) return;
    $('importar-estado').disabled = true;
    informar('Leyendo el archivo en tu dispositivo…');
    try {
      await abrirVista(await leerArchivo(archivo));
      informar('');
    } catch (e) {
      informar(`No se guardó nada. ${e.message}`, true);
    } finally {
      $('archivo-estado').value = '';
      $('importar-estado').disabled = false;
    }
  });

  $('vista-cuenta').addEventListener('change', alCambiarCuenta);
  $('form-vista').addEventListener('submit', (ev) => {
    ev.preventDefault();
    conBoton($('vista-guardar'), $('vista-error'), guardar);
  });
  $('vista-faltan').addEventListener('click', irAlPrimero);
  $('vista-otros').addEventListener('click', () => {
    ponerEnOtros(vista.filas);
    vista.filas.forEach(refrescarFila);
    pintarTotales();
  });
  $('vista-cancelar').addEventListener('click', () => { if (puedeDescartar()) cerrarVista(); });
  $('dlg-vista').addEventListener('cancel', (ev) => { // tecla Escape o botón Atrás
    ev.preventDefault();
    if (puedeDescartar()) cerrarVista();
  });
}
