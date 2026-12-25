// Gráficas de columnas SVG: "Evolución" (por mes o por día) y "Gastos por categoría".
// Los cálculos están en logica.js; aquí se describe cada gráfica y todas se dibujan igual.
import * as L from './logica.js';
import { $, crear } from './ui.js';

const ARRIBA = 26;
const DERECHA = 4;
const ANCHO_MAXIMO = 24;
const TOQUE = 12; // px a cada lado: un día mide menos que un dedo
const ANCHO_LETRA = 7; // aproximado, con letra de 12 px
const FRANJA_MINIMA = 15; // para que las etiquetas inclinadas no se encimen
const MAX_ETIQUETA = 15; // "Entretenimiento"

let datos = null; // { gastos, mes, presupuesto }
let modo = 'meses';
let diaElegido = null;
let categoriaElegida; // null es la columna que junta las menores
const anchoDibujado = {};
let irAMes = null;

function svg(etiqueta, atributos = {}, texto) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', etiqueta);
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
  if (texto !== undefined) el.textContent = texto;
  return el;
}

// ---------- Qué muestra cada gráfica ----------

function describirMeses() {
  const columnas = L.serieMensual(datos.gastos, datos.mes).map(({ mes, centavos }, i) => ({
    clave: mes,
    centavos,
    nombre: L.nombreMes(mes),
    eje: L.nombreMesCorto(mes),
    anio: i === 0 || mes.endsWith('-01') ? mes.slice(0, 4) : '',
    resaltada: mes === datos.mes,
  }));
  const de = columnas[0].nombre;
  const a = columnas.at(-1).nombre;
  const limite = datos.presupuesto;
  return {
    columnas,
    limite,
    proporcion: 0.5,
    destacada: columnas.length - 1,
    atributoElegida: 'aria-current',
    elegir: (c) => irAMes(c.clave),
    titulo: `Gastos por mes, de ${de} a ${a}. Elige uno para abrirlo.`,
    vacio: `No hay gastos entre ${de} y ${a}.`,
    tabla: `Gasto por mes.${limite ? ` Presupuesto mensual: ${L.formatearMXN(limite)}.` : ''}`,
    filas: columnas,
  };
}

function describirDias() {
  const mes = L.nombreMes(datos.mes);
  const columnas = L.serieDiaria(datos.gastos, datos.mes).map(({ fecha, centavos }, i) => ({
    clave: fecha,
    centavos,
    nombre: L.nombreDia(fecha),
    eje: i % 7 === 0 ? String(i + 1) : '',
    resaltada: fecha === diaElegido,
  }));
  return {
    columnas,
    flechasEligen: true,
    acercar: true,
    elegir: (c) => {
      diaElegido = c.clave;
      dibujar('evolucion');
    },
    titulo: `Gastos por día en ${mes}`,
    vacio: `No hay gastos en ${mes}.`,
    tabla: `Gasto por día en ${mes}. Los días que no aparecen no tienen gastos.`,
    filas: columnas.filter((c) => c.centavos),
  };
}

const recortar = (t) => (t.length > MAX_ETIQUETA ? `${t.slice(0, MAX_ETIQUETA - 1).trimEnd()}…` : t);

function describirCategorias(ancho) {
  const mes = L.nombreMes(datos.mes);
  const gastos = datos.gastos.filter((g) => L.mesDe(g.fecha) === datos.mes);
  const { total, categorias } = L.resumir(gastos);
  const conParte = (nombre, centavos) => ({ nombre, centavos, parte: `${L.porcentaje(centavos, total)}%` });
  const caben = Math.max(2, Math.floor((ancho - 60) / FRANJA_MINIMA));
  const columnas = L.serieCategorias(gastos, caben).map(({ categoria, centavos, cuantas }) => ({
    ...conParte(categoria ?? `${cuantas} categorías más (están en la tabla)`, centavos),
    clave: categoria,
    eje: recortar(categoria ?? `${cuantas} más`),
  }));
  const elegida = columnas.find((c) => c.clave === categoriaElegida) ?? columnas[0];
  if (elegida) elegida.resaltada = true;
  return {
    columnas,
    alto: 254, // más o menos lo que ocupa "Evolución" con su selector
    inclinable: true,
    flechasEligen: true,
    elegir: (c) => {
      categoriaElegida = c.clave;
      dibujar('reparto');
    },
    titulo: `Gastos por categoría en ${mes}`,
    vacio: `No hay gastos en ${mes}.`,
    tabla: `Gasto por categoría en ${mes}.`,
    filas: categorias.map((c) => conParte(c.categoria, c.centavos)),
  };
}

function describir(id, ancho) {
  if (id === 'reparto') return describirCategorias(ancho);
  return modo === 'meses' ? describirMeses() : describirDias();
}

const monto = (c) => `${L.formatearMXN(c.centavos)}${c.parte ? ` · ${c.parte}` : ''}`;

