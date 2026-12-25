// Interfaz. El texto del usuario o del CSV siempre se inserta con textContent.
import * as L from './logica.js';
import * as db from './db.js';
import { $, conBoton, crear, llenarSelect } from './ui.js';
import { comercio } from './reglas.js';
import { BANCOS } from './lectores/indice.js';
import { MARCAS, iniciarImportacion } from './importar.js';

let mes = L.mesDe(L.fechaLocal());
let presupuesto = null;
let cuentas = [];
let enEdicion = null; // gasto que se está capturando o editando
let turno = 0;

// ---------- Pantalla principal ----------

async function pintar() {
  const miTurno = ++turno;
  const [gastos, guardado, registradas] = await Promise.all([
    db.gastosDelMes(mes), db.leerPresupuesto(), db.leerCuentas(),
  ]);
  if (miTurno !== turno) return; // ya se pidió otro mes
  presupuesto = guardado ?? null;
  cuentas = registradas;
  const { total, categorias } = L.resumir(gastos);

  $('mes-nombre').textContent = L.nombreMes(mes);
  $('mes-actual').hidden = mes === L.mesDe(L.fechaLocal());
  $('total').textContent = L.formatearMXN(total);
  pintarPresupuesto(total);

  $('seccion-categorias').hidden = !categorias.length;
  $('categorias').replaceChildren(...categorias.map(({ categoria, centavos }) => {
    const li = crear('li');
    const fila = crear('div', 'fila');
    fila.append(
      crear('span', '', categoria),
      crear('span', '', `${L.formatearMXN(centavos)} · ${L.porcentaje(centavos, total)}%`),
    );
    const barra = crear('div', 'barra');
    barra.setAttribute('aria-hidden', 'true');
    const relleno = crear('div');
    relleno.style.width = `${(centavos * 100) / total}%`;
    barra.append(relleno);
    li.append(fila, barra);
    return li;
  }));

  pintarBancos(gastos);
  pintarCuentas();

  $('vacio').hidden = gastos.length > 0;
  pintarLista(gastos.sort(L.compararGastos));
}

function crearRenglon(clase, texto, centavos) {
  const fila = crear('div', `fila ${clase}`);
  fila.append(crear('span', '', texto), crear('span', '', L.formatearMXN(centavos)));
  return fila;
}

function pintarBancos(gastos) {
  const bancos = L.resumirBancos(gastos, cuentas);
  $('seccion-bancos').hidden = !cuentas.length || !bancos.length;
  $('bancos').replaceChildren(...bancos.map((b) => {
    const li = crear('li');
    li.append(crearRenglon('', b.banco, b.centavos));
    if (b.cuentas.length > 1) {
      li.append(...b.cuentas.map((c) => crearRenglon('tenue', c.nombre, c.centavos)));
    }
    return li;
  }));
}

function pintarCuentas() {
  $('sin-cuentas').hidden = cuentas.length > 0;
  $('cuentas').replaceChildren(...cuentas.map((c) => {
    const boton = crear('button', 'gasto');
    boton.type = 'button';
    boton.append(crear('span', 'nombre', L.nombreCuenta(c)), crear('span', 'tenue', L.TIPOS_CUENTA[c.tipo]));
    boton.title = 'Editar o borrar';
    boton.addEventListener('click', () => abrirCuenta(c));
    const li = crear('li');
    li.append(boton);
    return li;
  }));
}

function pintarPresupuesto(total) {
  const estado = L.estadoPresupuesto(total, presupuesto);
  const pct = L.porcentaje(total, presupuesto);
  const barra = $('barra');
  barra.hidden = estado === 'sin';
  barra.className = `barra ${estado}`;
  barra.firstElementChild.style.width = `${Math.min(pct, 100)}%`;

  $('presupuesto-texto').textContent = estado === 'sin'
    ? 'Aún no defines un presupuesto mensual.'
    : `${pct}% de ${L.formatearMXN(presupuesto)}`
      + (estado === 'excedido' ? '' : ` · quedan ${L.formatearMXN(presupuesto - total)}`);
  $('editar-presupuesto').textContent = estado === 'sin' ? 'Definir presupuesto' : 'Cambiar presupuesto';

  let texto = '';
  if (estado === 'alerta') {
    texto = total === presupuesto
      ? '⚠️ Llegaste al 100% de tu presupuesto.'
      : `⚠️ Cuidado: ya usaste el ${pct}% de tu presupuesto.`;
  } else if (estado === 'excedido') {
    texto = `⛔ Te pasaste de tu presupuesto por ${L.formatearMXN(total - presupuesto)}.`;
  }
  const aviso = $('aviso');
  aviso.className = `aviso ${estado}`;
  if (aviso.textContent !== texto) aviso.textContent = texto;
}

