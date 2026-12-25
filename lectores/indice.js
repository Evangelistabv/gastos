// Registro de lectores. Para agregar un banco: crea su archivo en esta carpeta,
// impórtalo aquí y ponlo en LECTORES. No hace falta tocar los demás.
//
// Cada lector exporta { banco, reconoce(documento), leer(documento) }.
//   documento: { renglones: [{ pagina, y, texto, fragmentos: [{ x, ancho, texto }] }] }
//   leer() devuelve siempre el mismo formato:
//     banco, tipoCuenta: 'credito' | 'debito', ultimos4 ('' si no se sabe)
//     movimientos: [{ fecha, fechaCargo, descripcion, centavos,
//                     signo: 'cargo' | 'abono', tipo: una clave de TIPOS en logica.js }]
//     controles: [{ nombre, esperado, leido }] sumas del estado contra lo leído
//     avisos: [texto]
import bbva from './bbva.js';
import didi from './didi.js';

const LECTORES = [bbva, didi];

/** Bancos que se ofrecen al registrar una cuenta. */
export const BANCOS = [...new Set(['BBVA', 'Nu', 'DiDi', ...LECTORES.map((l) => l.banco), 'Otro'])];

export function interpretar(documento) {
  const lector = LECTORES.find((l) => l.reconoce(documento));
  if (!lector) {
    const bancos = [...new Set(LECTORES.map((l) => l.banco))].join(' y ');
    throw new Error(`No reconocemos este estado de cuenta. Por ahora se pueden leer los de tarjeta de crédito ${bancos}.`);
  }
  return lector.leer(documento);
}
