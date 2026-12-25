// Gráfica "Evolución": columnas SVG por mes o por día. Los cálculos están en logica.js.
import * as L from './logica.js';
import { $, crear } from './ui.js';

const ALTO = 200;
const MARGEN = { arriba: 26, derecha: 4, abajo: 36 };
const ANCHO_MAXIMO = 24;
const TOQUE = 12; // px a cada lado: un día mide menos que un dedo

let datos = null; // { gastos, mes, presupuesto }
let modo = 'meses';
let diaElegido = null;
let anchoDibujado = 0;
let irAMes = null;

function svg(etiqueta, atributos = {}, texto) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', etiqueta);
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
  if (texto !== undefined) el.textContent = texto;
  return el;
}

/** Columnas con lo que necesita el dibujo, sin importar si son meses o días. */
function leerColumnas() {
  if (modo === 'meses') {
    return L.serieMensual(datos.gastos, datos.mes).map(({ mes, centavos }, i) => ({
      clave: mes,
      centavos,
      nombre: L.nombreMes(mes),
      eje: L.nombreMesCorto(mes),
      anio: i === 0 || mes.endsWith('-01') ? mes.slice(0, 4) : '',
      resaltada: mes === datos.mes,
    }));
  }
  return L.serieDiaria(datos.gastos, datos.mes).map(({ fecha, centavos }, i) => ({
    clave: fecha,
    centavos,
    nombre: L.nombreDia(fecha),
    eje: i % 7 === 0 ? String(i + 1) : '',
    anio: '',
    resaltada: fecha === diaElegido,
  }));
}

function escribirLectura(columna) {
  const texto = $('evolucion-lectura');
  if (columna) texto.replaceChildren(`${columna.nombre}: `, crear('strong', '', L.formatearMXN(columna.centavos)));
  else texto.textContent = 'Toca un día para ver su fecha y monto.';
}

/** Extremo superior redondeado y base recta. */
function trazo(x, ancho, y, base) {
  const r = Math.min(4, ancho / 2, base - y);
  return `M${x} ${base}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}H${x + ancho - r}A${r} ${r} 0 0 1 ${x + ancho} ${y + r}V${base}Z`;
}

function elegir(columna) {
  if (modo === 'meses') {
    irAMes(columna.clave);
    return;
  }
  diaElegido = columna.clave;
  dibujar();
}

/** Un toque impreciso en un día vacío va al día con gasto más cercano. */
function masCercana(columnas, i, franja) {
  if (modo === 'meses' || columnas[i].centavos) return columnas[i];
  const lejos = (c) => Math.abs(columnas.indexOf(c) - i);
  const [cerca] = columnas.filter((c) => c.centavos && lejos(c) * franja <= TOQUE)
    .sort((a, b) => lejos(a) - lejos(b));
  return cerca ?? columnas[i];
}