function escribirLectura(id, columna) {
  const texto = $(`${id}-lectura`);
  if (columna) texto.replaceChildren(`${columna.nombre}: `, crear('strong', '', monto(columna)));
  else texto.textContent = 'Toca un día para ver su fecha y monto.';
}

// ---------- Dibujo ----------

/** Extremo superior redondeado y base recta. */
function trazo(x, ancho, y, base) {
  const r = Math.min(4, ancho / 2, base - y);
  return `M${x} ${base}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}H${x + ancho - r}A${r} ${r} 0 0 1 ${x + ancho} ${y + r}V${base}Z`;
}

/** Un toque impreciso en un día vacío va al día con gasto más cercano. */
function masCercana(columnas, i, franja) {
  if (columnas[i].centavos) return columnas[i];
  const lejos = (c) => Math.abs(columnas.indexOf(c) - i);
  const [cerca] = columnas.filter((c) => c.centavos && lejos(c) * franja <= TOQUE)
    .sort((a, b) => lejos(a) - lejos(b));
  return cerca ?? columnas[i];
}

function dibujarSVG(id, vista, ancho) {
  const { columnas, limite, alto = 200, proporcion = 0.66, atributoElegida = 'aria-pressed' } = vista;
  const maximo = Math.max(...columnas.map((c) => c.centavos));
  const marcas = L.marcasEje(Math.max(maximo, limite ?? 0));
  const tope = marcas.at(-1);
  // Lugar para el texto más largo del eje.
  const inicio = Math.max(50, 8 + ANCHO_LETRA * Math.max(...marcas.map((m) => L.textoEje(m, tope).length)));
  const franja = (ancho - inicio - DERECHA) / columnas.length;
  const inclinadas = vista.inclinable && columnas.some((c) => c.eje.length * ANCHO_LETRA > franja);
  const base = alto - (inclinadas ? 96 : 36);
  const y = (centavos) => base - (centavos * (base - ARRIBA)) / tope;
  const grosor = Math.min(ANCHO_MAXIMO, franja * proporcion);
  const resaltada = columnas.findIndex((c) => c.resaltada);

  const dibujo = svg('svg', {
    width: ancho, height: alto, viewBox: `0 0 ${ancho} ${alto}`, role: 'group', 'aria-label': vista.titulo,
  });
  for (const m of marcas) {
    dibujo.append(
      svg('line', { class: m ? 'rejilla' : 'base', x1: inicio, x2: ancho, y1: y(m), y2: y(m) }),
      svg('text', { x: inicio - 6, y: y(m) + 4, 'text-anchor': 'end', 'aria-hidden': 'true' }, L.textoEje(m, tope)),
    );
  }

  // Una sola columna entra en el orden del tabulador; las flechas mueven entre ellas.
  const conTabulador = resaltada >= 0 ? resaltada : columnas.findIndex((c) => c.centavos);
  const grupos = columnas.map((c, i) => {
    const izquierda = inicio + franja * i;
    const centro = izquierda + franja / 2;
    const g = svg('g', {
      class: `columna${c.resaltada ? ' resaltada' : resaltada >= 0 ? ' atenuada' : ''}`,
      role: 'button',
      tabindex: i === conTabulador ? 0 : -1,
      'aria-label': `${c.nombre}: ${monto(c)}`,
      [atributoElegida]: Boolean(c.resaltada),
    });
    g.append(svg('rect', { class: 'toque', x: izquierda, y: 1, width: franja, height: alto - 2, rx: 4 }));
    if (c.centavos) { // al menos 2 px, para que un monto pequeño no parezca cero
      g.append(svg('path', { d: trazo(centro - grosor / 2, grosor, Math.min(y(c.centavos), base - 2), base) }));
    }
    if (inclinadas) {
      const x = centro + 4;
      const abajo = base + 12;
      g.append(svg('text', { x, y: abajo, 'text-anchor': 'end', transform: `rotate(-60 ${x} ${abajo})` }, c.eje));
    } else if (c.eje) {
      g.append(svg('text', { x: centro, y: base + 16, 'text-anchor': 'middle' }, c.eje));
    }
    if (c.anio) g.append(svg('text', { x: centro, y: base + 31, 'text-anchor': 'middle' }, c.anio));

    g.addEventListener('pointerover', () => escribirLectura(id, c));
    g.addEventListener('focus', () => escribirLectura(id, c));
    g.addEventListener('click', () => vista.elegir(vista.acercar ? masCercana(columnas, i, franja) : c));
    g.addEventListener('keydown', (ev) => {
      const destino = {
        ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: columnas.length - 1, Enter: i, ' ': i,
      }[ev.key];
      if (destino === undefined) return;
      ev.preventDefault();
      if (!columnas[destino]) return;
      if (vista.flechasEligen || destino === i) vista.elegir(columnas[destino]);
      else grupos[destino].focus();
    });
    return g;
  });
  dibujo.append(...grupos);

  if (limite) {
    dibujo.append(
      svg('line', { class: 'limite', x1: inicio, x2: ancho, y1: y(limite), y2: y(limite) }),
      // Su nombre va arriba, con una muestra del trazo: junto a la línea taparía columnas.
      svg('line', { class: 'limite', x1: inicio, x2: inicio + 22, y1: 8, y2: 8 }),
      svg('text', { x: inicio + 28, y: 12 }, `Presupuesto ${L.formatearBreve(limite)}`),
    );
  }
  // Un solo valor escrito: el del mes visible o el de la columna más alta.
  const destacada = vista.destacada ?? columnas.findIndex((c) => c.centavos === maximo);
  const valor = svg('text', {
    class: 'sobre valor',
    x: inicio + franja * (destacada + 0.5),
    y: Math.min(y(columnas[destacada].centavos), base - 2) - 6,
    'text-anchor': 'middle',
    'aria-hidden': 'true',
  }, L.formatearBreve(columnas[destacada].centavos));
  dibujo.append(valor);
  return { dibujo, valor, inicio };
}

