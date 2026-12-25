// Clasificación por concepto. Lógica pura: sin DOM ni IndexedDB.
// Solo cadenas conocidas y palabras genéricas de México. Los comercios propios
// del usuario se aprenden en su dispositivo cuando corrige un concepto.
import { SIN_CLASIFICAR, compararGastos, porClasificar, simplificar } from './logica.js';

// La coincidencia es por palabra completa. Se dejan fuera las palabras ambiguas y las
// tiendas que venden de todo (Amazon, Mercado Libre, Liverpool): esas se preguntan.
const PALABRAS = {
  Restaurantes: `restaurante, restaurantes, restaurant, rest, taqueria, tacos, taco, cafe, cafeteria, coffee,
    pizza, pizzas, pizzeria, sushi, mariscos, marisqueria, burger, burgers, hamburguesas, cocina, fonda,
    antojitos, birria, birrieria, barbacoa, pasteleria, panaderia, reposteria, neveria, heladeria, helados,
    paleteria, loncheria, torteria, tortas, rosticeria, pollos asados, asador, parrilla, cantina, cerveceria,
    pozoleria, menuderia, tamales, cenaduria, gorditas, chilaquiles, crepas, donas, buffet, bistro, trattoria,
    ramen, alitas, wings, steak house, comida corrida, cocina economica, uber eats, ubereats, didi food,
    didifood, rappi, sin delantal, starbucks, mcdonalds, mc donalds, mcdonald s, burger king, kfc,
    kentucky fried chicken, dominos, dominos pizza, domino s pizza, little caesars, pizza hut, papa johns,
    papa john s, subway, vips, toks, italianni s, italiannis, carls jr, carl s jr, wingstop, el globo,
    buffalo wild wings, chilis, chili s, applebees, applebee s, ihop, dennys, denny s, olive garden,
    p f changs, pf changs, panda express, dairy queen, krispy kreme, dunkin, tim hortons, cinnabon,
    church s chicken, churchs chicken, el pollo loco, pollo feliz, sushi itto, sirloin stockade,
    la casa de tono, los bisquets obregon, potzollcalli, cielito querido, caffenio, sanborns cafe`,
  'Súper': `super, supermercado, supermercados, minisuper, mini super, abarrotes, abarrotera, miscelanea,
    fruteria, frutas y verduras, verduleria, recauderia, carniceria, carnes, pescaderia, cremeria,
    salchichoneria, tortilleria, polleria, dulceria, licoreria, vinateria, vinos y licores, modelorama,
    mercado municipal, central de abasto, walmart, wal mart, wm supercenter, superama, sumesa,
    bodega aurrera, aurrera, bga aur, soriana, city club, chedraui, heb, h e b, la comer, city market, fresko,
    costco, sams, sams club, sam s club, s mart, calimax, casa ley, super ley, alsuper, smart final, merza,
    arteli, cornershop, tiendas neto, tiendas 3b, tienda 3b, oxxo, 7 eleven, seven eleven, circle k,
    tiendas extra`,
  Transporte: `gasolinera, gasolineria, gasolina, gas station, combustible, combustibles, estacion de servicio,
    pemex, oxxo gas, oxxogas, hidrosina, petro 7, petro seven, petroseven, shell, repsol, chevron, uber,
    uber trip, didi, didi rides, cabify, indrive, indriver, blablacar, taxi, taxis, estacionamiento,
    estacionamientos, parking, parkimovil, parquimetro, parquimetros, valet parking, caseta, casetas, capufe,
    autopista, autopistas, peaje, telepeaje, televia, autobuses, ado, primera plus, etn turistar, omnibus,
    estrella blanca, estrella roja, flixbus, metrobus, metrorrey, tren ligero, tren maya, ecobici, volaris,
    aeromexico, viva aerobus, vivaaerobus, aerolineas, airlines, aeropuerto, rent a car, verificentro,
    verificacion vehicular, refaccionaria, refacciones, autozone, llantera, llantas, vulcanizadora,
    taller mecanico, taller automotriz, autolavado, car wash`,
  Casa: `ferreteria, tlapaleria, muebleria, muebles, colchones, dormimundo, home depot, the home depot, sodimac,
    construrama, materiales para construccion, material electrico, comex, pinturas, vidrieria, cerrajeria,
    carpinteria, tapiceria, jardineria, vivero, ikea, zara home, h m home, lavanderia, lavanderias, tintoreria,
    tintorerias, renta, arrendamiento, inmobiliaria, cuota de mantenimiento, plomeria, plomero, electricista,
    fumigacion, fumigaciones, articulos de limpieza, productos de limpieza`,
  Servicios: `cfe, comision federal de electricidad, telmex, telefonos de mexico, telcel, movistar, bait, unefon,
    virgin mobile, izzi, totalplay, total play, megacable, axtel, starlink, at t, att, sky, dish,
    tiempo aire, servicio de internet, telefonia, naturgy, gas natural, gas lp, zeta gas, gas bienestar, agua potable,
    agua y drenaje, sistema de aguas, predial, tenencia, refrendo, tesoreria, registro civil, notaria, seguro,
    seguros, gnp, metlife, mapfre, paqueteria, mensajeria, dhl, fedex, estafeta, redpack, paquetexpress,
    google one, google storage, google workspace, google cloud, icloud, apple com bill,
    openai, chatgpt, anthropic, claude ai, midjourney, perplexity, cursor ai, github, elevenlabs, replit,
    microsoft, msft, adobe, canva, figma, notion labs, notion so, dropbox, evernote, todoist, grammarly, deepl,
    1password, nordvpn, expressvpn, surfshark, zoom us, zoom com, linkedin, godaddy, hostinger, namecheap,
    cloudflare, digitalocean, vercel, netlify, wix com, squarespace, amazon web services, aws`,
  Salud: `farmacia, farmacias, farmacia guadalajara, farmacias similares, farmacias del ahorro, fahorro, dr simi,
    botica, medicamentos, hospital, hospitales, sanatorio, cruz roja, clinica, clinicas, consultorio,
    consultorios, medico, medica, medicos, laboratorio, laboratorios, analisis clinicos, rayos x, radiologia,
    imss, instituto mexicano del seguro social, issste, dental, dentista, odontologia, ortodoncia, optica,
    opticas, devlyn, lentes, doctor, doctora, doctoralia, pediatra, dermatologia, ginecologia, psicologia,
    psicologo, psicologa, fisioterapia, nutriologo, nutriologa, ortopedia, veterinaria, veterinario,
    salud digna, gimnasio, gym, crossfit, fitness, yoga, pilates, smart fit, smartfit, sport city,
    sports world, totalpass, wellhub, gympass`,
  Entretenimiento: `cine, cines, cinepolis, cinemex, cineteca, teatro, museo, museos, zoologico, acuario, boliche,
    billar, karaoke, six flags, kidzania, boletos, boletia, superboletos, ticketmaster, eticket, conciertos,
    netflix, spotify, disney, disney plus, disneyplus, hbo, hbo max, hbomax, max com, paramount plus,
    prime video, primevideo, amazon prime, amazon music, apple tv, apple music, vix, mubi, claro video,
    crunchyroll, deezer, youtube, youtubepremium, twitch, patreon, kindle unlimited, google play, videojuegos,
    gameplanet, game planet, steam, steamgames, playstation, xbox, microsoft xbox, nintendo, roblox,
    epic games, riot games, blizzard, ubisoft, discord, melate, casino`,
  Ropa: `zapateria, zapaterias, zapatos, calzado, boutique, ropa, uniformes, lenceria, sastreria, costurera,
    joyeria, relojeria, jeans, zara, bershka, pull bear, pull and bear, stradivarius, massimo dutti, h m,
    c a, uniqlo, forever 21, old navy, american eagle, aeropostale, hollister, calvin klein, tommy hilfiger,
    lacoste, levis, levi s, mens fashion, men s fashion, shasa, victorias secret, victoria s secret, suburbia,
    cuidado con el perro, shein, nike, adidas, puma, reebok, under armour, new balance, converse, vans,
    skechers, flexi, price shoes, innovasport, innova sport, dportenis, deportes marti, decathlon`,
  'Educación': `colegio, escuela, universidad, instituto, preparatoria, secundaria, kinder, jardin de ninos,
    guarderia, academia, colegiatura, colegiaturas, curso, cursos, diplomado, capacitacion, unam,
    tec de monterrey, papeleria, papelerias, libreria, librerias, libros, copias, fotocopias, gandhi, porrua,
    fondo de cultura economica, kumon, harmon hall, interlingua, berlitz, open english, udemy, coursera, platzi,
    duolingo, babbel, busuu, domestika, crehana, skillshare, masterclass, datacamp, codecademy, office depot,
    officemax, office max`,
  'Tecnología': `laptop, laptops, computadora, computadoras, equipo de computo, celulares, electronica,
    reparacion de celulares, reparacion de computadoras, accesorios para celular, apple store, mac store,
    macstore, ishop, samsung store, xiaomi, lenovo, dell, logitech, best buy, steren, radioshack, radio shack,
    cyberpuerta, ddtech, digitalife, pcel`,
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
  const aprendida = aprendidas.get(clave) ?? SIN_CLASIFICAR; // antes se podía elegir "Sin clasificar"
  if (aprendida !== SIN_CLASIFICAR) return aprendida;
  if (movimiento.tipo === 'interes') return 'Otros';
  if (movimiento.tipo === 'pago') return SIN_CLASIFICAR;
  const texto = ` ${clave} `;
  return INTEGRADAS.find(([palabra]) => texto.includes(palabra))?.[1] ?? SIN_CLASIFICAR;
}

/**
 * Gastos guardados sin concepto, agrupados por comercio; los manuales van uno por uno.
 * `comercio` es '' en los manuales y `sugerencia` es '' si las reglas no lo reconocen.
 */
export function agruparPendientes(gastos, aprendidas) {
  const grupos = new Map();
  for (const g of gastos.filter(porClasificar).sort(compararGastos)) {
    const nombre = g.cuentaId ? comercio(g.descripcion) : '';
    const clave = JSON.stringify([nombre, nombre ? '' : g.id]);
    const grupo = grupos.get(clave) ?? { comercio: nombre, gastos: [], centavos: 0, sugerencia: '' };
    grupo.gastos.push(g);
    grupo.centavos += g.centavos;
    const concepto = nombre ? clasificar(g, aprendidas) : SIN_CLASIFICAR;
    if (concepto !== SIN_CLASIFICAR) grupo.sugerencia ||= concepto;
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].sort((a, b) => b.gastos.length - a.gastos.length || b.centavos - a.centavos);
}