function pintarLista(gastos) {
  const partes = [];
  let ul = null;
  let dia = null;
  for (const g of gastos) {
    if (g.fecha !== dia) {
      dia = g.fecha;
      ul = crear('ul');
      partes.push(crear('h3', '', L.nombreDia(dia)), ul);
    }
    const motivo = L.motivoNoCuenta(g);
    const boton = crear('button', motivo ? 'gasto no-cuenta' : 'gasto');
    boton.type = 'button';
    boton.dataset.id = g.id;
    const izquierda = crear('span');
    if (g.cuentaId) {
      const cuenta = cuentas.find((c) => c.id === g.cuentaId);
      izquierda.append(crear('span', 'nombre', g.descripcion), crear('span', 'nota tenue',
        [!motivo && g.categoria, cuenta && L.nombreCuenta(cuenta)].filter(Boolean).join(' · ')));
    } else {
      izquierda.append(crear('span', 'nombre', g.categoria));
    }
    if (motivo) izquierda.append(crear('span', 'etiqueta', `No cuenta · ${motivo}`));
    if (g.nota) izquierda.append(crear('span', 'nota tenue', g.nota));
    boton.append(izquierda, crear('span', '', L.formatearMXN(g.centavos)));
    boton.title = 'Editar o borrar';
    boton.addEventListener('click', () => abrirGasto(g));
    const li = crear('li');
    li.append(boton);
    ul.append(li);
  }
  $('lista').replaceChildren(...partes);
}

function cambiarMes(nuevo) {
  mes = nuevo;
  return pintar().catch(mostrarFallo);
}

function mostrarFallo(e) {
  console.error(e);
  $('resultado').replaceChildren(crear('p', 'error', `Algo falló: ${e.message}`));
  $('resultado').scrollIntoView({ block: 'center' });
}

// ---------- Alta, edición y borrado ----------

function abrirGasto(gasto) {
  enEdicion = gasto ?? { id: L.crearId() };
  const categorias = gasto && !L.CATEGORIAS.includes(gasto.categoria)
    ? [...L.CATEGORIAS, gasto.categoria] // categoría que llegó por CSV
    : L.CATEGORIAS;
  llenarSelect($('categoria'), categorias.map((c) => [c, c]));

  const importado = Boolean(gasto?.cuentaId);
  const fijo = importado ? L.motivoFijo(gasto) : '';
  $('gasto-banco').hidden = !importado;
  $('gasto-banco').textContent = importado
    ? `${gasto.descripcion} · ${L.TIPOS[gasto.tipo]} · fecha de cargo: ${L.nombreDia(gasto.fechaCargo)}.${fijo ? ` No cuenta como gasto: ${fijo}.` : ''}`
    : '';
  $('regla-ayuda').hidden = !importado;
  $('campo-marca').hidden = !importado || Boolean(fijo);
  llenarSelect($('marca'), MARCAS, gasto?.marca ?? '');

  const hoy = L.fechaLocal();
  $('gasto-titulo').textContent = importado ? 'Editar movimiento' : gasto ? 'Editar gasto' : 'Nuevo gasto';
  $('monto').value = gasto ? L.centavosATexto(gasto.centavos) : '';
  $('categoria').value = gasto ? gasto.categoria : L.CATEGORIAS[0];
  $('fecha').value = gasto ? gasto.fecha : (mes === L.mesDe(hoy) ? hoy : `${mes}-01`);
  $('nota').value = gasto ? gasto.nota : '';
  $('gasto-error').textContent = '';
  $('borrar').hidden = !gasto;
  $('dlg-gasto').showModal();
}

