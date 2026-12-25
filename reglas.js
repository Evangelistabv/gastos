// Clasificación por concepto. Lógica pura: sin DOM ni IndexedDB.
// Solo cadenas conocidas y palabras genéricas de México. Los comercios propios
// del usuario se aprenden en su dispositivo cuando corrige un concepto.
import { SIN_CLASIFICAR, simplificar } from './logica.js';

const PALABRAS = {
  Restaurantes: `restaurante, restaurant, rest, taqueria, tacos, taco, cafe, cafeteria, coffee, pizza,
    pizzeria, sushi, mariscos, burger, hamburguesas, cocina, fonda, antojitos, birria, barbacoa,
    pasteleria, neveria, uber eats, ubereats, didi food, didifood, rappi, starbucks, mcdonalds,
    mc donalds, burger king, kfc, dominos, dominos pizza, little caesars, subway, vips, toks,
    italianni s, italiannis, carls jr, wingstop, el globo`,
  'Súper': `super, supermercado, supermercados, minisuper, mini super, abarrotes, fruteria, verduleria,
    carniceria, tortilleria, polleria, mercado municipal, walmart, wal mart, wm supercenter,
    bodega aurrera, aurrera, bga aur, soriana, chedraui, heb, h e b, la comer, city market, fresko, costco,
    sams, sams club, sam s club, s mart, calimax, casa ley, alsuper, smart final, tiendas 3b,
    tienda 3b, oxxo, 7 eleven, seven eleven, circle k, tiendas extra`,
  Transporte: `gasolinera, gasolineria, gasolina, gas station, combustible, combustibles, pemex, oxxo gas,
    oxxogas, uber, uber trip, didi, didi rides, cabify, taxi, taxis, estacionamiento, parking, parkimovil,
    caseta, capufe, telepeaje, televia, autobuses, ado, metrobus, ecobici, volaris, aeromexico,
    viva aerobus, vivaaerobus`,
  Casa: `ferreteria, tlapaleria, muebleria, muebles, home depot, the home depot, ikea, lavanderia,
    tintoreria, renta, plomeria`,
  Servicios: `cfe, telmex, telcel, movistar, bait, izzi, totalplay, total play, megacable, at t, att, sky, dish,
    naturgy, gas natural, gas lp, agua potable, predial, tenencia, seguro, seguros, google one,
    icloud, apple com bill`,
  Salud: `farmacia, farmacias, farmacia guadalajara, farmacias similares, hospital, clinica, consultorio,
    laboratorio, laboratorios, dental, dentista, optica, doctor, veterinaria, salud digna, gimnasio, gym,
    smart fit, smartfit`,
  Entretenimiento: `cine, cinepolis, cinemex, teatro, museo, boletos, ticketmaster, netflix, spotify,
    disney plus, disneyplus, hbo max, hbomax, max com, prime video, vix, crunchyroll, youtube,
    youtubepremium, steam, steamgames, playstation, xbox, nintendo`,
  Ropa: `zapateria, zapatos, calzado, boutique, ropa, zara, bershka, pull bear, stradivarius, h m,
    c a, suburbia, cuidado con el perro, shein, nike, adidas`,
  'Educación': `colegio, escuela, universidad, instituto, colegiatura, papeleria, libreria, librerias,
    gandhi, udemy, coursera, platzi, duolingo, office depot, officemax`,
};

const INTEGRADAS = Object.entries(PALABRAS)
  .flatMap(([categoria, lista]) => lista.split(',').map((p) => [` ${p.trim().replace(/\s+/g, ' ')} `, categoria]))
  .sort((a, b) => b[0].length - a[0].length); // la más específica primero

const normalizar = (t) => simplificar(t).replace(/['’]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();

/**
 * Nombre del comercio con el que se guarda una regla: sin mensualidad ("01 DE 09"),
 * plazo ("A 09 MSI") ni números largos (sucursal, folio), que cambian en cada compra.
 */
export function comercio(descripcion) {
  const completo = normalizar(descripcion);
  const corto = completo
    .replace(/^\d{1,2} de \d{1,2} /, '')
    .replace(/ a \d{1,2} m[sc]i\b.*$/, '')
    .split(' ')
    .filter((p) => !/\d.*\d.*\d/.test(p))
    .join(' ');
  return corto || completo;
}

/** `aprendidas`: Map de comercio a categoría; siempre gana a las reglas integradas. */
export function clasificar(movimiento, aprendidas = new Map()) {
  const clave = comercio(movimiento.descripcion);
  if (aprendidas.has(clave)) return aprendidas.get(clave);
  if (movimiento.tipo === 'interes') return 'Otros';
  if (movimiento.tipo === 'pago') return SIN_CLASIFICAR;
  const texto = ` ${clave} `;
  return INTEGRADAS.find(([palabra]) => texto.includes(palabra))?.[1] ?? SIN_CLASIFICAR;
}