/** Recorre la etiqueta lo necesario para que no se salga del dibujo. */
function acomodar(valor, inicio, ancho) {
  const mitad = valor.getComputedTextLength() / 2;
  const x = Number(valor.getAttribute('x'));
  valor.setAttribute('x', Math.max(inicio + mitad, Math.min(ancho - mitad - 1, x)));
}

function pintarTabla(id, { tabla, filas }) {
  const cuerpo = crear('tbody');
  cuerpo.append(...filas.map((c) => {
    const tr = crear('tr');
    const nombre = crear('th', '', c.nombre);
    nombre.scope = 'row';
    tr.append(nombre, crear('td', '', monto(c)));
    return tr;
  }));
  $(`${id}-tabla`).replaceChildren(crear('caption', 'tenue', tabla), cuerpo);
}

function dibujar(id) {
  const lienzo = $(`${id}-grafica`);
  const teniaFoco = lienzo.contains(document.activeElement);
  const ancho = lienzo.parentElement.firstElementChild.offsetWidth; // el lienzo puede estar oculto
  const vista = describir(id, ancho);
  const elegida = vista.columnas.find((c) => c.resaltada);
  const vacia = vista.columnas.every((c) => !c.centavos);

  $(`${id}-vacia`).hidden = !vacia;
  $(`${id}-vacia`).textContent = vista.vacio;
  for (const parte of ['grafica', id === 'reparto' ? 'pie' : 'lectura', 'detalle']) $(`${id}-${parte}`).hidden = vacia;
  if (vacia) {
    lienzo.replaceChildren();
    if (teniaFoco) $('puntos').querySelector('[aria-pressed="true"]').focus();
    return;
  }

  anchoDibujado[id] = ancho;
  const { dibujo, valor, inicio } = dibujarSVG(id, vista, ancho);
  lienzo.replaceChildren(dibujo);
  acomodar(valor, inicio, ancho);
  escribirLectura(id, elegida);
  if (teniaFoco) lienzo.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  pintarTabla(id, vista);
  if (id === 'reparto') {
    const ver = $('reparto-ver');
    ver.value = elegida.clave ?? '';
    ver.disabled = elegida.clave === null;
    ver.setAttribute('aria-label', `Ver gastos de ${elegida.nombre}`);
  }
}

export function pintarGrafica(gastos, mes, presupuesto) {
  if (mes !== datos?.mes) diaElegido = null;
  datos = { gastos, mes, presupuesto };
  dibujar('evolucion');
  dibujar('reparto');
}

/**
 * `alElegirMes(mes)` se llama al tocar la columna de un mes y `alVerGastos(categoria)`,
 * al pedir los gastos de la categoría elegida.
 */
export function iniciarGrafica(alElegirMes, alVerGastos) {
  irAMes = alElegirMes;
  for (const [boton, nuevo] of [['evolucion-meses', 'meses'], ['evolucion-dias', 'dias']]) {
    $(boton).addEventListener('click', () => {
      modo = nuevo;
      diaElegido = null;
      $('evolucion-meses').setAttribute('aria-pressed', modo === 'meses');
      $('evolucion-dias').setAttribute('aria-pressed', modo === 'dias');
      dibujar('evolucion');
    });
  }
  $('reparto-ver').addEventListener('click', () => alVerGastos($('reparto-ver').value));
  for (const id of ['evolucion', 'reparto']) {
    const lienzo = $(`${id}-grafica`);
    // Al quitar el puntero vuelve a leerse la columna elegida.
    lienzo.addEventListener('pointerleave', () => {
      escribirLectura(id, describir(id, anchoDibujado[id]).columnas.find((c) => c.resaltada));
    });
    new ResizeObserver(() => {
      if (lienzo.clientWidth && lienzo.clientWidth !== anchoDibujado[id]) dibujar(id);
    }).observe(lienzo);
  }
}
