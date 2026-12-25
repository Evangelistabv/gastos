// Páginas que se deslizan de lado (scroll-snap nativo) con puntos para cambiar sin deslizar.
import { $ } from './ui.js';

const REPOSO = 120; // ms sin moverse para dar por terminado el deslizamiento

export function iniciarPaginas() {
  const marco = $('paginas');
  const paginas = [...marco.children];
  const puntos = [...$('puntos').children];
  let actual = 0;
  let espera = 0;

  function activar(n) {
    if (n === actual) return;
    const teniaFoco = paginas[actual].contains(document.activeElement);
    actual = n;
    paginas.forEach((p, i) => {
      p.inert = i !== n; // la página oculta no recibe foco ni se lee
      if (i !== n) for (const d of p.querySelectorAll('details')) d.open = false; // no deja un hueco
    });
    puntos.forEach((p, i) => p.setAttribute('aria-pressed', i === n));
    if (teniaFoco) puntos[n].focus({ preventScroll: true });
  }

  puntos.forEach((p, i) => p.addEventListener('click', () => {
    activar(i);
    marco.scrollTo({ left: i * marco.clientWidth }); // suave solo si no se pidió menos movimiento
  }));
  marco.addEventListener('scroll', () => {
    clearTimeout(espera);
    espera = setTimeout(() => activar(Math.round(marco.scrollLeft / marco.clientWidth)), REPOSO);
  });
  // Al girar el celular se queda en la misma página. Un cambio solo de altura no
  // debe interrumpir un deslizamiento.
  let ancho = marco.clientWidth;
  new ResizeObserver(() => {
    if (marco.clientWidth === ancho) return;
    ancho = marco.clientWidth;
    marco.scrollTo({ left: actual * ancho, behavior: 'instant' });
  }).observe(marco);
}