$('form-gasto').addEventListener('submit', (ev) => {
  ev.preventDefault();
  conBoton(ev.target.querySelector('[type=submit]'), $('gasto-error'), async () => {
    let centavos;
    try {
      centavos = L.parsearMonto($('monto').value);
    } catch (e) {
      $('monto').focus();
      throw e;
    }
    const fecha = $('fecha').value;
    if (!L.esFechaValida(fecha)) {
      $('fecha').focus();
      throw new Error('Elige una fecha válida.');
    }
    const { id, cuentaId, descripcion } = enEdicion;
    const categoria = $('categoria').value;
    const cambios = { fecha, centavos, categoria, nota: $('nota').value.trim() };
    if (cuentaId) cambios.marca = $('marca').value;
    // Corregir el concepto de un movimiento importado enseña la regla.
    const regla = cuentaId && categoria !== enEdicion.categoria
      ? { comercio: comercio(descripcion), categoria } : null;
    await db.guardarGasto({ ...enEdicion, ...cambios }, regla);
    $('dlg-gasto').close();
    await cambiarMes(L.mesDe(fecha));
    // La lista se volvió a crear: devuelve el foco al gasto guardado.
    document.querySelector(`.gasto[data-id="${id}"]`)?.focus();
    // Pide al navegador no borrar los datos si falta espacio.
    navigator.storage?.persist?.().catch(() => {});
  });
});

$('borrar').addEventListener('click', () => {
  const g = enEdicion;
  $('borrar-detalle').textContent = `${g.descripcion ?? g.categoria}, ${L.formatearMXN(g.centavos)}, ${L.nombreDia(g.fecha)}`;
  $('dlg-borrar').showModal();
});

$('confirmar-borrar').addEventListener('click', (ev) => {
  conBoton(ev.currentTarget, $('gasto-error'), async () => {
    try {
      await db.borrarGasto(enEdicion.id);
    } finally {
      $('dlg-borrar').close(); // si falló, el error se ve en el formulario
    }
    $('dlg-gasto').close();
    await cambiarMes(mes);
    $('agregar').focus();
  });
});

// ---------- Presupuesto ----------

$('editar-presupuesto').addEventListener('click', () => {
  $('presupuesto').value = presupuesto ? L.centavosATexto(presupuesto) : '';
  $('presupuesto-error').textContent = '';
  $('quitar-presupuesto').hidden = !presupuesto;
  $('dlg-presupuesto').showModal();
});

async function aplicarPresupuesto(centavos) {
  await db.guardarPresupuesto(centavos);
  $('dlg-presupuesto').close();
  await cambiarMes(mes);
}

$('form-presupuesto').addEventListener('submit', (ev) => {
  ev.preventDefault();
  conBoton(ev.target.querySelector('[type=submit]'), $('presupuesto-error'),
    async () => aplicarPresupuesto(L.parsearMonto($('presupuesto').value)));
});

$('quitar-presupuesto').addEventListener('click', (ev) => {
  conBoton(ev.currentTarget, $('presupuesto-error'), () => aplicarPresupuesto(null));
});

// ---------- Cuentas ----------

let cuentaEnEdicion = null;

function abrirCuenta(cuenta) {
  cuentaEnEdicion = cuenta ?? null;
  const bancos = [...new Set([...BANCOS, ...(cuenta ? [cuenta.banco] : [])])];
  llenarSelect($('cuenta-banco'), bancos.map((b) => [b, b]), cuenta?.banco ?? bancos[0]);
  llenarSelect($('cuenta-tipo'), Object.entries(L.TIPOS_CUENTA), cuenta?.tipo ?? 'credito');
  $('cuenta-titulo').textContent = cuenta ? 'Editar cuenta' : 'Nueva cuenta';
  $('cuenta-nombre').value = cuenta?.nombre ?? '';
  $('cuenta-digitos').value = cuenta?.ultimos4 ?? '';
  $('cuenta-error').textContent = '';
  $('borrar-cuenta').hidden = !cuenta;
  $('dlg-cuenta').showModal();
}

$('agregar-cuenta').addEventListener('click', () => abrirCuenta());

$('form-cuenta').addEventListener('submit', (ev) => {
  ev.preventDefault();
  conBoton(ev.target.querySelector('[type=submit]'), $('cuenta-error'), async () => {
    const datos = {
      banco: $('cuenta-banco').value,
      nombre: $('cuenta-nombre').value.trim(),
      tipo: $('cuenta-tipo').value,
      ultimos4: $('cuenta-digitos').value.trim(),
    };
    if (!datos.nombre) {
      $('cuenta-nombre').focus();
      throw new Error('Escribe un nombre para la cuenta.');
    }
    if (!/^(\d{4})?$/.test(datos.ultimos4)) {
      $('cuenta-digitos').focus();
      throw new Error('Escribe exactamente 4 dígitos o déjalo vacío.');
    }
    const otras = (await db.leerCuentas()).filter((c) => c.id !== cuentaEnEdicion?.id);
    if (datos.ultimos4 && otras.some((c) => ['banco', 'tipo', 'ultimos4'].every((k) => c[k] === datos[k]))) {
      throw new Error('Ya registraste esa cuenta.');
    }
    let id = cuentaEnEdicion?.id ?? L.idDeCuenta(datos);
    if (otras.some((c) => c.id === id)) id = L.idDeCuenta({});
    await db.guardarCuenta({ id, ...datos });
    $('dlg-cuenta').close();
    await cambiarMes(mes);
  });
});

