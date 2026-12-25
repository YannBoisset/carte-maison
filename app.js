'use strict';

/* ---------------------------------------------------------------------------
   Carte de la maison : le site.
   Le contenu vit dans une base Firestore. Les invités lisent la carte après avoir
   donné la réponse à la question secrète ; l'hôte se connecte avec son compte Google.
   Ce fichier porte la logique et l'interface. L'accès à la base lui est fourni au
   démarrage : backend-firebase.js en ligne, une base simulée pendant les essais.
   --------------------------------------------------------------------------- */

var QR_URL = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';

/* Vocabulaire : [clé enregistrée, libellé affiché]. Les clés ne changent jamais, les libellés peuvent. */
var DIETS = [
  ['halal', 'Halal'], ['casher', 'Casher'], ['vegetarien', 'Végétarien'], ['vegan', 'Végan'],
  ['sans-porc', 'Sans porc'], ['sans-alcool', 'Sans alcool'], ['sans-gluten', 'Sans gluten'], ['sans-lactose', 'Sans lactose']
];
/* Ce qu'une étiquette garantit en plus d'elle-même, pour le filtre des invités. */
var IMPLIES = {
  vegan: ['vegetarien', 'sans-porc', 'sans-lactose'],
  vegetarien: ['sans-porc'],
  halal: ['sans-porc', 'sans-alcool'],
  casher: ['sans-porc']
};
/* [clé, au singulier, titre de rubrique] */
var KINDS = [
  ['vin-rouge', 'Vin rouge', 'Vins rouges'], ['vin-blanc', 'Vin blanc', 'Vins blancs'], ['vin-rose', 'Vin rosé', 'Vins rosés'],
  ['effervescent', 'Effervescent', 'Effervescents'], ['vin-doux', 'Vin doux ou muté', 'Vins doux et mutés'],
  ['whisky', 'Whisky', 'Whiskies'], ['rhum', 'Rhum', 'Rhums'], ['gin', 'Gin', 'Gins'],
  ['cognac', 'Cognac ou armagnac', 'Cognacs et armagnacs'], ['tequila', 'Tequila ou mezcal', 'Tequilas et mezcals'],
  ['liqueur', 'Liqueur', 'Liqueurs'], ['autre', 'Autre bouteille', 'Autres bouteilles']
];
var EYES = [['pale', 'Pâle'], ['moyenne', 'Moyenne'], ['profonde', 'Profonde']];
var FINISHES = [['courte', 'Courte'], ['mi-longue', 'Moyenne'], ['longue', 'Longue']];
var AROMAS_WINE = [
  ['fruits-rouges', 'Fruits rouges'], ['fruits-noirs', 'Fruits noirs'], ['agrumes', 'Agrumes'], ['fruits-blancs', 'Pomme, poire, pêche'],
  ['exotique', 'Fruits exotiques'], ['fleurs', 'Fleurs'], ['vegetal', 'Herbes, végétal'], ['epices', 'Épices'],
  ['boise-vanille', 'Boisé, vanille'], ['grille', 'Grillé, fumé'], ['sous-bois', 'Sous-bois, cuir'], ['brioche', 'Beurre, brioche'],
  ['miel', 'Miel'], ['mineral', 'Minéral']
];
var AROMAS_SPIRIT = [
  ['vanille', 'Vanille, caramel'], ['fruits-secs', 'Fruits secs'], ['fruits-frais', 'Fruits frais'], ['agrumes', 'Agrumes'],
  ['epices', 'Épices'], ['boise', 'Boisé'], ['tourbe', 'Fumé, tourbé'], ['fleurs', 'Fleurs'],
  ['miel', 'Miel'], ['cereales', 'Céréales, pain'], ['vegetal', 'Herbes, végétal'], ['cuir', 'Cuir, tabac']
];
var FEELS_COCKTAIL = [
  ['sucre', 'Sucré'], ['acidule', 'Acidulé'], ['amer', 'Amer'], ['fruite', 'Fruité'], ['herbace', 'Herbacé'],
  ['epice', 'Épicé'], ['fume', 'Fumé'], ['puissant', 'Puissant'], ['leger', 'Léger'], ['rafraichissant', 'Rafraîchissant']
];
var FEELS_PLAT = [
  ['gourmand', 'Gourmand'], ['frais', 'Frais'], ['releve', 'Relevé'], ['fondant', 'Fondant'], ['croustillant', 'Croustillant'],
  ['parfume', 'Parfumé'], ['reconfortant', 'Réconfortant'], ['leger', 'Léger'], ['copieux', 'Copieux'], ['surprenant', 'Surprenant']
];
/* Échelles de la bouche : [clé, nom, explication, trois niveaux] */
var SCALES = [
  ['fresh', 'Fraîcheur', "l'acidité qui fait saliver", ['Discrète', 'Présente', 'Vive']],
  ['round', 'Rondeur', "l'impression de sucré", ['Sec', 'Tendre', 'Doux']],
  ['tannin', 'Tanins', 'ce qui râpe un peu la langue', ['Souples', 'Présents', 'Fermes']],
  ['body', 'Corps', 'le poids en bouche', ['Léger', 'Moyen', 'Ample']],
  ['power', 'Puissance', "la chaleur de l'alcool", ['Douce', 'Présente', 'Ardente']]
];

function keysOf(pairs) {
  return pairs.map(function (p) { return p[0]; });
}

function union(a, b) {
  return a.concat(b.filter(function (k) { return a.indexOf(k) < 0; }));
}

var WIFI_KINDS = ['wpa', 'wep', 'open'];
var PHOTO_ID = /^[A-Za-z0-9_-]{16,64}$/;
var DIET_KEYS = keysOf(DIETS);
var KIND_KEYS = keysOf(KINDS);
var EYE_KEYS = keysOf(EYES);
var FINISH_KEYS = keysOf(FINISHES);
var AROMA_KEYS = union(keysOf(AROMAS_WINE), keysOf(AROMAS_SPIRIT));
var FEEL_KEYS = union(keysOf(FEELS_COCKTAIL), keysOf(FEELS_PLAT));

function newId() {
  return 'f' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

function clip(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/* Les clés autorisées présentes dans une liste, sans doublon, dans l'ordre du vocabulaire. */
function pick(list, allowed) {
  if (!Array.isArray(list)) return [];
  return allowed.filter(function (key) { return list.indexOf(key) >= 0; });
}

function oneOf(value, allowed) {
  return allowed.indexOf(value) >= 0 ? value : '';
}

function level(value, max) {
  var n = typeof value === 'number' ? Math.round(value) : 0;
  return n >= 1 && n <= max ? n : 0;
}

/* ---------------------------------------------------------------------------
   Quantités de la ligne Ingrédients : « 5 cl de rhum blanc, 1/2 citron vert, 3 œufs ».
   Un nombre compte comme une quantité s'il ouvre l'ingrédient ou s'il est suivi d'une unité ;
   jamais s'il est suivi de %, de ° ou de « ans ». Tout le reste du texte est rendu tel quel.
   Ces fonctions servent aux doses de la fiche, aux noms affichés sur la carte et à la liste de courses.
   --------------------------------------------------------------------------- */

var GLYPHS = { '½': [1, 2], '⅓': [1, 3], '⅔': [2, 3], '¼': [1, 4], '¾': [3, 4] };
var GLYPH_OF = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾' };
var LETTER = 'A-Za-zÀ-ÖØ-öø-ÿŒœ';
var UNIT_WORDS = 'feuille|tranche|rondelle|pincée|quartier|brin|branche|gousse|verre|dose|part|tasse|shot|sachet|bouteille|canette|boîte|boite|cube|glaçon|trait|goutte|tige|bâton|baton|poignée|louche|filet|noisette|pot|brique|paquet|plaque|carré|lamelle|centilitre|millilitre|litre|kilogramme|kilo|gramme|cuillerée|cuillère|cuillere|cuiller|barspoon|dash|morceau';
/* « zeste » s'accorde comme une unité mais reste dans le nom : on écrit « zeste d'orange » sur une carte. */
var KEPT_WORDS = 'zeste';
var QTY_ONE = '(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?\\s?[½⅓⅔¼¾]|\\d+(?:[.,]\\d+)?|[½⅓⅔¼¾])';
var QTY_SRC = '(' + QTY_ONE + ')(?:(\\s*[-–—]\\s*|\\s+(?:à|ou)\\s+)(' + QTY_ONE + '))?';
var WORD_UNIT = new RegExp('^(\\s*)(' + UNIT_WORDS + '|' + KEPT_WORDS + ')(s|es|x)?((?:\\s+à\\s+(?:soupe|café|cafe|thé|the|dessert))?)(?![' + LETTER + '])', 'i');
var ABBR_UNIT = new RegExp('^(\\s*)(c\\.?\\s?à\\.?\\s?[sc]\\.?|c[àa][sc]|cs|cc|cl|ml|dl|kg|mg|gr|g|l|oz)(?![' + LETTER + '])', 'i');
var KEPT_UNIT = new RegExp('^(?:' + KEPT_WORDS + ')$', 'i');
/* Après un contenant, « de 33 cl » dit sa taille : « 1 canette de 33 cl » fois deux fait deux canettes, pas une canette de 66 cl. */
var CONTAINER = /^(?:bouteille|canette|boîte|boite|sachet|pot|brique|paquet|plaque|verre|tasse|shot|dose)$/i;
var SIZE_LINK = /^\s*(?:de\s+|d['’]\s*)$/i;
var NOT_QTY = new RegExp('^(?:\\s*[%°º]|\\s*(?:ans?|vol|étoiles?|h|min|mn|sec|secondes?|minutes?|heures?|x)(?![' + LETTER + '])|(?:e|er|ère|ème|ième|nde?)(?![' + LETTER + ']))', 'i');
var NOT_BARE = new RegExp('^[\\s-]*(?:up|épices)(?![' + LETTER + '])', 'i');
var BEFORE_QTY = new RegExp('[' + LETTER + '0-9]');
var LINK_WORD = /^\s*(?:de\s+|du\s+|des\s+|d['’]\s*)/i;
var HEAD_NOUN = new RegExp('^(\\s+)([' + LETTER + ']{3,})');
var AFTER_NOUN = /^\s*(?:$|[(,;:]|(?:de|du|des|à|au|aux|en|sans|avec|ou|et|pour)\s|d['’])/i;
var ADJECTIVE = new RegExp('^(\\s+)(verte?|jaune|rouge|blanc|blanche|noire?|rose|frais|fraîche|mûre?|entier|entière|petite?|grande?|gros|grosse|moyenne?|doux|douce|sec|sèche|séchée?|confite?|fumée?|pelée?|dure?|cuite?|crue?)(?![' + LETTER + '])', 'i');

/* Une virgule sépare deux ingrédients, sauf entre deux chiffres collés (« 1,5 cl »). */
function splitIngredients(text) {
  var s = typeof text === 'string' ? text : '';
  var out = [];
  var cur = '';
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    var decimal = ch === ',' && /\d/.test(s.charAt(i - 1)) && /\d/.test(s.charAt(i + 1));
    if (ch === '\n' || ch === ';' || (ch === ',' && !decimal)) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(function (x) { return x.trim(); }).filter(Boolean);
}

function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}

/* Un nombre écrit : entier, décimal (« 1,5 »), fraction (« 1/2 », « 1 1/2 ») ou signe (« ½ », « 1½ »). */
function readNumber(text) {
  var t = text.trim();
  var m;
  /* Une fraction de cuisine a un petit dénominateur : « 50/50 » est une proportion, pas une quantité. */
  if ((m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(t))) return +m[3] >= 2 && +m[3] <= 16 ? { num: +m[1] * +m[3] + +m[2], den: +m[3], style: 'frac' } : null;
  if ((m = /^(\d+)\s*\/\s*(\d+)$/.exec(t))) return +m[2] >= 2 && +m[2] <= 16 ? { num: +m[1], den: +m[2], style: 'frac' } : null;
  if ((m = /^(\d+)(?:[.,]\d+)?\s?([½⅓⅔¼¾])$/.exec(t))) return { num: +m[1] * GLYPHS[m[2]][1] + GLYPHS[m[2]][0], den: GLYPHS[m[2]][1], style: 'glyph' };
  if (GLYPHS[t]) return { num: GLYPHS[t][0], den: GLYPHS[t][1], style: 'glyph' };
  if ((m = /^(\d+)(?:([.,])(\d+))?$/.exec(t))) {
    if (!m[2]) return { num: +m[1], den: 1, style: 'dec', sep: ',' };
    var den = Math.pow(10, m[3].length);
    return { num: +m[1] * den + +m[3], den: den, style: 'dec', sep: m[2] };
  }
  return null;
}

function showNumber(q, times) {
  var num = q.num * times;
  var den = q.den;
  if (q.style === 'dec') return String(Math.round(num / den * 100) / 100).replace('.', q.sep);
  var g = gcd(num, den);
  num /= g;
  den /= g;
  if (den === 1) return String(num);
  var whole = Math.floor(num / den);
  var rest = num - whole * den;
  var glyph = q.style === 'glyph' ? GLYPH_OF[rest + '/' + den] : '';
  return whole ? whole + (glyph || ' ' + rest + '/' + den) : (glyph || rest + '/' + den);
}

/* Les quantités d'un ingrédient, dans l'ordre : où elles sont, ce qu'elles valent, l'unité qui les suit. */
function quantitiesOf(seg) {
  var re = new RegExp(QTY_SRC, 'g');
  var found = [];
  var m;
  while ((m = re.exec(seg))) {
    var start = m.index;
    var end = start + m[0].length;
    if (start > 0 && BEFORE_QTY.test(seg.charAt(start - 1))) continue;
    var a = readNumber(m[1]);
    var b = m[3] ? readNumber(m[3]) : null;
    if (!a || (m[3] && !b)) continue;
    var after = seg.slice(end);
    if (NOT_QTY.test(after)) continue;
    var unit = null;
    var w = WORD_UNIT.exec(after);
    var s = w ? null : ABBR_UNIT.exec(after);
    if (w) unit = { word: true, kept: KEPT_UNIT.test(w[2]), container: CONTAINER.test(w[2]), lead: w[1].length, base: w[2].length, plural: !!w[3], length: w[0].length };
    else if (s) unit = { word: false, kept: false, lead: s[1].length, base: s[2].length, plural: true, length: s[0].length };
    if (!unit) {
      var leading = /^[\s(\-–—•*·]*$/.test(seg.slice(0, start));
      var top = b || a;
      if (!leading || !/^\s+\S/.test(after) || NOT_BARE.test(after) || top.num / top.den >= 100) continue;
    }
    var prev = found[found.length - 1];
    var size = !!(unit && prev && prev.unit && prev.unit.container && SIZE_LINK.test(seg.slice(prev.end + prev.unit.length, start)));
    found.push({ start: start, end: end, a: a, b: b, sep: m[2] || '', unit: unit, size: size });
  }
  return found;
}

function pluralOf(word) {
  if (/[sxz]$/i.test(word) || /al$/i.test(word)) return word;
  return word + (/(?:eau|au|eu)$/i.test(word) ? 'x' : /sh$/i.test(word) ? 'es' : 's');
}

/* Le même ingrédient pour « times » fois la recette. Quand la quantité passe à deux ou plus, l'unité prend son pluriel,
   ainsi que le nom qui suit un nombre seul lorsqu'il n'y a pas d'accord douteux à faire (« 2 citrons verts », « 2 œufs »). */
function scaleSegment(seg, times) {
  if (times === 1) return seg;
  var out = '';
  var last = 0;
  quantitiesOf(seg).forEach(function (q) {
    if (q.size) return;
    out += seg.slice(last, q.start) + showNumber(q.a, times) + (q.b ? q.sep + showNumber(q.b, times) : '');
    last = q.end;
    var top = q.b || q.a;
    var was = top.num / top.den;
    if (was >= 2 || was * times < 2) return;
    var after = seg.slice(q.end);
    if (q.unit) {
      if (!q.unit.word || q.unit.plural) return;
      var stop = q.end + q.unit.lead + q.unit.base;
      out += seg.slice(q.end, q.end + q.unit.lead) + pluralOf(seg.slice(q.end + q.unit.lead, stop));
      last = stop;
      return;
    }
    var head = HEAD_NOUN.exec(after);
    if (!head || head[2].charAt(0) !== head[2].charAt(0).toLowerCase()) return;
    var rest = after.slice(head[0].length);
    var adj = ADJECTIVE.exec(rest);
    if (adj && AFTER_NOUN.test(rest.slice(adj[0].length))) {
      out += head[1] + pluralOf(head[2]) + adj[1] + pluralOf(adj[2]);
      last = q.end + head[0].length + adj[0].length;
    } else if (AFTER_NOUN.test(rest)) {
      out += head[1] + pluralOf(head[2]);
      last = q.end + head[0].length;
    }
  });
  return out + seg.slice(last);
}

/* Le nom seul, sans quantité ni unité : « 5 cl de rhum blanc » et « Rhum blanc (5 cl) » donnent « rhum blanc ». */
function ingredientName(seg) {
  var qs = quantitiesOf(seg);
  if (!qs.length) return seg;
  var out = '';
  var last = 0;
  var unitText = '';
  qs.forEach(function (q) {
    out += seg.slice(last, q.start) + ' ';
    last = q.end;
    if (q.unit && !q.unit.kept) {
      var stop = q.end + q.unit.length;
      var link = LINK_WORD.exec(seg.slice(stop));
      if (!unitText) unitText = seg.slice(q.end, stop).trim();
      last = stop + (link ? link[0].length : 0);
    }
  });
  out = (out + seg.slice(last)).replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:;,.\-–—•*·]+|[\s:;,\-–—]+$/g, '');
  return out || unitText || seg;
}

/* Ce qui a été retiré du nom : « 5 cl », « 8 feuilles », « 1/2 », « 1 canette de 33 cl ». */
function quantityText(seg) {
  var parts = [];
  quantitiesOf(seg).forEach(function (q) {
    var text = seg.slice(q.start, q.end + (q.unit && !q.unit.kept ? q.unit.length : 0)).trim();
    if (q.size && parts.length) parts[parts.length - 1] += ' de ' + text;
    else parts.push(text);
  });
  return parts.join(' + ');
}

function hasQuantities(text) {
  return splitIngredients(text).some(function (seg) { return quantitiesOf(seg).length > 0; });
}

function capital(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* La ligne de la carte : les noms seulement. Une ligne sans quantité reste exactement comme elle a été écrite. */
function ingredientNames(text) {
  var segs = splitIngredients(text);
  var names = segs.map(ingredientName);
  var line = names.join(', ');
  return names.length && names[0] !== segs[0] ? capital(line) : line;
}

/* Deux écritures du même ingrédient donnent la même clé : casse, pluriels et parenthèses ne comptent pas. */
function ingredientKey(name) {
  return name.toLowerCase().replace(/œ/g, 'oe').replace(/\([^)]*\)/g, ' ').split(/[^a-zà-öø-ÿ0-9]+/).filter(Boolean)
    .map(function (word) { return word.length > 3 ? word.replace(/[sx]$/, '') : word; }).join(' ');
}

/* La liste de courses de plusieurs fiches : un ingrédient par ligne, avec les fiches qui l'utilisent et leurs quantités. */
function shoppingList(items) {
  var lines = [];
  var byKey = Object.create(null);
  var missing = [];
  items.forEach(function (it) {
    var title = it.name || 'Sans nom';
    var segs = splitIngredients(it.ingr);
    if (!segs.length) { missing.push(title); return; }
    segs.forEach(function (seg) {
      var name = ingredientName(seg);
      var key = ingredientKey(name) || name.toLowerCase();
      var line = byKey[key];
      if (!line) {
        line = byKey[key] = { key: key, name: capital(name), uses: [] };
        lines.push(line);
      }
      var qty = quantityText(seg);
      var same = line.uses.filter(function (use) { return use.id === it.id; })[0];
      if (!same) line.uses.push({ id: it.id, item: title, qty: qty });
      else if (qty) same.qty = same.qty ? same.qty + ' + ' + qty : qty;
    });
  });
  lines.sort(function (a, b) { return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }); });
  return { lines: lines, missing: missing };
}

/* Remet n'importe quel contenu, y compris celui d'une version précédente, dans la forme attendue,
   toujours avec les mêmes clés dans le même ordre. */
function normalize(raw) {
  var s = raw && typeof raw === 'object' ? raw : {};
  var set = s.settings && typeof s.settings === 'object' ? s.settings : {};
  var ton = s.tonight && typeof s.tonight === 'object' ? s.tonight : {};
  var out = {
    schema: 2,
    rev: s.rev | 0,
    updatedAt: clip(s.updatedAt, 40),
    settings: {
      name: clip(set.name, 60),
      tagline: clip(set.tagline, 160),
      playlistUrl: clip(set.playlistUrl, 600),
      sharePlay: set.sharePlay === true,
      reviewsOpen: set.reviewsOpen !== false,
      wifiName: clip(set.wifiName, 32),
      wifiPass: clip(set.wifiPass, 63),
      wifiKind: oneOf(set.wifiKind, WIFI_KINDS) || 'wpa',
      address: clip(set.address, 80),
      songsOpen: set.songsOpen !== false
    },
    tonight: { label: clip(ton.label, 60), presetId: clip(ton.presetId, 40) },
    items: [],
    presets: [],
    reviews: [],
    songs: []
  };
  var seen = Object.create(null);
  (Array.isArray(s.items) ? s.items : []).slice(0, 500).forEach(function (it) {
    if (!it || typeof it !== 'object') return;
    var id = clip(it.id, 40) || newId();
    if (seen[id]) return;
    seen[id] = true;
    var type = it.type === 'plat' ? 'plat' : it.type === 'cave' ? 'cave' : 'cocktail';
    var cave = type === 'cave';
    var diets = pick(it.diets, DIET_KEYS);
    /* Première version : une seule case, « sans alcool » pour un cocktail, « végétarien » pour un plat. */
    if (!Array.isArray(it.diets) && it.flag === true) diets = [type === 'plat' ? 'vegetarien' : 'sans-alcool'];
    var finished = cave && it.finished === true;
    out.items.push({
      id: id,
      type: type,
      name: clip(it.name, 80),
      cat: cave ? '' : clip(it.cat, 50),
      desc: clip(it.desc, 300),
      ingr: cave ? '' : clip(it.ingr, 1000),
      prep: cave ? '' : clip(it.prep, 3000),
      diets: cave ? [] : diets,
      allergens: cave ? '' : clip(it.allergens, 160),
      kind: cave ? (oneOf(it.kind, KIND_KEYS) || 'autre') : '',
      maker: cave ? clip(it.maker, 80) : '',
      origin: cave ? clip(it.origin, 80) : '',
      vintage: cave ? clip(it.vintage, 40) : '',
      grapes: cave ? clip(it.grapes, 120) : '',
      abv: cave ? clip(it.abv, 20) : '',
      where: cave ? clip(it.where, 120) : '',
      when: cave ? clip(it.when, 40) : '',
      price: cave ? clip(it.price, 30) : '',
      stock: cave ? clip(it.stock, 40) : '',
      note: cave ? clip(it.note, 600) : '',
      showWhere: cave && it.showWhere === true,
      finished: finished,
      on: it.on === true && !finished,
      example: it.example === true
    });
  });
  var seenPreset = Object.create(null);
  (Array.isArray(s.presets) ? s.presets : []).slice(0, 60).forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    var id = clip(p.id, 40) || newId();
    if (seenPreset[id]) return;
    seenPreset[id] = true;
    out.presets.push({
      id: id,
      name: clip(p.name, 60),
      ids: (Array.isArray(p.ids) ? p.ids : []).filter(function (x) { return typeof x === 'string' && seen[x]; }),
      example: p.example === true
    });
  });
  out.reviews = cleanReviews(s.reviews, 1500).filter(function (r) { return seen[r.item]; });
  out.songs = cleanSongs(s.songs, 300);
  return out;
}

/* Une liste enregistrée telle quelle, ou en une seule chaîne séparée par des virgules (la forme gardée dans la base). */
function listOf(value) {
  return Array.isArray(value) ? value : typeof value === 'string' && value ? value.split(',') : [];
}

/* Un avis remis en forme, d'où qu'il vienne : la base, un fichier, le téléphone d'un invité. null s'il ne tient pas debout. */
function cleanReview(r) {
  if (!r || typeof r !== 'object' || typeof r.item !== 'string' || !r.item) return null;
  return {
    id: clip(r.id, 40) || newId(),
    item: clip(r.item, 40),
    at: clip(r.at, 40),
    soiree: clip(r.soiree, 60),
    name: clip(r.name, 30),
    rating: level(r.rating, 5),
    text: clip(r.text, 400),
    eye: oneOf(r.eye, EYE_KEYS),
    nose: pick(listOf(r.nose), AROMA_KEYS),
    feel: pick(listOf(r.feel), FEEL_KEYS),
    fresh: level(r.fresh, 3),
    round: level(r.round, 3),
    tannin: level(r.tannin, 3),
    body: level(r.body, 3),
    power: level(r.power, 3),
    finish: oneOf(r.finish, FINISH_KEYS),
    photo: typeof r.photo === 'string' && PHOTO_ID.test(r.photo) ? r.photo : '',
    example: r.example === true
  };
}

function cleanSong(g) {
  if (!g || typeof g !== 'object') return null;
  var title = tidy(clip(g.title, 120));
  if (!title) return null;
  return {
    id: clip(g.id, 40) || newId(),
    at: clip(g.at, 40),
    soiree: clip(g.soiree, 60),
    title: title,
    artist: tidy(clip(g.artist, 120)),
    name: tidy(clip(g.name, 30)),
    done: g.done === true,
    url: hostedAt(g.url, 'apple.com'),
    art: hostedAt(g.art, 'mzstatic.com')
  };
}

function cleanList(list, max, clean) {
  var seen = Object.create(null);
  var out = [];
  (Array.isArray(list) ? list : []).slice(-max).forEach(function (raw) {
    var one = clean(raw);
    if (!one || seen[one.id]) return;
    seen[one.id] = true;
    out.push(one);
  });
  return out;
}

function cleanReviews(list, max) {
  return cleanList(list, max, cleanReview);
}

function cleanSongs(list, max) {
  return cleanList(list, max, cleanSong);
}

/* La forme d'un avis et d'un morceau dans la base : des champs simples, que les règles de la base vérifient un à un
   quand c'est le téléphone d'un invité qui écrit. */
function reviewDoc(r) {
  var doc = {
    item: r.item, at: r.at, soiree: r.soiree, name: r.name, rating: r.rating, text: r.text,
    eye: r.eye, nose: r.nose.join(','), feel: r.feel.join(','),
    fresh: r.fresh, round: r.round, tannin: r.tannin, body: r.body, power: r.power,
    finish: r.finish, photo: r.photo
  };
  if (r.example) doc.example = true;
  return doc;
}

function songDoc(g) {
  return { at: g.at, soiree: g.soiree, title: g.title, artist: g.artist, name: g.name, done: g.done === true, url: g.url, art: g.art };
}

/* Deux catalogues n'écrivent pas un titre de la même façon : on compare sans majuscules, accents ni ponctuation.
   keep : garder ce qui est entre parenthèses (la version : « Radio Edit », « Live »…), sauf les invités annoncés par feat. */
/* Tout ce qui n'est ni lettre ni chiffre, dans toutes les écritures (ou, sur un très vieux navigateur, en lettres latines). */
var NOT_WORD = (function () {
  try { return new RegExp('[^\\p{L}\\p{N}\\p{M}]+', 'gu'); } catch (e) { return /[^a-z0-9]+/g; }
})();

function songWords(text, keep) {
  var s = (typeof text === 'string' ? text : '').toLowerCase();
  if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[(\[]\s*(feat|ft|featuring|avec|with)\b[^)\]]*[)\]]/g, ' ').replace(/\s(feat|ft|featuring)\b\.?\s.*$/, ' ');
  if (!keep) s = s.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  return tidy(s.replace(/&/g, ' and ').replace(NOT_WORD, ' '));
}

