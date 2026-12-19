// Tipos de regalo y tiendas que se sugieren a quienes miran una lista (nunca a su dueño).
// Puedes añadir, quitar o cambiar tiendas aquí y volver a publicar (firebase deploy).
//  - "id": nombre corto y estable de la tienda (solo letras minúsculas y números, sin guiones ni espacios). Sirve para recordar
//    qué tiendas han marcado los usuarios como "no está"; si cambias un id, esas marcas dejan de aplicarse.
//  - "{q}" se sustituye por el nombre del regalo (ya codificado para una dirección web).
//  - Las tiendas con "google()" abren una búsqueda en Google limitada a esa web: funciona aunque la tienda cambie su buscador.
//  - Si cambias las CLAVES de los tipos (ropa, juegos...), actualiza también la lista de firestore.rules (función categoriaOk).
const google = dominio => `https://www.google.com/search?q={q}+site%3A${dominio}`;
const amazon = { id: 'amazon', nombre: 'Amazon', url: 'https://www.amazon.es/s?k={q}' };
const corteIngles = { id: 'corteingles', nombre: 'El Corte Inglés', url: google('elcorteingles.es') };
const fnac = { id: 'fnac', nombre: 'Fnac', url: google('fnac.es') };
const mediaMarkt = { id: 'mediamarkt', nombre: 'MediaMarkt', url: google('mediamarkt.es') };
const decathlon = { id: 'decathlon', nombre: 'Decathlon', url: google('decathlon.es') };
const zalando = { id: 'zalando', nombre: 'Zalando', url: google('zalando.es') };

export const COMPARAR = 'https://www.google.com/search?tbm=shop&q={q}';

export const CATEGORIAS = {
  ropa:       { icono: '👕', nombre: 'Ropa',       tiendas: [zalando, corteIngles, amazon, decathlon] },
  juegos:     { icono: '🎮', nombre: 'Juegos',     tiendas: [{ id: 'steam', nombre: 'Steam', url: 'https://store.steampowered.com/search/?term={q}' }, { id: 'game', nombre: 'GAME', url: google('game.es') }, fnac, mediaMarkt, amazon] },
  cosmetica:  { icono: '💄', nombre: 'Cosmética',  tiendas: [{ id: 'sephora', nombre: 'Sephora', url: google('sephora.es') }, { id: 'druni', nombre: 'Druni', url: google('druni.es') }, { id: 'primor', nombre: 'Primor', url: google('primor.eu') }, corteIngles, amazon] },
  libros:     { icono: '📚', nombre: 'Libros',     tiendas: [{ id: 'casadellibro', nombre: 'Casa del Libro', url: google('casadellibro.com') }, fnac, { id: 'agapea', nombre: 'Agapea', url: google('agapea.com') }, amazon] },
  tecnologia: { icono: '🎧', nombre: 'Tecnología', tiendas: [{ id: 'pccomponentes', nombre: 'PcComponentes', url: google('pccomponentes.com') }, mediaMarkt, fnac, corteIngles, amazon] },
  juguetes:   { icono: '🧸', nombre: 'Juguetes',   tiendas: [{ id: 'juguettos', nombre: 'Juguettos', url: google('juguettos.com') }, { id: 'toysrus', nombre: 'Toys"R"Us', url: google('toysrus.es') }, corteIngles, amazon] },
  deporte:    { icono: '⚽', nombre: 'Deporte',    tiendas: [decathlon, corteIngles, amazon] },
  hogar:      { icono: '🏠', nombre: 'Hogar',      tiendas: [{ id: 'ikea', nombre: 'IKEA', url: google('ikea.com/es') }, { id: 'leroymerlin', nombre: 'Leroy Merlin', url: google('leroymerlin.es') }, { id: 'maisonsdumonde', nombre: 'Maisons du Monde', url: google('maisonsdumonde.com') }, amazon] },
  joyas:      { icono: '💍', nombre: 'Joyas',      tiendas: [corteIngles, zalando, amazon] },
  otro:       { icono: '🎁', nombre: 'Otro',       tiendas: [amazon, corteIngles, fnac] }
};