$('borrar-cuenta').addEventListener('click', (ev) => {
  conBoton(ev.currentTarget, $('cuenta-error'), async () => {
    const { borrada } = await db.borrarCuenta(cuentaEnEdicion.id);
    if (!borrada) throw new Error('No se puede borrar: tiene movimientos guardados.');
    $('dlg-cuenta').close();
    await cambiarMes(mes);
  });
});

iniciarImportacion((nuevo) => cambiarMes(nuevo));

// ---------- CSV ----------

function mostrarResultado(titulo, detalles = [], esError = false) {
  const lista = crear('ul');
  lista.append(...detalles.map((d) => crear('li', '', d)));
  $('resultado').replaceChildren(crear('p', esError ? 'error' : '', titulo), lista);
}

$('exportar').addEventListener('click', async () => {
  try {
    const [gastos, todas] = await Promise.all([db.todosLosGastos(), db.leerCuentas()]);
    if (!gastos.length) {
      mostrarResultado('Todavía no hay gastos que exportar.');
      return;
    }
    const nombre = `gastos-${L.fechaLocal()}.csv`;
    const archivo = new File([L.generarCSV(gastos, todas)], nombre, { type: 'text/csv;charset=utf-8' });
    // Instalada en iOS, la descarga directa no es fiable: se usa "Compartir".
    if (navigator.standalone && navigator.canShare?.({ files: [archivo] })) {
      await navigator.share({ files: [archivo] });
    } else {
      const url = URL.createObjectURL(archivo);
      const a = crear('a');
      a.href = url;
      a.download = nombre;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    mostrarResultado(`Se exportaron ${gastos.length} registros. El presupuesto y los conceptos aprendidos no van en el archivo.`);
  } catch (e) {
    if (e.name !== 'AbortError') mostrarResultado(`No se pudo exportar: ${e.message}`, [], true);
  }
});

$('importar').addEventListener('click', () => $('archivo').click());

$('archivo').addEventListener('change', async () => {
  const [archivo] = $('archivo').files;
  if (!archivo) return;
  $('importar').disabled = true;
  try {
    const texto = L.decodificarCSV(await archivo.arrayBuffer());
    const { gastos, cuentas: nuevas, errores } = L.interpretarCSV(texto);
    const r = await db.importarGastos(gastos, nuevas);
    const detalles = [
      `Agregados: ${r.agregados}`,
      `Actualizados: ${r.actualizados}`,
      `Sin cambios: ${r.sinCambios}`,
      `Omitidos por error: ${errores.length}`,
      ...errores.slice(0, 10).map((e) => `Línea ${e.linea}: ${e.motivo}`),
    ];
    if (errores.length > 10) detalles.push(`…y ${errores.length - 10} errores más.`);
    mostrarResultado('Importación terminada.', detalles);
    await cambiarMes(mes);
  } catch (e) {
    mostrarResultado(`No se importó nada: ${e.message}`, [], true);
  } finally {
    $('archivo').value = ''; // permite volver a elegir el mismo archivo
    $('importar').disabled = false;
  }
});

// ---------- Arranque ----------

$('agregar').addEventListener('click', () => abrirGasto());
$('mes-anterior').addEventListener('click', () => cambiarMes(L.moverMes(mes, -1)));
$('mes-siguiente').addEventListener('click', () => cambiarMes(L.moverMes(mes, 1)));
$('mes-actual').addEventListener('click', async () => {
  await cambiarMes(L.mesDe(L.fechaLocal()));
  $('agregar').focus();
});
for (const boton of document.querySelectorAll('[data-cerrar]')) {
  boton.addEventListener('click', () => boton.closest('dialog').close());
}
// Al volver a la app puede haber cambios hechos en otra pestaña.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) cambiarMes(mes);
});

cambiarMes(mes);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.error('Service worker:', e));
}
