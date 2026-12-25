// Convierte un PDF en renglones con posición. Es común a todos los bancos: aquí no
// va nada de un formato en particular. Todo ocurre en el dispositivo.

/** El orden interno de un PDF no es de fiar: los renglones se arman por coordenadas. */
export function agruparRenglones(fragmentos, pagina) {
  const TOLERANCIA = 2.5; // puntos; menos que la distancia entre renglones
  const grupos = [];
  for (const f of [...fragmentos].sort((a, b) => a.y - b.y)) {
    const ultimo = grupos.at(-1);
    if (ultimo && f.y - ultimo.y <= TOLERANCIA) ultimo.fragmentos.push(f);
    else grupos.push({ pagina, y: f.y, fragmentos: [f] });
  }
  for (const g of grupos) {
    g.fragmentos.sort((a, b) => a.x - b.x);
    let fin = null;
    g.texto = '';
    for (const f of g.fragmentos) {
      if (fin !== null && f.x - fin > 1) g.texto += ' ';
      g.texto += f.texto;
      fin = f.x + f.ancho;
    }
    g.texto = g.texto.replace(/\s+/g, ' ').trim();
  }
  return grupos;
}

function traducirError(e) {
  if (e.name === 'PasswordException') {
    return new Error('El PDF tiene contraseña. Guarda una copia sin contraseña y vuelve a intentarlo.');
  }
  if (e.name === 'InvalidPDFException') return new Error('El archivo está dañado o no es un PDF.');
  return new Error('No se pudo leer el PDF. Puede estar dañado; descárgalo otra vez de tu banco.');
}

export async function leerPDF(bytes) {
  let pdfjs;
  try {
    // Pesa casi 2 MB: solo se carga al importar.
    pdfjs = await import('../lib/pdfjs/pdf.min.js');
  } catch {
    throw new Error('No se pudo cargar el lector de PDF. Cierra la app, ábrela con conexión e intenta otra vez.');
  }
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdfjs/pdf.worker.min.js', import.meta.url).href;
  const tarea = pdfjs.getDocument({
    data: bytes,
    verbosity: 0, // nada del contenido en la consola
    // Solo se extrae texto: no hacen falta WebAssembly, fuentes ni otros archivos.
    useWasm: false,
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const renglones = [];
  try {
    const pdf = await tarea.promise;
    for (let n = 1; n <= pdf.numPages; n++) {
      const pagina = await pdf.getPage(n);
      const vista = pagina.getViewport({ scale: 1 });
      const { items } = await pagina.getTextContent();
      const fragmentos = [];
      for (const i of items) {
        if (!i.str?.trim()) continue;
        const m = pdfjs.Util.transform(vista.transform, i.transform);
        if (Math.abs(m[1]) > Math.abs(m[0]) * 0.1) continue; // texto girado de los márgenes
        fragmentos.push({ x: m[4], y: m[5], ancho: i.width, texto: i.str.normalize('NFC') });
      }
      renglones.push(...agruparRenglones(fragmentos, n));
    }
  } catch (e) {
    throw traducirError(e);
  } finally {
    await tarea.destroy().catch(() => {});
  }
  if (!renglones.length) {
    throw new Error('El PDF no tiene texto; parece una imagen escaneada. Descarga el original de tu banco.');
  }
  return { renglones };
}
