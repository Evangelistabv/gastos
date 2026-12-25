// Ayudas de interfaz compartidas. El texto siempre se inserta con textContent.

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
