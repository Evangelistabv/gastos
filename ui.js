// Ayudas de interfaz compartidas. El texto siempre se inserta con textContent.
import { CONCEPTOS, SIN_CLASIFICAR } from './logica.js';

export const $ = (id) => document.getElementById(id);

export function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

/** `opciones`: [[valor, texto], ...] */
export function llenarSelect(select, opciones, valor) {
  select.replaceChildren(...opciones.map(([v, texto]) => {
    const o = crear('option', '', texto);
    o.value = v;
    return o;
  }));
  if (valor !== undefined) select.value = valor;
}

/** Conceptos elegibles; si falta concepto queda en "Elige un concepto…" (valor ''). */
export function llenarConceptos(select, actual) {
  const valor = actual === SIN_CLASIFICAR ? '' : actual;
  const propios = valor && !CONCEPTOS.includes(valor) ? [valor] : []; // llegó por CSV
  llenarSelect(select, [['', 'Elige un concepto…'], ...[...CONCEPTOS, ...propios].map((c) => [c, c])], valor);
  select.options[0].disabled = true;
}

export function descargar(archivo) {
  const url = URL.createObjectURL(archivo);
  const a = crear('a');
  a.href = url;
  a.download = archivo.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Bloquea el botón mientras se guarda y muestra cualquier error en `salida`. */
export async function conBoton(boton, salida, accion) {
  boton.disabled = true;
  salida.textContent = '';
  try {
    await accion();
  } catch (e) {
    salida.textContent = e.message;
  } finally {
    boton.disabled = false;
  }
}