/* Ce qu'on demande au catalogue d'Apple pour retrouver un morceau : son titre sans mention entre parenthèses ni « feat. »,
   puis son artiste. */
function linkTerm(song) {
  var title = tidy(String(song.title || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s(feat|ft|featuring)\b\.?\s.*$/i, ' '));
  return tidy((title || tidy(String(song.title || ''))) + ' ' + String(song.artist || ''));
}

/* L'identifiant d'un morceau chez Apple, tel que son lien direct le porte (…?i=617154366). '' si le lien n'en a pas. */
function appleTrackId(url) {
  var found = /[?&]i=(\d{1,20})(?=&|#|$)/.exec(hostedAt(url, 'apple.com'));
  return found ? found[1] : '';
}

/* Parmi des titres trouvés, celui qui est bien le morceau voulu : même artiste et même titre. S'il en existe plusieurs
   versions, celle qui porte le même nom, sinon celle dont la mention (radio edit, live, remaster…) ressemble le plus à
   celle voulue, en évitant un autre enregistrement que celui demandé. null plutôt qu'un autre morceau. */
var OTHER_TAKES = ['live', 'remix', 'mix', 'acoustic', 'acoustique', 'instrumental', 'karaoke', 'demo', 'cover', 'reprise'];

function bestTrack(rows, wanted) {
  var artist = songWords(wanted.artist, true);
  var exact = songWords(wanted.title, true);
  var loose = songWords(wanted.title, false);
  if (!artist || !loose) return null;
  var base = loose.split(' ');
  var mention = function (title) {
    return songWords(title, true).split(' ').filter(function (w) { return base.indexOf(w) < 0; });
  };
  var want = mention(wanted.title);
  var best = null;
  var bestScore = -Infinity;
  (Array.isArray(rows) ? rows : []).forEach(function (r) {
    if (!r) return;
    var a = songWords(r.artist, true);
    if (!a || !(a === artist || (' ' + a + ' ').indexOf(' ' + artist + ' ') >= 0 || (' ' + artist + ' ').indexOf(' ' + a + ' ') >= 0)) return;
    if (songWords(r.title, false) !== loose) return;
    var score = 1000;
    if (songWords(r.title, true) !== exact) {
      var has = mention(r.title);
      var shared = has.filter(function (w) { return want.indexOf(w) >= 0; });
      var added = has.filter(function (w) { return want.indexOf(w) < 0; });
      score = shared.length * 10 - added.length - (want.length - shared.length)
        - 5 * added.filter(function (w) { return OTHER_TAKES.indexOf(w) >= 0; }).length;
    }
    if (score > bestScore) { best = r; bestScore = score; }
  });
  return best;
}

/* Un identifiant long, tiré au hasard : le nom d'une photo dans la base. */
function longId() {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  var bytes = null;
  try { bytes = crypto.getRandomValues(new Uint8Array(21)); } catch (e) {}
  var out = 'p';
  for (var i = 0; i < 21; i++) out += chars.charAt((bytes ? bytes[i] : Math.floor(Math.random() * 256)) % chars.length);
  return out;
}

/* ----- Morceaux proposés pour la playlist ----- */

function tidy(text) {
  return (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim();
}

/* Deux propositions désignent le même morceau quand leurs titres se confondent et que leurs artistes ne se contredisent pas. */
function sameSong(a, b) {
  var fold = function (text) { return tidy(text).toLowerCase(); };
  if (fold(a.title) !== fold(b.title)) return false;
  return !fold(a.artist) || !fold(b.artist) || fold(a.artist) === fold(b.artist);
}

function songLabel(g) {
  return g.title + (g.artist ? ' — ' + g.artist : '');
}

/* La recherche d'Apple Music sur un titre, dans le pays de la playlist de l'hôte : un simple lien à ouvrir. */
function appleSearchUrl(playlistUrl, g) {
  var country = /^https:\/\/music\.apple\.com\/([a-z]{2})\//i.exec(tidy(playlistUrl));
  return 'https://music.apple.com/' + (country ? country[1].toLowerCase() : 'fr') + '/search?term=' + encodeURIComponent(tidy(g.title + ' ' + g.artist));
}

/* Une adresse écrite par le téléphone d'un invité n'est gardée que si elle mène bien chez Apple, en https. */
function hostedAt(value, domain) {
  if (typeof value !== 'string' || value.length > 300) return '';
  var text = tidy(value);
  var m = /^https:\/\/([a-z0-9.-]+)\/[^\s"'<>\\]*$/i.exec(text);
  if (!m) return '';
  var host = m[1].toLowerCase();
  return host === domain || host.slice(-domain.length - 1) === '.' + domain ? text : '';
}

/* ---------------------------------------------------------------------------
   La carte dans la base : une part que lisent les invités, une part pour l'hôte seul.
   --------------------------------------------------------------------------- */

/* Ce que l'hôte garde pour lui sur une fiche. Le lieu d'achat devient public s'il coche « afficher ». */
var HOST_FIELDS = ['prep', 'where', 'when', 'price', 'stock', 'note'];

function copyOf(object) {
  var copy = {};
  Object.keys(object).forEach(function (key) { copy[key] = object[key]; });
  return copy;
}

/* La carte des invités : réglages, soirée et fiches, sans les notes de l'hôte. */
function publicCard(state) {
  var s = normalize(state);
  return {
    v: 2,
    rev: s.rev,
    updatedAt: s.updatedAt,
    settings: s.settings,
    tonight: s.tonight,
    items: s.items.map(function (it) {
      var copy = copyOf(it);
      HOST_FIELDS.forEach(function (key) { if (key !== 'where' || !it.showWhere) copy[key] = ''; });
      return copy;
    })
  };
}

/* Le carnet de l'hôte : ses notes par fiche et ses sélections de soirée. */
function privateBook(state) {
  var s = normalize(state);
  var notes = {};
  s.items.forEach(function (it) {
    var kept = {};
    var any = false;
    HOST_FIELDS.forEach(function (key) { if (it[key]) { kept[key] = it[key]; any = true; } });
    if (any) notes[it.id] = kept;
  });
  return { notes: notes, presets: s.presets };
}

/* L'inverse : la carte des invités, complétée par le carnet quand c'est l'hôte qui regarde. */
function mergeCard(card, book) {
  var raw = card && typeof card === 'object' ? card : {};
  var notes = book && book.notes && typeof book.notes === 'object' ? book.notes : {};
  return normalize({
    rev: raw.rev,
    updatedAt: raw.updatedAt,
    settings: raw.settings,
    tonight: raw.tonight,
    items: (Array.isArray(raw.items) ? raw.items : []).map(function (it) {
      if (!it || typeof it !== 'object') return it;
      var copy = copyOf(it);
      var mine = typeof it.id === 'string' && Object.prototype.hasOwnProperty.call(notes, it.id) ? notes[it.id] : null;
      if (mine && typeof mine === 'object') {
        HOST_FIELDS.forEach(function (key) { if (typeof mine[key] === 'string' && mine[key]) copy[key] = mine[key]; });
      }
      return copy;
    }),
    presets: book && Array.isArray(book.presets) ? book.presets : []
  });
}

/* La réponse secrète, débarrassée de ce qui varie d'une saisie à l'autre : casse, accents, espaces, ponctuation. */
function plainAnswer(text) {
  var s = (typeof text === 'string' ? text : '').toLowerCase();
  if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/œ/g, 'oe').replace(/æ/g, 'ae');
  try { return s.replace(new RegExp('[^\\p{L}\\p{N}]+', 'gu'), ''); } catch (e) { return s.replace(/[^a-z0-9]+/g, ''); }
}

/* Une carte reçue d'ailleurs (l'ancienne page, une sauvegarde) : le texte d'un fichier, remis en forme. null s'il ne se lit pas. */
function readImport(text) {
  var raw;
  try { raw = JSON.parse(typeof text === 'string' ? text : ''); } catch (e) { return null; }
  if (raw && typeof raw === 'object' && raw.carte && typeof raw.carte === 'object') raw = raw.carte;
  if (!raw || typeof raw !== 'object' || (!Array.isArray(raw.items) && !raw.settings)) return null;
  return normalize(raw);
}

/* Les fiches d'exemple proposées à la mise en place. */
var EXAMPLES = {
  items: [
    {"id": "ex-spritz", "type": "cocktail", "name": "Spritz", "cat": "Classiques", "desc": "L'apéritif orangé, léger et pétillant.", "ingr": "6 cl d'Aperol, 9 cl de prosecco, 1 trait d'eau gazeuse, 1/2 tranche d'orange", "prep": "Dans un grand verre à vin rempli de glaçons : 9 cl de prosecco, 6 cl d'Aperol, un trait d'eau gazeuse. Finir avec une demi-tranche d'orange.", "diets": [], "allergens": "", "on": true, "example": true},
    {"id": "ex-mojito", "type": "cocktail", "name": "Mojito", "cat": "Classiques", "desc": "Frais et mentholé.", "ingr": "5 cl de rhum blanc, 8 feuilles de menthe fraîche, 1/2 citron vert, 2 c. à c. de sucre de canne, eau gazeuse", "prep": "Presser doucement 8 feuilles de menthe avec 2 cuillères à café de sucre et le jus d'un demi-citron vert. Ajouter 5 cl de rhum et de la glace pilée, puis compléter d'eau gazeuse.", "diets": [], "allergens": "", "on": true, "example": true},
    {"id": "ex-negroni", "type": "cocktail", "name": "Negroni", "cat": "Classiques", "desc": "Court et amer, pour les amateurs.", "ingr": "3 cl de gin, 3 cl de vermouth rouge, 3 cl de Campari, 1 zeste d'orange", "prep": "3 cl de gin, 3 cl de vermouth rouge, 3 cl de Campari sur de gros glaçons. Remuer 20 secondes, zeste d'orange.", "diets": [], "allergens": "", "on": false, "example": true},
    {"id": "ex-virgin", "type": "cocktail", "name": "Virgin mojito", "cat": "Sans alcool", "desc": "", "ingr": "8 feuilles de menthe fraîche, 1/2 citron vert, 2 c. à c. de sucre de canne, eau gazeuse", "prep": "Comme le mojito, sans le rhum : compléter avec davantage d'eau gazeuse.", "diets": ["sans-alcool"], "allergens": "", "on": true, "example": true},
    {"id": "ex-houmous", "type": "plat", "name": "Houmous et pain pita", "cat": "À partager", "desc": "", "ingr": "250 g de pois chiches, 2 c. à s. de tahin, 1 citron, 1 gousse d'ail, 1 filet d'huile d'olive", "prep": "Mixer 250 g de pois chiches cuits avec 2 cuillères à soupe de tahin, le jus d'un citron, une gousse d'ail et un filet d'huile d'olive. Détendre à l'eau froide.", "diets": ["vegan"], "allergens": "Sésame, gluten", "on": true, "example": true},
    {"id": "ex-fromages", "type": "plat", "name": "Planche de fromages", "cat": "À partager", "desc": "", "ingr": "Comté, chèvre frais, bleu, noix, raisin", "prep": "Sortir les fromages une heure avant de servir.", "diets": ["sans-porc"], "allergens": "Lait, fruits à coque", "on": true, "example": true},
    {"id": "ex-tiramisu", "type": "plat", "name": "Tiramisu", "cat": "Desserts", "desc": "À préparer la veille.", "ingr": "Mascarpone, café, biscuits à la cuillère, cacao", "prep": "Monter la crème au mascarpone, tremper rapidement les biscuits dans le café froid, alterner deux couches et laisser prendre une nuit au frais. Cacao au moment de servir.", "diets": [], "allergens": "Lait, œuf, gluten", "on": false, "example": true},
    {"id": "ex-rouge", "type": "cave", "name": "Côtes-du-Rhône rouge", "kind": "vin-rouge", "maker": "Domaine d'exemple", "origin": "Vallée du Rhône", "vintage": "2022", "grapes": "Grenache, syrah", "abv": "14 %", "desc": "Le rouge des planches et des grandes tablées.", "where": "Caviste du quartier", "when": "Octobre 2026", "price": "12 €", "stock": "3 bouteilles", "note": "", "showWhere": true, "finished": false, "on": true, "example": true},
    {"id": "ex-rhum", "type": "cave", "name": "Rhum vieux agricole", "kind": "rhum", "maker": "Distillerie d'exemple", "origin": "Martinique", "vintage": "Vieilli 3 ans", "grapes": "Pur jus de canne", "abv": "42 %", "desc": "À siroter sec, ou sur un seul glaçon.", "where": "Rapporté de voyage", "when": "", "price": "", "stock": "1 bouteille", "note": "", "showWhere": false, "finished": false, "on": true, "example": true}
  ],
  presets: [{"id": "ex-apero", "name": "Soirée apéro", "ids": ["ex-spritz", "ex-mojito", "ex-virgin", "ex-houmous", "ex-fromages", "ex-rouge", "ex-rhum"], "example": true}],
  tonight: {"label": "Soirée apéro", "presetId": "ex-apero"}
};

/* ---------------------------------------------------------------------------
   La page elle-même.
   --------------------------------------------------------------------------- */

if (typeof document !== 'undefined') (function () {
  var root = document.getElementById('app');
  if (!root) return;

  var DRAFT_KEY = 'carte-maison:brouillon';
  var UI_KEY = 'carte-maison:ecran';
  var NAME_KEY = 'carte-maison:prenom';
  var SHOP_KEY = 'carte-maison:courses';
  var SPACE_KEY = 'carte-maison:cle';
  var HOST_KEY = 'carte-maison:appareil-hote';
  var KEY_SHAPE = /^c[A-Za-z0-9_-]{32}$/;
  var PHOTO_MAX = 600000; /* caractères d'une photo encodée, soit environ 450 Ko : elle doit tenir dans une fiche de la base */
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  var DOSES = [1, 2, 4, 6];
  var BOTH = ['localStorage', 'sessionStorage'];
  var SESSION = ['sessionStorage'];
  var LOCAL = ['localStorage'];
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var TYPE_KEYS = ['cocktail', 'plat', 'cave'];
  var TABS = ['cocktail', 'plat', 'cave', 'musique'];
  var HTABS = ['soir', 'fiches', 'avis', 'reglages'];
  var TYPES = {
    cocktail: { one: 'Cocktail', many: 'Cocktails', add: 'Ajouter un cocktail', fresh: 'Nouveau cocktail', none: 'Pas de cocktail à la carte pour le moment.' },
    plat: { one: 'Plat', many: 'Plats', add: 'Ajouter un plat', fresh: 'Nouveau plat', none: 'Pas de plat à la carte pour le moment.' },
    cave: { one: 'Bouteille', many: 'Cave', add: 'Ajouter une bouteille', fresh: 'Nouvelle bouteille', none: 'Pas de bouteille à la carte pour le moment.' }
  };
  var STEPS = {
    eye: { title: "L'œil" },
    nose: { title: 'Le nez' },
    mouth: { title: 'La bouche' },
    finish: { title: 'La finale' },
    feel: { title: 'Le ressenti' },
    verdict: { title: 'Le verdict' }
  };
  var LABELS = Object.create(null);
  [DIETS, KINDS, EYES, FINISHES, AROMAS_WINE, AROMAS_SPIRIT, FEELS_COCKTAIL, FEELS_PLAT].forEach(function (pairs) {
    pairs.forEach(function (p) { LABELS[p[0]] = p[1]; });
  });

  /* La base : fournie au démarrage par main.js. null tant que le site n'est pas relié à Firebase. */
  var backend = null;
  /* La porte : la question secrète, lisible par tous. undefined tant qu'elle n'est pas lue, null si la carte n'existe pas encore. */
  var door;
  /* La clé de l'espace des invités : elle se calcule à partir de la réponse à la question, et rien d'autre ne mène à la carte. */
  var spaceKey = '';
  var haveCard = false;
  var lastCard = null;
  var live = { reviews: [], songs: [] };
  /* Qui regarde. host n'est vrai que si la base a accepté de montrer le carnet de l'hôte au compte Google connecté. */
  var who = { known: false, user: null, host: false, checking: false };
  var book = null;
  var boot = { failed: false, denied: false, opening: false };
  var wantSignin = false;
  var stopSpace = null;
  var stopBook = null;

  var PUBLISHED = normalize(null);
  var PUB_JSON = '';
  var state = normalize(null);
  var pending = false;
  var draftTried = false;
  var elsewhere = false;
  var stale = false;
  var shown = 'loading';
  var busy = false;
  var notice = null;
  var qrLoading = false;
  var qrFailed = false;
  var dropped = Object.create(null);
  var photoCache = Object.create(null);
  var photoOrder = [];
  var photoWatch = null;
  var findTimer = 0;
  var findSeq = 0;
  var jsonpCount = 0;
  var ui = {
    mode: 'guest', tab: 'cocktail', htab: 'soir', editing: null, form: null,
    detail: '', tasting: null, filters: { cocktail: [], plat: [] }, wifiOpen: false, shop: false, songsView: false, qrDirect: true,
    song: { title: '', artist: '', name: '', done: '', url: '', art: '', picked: false }
  };
  var temp = {
    confirm: '', presetForm: false, formError: '', tastingError: '', songError: '', songNamed: false, copied: false,
    photoBusy: false, photoError: '', photoData: '', photoSent: '', sending: false, dose: 1, shopText: '',
    gateAnswer: '', gateError: '', gateBusy: false, gateNote: '',
    signReady: false, signBusy: false, signError: '',
    setup: null, access: null, showAnswer: false, welcome: '', found: [], finding: '', pickedArt: '', sent: ''
  };

  var bar = h('div', { class: 'pubbar' });
  bar.hidden = true;
  document.body.appendChild(bar);

  /* ----- Petits outils ----- */

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function h(tag, props) {
    var el = document.createElement(tag);
    var key, value, i;
    if (props) {
      for (key in props) {
        value = props[key];
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') el.className = value;
        else if (key.slice(0, 2) === 'on') el.addEventListener(key.slice(2), value);
        else el.setAttribute(key, value === true ? '' : value);
      }
    }
    for (i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }

  function add(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { add(el, c); }); return; }
    el.appendChild(typeof child === 'string' ? document.createTextNode(typo(child)) : child);
  }

  /* Espaces insécables de la ponctuation française, pour qu'un deux-points ne parte jamais seul à la ligne. */
  function typo(text) {
    return text.replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
  }

  function link(label, action) {
    return h('button', { class: 'link', type: 'button', onclick: action }, label);
  }

  function focusId(id) {
    var el = document.getElementById(id);
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  }

  function toTop() {
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function store(name) {
    try { return window[name] || null; } catch (e) { return null; }
  }

  function readKey(key, names) {
    for (var i = 0; i < names.length; i++) {
      try {
        var st = store(names[i]);
        var raw = st && st.getItem(key);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
    }
    return null;
  }

  function writeKey(key, value, names) {
    names.forEach(function (name) {
      try { var st = store(name); if (st) st.setItem(key, JSON.stringify(value)); } catch (e) {}
    });
  }

  function dropKey(key, names) {
    names.forEach(function (name) {
      try { var st = store(name); if (st) st.removeItem(key); } catch (e) {}
    });
  }

  function httpsUrl(value) {
    var v = (value || '').trim();
    if (!/^https:\/\/\S+$/i.test(v)) return '';
    try { return new URL(v).href; } catch (e) { return ''; }
  }

  function formatDate(value, options) {
    try {
      var d = value ? new Date(value) : new Date();
      if (isNaN(d.getTime())) return '';
      return new Intl.DateTimeFormat('fr-FR', options).format(d);
    } catch (e) { return ''; }
  }

  function decimal(n) {
    return (Math.round(n * 10) / 10).toFixed(1).replace('.', ',').replace(',0', '');
  }

  function plural(n, one, many) {
    return n + ' ' + (n > 1 ? many : one);
  }

  function labelOf(key) {
    return LABELS[key] || key;
  }

  function lower(text) {
    return text.charAt(0).toLowerCase() + text.slice(1);
  }

  /* ----- Données ----- */

  function byType(type) {
    return state.items.filter(function (it) { return it.type === type; });
  }

  function available(type) {
    return byType(type).filter(function (it) { return it.on; });
  }

  function itemById(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }

  function presetById(id) {
    for (var i = 0; i < state.presets.length; i++) if (state.presets[i].id === id) return state.presets[i];
    return null;
  }

  function onIds() {
    return state.items.filter(function (it) { return it.on; }).map(function (it) { return it.id; });
  }

  function matches(preset) {
    var live = Object.create(null);
    state.items.forEach(function (it) { live[it.id] = it.on; });
    var wanted = preset.ids.filter(function (id) { return id in live; });
    if (wanted.length !== onIds().length) return false;
    return wanted.every(function (id) { return live[id]; });
  }

  function groupBy(list, keyOf, labelOfGroup) {
    var groups = [];
    var index = Object.create(null);
    list.forEach(function (it) {
      var key = keyOf(it);
      if (!(key in index)) { index[key] = groups.length; groups.push({ key: key, label: labelOfGroup(it), items: [] }); }
      groups[index[key]].items.push(it);
    });
    return groups;
  }

  function groupsOf(type, list) {
    if (type !== 'cave') {
      return groupBy(list, function (it) { return it.cat.trim().toLowerCase(); }, function (it) { return it.cat.trim(); });
    }
    var groups = groupBy(list, function (it) { return it.kind; }, function (it) { return kindTitle(it.kind); });
    groups.sort(function (a, b) { return KIND_KEYS.indexOf(a.key) - KIND_KEYS.indexOf(b.key); });
    return groups;
  }

  function kindTitle(kind) {
    for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0] === kind) return KINDS[i][2];
    return 'Autres bouteilles';
  }

  function isWine(it) {
    return it.kind.indexOf('vin') === 0 || it.kind === 'effervescent';
  }

  function scalesFor(it) {
    var keys = !isWine(it) ? ['power', 'round', 'body'] : it.kind === 'vin-rouge' ? ['fresh', 'round', 'tannin', 'body'] : ['fresh', 'round', 'body'];
    return SCALES.filter(function (sc) { return keys.indexOf(sc[0]) >= 0; });
  }

  function stepsFor(it) {
    return it.type === 'cave' ? ['eye', 'nose', 'mouth', 'finish', 'verdict'] : ['feel', 'verdict'];
  }

  /* Tout ce qu'une fiche garantit : ses étiquettes et ce qu'elles entraînent. */
  function dietsOf(it) {
    var all = it.diets.slice();
    it.diets.forEach(function (key) {
      (IMPLIES[key] || []).forEach(function (extra) { if (all.indexOf(extra) < 0) all.push(extra); });
    });
    return all;
  }

  function countLabel(type) {
    var pool = byType(type).filter(function (it) { return !it.finished; });
    return available(type).length + ' sur ' + pool.length + ' à la carte';
  }

  function reviewsFor(id) {
    return state.reviews.filter(function (r) { return r.item === id; }).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
  }

  function scoreOf(list) {
    var rated = list.filter(function (r) { return r.rating > 0; });
    var sum = rated.reduce(function (total, r) { return total + r.rating; }, 0);
    return { count: list.length, average: rated.length ? sum / rated.length : 0 };
  }

  function scoreLine(list) {
    var score = scoreOf(list);
    if (!score.count) return '';
    return (score.average ? decimal(score.average) + '/5 · ' : '') + plural(score.count, 'avis', 'avis');
  }

  /* Les clés les plus citées d'un champ à choix multiples, de la plus fréquente à la moins fréquente. */
  function tally(list, field) {
    var counts = Object.create(null);
    list.forEach(function (r) { r[field].forEach(function (key) { counts[key] = (counts[key] || 0) + 1; }); });
    return Object.keys(counts).map(function (key) { return [key, counts[key]]; }).sort(function (a, b) { return b[1] - a[1]; });
  }

  function mostChosen(list, field) {
    var counts = Object.create(null);
    var best = '';
    list.forEach(function (r) {
      if (!r[field]) return;
      counts[r[field]] = (counts[r[field]] || 0) + 1;
      if (!best || counts[r[field]] > counts[best]) best = r[field];
    });
    return best;
  }

  function averageOf(list, field) {
    var given = list.filter(function (r) { return r[field] > 0; });
    if (!given.length) return 0;
    return given.reduce(function (total, r) { return total + r[field]; }, 0) / given.length;
  }

  /* Ce qui se publie d'un geste : réglages, soirée, fiches, sélections. Les avis et les morceaux vivent à part, en direct. */
  function cardParts(s) {
    return { rev: s.rev, updatedAt: s.updatedAt, settings: s.settings, tonight: s.tonight, items: s.items, presets: s.presets };
  }

  function cardJson(s) {
    var n = normalize(cardParts(s));
    return JSON.stringify([n.settings, n.tonight, n.items, n.presets]);
  }

  function isDirty() {
    return who.host && haveCard && cardJson(state) !== PUB_JSON;
  }

  /* ----- Brouillon et écran en cours (gardés d'un rechargement à l'autre) ----- */

  /* Le brouillon de l'hôte reste sur son appareil. Le mot de passe du Wi-Fi n'y est pas écrit : il n'existe que dans la base. */
  function draftRecord() {
    var copy = clone(cardParts(state));
    copy.settings.wifiPass = '';
    return { base: PUBLISHED.rev | 0, state: copy };
  }

  function persistDraft() {
    if (!who.host || !haveCard) return;
    if (isDirty()) writeKey(DRAFT_KEY, draftRecord(), BOTH);
    else dropKey(DRAFT_KEY, BOTH);
  }

  /* Reprend le brouillon gardé sur l'appareil, une fois l'hôte reconnu et la carte reçue. */
  function adoptDraft() {
    var record = readKey(DRAFT_KEY, BOTH);
    if (!record || typeof record !== 'object' || !record.state) return;
    var draft = normalize(cardParts(record.state));
    draft.settings.wifiPass = PUBLISHED.settings.wifiPass;
    draft.rev = PUBLISHED.rev;
    draft.updatedAt = PUBLISHED.updatedAt;
    if (cardJson(draft) === PUB_JSON) { dropKey(DRAFT_KEY, BOTH); return; }
    draft.reviews = live.reviews;
    draft.songs = live.songs;
    state = draft;
    elsewhere = (record.base | 0) !== (PUBLISHED.rev | 0);
  }

  function saveUi() {
    writeKey(UI_KEY, ui, SESSION);
  }

  function blankForm(type) {
    return {
      type: TYPE_KEYS.indexOf(type) >= 0 ? type : 'cocktail', name: '', cat: '', desc: '', ingr: '', prep: '', diets: [], allergens: '',
      kind: 'vin-rouge', maker: '', origin: '', vintage: '', grapes: '', abv: '', where: '', when: '', price: '', stock: '', note: '',
      showWhere: false, finished: false, on: true
    };
  }

  function cleanForm(f) {
    var out = blankForm(f.type);
    ['name', 'cat', 'desc', 'ingr', 'prep', 'allergens', 'maker', 'origin', 'vintage', 'grapes', 'abv', 'where', 'when', 'price', 'stock', 'note'].forEach(function (key) {
      out[key] = clip(f[key], 3000);
    });
    out.diets = pick(f.diets, DIET_KEYS);
    out.kind = oneOf(f.kind, KIND_KEYS) || 'vin-rouge';
    out.showWhere = f.showWhere === true;
    out.finished = f.finished === true;
    out.on = f.on === true;
    return out;
  }

  function cleanTasting(t) {
    if (!t || typeof t !== 'object' || typeof t.item !== 'string') return null;
    return {
      item: clip(t.item, 40), step: Math.max(0, Math.min(4, t.step | 0)),
      eye: oneOf(t.eye, EYE_KEYS), nose: pick(t.nose, AROMA_KEYS), feel: pick(t.feel, FEEL_KEYS),
      fresh: level(t.fresh, 3), round: level(t.round, 3), tannin: level(t.tannin, 3), body: level(t.body, 3), power: level(t.power, 3),
      finish: oneOf(t.finish, FINISH_KEYS), rating: level(t.rating, 5), text: clip(t.text, 400), name: clip(t.name, 30),
      photo: typeof t.photo === 'string' && PHOTO_ID.test(t.photo) ? t.photo : '',
      rid: clip(t.rid, 40) || newId(),
      done: t.done === 'saved' ? 'saved' : ''
    };
  }

  function adoptUi(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (saved.mode === 'host' || saved.mode === 'guest') ui.mode = saved.mode;
    if (TABS.indexOf(saved.tab) >= 0) ui.tab = saved.tab;
    var htab = saved.htab === 'recettes' ? 'fiches' : saved.htab;
    if (HTABS.indexOf(htab) >= 0) ui.htab = htab;
    ui.detail = clip(saved.detail, 40);
    ui.tasting = cleanTasting(saved.tasting);
    var filters = saved.filters && typeof saved.filters === 'object' ? saved.filters : {};
    ui.filters = { cocktail: pick(filters.cocktail, DIET_KEYS), plat: pick(filters.plat, DIET_KEYS) };
    ui.wifiOpen = saved.wifiOpen === true;
    ui.shop = saved.shop === true;
    ui.songsView = saved.songsView === true && !ui.shop;
    var song = saved.song && typeof saved.song === 'object' ? saved.song : {};
    ui.song = {
      title: clip(song.title, 120), artist: clip(song.artist, 120), name: clip(song.name, 30), done: oneOf(song.done, ['saved']),
      url: hostedAt(song.url, 'apple.com'), art: hostedAt(song.art, 'mzstatic.com'), picked: song.picked === true
    };
    var e = saved.editing, f = saved.form;
    if (e && typeof e === 'object' && f && typeof f === 'object') {
      ui.editing = { id: clip(e.id, 40) };
      ui.form = cleanForm(f);
    }
    ui.qrDirect = saved.qrDirect !== false;
    /* Une photo choisie avant un rechargement n'est plus là : elle se rechoisit. */
    if (ui.tasting) ui.tasting.photo = '';
  }

  /* ----- Lien avec la base : ce qui arrive, et la publication ----- */

  function codeOf(err) {
    return err && typeof err.code === 'string' ? err.code.replace(/^.*\//, '') : '';
  }

  function cleanDoor(d) {
    if (!d || typeof d !== 'object') return null;
    return { question: tidy(clip(d.question, 200)), title: tidy(clip(d.title, 60)) };
  }

  function setPublished(card) {
    PUBLISHED = mergeCard(card, who.host ? book : null);
    PUB_JSON = cardJson(PUBLISHED);
  }

  function adoptPublished() {
    state = clone(PUBLISHED);
    state.reviews = live.reviews;
    state.songs = live.songs;
    elsewhere = false;
    if (ui.editing && ui.editing.id && !itemById(ui.editing.id)) ui.editing.id = '';
  }

  /* Range ce que la base a envoyé. La carte en ligne remplace celle de l'écran, sauf si l'hôte a un brouillon en cours :
     son brouillon reste, et un bandeau le prévient quand la carte a changé ailleurs entre-temps. */
  function settle() {
    state.reviews = live.reviews;
    state.songs = live.songs;
    if (!lastCard) return;
    var wasDirty = isDirty();
    var before = PUBLISHED.rev | 0;
    setPublished(lastCard);
    if (!haveCard) { haveCard = true; adoptPublished(); }
    else if (pending) { /* une publication est en route : c'est son résultat qui décide */ }
    else if (!wasDirty) adoptPublished();
    else if ((PUBLISHED.rev | 0) !== before) elsewhere = true;
    if (who.host && !draftTried) { draftTried = true; adoptDraft(); }
  }

  function isTyping() {
    var el = document.activeElement;
    return !!el && root.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && ['checkbox', 'radio', 'file'].indexOf(el.type) < 0;
  }

  /* Une nouveauté arrivée de la base ne redessine pas l'écran sous les doigts de quelqu'un qui écrit : elle attend qu'il ait fini.
     Pour les autres, l'écran se redessine sans bouger : la page reste à la même hauteur, et le bouton en cours garde la main. */
  function sync() {
    if (isTyping()) { stale = true; return; }
    stale = true;
    var el = document.activeElement;
    var focused = el && root.contains(el) ? el.id : '';
    var x = window.pageXOffset;
    var y = window.pageYOffset;
    renderAll();
    if (focused) focusId(focused);
    try { if (window.pageXOffset !== x || window.pageYOffset !== y) window.scrollTo(x, y); } catch (e) {}
  }

  function onCard(card) {
    if (!card) { leaveSpace(); return; }
    lastCard = card;
    sync();
  }

  function onReviews(list) {
    live.reviews = cleanReviews(list, 1500);
    sync();
  }

  function onSongs(list) {
    live.songs = cleanSongs(list, 300);
    sync();
  }

  function onBook(data) {
    if (!who.host) return;
    book = data && typeof data === 'object' ? data : null;
    route();
    sync();
  }

  /* Entre dans l'espace des invités que désigne cette clé, et s'abonne à ce qui s'y passe. */
  function enterSpace(key, card) {
    if (stopSpace) { stopSpace(); stopSpace = null; }
    spaceKey = key;
    haveCard = false;
    lastCard = null;
    live.reviews = [];
    live.songs = [];
    boot.opening = false;
    temp.gateNote = '';
    temp.access = null;
    writeKey(SPACE_KEY, key, LOCAL);
    if (card) lastCard = card;
    stale = true;
    stopSpace = backend.watchSpace(key, { card: onCard, reviews: onReviews, songs: onSongs, error: function () {} });
    renderAll();
  }

  /* L'espace n'existe plus sous cette clé : l'hôte a changé la réponse. Retour à la question. */
  function leaveSpace() {
    if (stopSpace) { stopSpace(); stopSpace = null; }
    var had = haveCard;
    spaceKey = '';
    haveCard = false;
    lastCard = null;
    live.reviews = [];
    live.songs = [];
    boot.opening = false;
    dropKey(SPACE_KEY, LOCAL);
    ui.detail = '';
    ui.tasting = null;
    temp.gateNote = had ? 'La question a changé depuis ta dernière visite.' : '';
    saveUi();
    backend.door().then(function (d) { door = cleanDoor(d); route(); renderAll(); }, function () { renderAll(); });
    renderAll();
  }

  /* Après chaque nouvelle (la porte est lue, l'hôte est reconnu, son carnet arrive) : où aller ? */
  function route() {
    if (!who.host) return;
    if (door === null && !temp.setup) temp.setup = blankSetup();
    if (door && book && KEY_SHAPE.test(book.key || '') && book.key !== spaceKey) enterSpace(book.key, null);
  }

  /* La réponse à la question devient la clé de l'espace : un calcul volontairement lent, pour décourager les essais en série. */
  function deriveKey(plain) {
    var subtle = window.crypto && window.crypto.subtle;
    if (!subtle || typeof TextEncoder !== 'function') return Promise.reject(new Error('crypto'));
    var enc = new TextEncoder();
    return subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveBits']).then(function (material) {
      return subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(backend.salt), iterations: 200000 }, material, 192);
    }).then(function (bits) {
      var bytes = new Uint8Array(bits);
      var text = '';
      for (var i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
      return 'c' + btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    });
  }

  function bookWith(part, key, answer) {
    return {
      key: key || spaceKey,
      answer: typeof answer === 'string' ? answer : (book && typeof book.answer === 'string' ? book.answer : ''),
      notes: part.notes,
      presets: part.presets
    };
  }

  function saveMessage(err) {
    var code = codeOf(err);
    if (code === 'permission-denied' || code === 'unauthenticated') return "La base a refusé l'enregistrement : reconnecte-toi avec ton compte Google d'hôte.";
    if (code === 'resource-exhausted') return "Le quota gratuit de la base est atteint pour aujourd'hui.";
    if (code === 'invalid-argument') return 'La base a refusé cet envoi : il est peut-être trop volumineux.';
    return "La base n'a pas répondu. Réessaie dans un instant.";
  }

  /* Pour un invité : pourquoi son avis, sa photo ou son morceau n'est pas parti. */
  function sendMessage(err, closed) {
    var code = codeOf(err);
    if (code === 'permission-denied') return closed;
    if (code === 'resource-exhausted') return "La carte a reçu trop d'envois aujourd'hui. Réessaie demain.";
    return 'La connexion semble coupée. Réessaie dans un instant.';
  }

  function publish() {
    if (busy || !who.host || !spaceKey || !haveCard) return;
    if (stale) {
      /* Une nouveauté attendait que l'hôte ait fini d'écrire. Si la carte a changé ailleurs entre-temps, le bandeau
         s'affiche d'abord : c'est à lui de confirmer en touchant Publier une seconde fois. */
      var warned = elsewhere;
      stale = false;
      settle();
      if (elsewhere && !warned) { renderAll(); return; }
    }
    temp.confirm = '';
    var next = normalize(cardParts(state));
    next.rev = (PUBLISHED.rev | 0) + 1;
    next.updatedAt = new Date().toISOString();
    var card = publicCard(next);
    var nextBook = bookWith(privateBook(next));
    if (JSON.stringify(card).length > 900000) {
      say('error', 'La carte est trop volumineuse pour la base. Raccourcis quelques fiches. Tes modifications restent en brouillon.');
      return;
    }
    var before = { card: lastCard, book: book };
    busy = true;
    pending = true;
    notice = null;
    persistDraft();
    saveUi();
    refreshStatus();
    backend.saveCard(spaceKey, card, nextBook).then(function () {
      busy = false;
      pending = false;
      lastCard = card;
      book = nextBook;
      setPublished(card);
      adoptPublished();
      dropKey(DRAFT_KEY, BOTH);
      notice = { kind: 'ok', text: 'Carte publiée.' };
      sweepDropped();
      renderAll();
    }, function (err) {
      busy = false;
      pending = false;
      lastCard = before.card;
      book = before.book;
      setPublished(lastCard);
      persistDraft();
      say('error', saveMessage(err) + ' Tes modifications restent en brouillon.');
    });
  }

  /* Une fiche supprimée emporte ses avis : ils quittent la base une fois la suppression publiée. */
  function sweepDropped() {
    var alive = Object.create(null);
    PUBLISHED.items.forEach(function (it) { alive[it.id] = true; });
    var lost = live.reviews.filter(function (r) { return dropped[r.item] && !alive[r.item]; });
    dropped = Object.create(null);
    if (lost.length) backend.deleteReviews(spaceKey, lost.map(function (r) { return { id: r.id, photo: r.photo }; })).catch(function () {});
  }

  function revert() {
    if (temp.confirm !== 'revert') { temp.confirm = 'revert'; renderBar(); return; }
    temp.confirm = '';
    adoptPublished();
    dropped = Object.create(null);
    notice = null;
    ui.editing = null;
    ui.form = null;
    dropKey(DRAFT_KEY, BOTH);
    saveUi();
    renderAll();
  }

  function say(kind, text) {
    notice = { kind: kind, text: text };
    refreshStatus();
  }

  function refreshStatus() {
    renderBar();
  }

  function touched() {
    notice = null;
    if (temp.confirm === 'revert') temp.confirm = '';
    persistDraft();
    renderBar();
  }

  /* ----- Qui regarde : l'hôte, et lui seul, ouvre l'espace hôte ----- */

  /* La page ne décide rien. Elle demande à la base le carnet de l'hôte : les règles de la base ne le montrent qu'au compte
     Google de l'hôte. Une réponse ouvre l'espace hôte, un refus le referme, et aucune adresse ni aucun geste n'y change rien. */
  function onUser(user) {
    who.known = true;
    who.user = user && typeof user === 'object' ? { email: clip(user.email, 200), name: clip(user.name, 80) } : null;
    if (!who.user) { who.checking = false; setHost(false, null); return; }
    var mine = who.user;
    who.checking = true;
    renderAll();
    backend.hostBook().then(function (data) {
      if (who.user !== mine) return;
      who.checking = false;
      setHost(true, data && typeof data === 'object' ? data : null);
    }, function (err) {
      if (who.user !== mine) return;
      who.checking = false;
      var refused = codeOf(err) === 'permission-denied';
      temp.signError = refused ? "Ce compte Google n'est pas celui de l'hôte de cette carte." : "La base n'a pas répondu. Vérifie ta connexion, puis réessaie.";
      if (refused) {
        dropKey(HOST_KEY, LOCAL);
        try { backend.signOut().catch(function () {}); } catch (e) {}
      }
      setHost(false, null);
    });
  }

  function setHost(yes, data) {
    var was = who.host;
    who.host = yes;
    book = yes ? data : null;
    if (stopBook) { stopBook(); stopBook = null; }
    if (yes) {
      writeKey(HOST_KEY, true, LOCAL);
      temp.signError = '';
      if (wantSignin) { wantSignin = false; ui.mode = 'host'; }
      stopBook = backend.watchBook(onBook, function () {});
      route();
    } else if (was || ui.mode === 'host') {
      leaveHost();
    }
    stale = true;
    saveUi();
    renderAll();
  }

  function leaveHost() {
    ui.mode = 'guest';
    ui.editing = null;
    ui.form = null;
    ui.shop = false;
    ui.songsView = false;
  }

  function openSignin() {
    if (who.host) { setMode('host'); return; }
    wantSignin = true;
    temp.signError = '';
    temp.signBusy = false;
    if (!temp.signReady) {
      backend.prepareSignIn().then(function () {
        temp.signReady = true;
        if (wantSignin) renderAll();
      }, function () {
        temp.signError = "La connexion n'a pas pu se préparer. Vérifie ta connexion, puis reviens sur cet écran.";
        if (wantSignin) renderAll();
      });
    }
    renderAll();
    toTop();
  }

  function closeSignin() {
    wantSignin = false;
    temp.signError = '';
    renderAll();
    toTop();
  }

  /* La fenêtre de Google doit s'ouvrir dans le geste même : rien d'asynchrone avant l'appel. */
  function doSignin() {
    if (!temp.signReady || temp.signBusy) return;
    var asked;
    try { asked = Promise.resolve(backend.signIn()); } catch (e) { asked = Promise.reject(e); }
    temp.signBusy = true;
    temp.signError = '';
    renderAll();
    asked.then(function () {
      temp.signBusy = false;
      renderAll();
    }, function (err) {
      temp.signBusy = false;
      var code = codeOf(err);
      temp.signError = code === 'popup-closed-by-user' || code === 'cancelled-popup-request' || code === 'user-cancelled' ? ''
        : code === 'popup-blocked' ? 'La fenêtre de connexion a été bloquée. Autorise les fenêtres pour ce site, puis réessaie.'
          : code === 'unauthorized-domain' ? "Ce site n'est pas encore autorisé dans Firebase : ajoute son adresse dans Authentication, Settings, Authorized domains."
            : code === 'operation-not-allowed' ? "La connexion Google n'est pas encore activée dans Firebase : Authentication, Sign-in method, Google."
              : "La connexion n'a pas abouti. Réessaie.";
      renderAll();
    });
  }

  function signOutHost() {
    dropKey(HOST_KEY, LOCAL);
    try { backend.signOut().catch(function () {}); } catch (e) {}
  }

  /* ----- Navigation ----- */

  function setMode(mode) {
    ui.mode = mode === 'host' && who.host ? 'host' : 'guest';
    temp.confirm = '';
    temp.presetForm = false;
    saveUi();
    renderAll();
    toTop();
  }

  /* L'écran à montrer, d'après ce que l'on sait à cet instant. */
  function stage() {
    if (!backend) return 'unset';
    if (wantSignin && !who.host) return 'signin';
    if (boot.failed) return 'down';
    if (door === undefined) return 'loading';
    if (door === null) return who.host ? 'setup' : who.known && !who.checking ? 'closed' : 'loading';
    if (!spaceKey) return boot.opening || (who.host && book && KEY_SHAPE.test(book.key || '')) ? 'loading' : 'gate';
    if (!haveCard) return 'loading';
    if (ui.mode === 'host' && !who.host) {
      if (!who.known || who.checking) return 'loading';
      leaveHost();
    }
    return 'card';
  }

  function renderAll() {
    if (stale) { stale = false; settle(); }
    shown = stage();
    root.textContent = '';
    root.appendChild(shown === 'card' ? (ui.mode === 'host' ? viewHost() : viewGuest())
      : shown === 'gate' ? viewGate()
        : shown === 'signin' ? viewSignin()
          : shown === 'setup' ? viewSetup()
            : shown === 'closed' ? viewClosed()
              : shown === 'unset' ? viewUnset()
                : shown === 'down' ? viewDown()
                  : h('p', { class: 'boot' }, 'Ouverture de la carte…'));
    renderBar();
    try { document.title = shown === 'card' && state.settings.name.trim() ? state.settings.name.trim() : 'La carte'; } catch (e) {}
  }

  /* ----- Avant la carte : la question secrète, la connexion de l'hôte, la mise en place ----- */

  function hostFoot() {
    return h('p', { class: 'foot' }, h('button', { class: 'link quiet', id: 'host-door', type: 'button', onclick: openSignin }, 'Espace hôte'));
  }

  function cover(eyebrow, title) {
    return h('header', { class: 'mast' },
      h('div', { class: 'mast-top' }, h('p', { class: 'eyebrow' }, h('b', null, eyebrow))),
      h('h1', { class: 'house' }, title));
  }

  function viewUnset() {
    return h('div', { class: 'gate' },
      cover('Mise en place', 'La carte'),
      h('p', { class: 'gate-lead' }, "Ce site n'est pas encore relié à sa base de données : il reste à renseigner la configuration Firebase dans le fichier config.js."));
  }

  function viewDown() {
    return h('div', { class: 'gate' },
      cover('Un instant', 'La carte'),
      h('p', { class: 'gate-lead', id: 'down-why' }, boot.denied
        ? "La base refuse de répondre : ses règles de sécurité ne sont pas encore en place. Elles se collent dans la console Firebase, Firestore Database, onglet Règles."
        : "La carte n'a pas pu s'ouvrir. Vérifie ta connexion, puis réessaie."),
      h('div', { class: 'actions-row' }, h('button', { class: 'btn primary', id: 'retry', type: 'button', onclick: function () { location.reload(); } }, 'Réessayer')));
  }

  function viewClosed() {
    return h('div', { class: 'gate' },
      cover('Bientôt', 'La carte'),
      h('p', { class: 'gate-lead' }, "La carte de la maison n'est pas encore ouverte."),
      hostFoot());
  }

  function viewGate() {
    var wrap = h('div', { class: 'gate' });
    add(wrap, cover('Bienvenue', door.title || 'La carte'));
    if (temp.gateNote) add(wrap, h('p', { class: 'preview', id: 'gate-note' }, temp.gateNote));
    var input = h('input', {
      id: 'gate-answer', type: 'text', maxlength: '80', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go'
    });
    input.value = temp.gateAnswer;
    input.addEventListener('input', function () {
      temp.gateAnswer = input.value;
      if (!temp.gateError) return;
      temp.gateError = '';
      var shownError = document.getElementById('gate-error');
      if (shownError && shownError.parentNode) shownError.parentNode.removeChild(shownError);
    });
    var form = h('form', { class: 'gate-form', id: 'gate-form', novalidate: true },
      h('p', { class: 'gate-lead' }, 'Pour ouvrir la carte, réponds à la question de la maison.'),
      field('gate-answer', door.question || 'La réponse ?', input, 'Majuscules, accents et espaces ne comptent pas.'),
      temp.gateError ? h('p', { class: 'error', id: 'gate-error', role: 'alert' }, temp.gateError) : null,
      h('div', { class: 'actions-row' },
        h('button', { class: 'btn primary', id: 'gate-go', type: 'submit', disabled: temp.gateBusy }, temp.gateBusy ? 'Vérification…' : 'Entrer')));
    form.addEventListener('submit', function (e) { e.preventDefault(); submitGate(); });
    add(wrap, form);
    add(wrap, hostFoot());
    return wrap;
  }

  function gateError(text) {
    temp.gateBusy = false;
    temp.gateError = text;
    renderAll();
    focusId('gate-answer');
  }

  function submitGate() {
    if (temp.gateBusy) return;
    var plain = plainAnswer(temp.gateAnswer);
    if (!plain) { gateError('Écris ta réponse.'); return; }
    temp.gateBusy = true;
    temp.gateError = '';
    renderAll();
    deriveKey(plain).then(function (key) {
      return backend.open(key).then(function (card) { return [key, card]; });
    }).then(function (pair) {
      if (!pair[1]) { gateError("Ce n'est pas la bonne réponse. Demande-la à ton hôte."); return; }
      temp.gateBusy = false;
      temp.gateAnswer = '';
      enterSpace(pair[0], pair[1]);
      toTop();
    }, function (err) {
      gateError(err && err.message === 'crypto'
        ? 'Ce navigateur ne sait pas vérifier la réponse. Ouvre la carte dans Safari ou Chrome.'
        : "La carte n'a pas répondu. Vérifie ta connexion, puis réessaie.");
    });
  }

  /* Une clé déjà connue (lien du QR code, ou téléphone déjà entré) : on l'essaie sans rien demander. */
  function tryKey(key) {
    boot.opening = true;
    backend.open(key).then(function (card) {
      if (spaceKey) return;
      if (card) { enterSpace(key, card); return; }
      boot.opening = false;
      dropKey(SPACE_KEY, LOCAL);
      renderAll();
    }, function () {
      if (spaceKey) return;
      boot.opening = false;
      boot.failed = true;
      renderAll();
    });
  }

  /* Le QR code affiché chez l'hôte porte la clé dans l'adresse, après le # : elle ne part jamais vers un serveur,
     et elle quitte la barre d'adresse dès qu'elle est lue. */
  function takeLinkKey() {
    var m = /^#c=(c[A-Za-z0-9_-]{32})$/.exec(location.hash || '');
    if (!m) return '';
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    return m[1];
  }

  function viewSignin() {
    var wrap = h('div', { class: 'gate' });
    add(wrap, h('div', { class: 'crumb' }, h('button', { class: 'ghost', id: 'signin-back', type: 'button', onclick: closeSignin }, 'Retour')));
    add(wrap, h('h1', { class: 'step-title' }, 'Espace hôte'));
    add(wrap, h('p', { class: 'step-tip' }, "Réservé à l'hôte de la maison. Connecte-toi avec ton compte Google : c'est la base qui vérifie que ce compte est bien le sien."));
    var waiting = temp.signBusy || who.checking;
    add(wrap, h('div', { class: 'actions-row' },
      h('button', { class: 'btn primary', id: 'signin-go', type: 'button', disabled: !temp.signReady || waiting, onclick: doSignin },
        waiting ? 'Vérification…' : temp.signReady ? 'Continuer avec Google' : 'Préparation…')));
    if (temp.signError) add(wrap, h('p', { class: 'error', id: 'signin-error', role: 'alert' }, temp.signError));
    return wrap;
  }

  function blankSetup() {
    return { name: '', question: '', answer: '', source: 'examples', imported: null, importInfo: '', error: '', busy: false };
  }

  function viewSetup() {
    var f = temp.setup || (temp.setup = blankSetup());
    var wrap = h('div', { class: 'setup' });
    add(wrap, h('p', { class: 'step-count' }, 'Mise en place'));
    add(wrap, h('h1', { class: 'step-title' }, 'Ouvrons ta carte'));
    add(wrap, h('p', { class: 'step-tip' }, 'Tu es reconnu comme hôte. Choisis la question que tes invités verront avant d’entrer : tout se change ensuite dans Réglages.'));
    var quiet = function () {
      if (!f.error) return;
      f.error = '';
      var shownError = document.getElementById('u-error');
      if (shownError && shownError.parentNode) shownError.parentNode.removeChild(shownError);
    };
    add(wrap, field('u-name', 'Nom de la maison', bound('input', 'u-name', f, 'name', 60, 'Chez Camille', quiet),
      'Affiché en haut de la carte, une fois la question passée.'));
    add(wrap, field('u-question', 'Question secrète', bound('input', 'u-question', f, 'question', 200, 'Quel est le nom du chat de la maison ?', quiet),
      'Visible par toute personne qui ouvre le site.'));
    var answer = bound('input', 'u-answer', f, 'answer', 80, '', quiet);
    answer.setAttribute('autocapitalize', 'off');
    answer.setAttribute('spellcheck', 'false');
    add(wrap, field('u-answer', 'Réponse', answer,
      'Majuscules, accents et espaces ne comptent pas. Évite une réponse facile à deviner : c’est elle qui protège le Wi-Fi, les avis et les photos.'));

    add(wrap, h('div', { class: 'group' }, h('h2', null, 'Pour commencer')));
    var radios = h('fieldset', { class: 'radios stack' }, h('legend', { class: 'sr' }, 'Contenu de départ'));
    [['import', "Reprendre une carte existante, à partir de son fichier"], ['examples', "Quelques fiches d'exemple"], ['empty', 'Une carte vide']].forEach(function (pair) {
      var input = h('input', { type: 'radio', name: 'u-source', id: 'u-source-' + pair[0], value: pair[0] });
      input.checked = f.source === pair[0];
      input.addEventListener('change', function () { f.source = pair[0]; quiet(); renderAll(); focusId('u-source-' + pair[0]); });
      add(radios, h('label', { class: 'check', for: 'u-source-' + pair[0] }, input, pair[1]));
    });
    add(wrap, radios);
    if (f.source === 'import') {
      var file = h('input', { class: 'file-input', id: 'u-file', type: 'file', 'aria-label': 'Choisir le fichier de la carte' });
      file.addEventListener('change', function () { if (file.files && file.files[0]) readSetupFile(file.files[0]); });
      add(wrap, h('div', { class: 'actions-inline' }, h('span', { class: 'btn small file-button' }, f.imported ? 'Choisir un autre fichier' : 'Choisir le fichier', file)));
      add(wrap, h('p', { class: 'hint', id: 'u-import', role: 'status' }, f.importInfo || 'Le fichier « carte-maison.json » : fiches, sélections, avis et morceaux. Le mot de passe du Wi-Fi et les photos ne sont pas repris.'));
    }
    if (f.error) add(wrap, h('p', { class: 'error', id: 'u-error', role: 'alert' }, f.error));
    add(wrap, h('div', { class: 'actions-row' },
      h('button', { class: 'btn primary', id: 'u-go', type: 'button', disabled: f.busy, onclick: submitSetup }, f.busy ? 'Ouverture…' : 'Ouvrir la carte')));
    add(wrap, h('div', { class: 'actions-inline' }, link('Se déconnecter', signOutHost)));
    return wrap;
  }

  function readSetupFile(file) {
    var f = temp.setup;
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var found = readImport(typeof reader.result === 'string' ? reader.result : '');
      f.imported = found;
      f.error = found ? '' : "Ce fichier n'est pas une carte : choisis le fichier « carte-maison.json ».";
      f.importInfo = found ? 'Carte lue : ' + [plural(found.items.length, 'fiche', 'fiches'), plural(found.presets.length, 'sélection', 'sélections'),
        plural(found.reviews.length, 'avis', 'avis'), plural(found.songs.length, 'morceau', 'morceaux')].join(', ') + '.' : '';
      if (found && !f.name.trim()) f.name = found.settings.name;
      renderAll();
    };
    reader.onerror = function () { f.error = "Ce fichier n'a pas pu être lu."; renderAll(); };
    reader.readAsText(file);
  }

  function setupError(text, id) {
    var f = temp.setup;
    f.busy = false;
    f.error = text;
    renderAll();
    if (id) focusId(id);
  }

  function submitSetup() {
    var f = temp.setup;
    if (!f || f.busy || !who.host) return;
    var question = tidy(f.question);
    var plain = plainAnswer(f.answer);
    if (!question) { setupError('Écris ta question secrète.', 'u-question'); return; }
    if (plain.length < 3) { setupError('Choisis une réponse d’au moins trois lettres ou chiffres.', 'u-answer'); return; }
    if (f.source === 'import' && !f.imported) { setupError('Choisis le fichier de ta carte, ou une autre façon de commencer.'); return; }
    var base = f.source === 'import' ? clone(f.imported)
      : f.source === 'examples' ? normalize({ items: EXAMPLES.items, presets: EXAMPLES.presets, tonight: EXAMPLES.tonight })
        : normalize(null);
    if (tidy(f.name)) base.settings.name = clip(tidy(f.name), 60);
    base.settings.wifiPass = '';
    base.rev = 1;
    base.updatedAt = new Date().toISOString();
    base = normalize(base);
    f.busy = true;
    f.error = '';
    renderAll();
    deriveKey(plain).then(function (key) {
      var card = publicCard(base);
      var nextBook = bookWith(privateBook(base), key, tidy(clip(f.answer, 80)));
      var nextDoor = { question: clip(question, 200), title: '' };
      return backend.setup({
        door: nextDoor, key: key, card: card, book: nextBook,
        reviews: base.reviews.map(function (r) { return { id: r.id, doc: reviewDoc(r) }; }),
        songs: base.songs.map(function (g) { return { id: g.id, doc: songDoc(g) }; })
      }).then(function () {
        door = nextDoor;
        book = nextBook;
        temp.welcome = f.source === 'import' && base.settings.wifiName.trim() && base.settings.wifiKind !== 'open'
          ? 'Ta carte est ouverte. Le mot de passe du Wi-Fi n’a pas été repris : saisis-le dans Réglages, puis publie.'
          : 'Ta carte est ouverte. Le QR code à afficher chez toi est dans Réglages.';
        temp.setup = null;
        ui.mode = 'host';
        ui.htab = 'soir';
        enterSpace(key, card);
        toTop();
      });
    }).catch(function (err) {
      setupError(err && err.message === 'crypto' ? 'Ce navigateur ne sait pas préparer la question. Ouvre le site dans Safari ou Chrome.' : saveMessage(err));
    });
  }

  function openDetail(id) {
    ui.detail = id;
    temp.dose = 1;
    ui.tasting = null;
    saveUi();
    renderAll();
    toTop();
  }

  function closeDetail() {
    ui.detail = '';
    temp.dose = 1;
    ui.tasting = null;
    saveUi();
    renderAll();
    toTop();
  }

  /* ----- Vue des invités : la carte ----- */

  function viewGuest() {
    var taste = ui.tasting && itemById(ui.tasting.item);
    if (taste) return viewTasting(taste);
    var detail = ui.detail && itemById(ui.detail);
    if (detail) return viewDetail(detail);

    var s = state.settings;
    var hasCave = byType('cave').length > 0;
    if (ui.tab === 'cave' && !hasCave) ui.tab = 'cocktail';
    var wrap = h('div', { class: 'guest' });
    if (isDirty()) add(wrap, h('p', { class: 'preview' }, 'Aperçu : ces modifications ne sont pas encore publiées.'));
    var day = formatDate(null, { weekday: 'long', day: 'numeric', month: 'long' });
    add(wrap, h('header', { class: 'mast' },
      h('div', { class: 'mast-top' },
        h('p', { class: 'eyebrow' }, h('b', null, 'À la carte'), day ? ' · ' + day : ''),
        who.host ? h('button', { class: 'ghost', id: 'host-open', type: 'button', onclick: function () { setMode('host'); } }, 'Espace hôte') : null),
      h('h1', { class: 'house' }, s.name.trim() || 'La carte'),
      state.tonight.label.trim() ? h('p', { class: 'stamp' }, state.tonight.label.trim()) : null,
      s.tagline.trim() ? h('p', { class: 'tagline' }, s.tagline.trim()) : null,
      s.wifiName.trim() || s.address.trim() ? h('div', { class: 'mast-row' },
        s.wifiName.trim() ? h('button', {
          class: 'ghost wifi-toggle', id: 'wifi-toggle', type: 'button', 'aria-expanded': ui.wifiOpen ? 'true' : 'false', 'aria-controls': 'wifi',
          onclick: function () { ui.wifiOpen = !ui.wifiOpen; saveUi(); renderAll(); focusId('wifi-toggle'); }
        }, ui.wifiOpen ? 'Masquer le Wi-Fi' : 'Wi-Fi de la maison') : null,
        s.address.trim() ? h('p', { class: 'place', id: 'place' }, pin(), h('span', { class: 'sr' }, 'Adresse : '), s.address.trim()) : null) : null,
      s.wifiName.trim() && ui.wifiOpen ? viewWifi() : null));

    var tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Rubriques de la carte' });
    TABS.forEach(function (key) {
      if (key === 'cave' && !hasCave) return;
      var title = key === 'musique' ? 'Musique' : TYPES[key].many;
      add(tabs, h('button', {
        class: 'tab', type: 'button', role: 'tab', id: 'tab-' + key,
        'aria-selected': ui.tab === key ? 'true' : 'false', 'aria-controls': 'panel',
        onclick: function () { ui.tab = key; saveUi(); renderAll(); focusId('tab-' + key); }
      }, title, key === 'musique' ? null : h('sup', null, String(available(key).length))));
    });
    add(wrap, tabs);

    var panel = h('div', { id: 'panel', role: 'tabpanel', 'aria-labelledby': 'tab-' + ui.tab });
    add(panel, ui.tab === 'musique' ? viewMusic() : viewMenu(ui.tab));
    add(wrap, panel);

    var stamp = state.updatedAt ? formatDate(state.updatedAt, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    if (stamp) add(wrap, h('p', { class: 'stampline' }, 'Carte mise à jour le ' + stamp + '.'));
    if (!who.host) add(wrap, hostFoot());
    return wrap;
  }

  function viewMenu(type) {
    var all = available(type);
    var box = h('div', { class: 'menu' });
    if (!all.length && !(type === 'cave' && byType('cave').length)) { add(box, h('p', { class: 'empty' }, TYPES[type].none)); return box; }

    var list = all;
    if (type !== 'cave') {
      var offered = DIET_KEYS.filter(function (key) {
        return all.some(function (it) { return dietsOf(it).indexOf(key) >= 0; });
      });
      var chosen = ui.filters[type] = pick(ui.filters[type], offered);
      if (offered.length) {
        var filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'Filtrer selon un régime alimentaire' });
        add(filters, h('span', { class: 'legend' }, 'Régime'));
        offered.forEach(function (key) {
          add(filters, h('button', {
            class: 'chip small', type: 'button', 'aria-pressed': chosen.indexOf(key) >= 0 ? 'true' : 'false',
            onclick: function () {
              var now = ui.filters[type];
              ui.filters[type] = now.indexOf(key) >= 0 ? now.filter(function (k) { return k !== key; }) : now.concat([key]);
              saveUi();
              renderAll();
            }
          }, labelOf(key)));
        });
        add(box, filters);
      }
      if (chosen.length) {
        list = all.filter(function (it) {
          var has = dietsOf(it);
          return chosen.every(function (key) { return has.indexOf(key) >= 0; });
        });
        if (!list.length) {
          add(box, h('p', { class: 'empty' }, 'Rien ne correspond à ce filtre ce soir.'));
          add(box, link('Tout afficher', function () { ui.filters[type] = []; saveUi(); renderAll(); }));
          return box;
        }
      }
    }

    if (!all.length) add(box, h('p', { class: 'empty' }, TYPES[type].none));
    var groups = groupsOf(type, list);
    groups.forEach(function (group) {
      var section = h('section', { class: 'sec' });
      if (group.label || groups.length > 1) add(section, h('h2', { class: 'cat' }, group.label || 'Et aussi'));
      group.items.forEach(function (it) { add(section, menuRow(it)); });
      add(box, section);
    });

    if (type === 'cave') {
      var finished = byType('cave').filter(function (it) { return it.finished; });
      if (finished.length) {
        var memory = h('section', { class: 'sec' }, h('h2', { class: 'cat' }, 'Bouteilles terminées'));
        finished.forEach(function (it) { add(memory, menuRow(it)); });
        add(box, memory);
      }
    }
    return box;
  }

  function metaLines(it) {
    if (it.type !== 'cave') return [ingredientNames(it.ingr)];
    return [
      [it.maker, it.origin, it.vintage].map(function (x) { return x.trim(); }).filter(Boolean).join(' · '),
      [it.grapes, it.abv].map(function (x) { return x.trim(); }).filter(Boolean).join(' · ')
    ];
  }

  function menuRow(it) {
    var reviews = reviewsFor(it.id);
    var score = scoreLine(reviews);
    var open = function () { openDetail(it.id); };
    return h('article', { class: 'dish' },
      h('div', { class: 'dish-head' },
        h('h3', { class: 'dish-name' }, h('button', { class: 'dish-open', type: 'button', onclick: open }, it.name || 'Sans nom')),
        it.diets.map(function (key) { return h('span', { class: 'pill ok' }, labelOf(key)); }),
        it.example ? h('span', { class: 'pill ex' }, 'Exemple') : null),
      metaLines(it).map(function (line) { return line ? h('p', { class: 'dish-ingr' }, line) : null; }),
      it.desc.trim() ? h('p', { class: 'dish-desc' }, it.desc.trim()) : null,
      h('button', { class: 'dish-more', type: 'button', onclick: open }, score ? score + ' · voir la fiche' : 'Voir la fiche'));
  }

  function pin() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', 'M8 1.2A4.8 4.8 0 0 0 3.2 6c0 3.5 4.8 8.8 4.8 8.8s4.8-5.3 4.8-8.8A4.8 4.8 0 0 0 8 1.2zm0 6.7a1.9 1.9 0 1 1 0-3.8 1.9 1.9 0 0 1 0 3.8z');
    svg.appendChild(path);
    return svg;
  }

  /* Le texte qu'un téléphone comprend comme « rejoins ce réseau » quand il le lit dans un QR code. */
  function wifiPayload() {
    var s = state.settings;
    var name = s.wifiName.trim();
    if (!name) return '';
    var esc = function (value) { return value.replace(/([\\;,":])/g, '\\$1'); };
    if (s.wifiKind === 'open') return 'WIFI:T:nopass;S:' + esc(name) + ';;';
    if (!s.wifiPass) return '';
    return 'WIFI:T:' + (s.wifiKind === 'wep' ? 'WEP' : 'WPA') + ';S:' + esc(name) + ';P:' + esc(s.wifiPass) + ';;';
  }

  function viewWifi() {
    var s = state.settings;
    var open = s.wifiKind === 'open';
    var box = h('div', { class: 'wifi', id: 'wifi' });
    var payload = wifiPayload();
    if (payload) {
      var qr = h('button', { class: 'wifi-qr', id: 'wifi-qr', type: 'button', 'aria-pressed': 'false', 'aria-label': 'QR code du Wi-Fi : toucher pour agrandir ou réduire' });
      qr.addEventListener('click', function () {
        qr.setAttribute('aria-pressed', box.classList.toggle('big') ? 'true' : 'false');
      });
      drawQr(qr, payload, { label: 'QR code du Wi-Fi', quiet: true, small: true, margin: 2 });
      add(box, qr);
    }
    var copy = null;
    if (!open && s.wifiPass) {
      copy = h('button', { class: 'link', id: 'wifi-copy', type: 'button' }, 'Copier');
      copy.addEventListener('click', function () {
        try { navigator.clipboard.writeText(s.wifiPass).then(function () { copy.textContent = 'Copié'; }, function () {}); } catch (e) {}
      });
    }
    add(box, h('div', { class: 'wifi-text' },
      h('p', { class: 'legend' }, 'Réseau'),
      h('p', { class: 'copyable' }, s.wifiName.trim()),
      h('p', { class: 'legend' }, 'Mot de passe'),
      h('p', { class: 'wifi-pass' },
        h('span', { class: 'copyable' }, open ? 'Aucun, réseau ouvert' : (s.wifiPass || 'Demande-le à ton hôte')), copy)));
    return box;
  }

  function viewMusic() {
    var s = state.settings;
    var url = httpsUrl(s.playlistUrl);
    var apple = /(^|\.)music\.apple\.com$/i.test(url ? new URL(url).hostname : '');
    var box = h('div', { class: 'music' });
    if (url) {
      add(box, h('h2', null, 'La playlist de la soirée'));
      add(box, h('p', null, 'Rejoins la playlist et glisses-y tes morceaux : ils passeront dans la soirée.'));
      add(box, h('a', { class: 'cta', href: url, target: '_blank', rel: 'noopener noreferrer' }, apple ? 'Ouvrir la playlist dans Apple Music' : 'Ouvrir la playlist'));
      if (apple) add(box, h('p', { class: 'note' }, 'Il faut un abonnement Apple Music pour y ajouter des titres.'));
    } else {
      add(box, h('h2', null, 'La playlist arrive'));
      add(box, h('p', null, s.songsOpen
        ? "Le lien de la playlist n'est pas encore en place. En attendant, propose ton morceau juste en dessous."
        : "Le lien de la playlist n'est pas encore en place. En attendant, souffle ton morceau à ton hôte."));
    }
    if (s.sharePlay) {
      add(box, h('div', { class: 'aside' },
        h('p', { class: 'legend' }, 'Sans abonnement'),
        h('p', null, "Demande à ton hôte d'afficher son QR code SharePlay. En le scannant, tu ajoutes des titres à la file d'attente depuis ton téléphone.")));
    }
    if (s.songsOpen) add(box, viewSongs());
    return box;
  }

  /* -- Proposer un morceau : ouvert à tous, abonné ou non. La proposition part dans la base et s'affiche chez tout le monde ;
        l'hôte la retrouve dans Ce soir, et l'ajoute à sa playlist. -- */

  function newestFirst(a, b) {
    return a.at < b.at ? 1 : a.at > b.at ? -1 : 0;
  }

  function resetSong() {
    ui.song = { title: '', artist: '', name: who.host ? '' : ui.song.name, done: '', url: '', art: '', picked: false };
    temp.pickedArt = '';
    temp.found = [];
    temp.finding = '';
    temp.songError = '';
    saveUi();
    renderAll();
    focusId('g-title');
  }

  function songError(text, id) {
    temp.sending = false;
    temp.songError = text;
    renderAll();
    focusId(id);
  }

  function songArt(g) {
    if (!g.art) return h('span', { class: 'song-art none', 'aria-hidden': 'true' }, '♪');
    var img = h('img', { class: 'song-art', alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', width: '40', height: '40' });
    img.addEventListener('error', function () { img.style.visibility = 'hidden'; });
    img.src = g.art;
    return img;
  }

  /* Le catalogue où chercher : celui du pays de la playlist de l'hôte, la France sinon. */
  function storefront() {
    var m = /^https:\/\/music\.apple\.com\/([a-z]{2})\//i.exec(tidy(state.settings.playlistUrl));
    return (m ? m[1] : 'fr').toUpperCase();
  }

  /* ----- Recherche d'un morceau, sans compte ni clé -----
     Les titres proposés pendant la frappe viennent du catalogue de Deezer, qui accepte beaucoup de demandes.
     Le service de recherche d'Apple, lui, n'en accepte qu'une vingtaine par minute pour toute une connexion (et une connexion
     mobile est partagée par beaucoup de monde) : il refuse donc souvent. On ne lui demande qu'une chose, une fois le morceau
     choisi : son lien direct dans Apple Music, celui que l'hôte ouvrira d'un toucher. */

  /* Interroge un service qui répond par un script (JSONP) : la seule forme que Deezer accepte depuis un autre site. */
  function byScript(url) {
    return new Promise(function (resolve, reject) {
      /* Un nom de retour fait de lettres seulement : aucun service ne le refuse. */
      var name = 'carteRetour';
      for (var n = (++jsonpCount) * 1000 + Math.floor(Math.random() * 1000); n > 0; n = Math.floor(n / 26)) name += String.fromCharCode(97 + (n % 26));
      var script = document.createElement('script');
      var done = false;
      var finish = function () {
        done = true;
        clearTimeout(timer);
        window[name] = function () {};
        if (script.parentNode) script.parentNode.removeChild(script);
      };
      var timer = setTimeout(function () { if (!done) { finish(); reject(new Error('timeout')); } }, 6000);
      window[name] = function (data) { if (!done) { finish(); resolve(data); } };
      script.onerror = function () { if (!done) { finish(); reject(new Error('network')); } };
      script.src = url + name;
      document.head.appendChild(script);
    });
  }

  function appleRows(data) {
    if (!data || !Array.isArray(data.results)) throw new Error('shape');
    return data.results.map(function (r) {
      return {
        title: tidy(clip(r && r.trackName, 120)), artist: tidy(clip(r && r.artistName, 120)),
        url: hostedAt(r && r.trackViewUrl, 'apple.com'), art: hostedAt(r && r.artworkUrl60, 'mzstatic.com')
      };
    }).filter(function (r) { return r.title; });
  }

  function deezerRows(data) {
    if (!data || data.error || !Array.isArray(data.data)) throw new Error('shape');
    return data.data.map(function (r) {
      return {
        title: tidy(clip(r && r.title, 120)), artist: tidy(clip(r && r.artist && r.artist.name, 120)),
        url: '', art: hostedAt(r && r.album && r.album.cover_small, 'dzcdn.net')
      };
    }).filter(function (r) { return r.title; }).slice(0, 5);
  }

  /* Après un refus d'Apple, ce téléphone ne lui redemande rien pendant un moment : un quart de minute, puis de plus en
     plus longtemps si les refus s'enchaînent (cinq minutes au plus). Apple en accepte une vingtaine par minute. */
  var appleQuietUntil = 0;
  var appleRefusals = 0;
  /* Deux façons de l'interroger, une seule par demande : la lecture directe et la réponse par script. Selon le téléphone
     et le réseau, l'une passe mieux que l'autre : on change après un refus, on garde celle qui vient de marcher. */
  var appleByScript = typeof fetch !== 'function';

  function appleSearch(term, limit) {
    if (Date.now() < appleQuietUntil) return Promise.reject(new Error('quiet'));
    var url = 'https://itunes.apple.com/search?media=music&entity=song&limit=' + limit + '&country=' + storefront() + '&term=' + encodeURIComponent(term);
    var asked = appleByScript
      ? byScript(url + '&callback=')
      : fetch(url, { credentials: 'omit' }).then(function (res) {
        if (!res.ok) throw new Error('status');
        return res.json();
      });
    return asked.then(appleRows).then(function (rows) {
      appleRefusals = 0;
      return rows;
    }, function (err) {
      appleRefusals++;
      appleQuietUntil = Date.now() + Math.min(15000 * Math.pow(2, Math.max(0, appleRefusals - 3)), 300000);
      if (typeof fetch === 'function') appleByScript = !appleByScript;
      throw err;
    });
  }

  function deezerSearch(term) {
    return byScript('https://api.deezer.com/search?limit=6&output=jsonp&q=' + encodeURIComponent(term) + '&callback=').then(deezerRows);
  }

  function searchSongs(term) {
    return deezerSearch(term).then(null, function () {
      return appleSearch(term, 6).then(function (rows) { return rows.slice(0, 5); });
    });
  }

  /* Le lien Apple Music d'un morceau dont on connaît le titre et l'artiste : une seule demande.
     On cherche le titre sans ses mentions (radio edit, remaster, feat.…), qu'Apple n'écrit pas toujours comme les autres,
     et on choisit parmi les versions trouvées la plus proche de celle voulue.
     Rend null si Apple répond sans connaître ce morceau, et échoue s'il ne répond pas. */
  function appleLink(song) {
    return appleSearch(linkTerm(song), 12).then(function (rows) {
      return bestTrack(rows.filter(function (r) { return r.url; }), song);
    });
  }

  /* ----- Le lien direct d'un titre arrivé sans lien -----
     Quand le téléphone de l'invité n'a pas obtenu le lien, celui de l'hôte s'en charge tant que l'espace hôte est ouvert :
     un morceau à la fois, sans se presser, en revenant plus tard sur ceux qu'Apple a refusés. Le lien trouvé est gardé
     avec la proposition, pour tous les appareils. */
  var LINK_TRIES = 8;
  var LINK_SETTLED = 99;
  var linkTries = Object.create(null);
  var linkTimer = 0;
  var linkBusy = false;
  var linkRefused = false;
  var linkShown = '';
  /* Les titres qu'Apple dit ne pas avoir dans son magasin (l'iTunes Store, où cette recherche se fait : il ne contient pas
     tout Apple Music). Retenus sur l'appareil, pour ne pas reposer la question à chaque visite. */
  var ABSENT_KEY = 'carte-maison:sans-lien';
  var absent = (function () {
    var kept = readKey(ABSENT_KEY, LOCAL);
    return Array.isArray(kept) ? kept.filter(function (id) { return typeof id === 'string'; }).slice(-300) : [];
  })();

  function isAbsent(g) {
    return absent.indexOf(g.id) >= 0;
  }

  function setAbsent(ids, on) {
    absent = absent.filter(function (id) { return ids.indexOf(id) < 0; });
    if (on) absent = absent.concat(ids).slice(-300);
    writeKey(ABSENT_KEY, absent, LOCAL);
  }

  /* La playlist de la maison est-elle chez Apple Music ? Sans adresse de playlist, on le suppose. */
  function applePlaylist() {
    return /^https:\/\/music\.apple\.com\//i.test(tidy(state.settings.playlistUrl)) || !state.settings.playlistUrl.trim();
  }

  function linkMissing(g) {
    return !g.url && !g.done && !!g.artist;
  }

  /* Un titre dont le lien reste à demander. */
  function linkWanted(g) {
    return linkMissing(g) && !isAbsent(g) && (linkTries[g.id] || 0) < LINK_TRIES;
  }

  /* Où en est la recherche des liens, pour la phrase montrée à l'hôte : '' rien à dire, 'asking' en cours,
     'refused' Apple vient de refuser, 'stopped' il a refusé à chaque essai, 'absent' il ne connaît pas certains titres. */
  function linkState() {
    if (!who.host || !applePlaylist()) return '';
    if (state.songs.some(linkWanted)) return linkRefused ? 'refused' : 'asking';
    if (state.songs.some(function (g) { return linkMissing(g) && !isAbsent(g); })) return 'stopped';
    return state.songs.some(function (g) { return linkMissing(g) && isAbsent(g); }) ? 'absent' : '';
  }

  function findLinks(now) {
    if (linkTimer || linkBusy || !who.host || !spaceKey || !applePlaylist()) return;
    var waiting = state.songs.filter(linkWanted);
    if (!waiting.length) return;
    /* Le moins essayé d'abord : un titre qu'Apple refuse ne retarde pas les autres. */
    waiting.sort(function (x, y) { return (linkTries[x.id] || 0) - (linkTries[y.id] || 0); });
    var id = waiting[0].id;
    var key = spaceKey;
    linkTimer = setTimeout(function () {
      linkTimer = 0;
      /* Entre-temps, le titre a pu recevoir son lien, être coché ou supprimé, et Apple a pu demander une pause. */
      var song = state.songs.filter(function (g) { return g.id === id; })[0];
      if (!song || !linkWanted(song) || key !== spaceKey || Date.now() < appleQuietUntil) { findLinks(); return; }
      var tries = (linkTries[id] || 0) + 1;
      linkTries[id] = tries;
      linkBusy = true;
      appleLink(song).then(function (hit) {
        /* Apple a répondu : il donne le lien, ou il n'a pas ce morceau. Dans les deux cas, on n'y revient pas. */
        linkRefused = false;
        linkTries[id] = LINK_SETTLED;
        if (!hit) { setAbsent([id], true); return null; }
        if (key !== spaceKey || !who.host) return null;
        return backend.updateSong(key, id, { url: hit.url, art: hit.art }).then(null, function () { linkTries[id] = tries; });
      }, function () {
        linkRefused = true;
      }).then(linkStep, linkStep);
    }, now ? 0 : Math.max(4000, appleQuietUntil - Date.now() + 500));
  }

  function linkStep() {
    linkBusy = false;
    findLinks();
    /* La phrase montrée à l'hôte suit : la liste n'est redessinée que si elle change. */
    if (linkState() !== linkShown && shown === 'card' && ui.mode === 'host' && ui.songsView) sync();
  }

  /* L'hôte redemande tout de suite les liens qu'Apple a refusés, et ceux des titres qu'il disait ne pas avoir. */
  function relink() {
    linkTries = Object.create(null);
    setAbsent(state.songs.map(function (g) { return g.id; }), false);
    appleQuietUntil = 0;
    linkRefused = false;
    if (linkTimer) { clearTimeout(linkTimer); linkTimer = 0; }
    findLinks(true);
    renderAll();
  }

  var findCache = Object.create(null);

  /* Cherche pendant la frappe, sans redessiner le formulaire : seule la liste des titres trouvés change. */
  function findSongs() {
    var d = ui.song;
    var term = tidy(d.title);
    clearTimeout(findTimer);
    findSeq++;
    if (term.length < 2) { temp.found = []; temp.finding = ''; renderFound(); return; }
    var seq = findSeq;
    var asked = storefront() + '|' + term.toLowerCase();
    var show = function (list) {
      temp.found = list;
      temp.finding = list.length ? '' : 'none';
      renderFound();
    };
    /* On attend une pause dans la frappe, et une recherche déjà faite n'est pas redemandée. */
    if (findCache[asked]) { show(findCache[asked]); return; }
    findTimer = setTimeout(function () {
      temp.finding = 'busy';
      renderFound();
      searchSongs(term).then(function (list) {
        findCache[asked] = list;
        if (seq !== findSeq) return;
        show(list);
      }, function () {
        if (seq !== findSeq) return;
        temp.found = [];
        temp.finding = 'failed';
        renderFound();
      });
    }, 600);
  }

  function pickSong(r) {
    var d = ui.song;
    clearTimeout(findTimer);
    findSeq++;
    d.title = r.title;
    d.artist = r.artist;
    d.url = r.url;
    d.art = hostedAt(r.art, 'mzstatic.com');
    d.picked = true;
    temp.pickedArt = r.art;
    temp.found = [];
    temp.finding = '';
    temp.songError = '';
    saveUi();
    renderAll();
    focusId(d.name ? 'g-send' : 'g-name');
    /* Le lien direct du morceau choisi, demandé une seule fois à Apple pendant que l'invité signe. S'il n'arrive pas,
       la proposition part sans lui : le téléphone de l'hôte le cherchera. */
    if (!d.url && d.artist && applePlaylist()) {
      var title = d.title;
      var artist = d.artist;
      appleLink({ title: title, artist: artist }).then(function (hit) {
        if (!hit || ui.song !== d || !d.picked || d.done || d.title !== title || d.artist !== artist) return;
        d.url = hit.url;
        d.art = hit.art;
        saveUi();
      }, function () {});
    }
  }

  /* Sous le champ du titre : ce que la recherche est en train de faire, puis les titres trouvés. */
  function fillFound(box) {
    box.textContent = '';
    var say = function (text) { add(box, h('p', { class: 'hint', id: 'g-found-state' }, text)); };
    if (temp.finding === 'busy' && !temp.found.length) { say('Recherche dans le catalogue…'); return; }
    if (temp.finding === 'none') { say('Aucun titre trouvé dans le catalogue : tu peux quand même proposer le tien.'); return; }
    if (temp.finding === 'failed') { say('Le catalogue ne répond pas pour le moment : écris le titre et l’artiste, ta proposition partira quand même.'); return; }
    if (!temp.found.length) { say('Écris un titre, un artiste, ou les deux : les morceaux du catalogue s’affichent ici.'); return; }
    var list = h('ul', { class: 'rows', 'aria-label': 'Titres trouvés dans le catalogue' });
    temp.found.forEach(function (r, i) {
      add(list, h('li', { class: 'row' },
        h('button', { class: 'row-open', type: 'button', id: 'g-found-' + i, onclick: function () { pickSong(r); } },
          songArt(r),
          h('span', { class: 'row-main' }, h('span', { class: 'row-name' }, r.title), h('span', { class: 'row-sub' }, r.artist)))));
    });
    add(box, list);
  }

  function renderFound() {
    var box = document.getElementById('g-found');
    if (box) fillFound(box);
  }

  function submitSong() {
    if (temp.sending) return;
    var d = ui.song;
    var g = {
      id: newId(), at: new Date().toISOString(), soiree: state.tonight.label.trim(),
      title: tidy(d.title), artist: d.picked ? tidy(d.artist) : '', name: tidy(d.name), done: false,
      url: hostedAt(d.url, 'apple.com'), art: hostedAt(d.art, 'mzstatic.com')
    };
    if (!g.title) { songError('Écris le titre du morceau.', 'g-title'); return; }
    if (!g.name) { songError('Ajoute ton prénom pour signer ta proposition.', 'g-name'); return; }
    var twin = state.songs.filter(function (other) { return sameSong(other, g); })[0];
    if (twin) { songError('Ce morceau est déjà dans la liste' + (twin.name ? ', proposé par ' + twin.name : '') + '.', d.picked ? 'g-change' : 'g-title'); return; }
    clearTimeout(findTimer);
    findSeq++;
    temp.songError = '';
    temp.sending = true;
    d.title = g.title;
    d.artist = g.artist;
    d.name = g.name;
    renderAll();
    backend.addSong(spaceKey, g.id, songDoc(g)).then(function () {
      temp.sending = false;
      temp.found = [];
      temp.finding = '';
      if (!who.host) writeKey(NAME_KEY, g.name, LOCAL);
      d.done = 'saved';
      saveUi();
      stale = true;
      renderAll();
      focusId('songs');
    }, function (err) {
      songError(sendMessage(err, 'Les propositions sont fermées pour le moment.'), 'g-send');
    });
  }

  function viewSongs() {
    var d = ui.song;
    var wrap = h('section', { class: 'songs', id: 'songs', tabindex: '-1' });
    add(wrap, h('h2', null, 'Proposer un morceau'));
    if (d.done === 'saved') {
      add(wrap, h('p', { class: 'song-done', id: 'g-done', role: 'status' }, 'C’est noté, ' + (d.name || 'merci') + ' ! « ' + songLabel(d) + ' » a rejoint la liste.'));
      add(wrap, h('div', { class: 'actions-row' }, h('button', { class: 'btn', id: 'g-again', type: 'button', onclick: resetSong }, 'Proposer un autre morceau')));
    } else {
      /* Le prénom donné pour un avis est repris une fois, sauf sur l'appareil de l'hôte : il passe de main en main. */
      if (!temp.songNamed) {
        temp.songNamed = true;
        if (!d.name && !who.host && readKey(HOST_KEY, LOCAL) !== true) d.name = readName();
      }
      add(wrap, h('p', null, "Pas besoin d'abonnement : écris un titre ou un artiste, choisis le morceau dans la liste qui s'affiche, et il rejoint la sélection de la soirée. Ton hôte l'ajoute ensuite à la playlist."));
      var calm = function () {
        var shownError = document.getElementById('g-error');
        if (shownError && shownError.parentNode) shownError.parentNode.removeChild(shownError);
        temp.songError = '';
        saveUi();
      };
      if (d.picked) {
        var change = link('Changer', function () { d.artist = ''; d.url = ''; d.art = ''; d.picked = false; temp.pickedArt = ''; temp.songError = ''; saveUi(); renderAll(); focusId('g-title'); });
        change.id = 'g-change';
        add(wrap, h('div', { class: 'picked', id: 'g-picked' },
          songArt({ art: d.art || temp.pickedArt }),
          h('span', { class: 'row-main' }, h('span', { class: 'row-name' }, d.title), h('span', { class: 'row-sub' }, d.artist)),
          change));
      } else {
        /* Un seul champ : l'artiste n'est connu que par le morceau choisi dans la liste. */
        d.artist = '';
        add(wrap, field('g-title', 'Morceau', bound('input', 'g-title', d, 'title', 120, 'Get Lucky Daft Punk', function () { calm(); findSongs(); })));
        var found = h('div', { class: 'found', id: 'g-found', 'aria-live': 'polite' });
        fillFound(found);
        add(wrap, found);
      }
      add(wrap, field('g-name', 'Ton prénom', bound('input', 'g-name', d, 'name', 30, 'Camille', calm)));
      if (temp.songError) add(wrap, h('p', { class: 'error', id: 'g-error', role: 'alert' }, temp.songError));
      add(wrap, h('div', { class: 'actions-row' },
        h('button', { class: 'btn primary', id: 'g-send', type: 'button', disabled: temp.sending, onclick: submitSong }, temp.sending ? 'Envoi…' : 'Proposer ce morceau')));
    }

    var list = state.songs.slice().sort(newestFirst);
    if (list.length) {
      add(wrap, h('div', { class: 'group' }, h('h2', null, 'Déjà proposés'), h('span', { class: 'count' }, plural(list.length, 'morceau', 'morceaux'))));
      var rows = h('ul', { class: 'rows', id: 'song-list' });
      list.slice(0, 40).forEach(function (g) {
        add(rows, h('li', { class: 'row' },
          songArt(g),
          h('span', { class: 'row-main' },
            h('span', { class: 'row-name' }, songLabel(g)),
            h('span', { class: 'row-sub' }, g.name ? 'par ' + g.name : '')),
          g.done ? h('span', { class: 'pill ok' }, 'Dans la playlist') : null));
      });
      add(wrap, rows);
    }
    return wrap;
  }

  /* ----- Vue des invités : la fiche ----- */

  function kindLabel(it) {
    return it.type === 'cave' ? labelOf(it.kind) : TYPES[it.type].one;
  }

  function fact(label, value) {
    var text = (value || '').trim();
    return text ? h('div', { class: 'fact' }, h('dt', null, label), h('dd', null, text)) : null;
  }

  /* Sans quantité, les ingrédients se lisent d'une traite, comme sur la carte. Avec des quantités, un ingrédient par ligne
     et les boutons de doses, qui multiplient les quantités sans rien changer à ce qui est enregistré. */
  function ingredientsFact(it) {
    var segs = splitIngredients(it.ingr);
    if (!segs.length) return null;
    var dd = h('dd', { id: 'ingr' });
    if (!segs.some(function (seg) { return quantitiesOf(seg).length > 0; })) {
      add(dd, segs.join(', '));
      return h('div', { class: 'fact' }, h('dt', null, 'Ingrédients'), dd);
    }
    if (DOSES.indexOf(temp.dose) < 0) temp.dose = 1;
    var lines = h('span', { class: 'ingr-lines', id: 'ingr-lines', 'aria-live': 'polite' });
    var doses = h('span', { class: 'doses', role: 'group', 'aria-label': 'Multiplier les quantités' });
    var fill = function () {
      lines.textContent = '';
      segs.forEach(function (seg) { add(lines, h('span', { class: 'ingr-line' }, scaleSegment(seg, temp.dose))); });
      Array.prototype.forEach.call(doses.querySelectorAll('.chip'), function (chip) {
        chip.setAttribute('aria-pressed', chip.getAttribute('data-times') === String(temp.dose) ? 'true' : 'false');
      });
    };
    DOSES.forEach(function (times) {
      add(doses, h('button', {
        class: 'chip small', type: 'button', 'data-times': String(times), 'aria-label': 'Quantités fois ' + times,
        onclick: function () { temp.dose = times; fill(); }
      }, '×' + times));
    });
    fill();
    add(dd, lines);
    return [
      h('div', { class: 'fact' }, h('dt', null, 'Ingrédients'), dd),
      h('div', { class: 'fact dose-row' }, h('dt', null, 'Doses'), h('dd', null, doses))
    ];
  }

  function viewDetail(it) {
    var reviews = reviewsFor(it.id);
    var wrap = h('div', { class: 'detail' });
    add(wrap, h('div', { class: 'crumb' },
      h('button', { class: 'ghost', id: 'detail-close', type: 'button', onclick: closeDetail }, 'Retour à la carte')));
    add(wrap, h('p', { class: 'eyebrow' }, h('b', null, kindLabel(it)), it.finished ? ' · bouteille terminée' : !it.on ? ' · pas à la carte ce soir' : ''));
    add(wrap, h('h1', { class: 'sheet-name' }, it.name || 'Sans nom'));
    if (it.diets.length || it.example) {
      add(wrap, h('p', { class: 'pills' },
        it.diets.map(function (key) { return h('span', { class: 'pill ok' }, labelOf(key)); }),
        it.example ? h('span', { class: 'pill ex' }, 'Exemple') : null));
    }
    if (it.desc.trim()) add(wrap, h('p', { class: 'sheet-desc' }, it.desc.trim()));

    var facts = h('dl', { class: 'facts' });
    if (it.type === 'cave') {
      add(facts, [
        fact(isWine(it) ? 'Domaine' : 'Maison', it.maker),
        fact('Origine', it.origin),
        fact(isWine(it) ? 'Millésime' : 'Âge', it.vintage),
        fact(isWine(it) ? 'Cépages' : 'Composition', it.grapes),
        fact('Degré', it.abv),
        it.showWhere ? fact('Trouvée chez', it.where) : null
      ]);
    } else {
      add(facts, [ingredientsFact(it), fact('Allergènes', it.allergens)]);
    }
    if (facts.childNodes.length) add(wrap, facts);
    if (it.type !== 'cave' && (it.diets.length || it.allergens.trim())) {
      add(wrap, h('p', { class: 'note' }, 'Indications données par ton hôte. En cas d’allergie, demande-lui confirmation.'));
    }

    if (state.settings.reviewsOpen) {
      add(wrap, h('div', { class: 'actions-row' },
        h('button', { class: 'cta', id: 'taste-open', type: 'button', onclick: function () { openTasting(it.id, false); } },
          it.type === 'cave' ? 'Déguster pas à pas' : 'Donner mon avis'),
        it.type === 'cave' ? h('button', { class: 'btn', type: 'button', onclick: function () { openTasting(it.id, true); } }, 'Juste mon avis') : null));
    }

    if (reviews.length) {
      add(wrap, viewProfile(it, reviews));
      add(wrap, h('div', { class: 'group' }, h('h2', null, 'Souvenirs'), h('span', { class: 'count' }, scoreLine(reviews))));
      var feed = h('div', { class: 'feed' });
      reviews.forEach(function (r) { add(feed, reviewCard(r, it, null)); });
      add(wrap, feed);
    } else if (state.settings.reviewsOpen) {
      add(wrap, h('p', { class: 'hint spaced' }, 'Pas encore de souvenir sur cette fiche. Le premier avis sera le tien.'));
    }
    return wrap;
  }

  function viewProfile(it, reviews) {
    var box = h('section', { class: 'profile' });
    var rows = [];
    if (it.type === 'cave') {
      var eye = mostChosen(reviews, 'eye');
      if (eye) rows.push(h('div', { class: 'fact' }, h('dt', null, 'Couleur'), h('dd', null, labelOf(eye))));
      var noses = tally(reviews, 'nose').slice(0, 4);
      if (noses.length) rows.push(h('div', { class: 'fact' }, h('dt', null, 'Nez'), h('dd', null, citedList(noses))));
      scalesFor(it).forEach(function (sc) {
        var avg = averageOf(reviews, sc[0]);
        if (!avg) return;
        var mark = h('i');
        mark.style.left = 'calc(6px + (100% - 12px) * ' + ((avg - 1) / 2).toFixed(2) + ')';
        rows.push(h('div', { class: 'fact' }, h('dt', null, sc[1]),
          h('dd', null, sc[3][Math.round(avg) - 1], h('span', { class: 'gauge', 'aria-hidden': 'true' }, mark))));
      });
      var finish = mostChosen(reviews, 'finish');
      if (finish) rows.push(h('div', { class: 'fact' }, h('dt', null, 'Finale'), h('dd', null, labelOf(finish))));
    } else {
      var feels = tally(reviews, 'feel').slice(0, 4);
      if (feels.length) rows.push(h('div', { class: 'fact' }, h('dt', null, 'Ce qui ressort'), h('dd', null, citedList(feels))));
    }
    if (!rows.length) return null;
    add(box, h('div', { class: 'group' }, h('h2', null, 'Vu par les invités')));
    add(box, h('dl', { class: 'facts' }, rows));
    return box;
  }

  function citedList(entries) {
    var text = entries.map(function (entry) { return lower(labelOf(entry[0])) + (entry[1] > 1 ? ' ×' + entry[1] : ''); }).join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function lowerList(keys) {
    return keys.map(function (key) { return lower(labelOf(key)); }).join(', ');
  }

  function reviewNotes(r, it) {
    var notes = [];
    if (r.nose.length) notes.push('Nez : ' + lowerList(r.nose));
    if (r.feel.length) notes.push('Ressenti : ' + lowerList(r.feel));
    if (it && it.type === 'cave') {
      var mouth = scalesFor(it).filter(function (sc) { return r[sc[0]] > 0; }).map(function (sc) { return lower(sc[1]) + ' ' + lower(sc[3][r[sc[0]] - 1]); });
      if (mouth.length) notes.push('Bouche : ' + mouth.join(', '));
    }
    if (r.finish) notes.push('Finale ' + lower(labelOf(r.finish)));
    return notes;
  }

  function reviewCard(r, it, extra) {
    var when = formatDate(r.at, { day: 'numeric', month: 'long', year: 'numeric' });
    var notes = reviewNotes(r, it);
    return h('article', { class: 'review' },
      h('p', { class: 'review-head' },
        h('b', null, r.name || 'Anonyme'),
        r.example ? [' ', h('span', { class: 'pill ex' }, 'Exemple')] : null,
        r.rating ? h('span', { class: 'score' }, r.rating + '/5') : null),
      h('p', { class: 'review-when' }, [when, r.soiree].filter(Boolean).join(' · ')),
      r.text ? h('p', { class: 'review-text' }, r.text) : null,
      r.photo ? photoOf(r.photo, 'Photo jointe par ' + (r.name || 'un invité')) : null,
      notes.length ? h('p', { class: 'review-notes' }, notes.join(' · ')) : null,
      extra);
  }

  /* Une photo jointe à un avis : elle vit dans la base, à côté de l'avis, et ne se charge qu'en approchant de l'écran.
     Si elle manque, elle s'efface sans laisser de trou. */
  function loadPhoto(id) {
    if (typeof photoCache[id] === 'string') return Promise.resolve(photoCache[id]);
    if (!photoCache[id]) {
      photoCache[id] = backend.getPhoto(spaceKey, id).then(function (data) {
        var ok = typeof data === 'string' && data.length <= PHOTO_MAX + 100000 && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(data) ? data : '';
        keepPhoto(id, ok);
        return ok;
      }, function () {
        delete photoCache[id];
        return '';
      });
    }
    return photoCache[id];
  }

  /* Les photos déjà chargées restent en mémoire pour ne pas être redemandées à chaque affichage : les trente dernières seulement. */
  function keepPhoto(id, data) {
    photoCache[id] = data;
    var at = photoOrder.indexOf(id);
    if (at >= 0) photoOrder.splice(at, 1);
    photoOrder.push(id);
    while (photoOrder.length > 30) delete photoCache[photoOrder.shift()];
  }

  function whenNear(img, job) {
    if (typeof IntersectionObserver !== 'function') { job(); return; }
    if (!photoWatch) {
      photoWatch = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          photoWatch.unobserve(entry.target);
          var waiting = entry.target.photoJob;
          entry.target.photoJob = null;
          if (waiting) waiting();
        });
      }, { rootMargin: '500px 0px' });
    }
    img.photoJob = job;
    photoWatch.observe(img);
  }

  function photoOf(id, alt, src) {
    var img = h('img', { class: 'review-photo', alt: alt });
    var drop = function () { if (img.parentNode) img.parentNode.removeChild(img); };
    img.addEventListener('error', drop);
    if (src || typeof photoCache[id] === 'string') {
      if (src || photoCache[id]) img.src = src || photoCache[id];
      else img.hidden = true;
      return img;
    }
    img.src = BLANK;
    whenNear(img, function () {
      loadPhoto(id).then(function (data) { if (data) img.src = data; else drop(); });
    });
    return img;
  }

  /* Recadre une photo de téléphone en carré, autour de son centre, la ramène à 1080 points de côté au plus,
     puis l'allège par paliers jusqu'à ce qu'elle tienne dans une fiche de la base. */
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var side = Math.max(1, Math.min(img.naturalWidth, img.naturalHeight));
          var tries = [[1080, 0.85], [1080, 0.72], [900, 0.72], [720, 0.7], [600, 0.62]];
          var data = '';
          for (var i = 0; i < tries.length; i++) {
            var canvas = document.createElement('canvas');
            canvas.width = canvas.height = Math.min(tries[i][0], side);
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
            data = canvas.toDataURL('image/jpeg', tries[i][1]);
            if (data.length <= PHOTO_MAX) break;
          }
          URL.revokeObjectURL(url);
          if (data.indexOf('data:image/jpeg;base64,') !== 0) reject(new Error('encode'));
          else if (data.length > PHOTO_MAX) reject(new Error('too_large'));
          else resolve(data);
        } catch (e) { URL.revokeObjectURL(url); reject(new Error('encode')); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  function photoMessage(code) {
    if (code === 'too_large') return 'Cette photo reste trop lourde, même allégée. Essaie avec une autre.';
    return "Cette image n'a pas pu être lue. Essaie avec une autre photo.";
  }

  /* La photo choisie attend sur le téléphone : elle part dans la base avec l'avis, au moment de valider. */
  function sendPhoto(file) {
    var t = ui.tasting;
    if (!t || !file || temp.photoBusy) return;
    temp.photoBusy = true;
    temp.photoError = '';
    refreshPhoto();
    shrink(file).then(function (data) {
      temp.photoBusy = false;
      if (ui.tasting !== t) return;
      t.photo = longId();
      temp.photoData = data;
      temp.photoSent = '';
      refreshPhoto();
    }, function (err) {
      temp.photoBusy = false;
      temp.photoError = photoMessage((err && err.message) || '');
      refreshPhoto();
    });
  }

  function clearPhoto() {
    temp.photoData = '';
    temp.photoSent = '';
    temp.photoError = '';
    temp.photoBusy = false;
  }

  function refreshPhoto() {
    var old = document.getElementById('photo-slot');
    if (old && old.parentNode && ui.tasting) old.parentNode.replaceChild(photoSlot(ui.tasting), old);
  }

  function photoSlot(t) {
    var slot = h('div', { class: 'photo-slot', id: 'photo-slot' });
    add(slot, h('p', { class: 'legend' }, 'Une photo'));
    if (t.photo && temp.photoData) {
      add(slot, photoOf(t.photo, 'Photo jointe à ton avis', temp.photoData));
      add(slot, h('div', { class: 'actions-inline' }, link('Retirer la photo', function () {
        t.photo = '';
        clearPhoto();
        saveUi();
        refreshPhoto();
      })));
    } else {
      var input = h('input', { class: 'file-input', id: 'v-photo', type: 'file', accept: 'image/*', 'aria-label': 'Ajouter une photo' });
      input.addEventListener('change', function () { if (input.files && input.files[0]) sendPhoto(input.files[0]); });
      if (temp.photoBusy) input.disabled = true;
      add(slot, h('span', { class: 'btn small file-button' }, temp.photoBusy ? 'Préparation de la photo…' : 'Ajouter une photo', input));
    }
    if (temp.photoError) add(slot, h('p', { class: 'error', role: 'alert' }, temp.photoError));
    add(slot, h('p', { class: 'hint' }, 'Facultatif. Elle est recadrée en carré, autour de son centre. Les autres invités de la maison la verront : demande leur accord aux personnes qui y figurent.'));
    return slot;
  }

  /* ----- Vue des invités : la dégustation guidée ----- */

  function readName() {
    var saved = readKey(NAME_KEY, LOCAL);
    return typeof saved === 'string' ? saved.slice(0, 30) : '';
  }

  function openTasting(id, direct) {
    var it = itemById(id);
    if (!it) return;
    ui.tasting = cleanTasting({ item: id, step: direct ? stepsFor(it).length - 1 : 0, name: who.host ? '' : readName() });
    temp.tastingError = '';
    temp.sending = false;
    clearPhoto();
    saveUi();
    renderAll();
    toTop();
  }

  function closeTasting() {
    var id = ui.tasting ? ui.tasting.item : '';
    ui.tasting = null;
    ui.detail = itemById(id) ? id : '';
    temp.tastingError = '';
    temp.sending = false;
    clearPhoto();
    saveUi();
    renderAll();
    toTop();
  }

  function stepTip(key, it) {
    var wine = it.type === 'cave' && isWine(it);
    if (key === 'eye') return wine
      ? "Incline ton verre au-dessus d'une surface claire. Regarde la couleur au centre, puis sur le bord."
      : 'Lève ton verre à la lumière. La couleur vient surtout du fût où la bouteille a vieilli.';
    if (key === 'nose') return wine
      ? "Sens une première fois sans remuer. Fais ensuite tourner le vin dans le verre et sens à nouveau : d'autres parfums montent."
      : "Approche le verre doucement, la bouche entrouverte : l'alcool pique si l'on y plonge le nez.";
    if (key === 'mouth') return wine
      ? "Prends une petite gorgée et promène-la dans toute la bouche avant d'avaler."
      : "Une toute petite gorgée, garde-la quelques secondes. Quelques gouttes d'eau peuvent ouvrir les arômes.";
    if (key === 'finish') return 'Une fois la gorgée avalée, compte les secondes pendant lesquelles le goût reste. Les sommeliers appellent ces secondes des caudalies.';
    if (key === 'feel') return it.type === 'plat'
      ? "Regarde, sens, puis goûte. Qu'est-ce qui te marque ?"
      : "Sens d'abord le verre, puis goûte. Qu'est-ce qui domine ?";
    return 'Une note, quelques mots, ton prénom : ton avis rejoindra les souvenirs de cette fiche.';
  }

  /* Un groupe de boutons à choix unique ou multiple, mis à jour sur place. */
  function choices(pairs, isOn, onPick, labelText) {
    var group = h('div', { class: 'choices', role: 'group', 'aria-label': labelText });
    var buttons = [];
    function sync() {
      buttons.forEach(function (entry) { entry[1].setAttribute('aria-pressed', isOn(entry[0]) ? 'true' : 'false'); });
    }
    pairs.forEach(function (pair) {
      var button = h('button', { class: 'chip', type: 'button', onclick: function () { onPick(pair[0]); saveUi(); sync(); } }, pair[1]);
      buttons.push([pair[0], button]);
      add(group, button);
    });
    sync();
    return group;
  }

  function single(t, field) {
    return [function (key) { return t[field] === key; }, function (key) { t[field] = t[field] === key ? '' : key; }];
  }

  function multiple(t, field) {
    return [function (key) { return t[field].indexOf(key) >= 0; }, function (key) {
      t[field] = t[field].indexOf(key) >= 0 ? t[field].filter(function (k) { return k !== key; }) : t[field].concat([key]);
    }];
  }

  function viewTasting(it) {
    var t = ui.tasting;
    var steps = stepsFor(it);
    if (t.step > steps.length - 1) t.step = steps.length - 1;
    var key = steps[t.step];
    var wrap = h('div', { class: 'tasting' });
    add(wrap, h('div', { class: 'crumb' },
      h('button', { class: 'ghost', id: 'taste-close', type: 'button', onclick: closeTasting }, t.done ? 'Retour à la fiche' : 'Quitter'),
      h('p', { class: 'eyebrow' }, it.name || 'Sans nom')));
    if (t.done) { add(wrap, viewTastingDone(t)); return wrap; }

    add(wrap, h('p', { class: 'step-count' }, 'Étape ' + (t.step + 1) + ' sur ' + steps.length));
    add(wrap, h('h1', { class: 'step-title', id: 'step-title', tabindex: '-1' }, STEPS[key].title));
    add(wrap, h('p', { class: 'step-tip' }, stepTip(key, it)));

    var pair;
    if (key === 'eye') {
      pair = single(t, 'eye');
      add(wrap, h('p', { class: 'legend' }, 'La couleur te paraît'));
      add(wrap, choices(EYES, pair[0], pair[1], 'Intensité de la couleur'));
    } else if (key === 'nose') {
      pair = multiple(t, 'nose');
      add(wrap, h('p', { class: 'legend' }, 'Ce que tu reconnais'));
      add(wrap, choices(isWine(it) ? AROMAS_WINE : AROMAS_SPIRIT, pair[0], pair[1], 'Familles de parfums'));
      add(wrap, h('p', { class: 'hint' }, "Rien de précis ? C'est normal au début : choisis ce qui s'en approche le plus."));
    } else if (key === 'mouth') {
      scalesFor(it).forEach(function (sc) {
        add(wrap, h('p', { class: 'legend' }, sc[1], h('span', { class: 'legend-note' }, ' ' + sc[2])));
        add(wrap, choices(sc[3].map(function (name, i) { return [i + 1, name]; }),
          function (value) { return t[sc[0]] === value; },
          function (value) { t[sc[0]] = t[sc[0]] === value ? 0 : value; },
          sc[1]));
      });
    } else if (key === 'finish') {
      pair = single(t, 'finish');
      add(wrap, h('p', { class: 'legend' }, 'Le goût reste'));
      add(wrap, choices([['courte', 'Moins de 3 secondes'], ['mi-longue', '3 à 6 secondes'], ['longue', 'Plus de 6 secondes']], pair[0], pair[1], 'Longueur de la finale'));
    } else if (key === 'feel') {
      pair = multiple(t, 'feel');
      add(wrap, h('p', { class: 'legend' }, 'En quelques mots'));
      add(wrap, choices(it.type === 'plat' ? FEELS_PLAT : FEELS_COCKTAIL, pair[0], pair[1], 'Ce qui ressort'));
    } else {
      add(wrap, viewVerdict(t));
    }

    var last = t.step === steps.length - 1;
    var nav = h('div', { class: 'actions-row' });
    add(nav, h('button', {
      class: 'btn primary', id: 'step-next', type: 'button', disabled: last && temp.sending,
      onclick: function () { if (last) submitTasting(it); else goStep(t.step + 1); }
    }, !last ? 'Continuer' : temp.sending ? 'Envoi…' : 'Valider mon avis'));
    if (t.step > 0) add(nav, h('button', { class: 'btn', id: 'step-back', type: 'button', onclick: function () { goStep(t.step - 1); } }, 'Étape précédente'));
    add(wrap, nav);
    if (!last && steps.length > 2) add(wrap, link('Passer directement au verdict', function () { goStep(steps.length - 1); }));
    return wrap;
  }

  function goStep(index) {
    ui.tasting.step = index;
    temp.tastingError = '';
    saveUi();
    renderAll();
    toTop();
    focusId('step-title');
  }

  function viewVerdict(t) {
    var box = h('div', { class: 'verdict' });
    add(box, h('p', { class: 'legend' }, 'Ta note'));
    add(box, choices([1, 2, 3, 4, 5].map(function (n) { return [n, String(n)]; }),
      function (value) { return t.rating === value; },
      function (value) { t.rating = t.rating === value ? 0 : value; },
      'Note sur 5'));
    add(box, h('p', { class: 'hint' }, 'De 1, pas pour moi, à 5, coup de cœur.'));
    add(box, field('v-text', 'Quelques mots',
      bound('textarea', 'v-text', t, 'text', 400, 'Ce que tu as aimé, avec quoi, le moment…', saveUi),
      'Facultatif.'));
    add(box, photoSlot(t));
    add(box, field('v-name', 'Ton prénom', bound('input', 'v-name', t, 'name', 30, 'Camille', function () {
      var shown = document.getElementById('v-error');
      if (shown && shown.parentNode) shown.parentNode.removeChild(shown);
      temp.tastingError = '';
      saveUi();
    })));
    if (temp.tastingError) add(box, h('p', { class: 'error', id: 'v-error', role: 'alert' }, temp.tastingError));
    return box;
  }

  function answered(t) {
    return !!(t.eye || t.finish || t.nose.length || t.feel.length || t.fresh || t.round || t.tannin || t.body || t.power);
  }

  function reviewFrom(t, it) {
    return {
      id: t.rid, item: it.id, at: new Date().toISOString(), soiree: state.tonight.label.trim(),
      name: t.name.trim(), rating: t.rating, text: t.text.trim(),
      eye: t.eye, nose: t.nose.slice(), feel: t.feel.slice(),
      fresh: t.fresh, round: t.round, tannin: t.tannin, body: t.body, power: t.power,
      finish: t.finish, photo: t.photo && temp.photoData ? t.photo : '', example: false
    };
  }

  function isPosted(id) {
    return live.reviews.some(function (r) { return r.id === id; });
  }

  /* L'avis part dans la base : la photo d'abord, s'il y en a une, puis l'avis qui la désigne. */
  function submitTasting(it) {
    var t = ui.tasting;
    if (temp.sending) return;
    if (!t.name.trim()) {
      temp.tastingError = 'Ajoute ton prénom pour signer ton avis.';
      renderAll();
      focusId('v-name');
      return;
    }
    if (temp.photoBusy) {
      temp.tastingError = 'Attends que la photo soit prête.';
      renderAll();
      return;
    }
    var review = reviewFrom(t, it);
    if (!review.rating && !review.text && !review.photo && !answered(t)) {
      temp.tastingError = 'Donne au moins une note ou quelques mots.';
      renderAll();
      return;
    }
    temp.tastingError = '';
    if (!who.host) writeKey(NAME_KEY, review.name, LOCAL);
    var finish = function () {
      temp.sending = false;
      if (review.photo) keepPhoto(review.photo, temp.photoData);
      clearPhoto();
      t.done = 'saved';
      saveUi();
      stale = true;
      renderAll();
      toTop();
    };
    if (isPosted(review.id)) { finish(); return; }
    temp.sending = true;
    renderAll();
    var photoFirst = review.photo && temp.photoSent !== review.photo
      ? backend.addPhoto(spaceKey, review.photo, { at: review.at, data: temp.photoData }).then(function () { temp.photoSent = review.photo; })
      : Promise.resolve();
    photoFirst.then(function () {
      return backend.addReview(spaceKey, review.id, reviewDoc(review));
    }).then(finish, function (err) {
      if (ui.tasting !== t) { temp.sending = false; return; }
      if (isPosted(review.id)) { finish(); return; }
      temp.sending = false;
      temp.tastingError = sendMessage(err, 'Les avis sont fermés pour le moment.');
      renderAll();
    });
  }

  function viewTastingDone(t) {
    var box = h('div', { class: 'done' });
    add(box, h('h1', { class: 'step-title' }, 'Merci, ' + (t.name.trim() || 'à toi') + ' !'));
    add(box, h('p', { class: 'step-tip', role: 'status' }, 'Ton avis a rejoint les souvenirs de cette fiche.'));
    add(box, h('div', { class: 'actions-row' }, h('button', { class: 'btn', id: 'taste-done', type: 'button', onclick: closeTasting }, 'Retour à la fiche')));
    return box;
  }

  /* ----- Espace hôte ----- */

  function viewHost() {
    var wrap = h('div', { class: 'host' });
    findLinks();
    add(wrap, h('div', { class: 'hostbar' },
      h('h1', null, 'Espace hôte'),
      h('button', { class: 'ghost', id: 'host-close', type: 'button', onclick: function () { ui.detail = ''; ui.tasting = null; setMode('guest'); } }, 'Voir la carte')));
    if (ui.editing && ui.form) { add(wrap, viewForm()); return wrap; }
    if (ui.shop) { add(wrap, viewShopping()); return wrap; }
    if (ui.songsView) { add(wrap, viewSongsHost()); return wrap; }

    var seg = h('div', { class: 'seg', role: 'tablist', 'aria-label': "Rubriques de l'espace hôte" });
    [['soir', 'Ce soir'], ['fiches', 'Fiches'], ['avis', 'Avis'], ['reglages', 'Réglages']].forEach(function (t) {
      add(seg, h('button', {
        type: 'button', role: 'tab', id: 'htab-' + t[0], 'aria-selected': ui.htab === t[0] ? 'true' : 'false', 'aria-controls': 'hpanel',
        onclick: function () { ui.htab = t[0]; temp.confirm = ''; temp.presetForm = false; saveUi(); renderAll(); focusId('htab-' + t[0]); }
      }, t[1]));
    });
    add(wrap, h('div', { class: 'segwrap' }, seg));

    if (temp.welcome) {
      add(wrap, h('div', { class: 'banner', id: 'welcome' },
        h('p', null, temp.welcome),
        h('div', { class: 'actions-inline' }, link('Compris', function () { temp.welcome = ''; renderAll(); }))));
    }
    if (elsewhere) {
      add(wrap, h('div', { class: 'banner', id: 'elsewhere' },
        h('p', null, 'La carte a été publiée depuis un autre appareil pendant que tu préparais ces modifications. Publier ici remplacera cette version.'),
        h('div', { class: 'actions-inline' }, link('Reprendre la version en ligne', function () { temp.confirm = 'revert'; revert(); }))));
    }
    var hasExamples = state.items.some(function (it) { return it.example; }) || state.presets.some(function (p) { return p.example; });
    if (hasExamples && (ui.htab === 'soir' || ui.htab === 'fiches')) {
      add(wrap, h('div', { class: 'banner' },
        h('p', null, 'Les fiches marquées « Exemple » montrent comment la carte fonctionne. Modifie-les ou supprime-les.'),
        h('div', { class: 'actions-inline' }, link('Supprimer tous les exemples', removeExamples))));
    }

    var panel = h('div', { id: 'hpanel', role: 'tabpanel', 'aria-labelledby': 'htab-' + ui.htab });
    add(panel, ui.htab === 'soir' ? viewTonight() : ui.htab === 'fiches' ? viewCards() : ui.htab === 'avis' ? viewReviews() : viewSettings());
    add(wrap, panel);
    return wrap;
  }

  function removeExamples() {
    var gone = Object.create(null);
    var last = presetById(state.tonight.presetId);
    state.items = state.items.filter(function (it) {
      if (it.example) { gone[it.id] = true; return false; }
      return true;
    });
    state.presets = state.presets.filter(function (p) { return !p.example; });
    state.presets.forEach(function (p) { p.ids = p.ids.filter(function (id) { return !gone[id]; }); });
    Object.keys(gone).forEach(function (id) { dropped[id] = true; });
    if (last && last.example) {
      if (state.tonight.label === last.name) state.tonight.label = '';
      state.tonight.presetId = '';
    }
    touched();
    renderAll();
  }

  function field(id, label, control, hint) {
    return h('div', { class: 'field' },
      h('label', { for: id }, label),
      control,
      hint ? h('p', { class: 'hint', id: id + '-hint' }, hint) : null);
  }

  function bound(tag, id, target, key, max, placeholder, after, kind) {
    var el = h(tag, { id: id, maxlength: String(max), placeholder: placeholder || null, autocomplete: 'off' });
    if (tag === 'input') el.setAttribute('type', kind || 'text');
    if (kind === 'url') { el.setAttribute('inputmode', 'url'); el.setAttribute('autocapitalize', 'off'); el.setAttribute('spellcheck', 'false'); }
    el.value = target[key] || '';
    el.addEventListener('input', function () { target[key] = el.value; after(el); });
    return el;
  }

  function checkbox(id, target, key, label, after) {
    var input = h('input', { type: 'checkbox', id: id });
    input.checked = target[key] === true;
    input.addEventListener('change', function () { target[key] = input.checked; after(); });
    return h('label', { class: 'check', for: id }, input, label);
  }

  /* -- Ce soir : titre, sélections, disponibilités -- */

  function viewTonight() {
    var box = h('div', { class: 'tonight' });
    add(box, field('t-label', 'Titre de la soirée',
      bound('input', 't-label', state.tonight, 'label', 60, 'Soirée tiki, apéro du vendredi…', touched),
      'Affiché sous le nom de la maison. Laisse vide pour ne rien afficher.'));
    add(box, presetsBlock());
    var waiting = state.songs.filter(function (g) { return !g.done; }).length;
    add(box, h('div', { class: 'actions-row' },
      h('button', { class: 'btn', id: 'shop-open', type: 'button', onclick: function () { setShopping(true); } }, 'Liste de courses'),
      h('button', { class: 'btn', id: 'songs-open', type: 'button', onclick: function () { setSongsView(true); } }, 'Morceaux proposés' + (waiting ? ' · ' + waiting : ''))));
    TYPE_KEYS.forEach(function (type) {
      var items = byType(type).filter(function (it) { return !it.finished; });
      if (type === 'cave' && !items.length) return;
      add(box, h('div', { class: 'group' },
        h('h2', null, TYPES[type].many),
        h('span', { class: 'count', id: 'count-' + type }, countLabel(type))));
      if (!items.length) { add(box, h('p', { class: 'hint' }, 'Aucune fiche pour le moment. Ajoute-en dans Fiches.')); return; }
      add(box, h('div', { class: 'actions-inline' },
        link('Tout cocher', function () { setAll(type, true); }),
        link('Tout décocher', function () { setAll(type, false); })));
      var rows = h('ul', { class: 'rows' });
      items.forEach(function (it) {
        add(rows, h('li', { class: 'row' },
          h('span', { class: 'row-main' },
            h('span', { class: 'row-name' }, it.name || 'Sans nom'),
            h('span', { class: 'row-sub' }, type === 'cave' ? labelOf(it.kind) : it.cat)),
          h('button', {
            class: 'switch', type: 'button', role: 'switch', 'aria-checked': it.on ? 'true' : 'false',
            'aria-label': 'À la carte : ' + (it.name || 'Sans nom'),
            onclick: function (e) {
              it.on = !it.on;
              e.currentTarget.setAttribute('aria-checked', it.on ? 'true' : 'false');
              var count = document.getElementById('count-' + type);
              if (count) count.textContent = countLabel(type);
              touched();
              refreshPresets();
            }
          })));
      });
      add(box, rows);
    });
    return box;
  }

  /* -- Liste de courses : les ingrédients de ce qui est coché pour ce soir -- */

  function setShopping(open) {
    ui.shop = open;
    ui.songsView = false;
    ui.htab = 'soir';
    temp.confirm = '';
    temp.shopText = '';
    saveUi();
    renderAll();
    toTop();
    if (!open) focusId('shop-open');
  }

  /* Ce que l'hôte a déjà chez lui : gardé sur son appareil, jamais publié. */
  function readTicks() {
    var saved = readKey(SHOP_KEY, BOTH);
    var ticks = Object.create(null);
    (Array.isArray(saved) ? saved : []).forEach(function (key) { if (typeof key === 'string') ticks[key] = true; });
    return ticks;
  }

  function useLine(use) {
    return use.item + (use.qty ? ' (' + use.qty + ')' : '');
  }

  function shoppingText(lines, ticks) {
    return lines.filter(function (line) { return !ticks[line.key]; }).map(function (line) {
      return line.name + ' : ' + line.uses.map(useLine).join(', ');
    }).join('\n');
  }

  function viewShopping() {
    var chosen = state.items.filter(function (it) { return it.on && it.type !== 'cave'; });
    var list = shoppingList(chosen);
    var ticks = readTicks();
    var box = h('div', { class: 'shopping' });
    add(box, h('div', { class: 'crumb' },
      h('button', { class: 'ghost', id: 'shop-close', type: 'button', onclick: function () { setShopping(false); } }, 'Retour à Ce soir')));
    var count = h('span', { class: 'count', id: 'shop-count' });
    add(box, h('div', { class: 'group' }, h('h2', null, 'Liste de courses'), count));
    if (!chosen.length) {
      add(box, h('p', { class: 'hint' }, "Rien n'est coché pour ce soir. Coche des cocktails ou des plats dans Ce soir : leurs ingrédients viendront ici."));
      return box;
    }
    if (!list.lines.length) {
      add(box, h('p', { class: 'hint' }, "Les fiches cochées pour ce soir n'ont pas encore d'ingrédients. Ajoute-les dans Fiches."));
      return box;
    }
    add(box, h('p', { class: 'hint' }, 'Les ingrédients des cocktails et des plats cochés pour ce soir. Coche ce que tu as déjà : seul le reste est copié.'));

    var manual = h('textarea', { id: 'shop-text', class: 'recap', readonly: true, rows: '8', 'aria-label': 'Liste de courses, prête à copier' });
    manual.hidden = true;
    var copy = h('button', { class: 'btn primary', id: 'shop-copy', type: 'button' }, 'Copier la liste');
    var reset = link('Tout décocher', function () {
      ticks = Object.create(null);
      dropKey(SHOP_KEY, BOTH);
      Array.prototype.forEach.call(rows.querySelectorAll('input'), function (input) { input.checked = false; });
      Array.prototype.forEach.call(rows.querySelectorAll('.row'), function (row) { row.classList.remove('have'); });
      refresh();
    });
    reset.id = 'shop-reset';
    function left() {
      return list.lines.filter(function (line) { return !ticks[line.key]; }).length;
    }
    function refresh() {
      var n = left();
      count.textContent = typo(n === list.lines.length ? plural(n, 'ingrédient', 'ingrédients') : n + ' à acheter sur ' + list.lines.length);
      copy.textContent = 'Copier la liste';
      copy.disabled = n === 0;
      reset.hidden = n === list.lines.length;
      manual.hidden = true;
    }
    copy.addEventListener('click', function () {
      var text = typo(shoppingText(list.lines, ticks));
      var byHand = function () { manual.value = text; manual.hidden = false; manual.focus(); manual.select(); };
      try { navigator.clipboard.writeText(text).then(function () { copy.textContent = 'Liste copiée'; }, byHand); } catch (e) { byHand(); }
    });

    var rows = h('ul', { class: 'rows' });
    list.lines.forEach(function (line, index) {
      var id = 'shop-' + index;
      var input = h('input', { type: 'checkbox', id: id });
      input.checked = ticks[line.key] === true;
      var row = h('li', { class: input.checked ? 'row have' : 'row' },
        h('label', { class: 'check shop-check', for: id }, input,
          h('span', { class: 'row-main' },
            h('span', { class: 'row-name' }, line.name),
            h('span', { class: 'row-sub' }, line.uses.map(useLine).join(' · ')))));
      input.addEventListener('change', function () {
        if (input.checked) ticks[line.key] = true; else delete ticks[line.key];
        row.classList.toggle('have', input.checked);
        writeKey(SHOP_KEY, Object.keys(ticks), BOTH);
        refresh();
      });
      add(rows, row);
    });
    add(box, rows);
    if (list.missing.length) add(box, h('p', { class: 'hint spaced', id: 'shop-missing' }, 'Sans ingrédients renseignés : ' + list.missing.join(', ') + '.'));
    add(box, h('div', { class: 'actions-row' }, copy));
    add(box, h('div', { class: 'actions-inline' }, reset));
    add(box, manual);
    refresh();
    return box;
  }

  /* -- Morceaux proposés : l'hôte ouvre chaque titre dans Apple Music, l'ajoute à sa playlist, puis le coche -- */

  function setSongsView(open) {
    ui.songsView = open;
    ui.shop = false;
    ui.htab = 'soir';
    temp.confirm = '';
    saveUi();
    renderAll();
    toTop();
    if (!open) focusId('songs-open');
  }

  /* ----- Le bouton « Ajouter » : un raccourci de l'iPhone met le morceau dans la playlist -----
     Aucune page web ne peut ajouter un morceau à une playlist d'Apple Music ; l'app Raccourcis de l'hôte, si. Le bouton lance
     son raccourci « Carte maison » en lui donnant l'identifiant du morceau chez Apple, lu dans son lien direct.
     Le raccourci ne répond rien à la page : le morceau est tenu pour ajouté quand l'hôte a quitté la page juste après avoir
     touché le bouton (Raccourcis s'est donc ouvert), puis y est revenu. C'est un réglage de l'appareil, pas de la carte. */
  var SHORTCUT_NAME = 'Carte maison';
  var SHORTCUT_KEY = 'carte-maison:raccourci';
  var adding = null;
  var fromShortcut = false;

  /* Sur un appareil d'Apple, là où l'app Raccourcis existe, le bouton est proposé d'emblée ; l'hôte peut le retirer. */
  function shortcutOn() {
    var chosen = readKey(SHORTCUT_KEY, LOCAL);
    if (chosen === true || chosen === false) return chosen;
    return /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent || '');
  }

  function shortcutUrl(trackId) {
    return 'shortcuts://run-shortcut?name=' + encodeURIComponent(SHORTCUT_NAME) + '&input=text&text=' + trackId;
  }

  document.addEventListener('visibilitychange', function () {
    if (!adding) return;
    if (document.hidden) {
      if (Date.now() - adding.at < 120000) adding.left = true;
      else adding = null;
      return;
    }
    var sent = adding;
    adding = null;
    if (sent.left) songSent(sent.id);
  });

  /* L'hôte touche autre chose sans avoir quitté la page : il n'a pas ouvert Raccourcis, rien n'est parti. */
  document.addEventListener('pointerdown', function () {
    if (adding && !adding.left && Date.now() - adding.at > 400) adding = null;
  }, true);

  /* De retour de Raccourcis : le morceau se coche, comme si l'hôte l'avait coché lui-même. */
  function songSent(id) {
    var song = state.songs.filter(function (g) { return g.id === id; })[0];
    if (!song || song.done || !who.host || !spaceKey) return;
    temp.sent = id;
    var boxes = document.querySelectorAll('#songs-rows input[type="checkbox"]');
    var input = Array.prototype.filter.call(boxes, function (el) { return el.getAttribute('data-song') === id; })[0];
    if (input) {
      /* La coche de la liste fait le travail, avec son retour en arrière si la base refuse. */
      input.checked = true;
      fromShortcut = true;
      input.dispatchEvent(new Event('change'));
      fromShortcut = false;
      return;
    }
    song.done = true;
    backend.updateSong(spaceKey, id, { done: true }).then(null, function () {
      song.done = false;
      temp.sent = '';
    });
  }

  function viewSongsHost() {
    var apple = applePlaylist();
    var box = h('div', { class: 'songs-host' });
    add(box, h('div', { class: 'crumb' },
      h('button', { class: 'ghost', id: 'songs-close', type: 'button', onclick: function () { setSongsView(false); } }, 'Retour à Ce soir')));
    var count = h('span', { class: 'count', id: 'songs-count' });
    add(box, h('div', { class: 'group' }, h('h2', null, 'Morceaux proposés'), count));
    if (!state.settings.songsOpen) add(box, h('p', { class: 'hint spaced' }, 'Les propositions sont fermées : rouvre-les dans Réglages, rubrique Musique.'));
    if (!state.songs.length) {
      add(box, h('p', { class: 'hint', id: 'songs-empty' }, 'Aucune proposition pour le moment. Elles arrivent ici en direct, depuis l’onglet Musique de la carte.'));
      return box;
    }
    var canAdd = apple && shortcutOn();
    add(box, h('p', { class: 'hint', id: 'songs-how' }, canAdd
      ? '« Ajouter » lance ton raccourci : le titre part dans ta playlist et se coche ici à ton retour. Seuls les titres qui ont leur lien direct ont ce bouton.'
      : apple
        ? 'Ouvre chaque titre dans Apple Music, ajoute-le à ta playlist, puis coche-le ici : tes invités le voient passer « Dans la playlist ».'
        : 'Ajoute chaque titre à ta playlist, puis coche-le ici : tes invités le voient passer « Dans la playlist ».'));
    linkShown = linkState();
    if (linkShown) {
      var again = link('Redemander maintenant', relink);
      again.id = 'songs-relink';
      add(box, h('p', { class: 'hint', id: 'songs-linking' },
        linkShown === 'asking' ? 'Ton téléphone demande à Apple le lien direct des titres qui n’en ont pas, un à la fois : « Chercher » devient « Ouvrir » dès qu’il l’obtient.'
          : linkShown === 'refused' ? 'Apple limite les demandes de liens directs et vient d’en refuser une : ton téléphone réessaie dans un moment. '
            : linkShown === 'stopped' ? 'Apple n’a pas donné le lien direct de certains titres : pour eux, « Chercher » ouvre la recherche d’Apple Music. '
              : 'Certains titres ne sont pas dans l’iTunes Store, le magasin où se cherchent les liens directs : pas de lien ni de bouton « Ajouter » pour eux. « Chercher » les ouvre dans Apple Music, où tu les ajoutes à la main. ',
        linkShown === 'asking' ? null : again));
    }
    var failed = h('p', { class: 'error', id: 'songs-error', role: 'alert' });
    failed.hidden = true;
    /* Ce qui vient de partir par le raccourci : dit une fois, jusqu'au geste suivant. */
    var sentNote = h('p', { class: 'hint sent-note', id: 'songs-sent', role: 'status' });
    var sentSong = temp.sent ? state.songs.filter(function (g) { return g.id === temp.sent && g.done; })[0] : null;
    var showSent = function (g) {
      sentNote.textContent = g ? typo('Envoyé à ta playlist : ' + songLabel(g) + '. Si le raccourci a affiché une erreur, décoche ce titre.') : '';
      sentNote.hidden = !g;
    };
    showSent(sentSong);
    if (!sentSong) temp.sent = '';
    var fail = function (err) {
      failed.textContent = typo(saveMessage(err));
      failed.hidden = false;
    };
    var clear = link('', function () {
      var done = state.songs.filter(function (g) { return g.done; });
      if (temp.confirm !== 'songs-done') { temp.confirm = 'songs-done'; renderAll(); return; }
      temp.confirm = '';
      backend.deleteSongs(spaceKey, done.map(function (g) { return g.id; })).catch(fail);
      renderAll();
    });
    clear.id = 'songs-clear';
    function refresh() {
      var done = state.songs.filter(function (g) { return g.done; }).length;
      var left = state.songs.length - done;
      count.textContent = typo(left ? left + ' à ajouter' : 'Tout est dans la playlist');
      clear.hidden = !done;
      clear.textContent = temp.confirm === 'songs-done' ? 'Confirmer : retirer de la liste ' + plural(done, 'morceau ajouté', 'morceaux ajoutés') : 'Retirer de la liste les morceaux ajoutés';
    }
    var rows = h('ul', { class: 'rows', id: 'songs-rows' });
    state.songs.slice().sort(function (a, b) { return a.done === b.done ? newestFirst(a, b) : a.done ? 1 : -1; }).forEach(function (g, index) {
      var id = 'song-' + index;
      var input = h('input', { type: 'checkbox', id: id, 'data-song': g.id });
      input.checked = g.done;
      var trackId = canAdd ? appleTrackId(g.url) : '';
      var when = formatDate(g.at, { day: 'numeric', month: 'long' });
      var asking = temp.confirm === 'song:' + g.id;
      var row = h('li', { class: g.done ? 'row song have' : 'row song' },
        h('label', { class: 'check shop-check', for: id }, input,
          h('span', { class: 'row-main' },
            h('span', { class: 'row-name' }, songLabel(g)),
            h('span', { class: 'row-sub' }, [g.name ? 'par ' + g.name : '', when, g.soiree, apple && !g.done && !g.url && isAbsent(g) ? 'absent de l’iTunes Store' : ''].filter(Boolean).join(' · ')))),
        h('div', { class: 'song-actions' },
          trackId ? h('a', {
            class: 'btn small primary song-add', href: shortcutUrl(trackId), 'aria-label': 'Ajouter ' + songLabel(g) + ' à la playlist',
            onclick: function () {
              temp.sent = '';
              showSent(null);
              adding = { id: g.id, at: Date.now(), left: false };
            }
          }, 'Ajouter') : null,
          g.url ? h('a', { class: 'link', href: g.url, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir dans Apple Music')
            : apple ? h('a', { class: 'link', href: appleSearchUrl(state.settings.playlistUrl, g), target: '_blank', rel: 'noopener noreferrer' }, 'Chercher dans Apple Music') : null,
          link(asking ? 'Confirmer la suppression' : 'Supprimer', function () {
            if (!asking) { temp.confirm = 'song:' + g.id; renderAll(); return; }
            temp.confirm = '';
            backend.deleteSongs(spaceKey, [g.id]).catch(fail);
            renderAll();
          })));
      input.addEventListener('change', function () {
        var wanted = input.checked;
        g.done = wanted;
        row.classList.toggle('have', wanted);
        if (temp.confirm === 'songs-done') temp.confirm = '';
        failed.hidden = true;
        if (fromShortcut) showSent(g);
        else { temp.sent = ''; showSent(null); }
        refresh();
        backend.updateSong(spaceKey, g.id, { done: wanted }).catch(function (err) {
          g.done = !wanted;
          input.checked = !wanted;
          row.classList.toggle('have', !wanted);
          if (temp.sent === g.id) { temp.sent = ''; showSent(null); }
          refresh();
          fail(err);
        });
      });
      add(rows, row);
    });
    add(box, sentNote);
    add(box, rows);
    add(box, failed);
    add(box, h('div', { class: 'actions-inline' }, clear));
    if (apple) {
      var option = h('input', { type: 'checkbox', id: 'songs-shortcut' });
      option.checked = shortcutOn();
      option.addEventListener('change', function () {
        writeKey(SHORTCUT_KEY, option.checked, LOCAL);
        renderAll();
        focusId('songs-shortcut');
      });
      add(box, h('div', { class: 'shortcut-opt' },
        h('label', { class: 'check', for: 'songs-shortcut' }, option,
          h('span', null, 'Bouton « Ajouter » : il lance mon raccourci « Carte maison » sur cet appareil')),
        h('details', { id: 'songs-shortcut-help' },
          h('summary', null, 'Comment créer ce raccourci (une seule fois)'),
          h('ol', null,
            h('li', null, 'Dans l’app Raccourcis, touche « + » et nomme le raccourci exactement « Carte maison ».'),
            h('li', null, 'Ajoute l’action « Rechercher dans l’iTunes Store ». Dans son champ, choisis « Entrée de raccourci ». Dans ses options : Catégorie « Musique », Rechercher par « Identifiant du produit ».'),
            h('li', null, 'Ajoute l’action « Ajouter à la playlist » et choisis ta playlist.'),
            h('li', null, 'Ajoute l’action « Ouvrir l’app » et choisis le navigateur où tu ouvres la carte, par exemple Safari.')),
          h('p', null, 'Ensuite, « Ajouter » ouvre Raccourcis, qui ajoute le morceau et te ramène ici. Le bouton apparaît sur les titres qui ont leur lien direct. Pour changer de playlist, change-la dans le raccourci.'))));
    }
    refresh();
    return box;
  }

  function setAll(type, value) {
    byType(type).forEach(function (it) { if (!it.finished) it.on = value; });
    touched();
    renderAll();
  }

  function presetsBlock() {
    var box = h('div', { id: 'presets' });
    add(box, h('div', { class: 'group' }, h('h2', null, 'Sélections enregistrées')));
    if (!state.presets.length) {
      add(box, h('p', { class: 'hint' }, 'Coche ce qui est disponible, puis enregistre la sélection pour la retrouver en un geste : apéro, dîner, soirée tiki…'));
    } else {
      var chips = h('div', { class: 'chips' });
      state.presets.forEach(function (p) {
        add(chips, h('button', {
          class: 'chip', type: 'button', 'aria-pressed': matches(p) ? 'true' : 'false',
          onclick: function () { applyPreset(p.id); }
        }, p.name || 'Sans nom', p.example ? h('span', { class: 'pill ex' }, 'Exemple') : null));
      });
      add(box, chips);
    }
    if (temp.presetForm) {
      var name = h('input', { type: 'text', id: 'p-name', maxlength: '60', placeholder: 'Soirée tiki', autocomplete: 'off' });
      add(box, h('form', {
        novalidate: true,
        onsubmit: function (e) { e.preventDefault(); savePreset(name.value); }
      },
        field('p-name', 'Nom de la sélection', name, 'Elle retient tout ce qui est coché en ce moment : cocktails, plats et bouteilles.'),
        h('div', { class: 'actions-row' },
          h('button', { class: 'btn primary', type: 'submit' }, 'Enregistrer la sélection'),
          h('button', { class: 'btn', type: 'button', onclick: function () { temp.presetForm = false; refreshPresets(); } }, 'Annuler'))));
      return box;
    }
    var last = presetById(state.tonight.presetId);
    var actions = h('div', { class: 'actions-inline' });
    add(actions, link('Enregistrer la sélection actuelle', function () { temp.presetForm = true; temp.confirm = ''; refreshPresets(); focusId('p-name'); }));
    if (last && !matches(last)) {
      add(actions, link('Mettre à jour « ' + (last.name || 'Sans nom') + ' »', function () {
        last.ids = onIds();
        last.example = false;
        touched();
        refreshPresets();
      }));
    }
    if (last) {
      add(actions, link(temp.confirm === 'preset' ? 'Confirmer la suppression' : 'Supprimer « ' + (last.name || 'Sans nom') + ' »', function () {
        if (temp.confirm !== 'preset') { temp.confirm = 'preset'; refreshPresets(); return; }
        temp.confirm = '';
        state.presets = state.presets.filter(function (p) { return p.id !== last.id; });
        state.tonight.presetId = '';
        touched();
        refreshPresets();
      }));
    }
    add(box, actions);
    return box;
  }

  function refreshPresets() {
    var old = document.getElementById('presets');
    if (!old || !old.parentNode) return;
    var typing = document.getElementById('p-name');
    var typed = typing ? typing.value : '';
    old.parentNode.replaceChild(presetsBlock(), old);
    var again = document.getElementById('p-name');
    if (again && typed) again.value = typed;
  }

  function applyPreset(id) {
    var preset = presetById(id);
    if (!preset) return;
    state.items.forEach(function (it) { it.on = !it.finished && preset.ids.indexOf(it.id) >= 0; });
    state.tonight.presetId = preset.id;
    if (preset.name) state.tonight.label = preset.name;
    temp.confirm = '';
    touched();
    renderAll();
  }

  function savePreset(rawName) {
    var name = (rawName || '').trim();
    if (!name) { focusId('p-name'); return; }
    var preset = { id: newId(), name: name.slice(0, 60), ids: onIds(), example: false };
    state.presets.push(preset);
    state.tonight.presetId = preset.id;
    if (!state.tonight.label.trim()) {
      state.tonight.label = preset.name;
      var label = document.getElementById('t-label');
      if (label) label.value = preset.name;
    }
    temp.presetForm = false;
    touched();
    refreshPresets();
  }

  /* -- Fiches : la liste et le formulaire -- */

  function viewCards() {
    var box = h('div', { class: 'recipes' });
    add(box, h('div', { class: 'actions-row' }, TYPE_KEYS.map(function (type, i) {
      return h('button', { class: i ? 'btn' : 'btn primary', type: 'button', onclick: function () { openForm('', type); } }, TYPES[type].add);
    })));
    TYPE_KEYS.forEach(function (type) {
      var items = byType(type);
      add(box, h('div', { class: 'group' },
        h('h2', null, TYPES[type].many),
        h('span', { class: 'count' }, plural(items.length, 'fiche', 'fiches'))));
      if (!items.length) { add(box, h('p', { class: 'hint' }, 'Aucune fiche pour le moment.')); return; }
      var rows = h('ul', { class: 'rows' });
      items.forEach(function (it) {
        var state1 = it.finished ? 'bouteille terminée' : it.on ? 'à la carte ce soir' : 'pas à la carte ce soir';
        var sub = [type === 'cave' ? labelOf(it.kind) : it.cat, state1].filter(Boolean).join(' · ');
        add(rows, h('li', { class: 'row' },
          h('button', { class: 'row-open', type: 'button', onclick: function () { openForm(it.id); } },
            h('span', { class: 'row-main' },
              h('span', { class: 'row-name' }, it.name || 'Sans nom', it.example ? [' ', h('span', { class: 'pill ex' }, 'Exemple')] : null),
              h('span', { class: 'row-sub' }, sub)),
            h('span', { class: 'row-go' }, 'Ouvrir'))));
      });
      add(box, rows);
    });
    return box;
  }

  function openForm(id, type) {
    var it = id ? itemById(id) : null;
    ui.editing = { id: it ? it.id : '' };
    ui.form = it ? cleanForm(it) : blankForm(type);
    temp.confirm = '';
    temp.formError = '';
    saveUi();
    renderAll();
    toTop();
  }

  function closeForm() {
    ui.editing = null;
    ui.form = null;
    ui.htab = 'fiches';
    temp.confirm = '';
    temp.formError = '';
    saveUi();
  }

  function text(form, f, id, key, label, max, placeholder, hint, tag) {
    add(form, field(id, label, bound(tag || 'input', id, f, key, max, placeholder, saveUi), hint));
  }

  function viewForm() {
    var f = ui.form;
    var existing = ui.editing.id ? itemById(ui.editing.id) : null;
    var cave = f.type === 'cave';
    var form = h('form', { class: 'form', novalidate: true, onsubmit: function (e) { e.preventDefault(); saveForm(); } });
    add(form, h('h2', { class: 'form-title' }, existing ? 'Fiche : ' + (existing.name || 'Sans nom') : TYPES[f.type].fresh));

    var radios = h('fieldset', { class: 'radios' }, h('legend', { class: 'legend' }, 'Type'));
    TYPE_KEYS.forEach(function (type) {
      var input = h('input', { type: 'radio', name: 'f-type', id: 'f-type-' + type, value: type });
      input.checked = f.type === type;
      input.addEventListener('change', function () {
        if (!input.checked) return;
        f.type = type;
        saveUi();
        renderAll();
        focusId('f-type-' + type);
      });
      add(radios, h('label', { class: 'check', for: 'f-type-' + type }, input, TYPES[type].one));
    });
    add(form, radios);

    add(form, field('f-name', 'Nom', bound('input', 'f-name', f, 'name', 80, cave ? 'Côtes-du-Rhône, cuvée…' : f.type === 'plat' ? 'Houmous maison' : 'Mojito', function () {
      var shown = document.getElementById('f-error');
      if (shown && shown.parentNode) shown.parentNode.removeChild(shown);
      temp.formError = '';
      saveUi();
    })));
    if (temp.formError) add(form, h('p', { class: 'error', id: 'f-error', role: 'alert' }, temp.formError));

    if (cave) {
      var kind = h('select', { id: 'f-kind' });
      KINDS.forEach(function (k) { add(kind, h('option', { value: k[0] }, k[1])); });
      kind.value = f.kind;
      kind.addEventListener('change', function () { f.kind = kind.value; saveUi(); renderAll(); focusId('f-kind'); });
      add(form, field('f-kind', 'Famille', kind, 'Sert de rubrique sur la carte et choisit le vocabulaire de la dégustation.'));
      var wine = isWine(f);
      text(form, f, 'f-maker', 'maker', wine ? 'Domaine ou producteur' : 'Maison ou distillerie', 80, '');
      text(form, f, 'f-origin', 'origin', 'Région, appellation ou pays', 80, wine ? 'Vallée du Rhône' : 'Martinique, Islay, Cognac…');
      text(form, f, 'f-vintage', 'vintage', wine ? 'Millésime' : 'Âge ou mention', 40, wine ? '2022' : '12 ans, VSOP…');
      text(form, f, 'f-grapes', 'grapes', wine ? 'Cépages' : 'Composition', 120, wine ? 'Grenache, syrah' : 'Pur jus de canne, single malt…');
      text(form, f, 'f-abv', 'abv', 'Degré', 20, wine ? '13,5 %' : '43 %');
      text(form, f, 'f-desc', 'desc', 'Ton mot sur la bouteille', 300, "D'où elle vient, pourquoi tu l'aimes, avec quoi la servir.", 'Visible par tes invités.', 'textarea');

      add(form, h('div', { class: 'group' }, h('h2', null, 'Ton carnet de cave')));
      add(form, h('p', { class: 'hint' }, "Ces lignes ne s'affichent que dans l'espace hôte. Elles sont tout de même enregistrées dans la page : n'y mets rien de confidentiel."));
      text(form, f, 'f-where', 'where', 'Où tu l’as trouvée', 120, 'Caviste, domaine, voyage, cadeau de…');
      add(form, checkbox('f-show-where', f, 'showWhere', 'Afficher cette ligne aux invités', saveUi));
      text(form, f, 'f-when', 'when', "Date d'achat", 40, 'Octobre 2026');
      text(form, f, 'f-price', 'price', 'Prix', 30, '18 €');
      text(form, f, 'f-stock', 'stock', 'Stock', 40, '3 bouteilles');
      text(form, f, 'f-note', 'note', 'Notes pour toi', 600, 'À ouvrir une heure avant, à racheter…', null, 'textarea');
      add(form, checkbox('f-on', f, 'on', 'À la carte ce soir', saveUi));
      add(form, checkbox('f-finished', f, 'finished', 'Bouteille terminée', saveUi));
      add(form, h('p', { class: 'hint' }, 'Une bouteille terminée quitte la carte et rejoint les souvenirs, avec ses avis.'));
    } else {
      var cat = bound('input', 'f-cat', f, 'cat', 50, f.type === 'plat' ? 'À partager, Desserts…' : 'Classiques, Sans alcool…', saveUi);
      cat.setAttribute('list', 'f-cat-list');
      var options = h('datalist', { id: 'f-cat-list' });
      groupsOf(f.type, byType(f.type)).forEach(function (group) { if (group.label) add(options, h('option', { value: group.label })); });
      add(form, h('div', { class: 'field' },
        h('label', { for: 'f-cat' }, 'Rubrique'), cat, options,
        h('p', { class: 'hint' }, 'Sert de titre sur la carte. Les fiches de même rubrique sont regroupées.')));
      text(form, f, 'f-ingr', 'ingr', 'Ingrédients', 1000, f.type === 'plat' ? '250 g de pois chiches, 2 c. à s. de tahin, 1 citron…' : '5 cl de rhum blanc, 8 feuilles de menthe, 1/2 citron vert…',
        'Visibles par tes invités. Sépare-les par des virgules ou des retours à la ligne. Avec des quantités en chiffres (« 5 cl de rhum », « 3 œufs »), la fiche propose les boutons de doses ; la carte, elle, n’affiche que les noms.', 'textarea');
      text(form, f, 'f-desc', 'desc', 'Un mot pour les invités', 300, 'Frais et mentholé', 'Facultatif.');

      var diets = h('fieldset', { class: 'checks' }, h('legend', { class: 'legend' }, 'Régimes alimentaires'));
      DIETS.forEach(function (d) {
        var input = h('input', { type: 'checkbox', id: 'f-diet-' + d[0] });
        input.checked = f.diets.indexOf(d[0]) >= 0;
        input.addEventListener('change', function () {
          f.diets = input.checked ? pick(f.diets.concat([d[0]]), DIET_KEYS) : f.diets.filter(function (k) { return k !== d[0]; });
          saveUi();
        });
        add(diets, h('label', { class: 'check', for: 'f-diet-' + d[0] }, input, d[1]));
      });
      add(form, diets);
      add(form, h('p', { class: 'hint' }, "Tes invités s'y fieront : ne coche que ce dont tu es sûr, des ingrédients jusqu'à la cuisson."));
      text(form, f, 'f-allergens', 'allergens', 'Allergènes', 160, 'Fruits à coque, lait, œuf, sésame…', 'Affichés sur la fiche. Facultatif.');
      text(form, f, 'f-prep', 'prep', 'Préparation', 3000, 'Tes étapes et tes tours de main.',
        "Affichée seulement dans l'espace hôte. Elle est tout de même enregistrée dans la page : n'y mets rien de confidentiel.", 'textarea');
      add(form, checkbox('f-on', f, 'on', 'À la carte ce soir', saveUi));
    }

    var actions = h('div', { class: 'actions-row' },
      h('button', { class: 'btn primary', type: 'submit' }, 'Enregistrer la fiche'),
      h('button', { class: 'btn', type: 'button', onclick: function () { closeForm(); renderAll(); toTop(); } }, 'Annuler'));
    if (existing) {
      var kept = reviewsFor(existing.id).length;
      add(actions, h('button', {
        class: 'btn danger', type: 'button',
        onclick: function () {
          if (temp.confirm !== 'item') { temp.confirm = 'item'; renderAll(); return; }
          state.items = state.items.filter(function (it) { return it.id !== existing.id; });
          state.presets.forEach(function (p) { p.ids = p.ids.filter(function (id) { return id !== existing.id; }); });
          dropped[existing.id] = true;
          closeForm();
          touched();
          renderAll();
          toTop();
        }
      }, temp.confirm === 'item' ? (kept ? 'Confirmer : la fiche et ses ' + plural(kept, 'avis', 'avis') : 'Confirmer la suppression') : 'Supprimer la fiche'));
    }
    add(form, actions);
    return form;
  }

  function saveForm() {
    var f = ui.form;
    var name = f.name.trim();
    if (!name) {
      temp.formError = 'Donne un nom à la fiche.';
      renderAll();
      focusId('f-name');
      return;
    }
    var existing = ui.editing.id ? itemById(ui.editing.id) : null;
    var it = existing || { id: newId() };
    var clean = cleanForm(f);
    Object.keys(clean).forEach(function (key) { it[key] = typeof clean[key] === 'string' ? clean[key].trim() : clean[key]; });
    it.name = name;
    it.example = false;
    if (!existing) state.items.push(it);
    state = normalize(state);
    closeForm();
    touched();
    renderAll();
    toTop();
  }

  /* -- Avis : tout ce qui a été laissé, à modérer -- */

  function viewReviews() {
    var box = h('div', { class: 'reviews' });
    var list = state.reviews.slice().sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
    add(box, h('div', { class: 'group' }, h('h2', null, 'Tous les avis'), h('span', { class: 'count' }, plural(list.length, 'avis', 'avis'))));
    if (!state.settings.reviewsOpen) add(box, h('p', { class: 'hint' }, 'Les avis sont fermés : rouvre-les dans Réglages.'));
    if (!list.length) {
      add(box, h('p', { class: 'hint' }, 'Aucun avis pour le moment. Ils arrivent ici en direct, depuis le téléphone de tes invités.'));
      return box;
    }
    var failed = h('p', { class: 'error', id: 'reviews-error', role: 'alert' });
    failed.hidden = true;
    add(box, failed);
    var feed = h('div', { class: 'feed' });
    list.forEach(function (r) {
      var it = itemById(r.item);
      var asking = temp.confirm === 'review:' + r.id;
      add(feed, reviewCard(r, it, h('div', { class: 'actions-inline' },
        h('span', { class: 'row-sub' }, it ? it.name : 'Fiche supprimée'),
        link(asking ? (r.photo ? "Confirmer : l'avis et sa photo" : 'Confirmer la suppression') : 'Supprimer cet avis', function () {
          if (!asking) { temp.confirm = 'review:' + r.id; renderAll(); return; }
          temp.confirm = '';
          backend.deleteReviews(spaceKey, [{ id: r.id, photo: r.photo }]).catch(function (err) {
            var shownError = document.getElementById('reviews-error');
            if (shownError) { shownError.textContent = typo(saveMessage(err)); shownError.hidden = false; }
          });
          renderAll();
        }))));
    });
    add(box, feed);
    return box;
  }

  /* -- Réglages : nom, avis, musique, QR code -- */

  function viewSettings() {
    var s = state.settings;
    var box = h('div', { class: 'settings' });
    add(box, field('s-name', 'Nom affiché en haut de la carte', bound('input', 's-name', s, 'name', 60, 'Chez Camille', touched)));
    add(box, field('s-tagline', "Phrase d'accueil", bound('input', 's-tagline', s, 'tagline', 160, 'Servez-vous, demandez, trinquez.', touched), 'Facultatif.'));
    add(box, field('s-address', 'Adresse ou quartier', bound('input', 's-address', s, 'address', 80, 'Montmartre', touched),
      'Affichée en haut de la carte, à droite du bouton Wi-Fi. Facultatif.'));
    add(box, checkbox('s-reviews', s, 'reviewsOpen', 'Proposer la dégustation et les avis sur les fiches', touched));

    add(box, h('div', { class: 'group' }, h('h2', null, 'Musique')));
    var playlistState = h('p', { class: 'error', id: 's-playlist-state', role: 'status' });
    function checkPlaylist() {
      playlistState.textContent = s.playlistUrl.trim() && !httpsUrl(s.playlistUrl) ? 'Le lien doit commencer par https://' : '';
      playlistState.hidden = !playlistState.textContent;
    }
    add(box, field('s-playlist', 'Lien de la playlist collaborative',
      bound('input', 's-playlist', s, 'playlistUrl', 600, 'https://music.apple.com/…', function () { checkPlaylist(); touched(); }, 'url'),
      "Dans Apple Music, ouvre ta playlist, lance la collaboration, puis partage le lien de l'invitation et colle-le ici. Active « Approuver les collaborateurs » si tu veux valider chaque invité."));
    add(box, playlistState);
    checkPlaylist();
    add(box, checkbox('s-songs', s, 'songsOpen', 'Laisser chacun proposer des morceaux', touched));
    add(box, h('p', { class: 'hint' }, 'Un formulaire dans l’onglet Musique, avec une recherche dans le catalogue d’Apple Music, ouvert à tous, abonné ou non. Les titres arrivent en direct dans Ce soir, bouton « Morceaux proposés ».'));
    add(box, checkbox('s-shareplay', s, 'sharePlay', "Afficher l'astuce SharePlay aux invités", touched));
    add(box, h('p', { class: 'hint' }, "À cocher si ta musique passe sur un HomePod, une Apple TV ou une enceinte Bluetooth : les invités sans abonnement peuvent alors ajouter des titres à la file d'attente en scannant le QR code SharePlay de ton iPhone."));

    add(box, h('div', { class: 'group' }, h('h2', null, 'Wi-Fi')));
    var wifiQr = h('div', { class: 'qr', id: 'wifi-qr' });
    var redrawWifi = function () { drawWifiQr(wifiQr); };
    add(box, field('s-wifi-name', 'Nom du réseau',
      bound('input', 's-wifi-name', s, 'wifiName', 32, 'Livebox-1234', function () { touched(); redrawWifi(); }),
      'Laisse vide pour ne pas afficher le Wi-Fi sur la carte.'));
    var pass = bound('input', 's-wifi-pass', s, 'wifiPass', 63, '', function () { touched(); redrawWifi(); });
    pass.setAttribute('autocapitalize', 'off');
    pass.setAttribute('spellcheck', 'false');
    add(box, field('s-wifi-pass', 'Mot de passe du réseau', pass,
      "Lisible par les personnes qui connaissent la réponse à ta question, même après la soirée. Si ta box propose un réseau invité, indique plutôt celui-là."));
    var kind = h('select', { id: 's-wifi-kind' });
    [['wpa', 'WPA, WPA2 ou WPA3 (le cas courant)'], ['wep', 'WEP (ancienne box)'], ['open', 'Réseau ouvert, sans mot de passe']].forEach(function (k) {
      add(kind, h('option', { value: k[0] }, k[1]));
    });
    kind.value = s.wifiKind;
    kind.addEventListener('change', function () { s.wifiKind = kind.value; touched(); redrawWifi(); });
    add(box, field('s-wifi-kind', 'Protection', kind));
    redrawWifi();
    add(box, wifiQr);

    add(box, h('div', { class: 'group' }, h('h2', null, 'Accès des invités')));
    add(box, viewAccess());

    add(box, h('div', { class: 'group' }, h('h2', null, 'QR code de la carte')));
    add(box, checkbox('s-direct', ui, 'qrDirect', 'Ouvrir la carte sans poser la question', function () { saveUi(); redrawQr(); }));
    var qr = h('div', { class: 'qr', id: 'qr' });
    drawLinkQr(qr);
    add(box, qr);
    var copyLink = h('button', { class: 'link', id: 's-copy-link', type: 'button' }, 'Copier le lien');
    copyLink.addEventListener('click', function () {
      try { navigator.clipboard.writeText(shareLink()).then(function () { copyLink.textContent = 'Lien copié'; }, function () {}); } catch (e) {}
    });
    add(box, h('div', { class: 'actions-inline' }, copyLink));

    add(box, h('div', { class: 'group' }, h('h2', null, 'Compte et sauvegarde')));
    add(box, h('p', { class: 'hint', id: 's-account' }, who.user && who.user.email ? 'Connecté avec ' + who.user.email + '.' : 'Connecté avec ton compte Google.'));
    add(box, h('div', { class: 'actions-row' },
      h('button', { class: 'btn', id: 's-backup', type: 'button', onclick: downloadCopy }, 'Télécharger une copie'),
      h('button', { class: 'btn', id: 's-signout', type: 'button', onclick: signOutHost }, 'Se déconnecter')));
    add(box, h('p', { class: 'hint' }, 'La copie contient la carte en ligne, tes notes, les avis et les morceaux, sans le mot de passe du Wi-Fi ni les photos.'));
    return box;
  }

  /* -- Accès des invités : la question, sa réponse, le titre affiché avant d'entrer. Ces réglages s'appliquent tout de suite,
        sans passer par Publier : changer la réponse déplace toute la carte sous une nouvelle clé. -- */

  function viewAccess() {
    if (!temp.access) temp.access = { question: door ? door.question : '', title: door ? door.title : '', answer: '', busy: false, error: '', done: '' };
    var a = temp.access;
    var box = h('div', { class: 'access' });
    var status = h('p', { class: a.error ? 'error' : 'hint', id: 'a-state', role: 'status' }, a.error || a.done);
    status.hidden = !(a.error || a.done);
    var quiet = function () { a.error = ''; a.done = ''; status.hidden = true; };
    add(box, field('a-question', 'Question secrète', bound('input', 'a-question', a, 'question', 200, 'Quel est le nom du chat de la maison ?', quiet),
      'Visible par toute personne qui ouvre le site. Seule la réponse ouvre la carte.'));
    add(box, field('a-title', 'Titre affiché avant la question', bound('input', 'a-title', a, 'title', 60, 'La carte', quiet),
      'Facultatif, et visible par tous : évite d’y mettre ton nom ou ton adresse.'));
    var answer = bound('input', 'a-answer', a, 'answer', 80, '', quiet);
    answer.setAttribute('autocapitalize', 'off');
    answer.setAttribute('spellcheck', 'false');
    add(box, field('a-answer', 'Nouvelle réponse', answer,
      'Laisse vide pour garder la réponse actuelle. La changer referme la carte sur les téléphones déjà entrés, et remplace le QR code direct.'));
    if (book && typeof book.answer === 'string' && book.answer) {
      var reveal = link(temp.showAnswer ? 'Masquer la réponse actuelle' : 'Voir la réponse actuelle', function () { temp.showAnswer = !temp.showAnswer; renderAll(); focusId('a-show'); });
      reveal.id = 'a-show';
      add(box, h('div', { class: 'actions-inline' }, reveal, temp.showAnswer ? h('span', { class: 'copyable', id: 'a-current' }, book.answer) : null));
    }
    add(box, status);
    add(box, h('div', { class: 'actions-row' },
      h('button', { class: 'btn', id: 'a-save', type: 'button', disabled: a.busy, onclick: saveAccess }, a.busy ? 'Enregistrement…' : "Enregistrer l'accès")));
    return box;
  }

  function saveAccess() {
    var a = temp.access;
    if (!a || a.busy || !who.host || !spaceKey) return;
    var nextDoor = { question: clip(tidy(a.question), 200), title: clip(tidy(a.title), 60) };
    var plain = plainAnswer(a.answer);
    var fail = function (text, id) { a.busy = false; a.error = text; a.done = ''; renderAll(); if (id) focusId(id); };
    if (!nextDoor.question) { fail('Écris la question.', 'a-question'); return; }
    if (a.answer.trim() && plain.length < 3) { fail('Choisis une réponse d’au moins trois lettres ou chiffres.', 'a-answer'); return; }
    a.busy = true;
    a.error = '';
    a.done = '';
    renderAll();
    var raw = tidy(clip(a.answer, 80));
    var work = !plain ? backend.saveDoor(nextDoor).then(function () { return ''; }) : deriveKey(plain).then(function (key) {
      if (key === spaceKey) return backend.saveDoor(nextDoor).then(function () { return ''; });
      var stored = book && typeof book === 'object' ? book : {};
      var nextBook = {
        key: key, answer: raw,
        notes: stored.notes && typeof stored.notes === 'object' ? stored.notes : {},
        presets: Array.isArray(stored.presets) ? stored.presets : []
      };
      return backend.moveSpace(spaceKey, key, nextDoor, nextBook).then(function () {
        book = nextBook;
        return key;
      });
    });
    work.then(function (key) {
      door = nextDoor;
      var card = lastCard;
      if (key && key !== spaceKey) enterSpace(key, card);
      temp.access = { question: nextDoor.question, title: nextDoor.title, answer: '', busy: false, error: '', done: key ? 'Réponse changée : la carte attend maintenant la nouvelle réponse.' : 'Accès enregistré.' };
      temp.showAnswer = false;
      renderAll();
    }, function (err) {
      fail(err && err.message === 'crypto' ? 'Ce navigateur ne sait pas préparer la réponse. Ouvre le site dans Safari ou Chrome.' : saveMessage(err));
    });
  }

  function siteUrl() {
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }

  function shareLink() {
    return siteUrl() + (ui.qrDirect && spaceKey ? '#c=' + spaceKey : '');
  }

  /* Une copie de la carte en ligne, à garder : elle se relit à la mise en place d'un nouveau site. */
  function downloadCopy() {
    var copy = clone(PUBLISHED);
    copy.settings.wifiPass = '';
    copy.reviews = live.reviews.map(function (r) { var c = copyOf(r); c.photo = ''; return c; });
    copy.songs = live.songs.slice();
    var text = JSON.stringify({ carte: copy, exportedAt: new Date().toISOString() }, null, 1);
    try {
      var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      var a = h('a', { href: url, download: 'carte-maison.json' });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
    } catch (e) {}
  }

  function redrawQr() {
    var box = document.getElementById('qr');
    if (box) drawLinkQr(box);
    var copy = document.getElementById('s-copy-link');
    if (copy) copy.textContent = 'Copier le lien';
  }

  function drawWifiQr(box) {
    var payload = wifiPayload();
    if (!payload) {
      box.textContent = '';
      add(box, h('p', { class: 'hint' }, state.settings.wifiName.trim() ? 'Ajoute le mot de passe pour obtenir le QR code du Wi-Fi.' : 'Le QR code du Wi-Fi apparaîtra ici.'));
      return;
    }
    drawQr(box, payload, { label: 'QR code du Wi-Fi', caption: "À imprimer pour l'entrée : un téléphone qui le scanne se connecte au Wi-Fi sans rien taper." });
  }

  function drawLinkQr(box) {
    drawQr(box, shareLink(), {
      label: 'QR code de la carte',
      caption: ui.qrDirect && spaceKey
        ? "À afficher chez toi : un téléphone qui le scanne ouvre la carte sans passer par la question. Fais une capture d'écran pour l'imprimer, et ne le diffuse pas ailleurs."
        : "Ce code mène à la question secrète : il peut circuler sans rien dévoiler. Fais une capture d'écran pour l'imprimer."
    });
  }

  function loadQrLibrary() {
    if (qrLoading || qrFailed) return;
    qrLoading = true;
    var script = document.createElement('script');
    script.src = QR_URL;
    script.onload = function () { qrLoading = false; redrawPending(); };
    script.onerror = function () { qrLoading = false; qrFailed = true; redrawPending(); };
    document.head.appendChild(script);
  }

  /* Les QR codes en attente du générateur : ils se redessinent quand il est arrivé, ou disent qu'il n'a pas pu venir. */
  var pendingQr = [];

  function redrawPending() {
    var waiting = pendingQr;
    pendingQr = [];
    waiting.forEach(function (job) { if (document.body.contains(job[0])) drawQr(job[0], job[1], job[2]); });
  }

  /* Le texte en octets UTF-8, un caractère par octet : le générateur garde l'octet bas de chaque caractère,
     les accents d'un nom de réseau arrivent ainsi intacts au téléphone qui scanne. Sans accent, rien ne change. */
  function utf8Binary(text) {
    try {
      var bytes = new TextEncoder().encode(text);
      var out = '';
      for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
      return out;
    } catch (e) {
      return text;
    }
  }

  /* small : le code le moins dense possible (il s'affiche en petit), avec la meilleure correction d'erreurs qui ne l'agrandit pas. */
  function makeQr(payload, small) {
    var data = utf8Binary(payload);
    var build = function (level) {
      var code = window.qrcode(0, level);
      code.addData(data);
      code.make();
      return code;
    };
    if (!small) return build('M');
    var best = build('L');
    ['M', 'Q'].some(function (level) {
      try {
        var next = build(level);
        if (next.getModuleCount() !== best.getModuleCount()) return true;
        best = next;
        return false;
      } catch (e) {
        return true;
      }
    });
    return best;
  }

  /* options : label (nom lu par les lecteurs d'écran), caption (phrase sous le code), small (code le moins dense possible),
     margin (marge en modules), quiet (côté invités : un code qui ne peut pas se dessiner ne laisse aucun message, le texte suffit). */
  function drawQr(box, payload, options) {
    box.textContent = '';
    if (typeof window.qrcode !== 'function') {
      if (!qrFailed) pendingQr.push([box, payload, options]);
      loadQrLibrary();
      if (!options.quiet) add(box, h('p', { class: 'hint' }, qrFailed ? "Le générateur de QR code n'a pas pu se charger ici." : 'Préparation du QR code…'));
      return;
    }
    try {
      var qr = makeQr(payload, options.small);
      var count = qr.getModuleCount();
      var quiet = options.margin || 4;
      var size = count + quiet * 2;
      var path = '';
      for (var r = 0; r < count; r++) {
        for (var c = 0; c < count; c++) {
          if (qr.isDark(r, c)) path += 'M' + (c + quiet) + ' ' + (r + quiet) + 'h1v1h-1z';
        }
      }
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', options.label);
      svg.setAttribute('shape-rendering', 'crispEdges');
      var back = document.createElementNS(SVG_NS, 'rect');
      back.setAttribute('width', String(size));
      back.setAttribute('height', String(size));
      back.setAttribute('fill', '#fff');
      back.setAttribute('class', 'qr-back');
      var dots = document.createElementNS(SVG_NS, 'path');
      dots.setAttribute('d', path);
      dots.setAttribute('fill', '#000');
      dots.setAttribute('class', 'qr-dots');
      svg.appendChild(back);
      svg.appendChild(dots);
      box.appendChild(svg);
      if (options.caption) add(box, h('p', { class: 'hint' }, options.caption));
    } catch (e) {
      if (!options.quiet) add(box, h('p', { class: 'hint' }, 'Ce texte est trop long pour un QR code lisible.'));
    }
  }

  /* ----- Barre de publication ----- */

  function renderBar() {
    var show = shown === 'card' && ui.mode === 'host' && who.host;
    bar.hidden = !show;
    bar.textContent = '';
    if (!show) return;
    var dirty = isDirty();
    var text1 = busy ? 'Publication en cours…'
      : notice ? notice.text
        : dirty ? 'Modifications non publiées'
          : 'La carte en ligne est à jour.';
    var inner = h('div', { class: 'pubbar-in' }, h('p', { role: 'status', 'aria-live': 'polite' }, text1));
    if (dirty && !busy) {
      add(inner, h('button', { class: 'quiet', id: 'revert', type: 'button', onclick: revert }, temp.confirm === 'revert' ? 'Tout annuler ?' : 'Annuler'));
      add(inner, h('button', { class: 'solid', id: 'publish', type: 'button', onclick: publish }, 'Publier'));
    }
    add(bar, inner);
  }

  /* ----- Démarrage ----- */

  /* Ce qui est arrivé pendant qu'on écrivait s'affiche dès que le champ est quitté. */
  root.addEventListener('focusout', function () {
    if (!stale) return;
    setTimeout(function () { if (stale && !isTyping()) sync(); }, 80);
  });

  /* b : l'accès à la base (backend-firebase.js en ligne, une base simulée pendant les essais), ou null si le site n'est pas encore relié. */
  function start(b) {
    backend = b || null;
    if (!backend) { renderAll(); return; }
    adoptUi(readKey(UI_KEY, SESSION));
    var linked = takeLinkKey();
    var saved = linked || readKey(SPACE_KEY, LOCAL);
    backend.onUser(onUser, readKey(HOST_KEY, LOCAL) === true);
    backend.door().then(function (d) {
      door = cleanDoor(d);
      route();
      if (door && !spaceKey && typeof saved === 'string' && KEY_SHAPE.test(saved)) tryKey(saved);
      renderAll();
    }, function (err) {
      boot.failed = true;
      boot.denied = codeOf(err) === 'permission-denied';
      renderAll();
    });
    renderAll();
  }

  /* Le site est relié à sa base, mais elle n'a pas pu se charger (réseau coupé, par exemple). */
  function down() {
    backend = backend || {};
    boot.failed = true;
    renderAll();
  }

  window.CarteMaison = { start: start, down: down };
})();