function dibujarSVG(columnas, ancho) {
  const maximo = Math.max(...columnas.map((c) => c.centavos));
  const limite = modo === 'meses' ? datos.presupuesto : null;
  const marcas = L.marcasEje(Math.max(maximo, limite ?? 0));
  const tope = marcas.at(-1);
  // Lugar para el texto más largo del eje (unos 7 px por letra).
  const inicio = Math.max(50, 8 + 7 * Math.max(...marcas.map((m) => L.textoEje(m, tope).length)));
  const base = ALTO - MARGEN.abajo;
  const y = (centavos) => base - (centavos * (base - MARGEN.arriba)) / tope;
  const franja = (ancho - inicio - MARGEN.derecha) / columnas.length;
  const grosor = Math.min(ANCHO_MAXIMO, franja * (modo === 'meses' ? 0.5 : 0.66));
  const resaltada = columnas.findIndex((c) => c.resaltada);

  const dibujo = svg('svg', {
    width: ancho,
    height: ALTO,
    viewBox: `0 0 ${ancho} ${ALTO}`,
    role: 'group',
    'aria-label': modo === 'meses'
      ? `Gastos por mes, de ${columnas[0].nombre} a ${columnas.at(-1).nombre}. Elige uno para abrirlo.`
      : `Gastos por día en ${L.nombreMes(datos.mes)}`,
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
      'aria-label': `${c.nombre}: ${L.formatearMXN(c.centavos)}`,
      ...(modo === 'meses' ? { 'aria-current': c.resaltada } : { 'aria-pressed': c.resaltada }),
    });
    g.append(svg('rect', { class: 'toque', x: izquierda, y: 1, width: franja, height: ALTO - 2, rx: 4 }));
    if (c.centavos) { // al menos 2 px, para que un monto pequeño no parezca cero
      g.append(svg('path', { d: trazo(centro - grosor / 2, grosor, Math.min(y(c.centavos), base - 2), base) }));
    }
    if (c.eje) g.append(svg('text', { x: centro, y: base + 16, 'text-anchor': 'middle' }, c.eje));
    if (c.anio) g.append(svg('text', { x: centro, y: base + 31, 'text-anchor': 'middle' }, c.anio));

    g.addEventListener('pointerover', () => escribirLectura(c));
    g.addEventListener('focus', () => escribirLectura(c));
    g.addEventListener('click', () => elegir(masCercana(columnas, i, franja)));
    g.addEventListener('keydown', (ev) => {
      const destino = {
        ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: columnas.length - 1, Enter: i, ' ': i,
      }[ev.key];
      if (destino === undefined) return;
      ev.preventDefault();
      if (!columnas[destino]) return;
      if (modo === 'dias' || destino === i) elegir(columnas[destino]);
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
  // Un solo valor escrito: el del mes visible o el del día más alto.
  const destacada = modo === 'meses' ? resaltada : columnas.findIndex((c) => c.centavos === maximo);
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

function pintarTabla(columnas) {
  const limite = modo === 'meses' && datos.presupuesto;
  const titulo = crear('caption', 'tenue', modo === 'meses'
    ? `Gasto por mes.${limite ? ` Presupuesto mensual: ${L.formatearMXN(limite)}.` : ''}`
    : `Gasto por día en ${L.nombreMes(datos.mes)}. Los días que no aparecen no tienen gastos.`);
  const cuerpo = crear('tbody');
  cuerpo.append(...columnas.filter((c) => modo === 'meses' || c.centavos).map((c) => {
    const tr = crear('tr');
    const nombre = crear('th', '', c.nombre);
    nombre.scope = 'row';
    tr.append(nombre, crear('td', '', L.formatearMXN(c.centavos)));
    return tr;
  }));
  $('evolucion-tabla').replaceChildren(titulo, cuerpo);
}

function dibujar() {
  if (!datos) return;
  const lienzo = $('evolucion-grafica');
  const teniaFoco = lienzo.contains(document.activeElement);
  const columnas = leerColumnas();
  const vacia = columnas.every((c) => !c.centavos);

  $('evolucion-meses').setAttribute('aria-pressed', modo === 'meses');
  $('evolucion-dias').setAttribute('aria-pressed', modo === 'dias');
  $('evolucion-vacia').hidden = !vacia;
  $('evolucion-vacia').textContent = modo === 'meses'
    ? `No hay gastos entre ${columnas[0].nombre} y ${columnas.at(-1).nombre}.`
    : `No hay gastos en ${L.nombreMes(datos.mes)}.`;
  for (const id of ['evolucion-grafica', 'evolucion-lectura', 'evolucion-detalle']) $(id).hidden = vacia;
  if (vacia) {
    lienzo.replaceChildren();
    if (teniaFoco) $('evolucion-meses').focus();
    return;
  }

  anchoDibujado = lienzo.clientWidth;
  const { dibujo, valor, inicio } = dibujarSVG(columnas, anchoDibujado);
  lienzo.replaceChildren(dibujo);
  acomodar(valor, inicio, anchoDibujado);
  escribirLectura(columnas.find((c) => c.resaltada));
  if (teniaFoco) lienzo.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  pintarTabla(columnas);
}

export function pintarGrafica(gastos, mes, presupuesto) {
  if (mes !== datos?.mes) diaElegido = null;
  datos = { gastos, mes, presupuesto };
  dibujar();
}

/** `alElegirMes(mes)` se llama al tocar la columna de un mes. */
export function iniciarGrafica(alElegirMes) {
  irAMes = alElegirMes;
  for (const [id, nuevo] of [['evolucion-meses', 'meses'], ['evolucion-dias', 'dias']]) {
    $(id).addEventListener('click', () => {
      modo = nuevo;
      diaElegido = null;
      dibujar();
    });
  }
  const lienzo = $('evolucion-grafica');
  // Al quitar el puntero vuelve a leerse la columna elegida.
  lienzo.addEventListener('pointerleave', () => escribirLectura(leerColumnas().find((c) => c.resaltada)));
  new ResizeObserver(() => {
    if (lienzo.clientWidth && lienzo.clientWidth !== anchoDibujado) dibujar();
  }).observe(lienzo);
}
