// L'accès à la base : ce fichier est le seul à parler à Firebase (Firestore pour les données, la connexion Google pour l'hôte).
// app.js ne connaît que les fonctions rendues par createBackend().
//
// Dans la base :
//   accueil/porte                 la question secrète, lisible par tous
//   espaces/{clé}                 la carte des invités ; la clé se calcule à partir de la réponse à la question
//   espaces/{clé}/avis/{id}       les avis, écrits par les téléphones des invités
//   espaces/{clé}/morceaux/{id}   les morceaux proposés
//   photos/{id}                   les photos jointes aux avis, sous un identifiant long tiré au hasard
//   hote/carnet                   le carnet de l'hôte (ses notes, ses sélections, la réponse), lisible par lui seul
// Qui peut lire ou écrire quoi : c'est le fichier firestore.rules qui le décide, côté serveur.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getFirestore, doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, query, orderBy, limit
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const AUTH_URL = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

export function createBackend(config) {
  const app = initializeApp(config);
  const db = getFirestore(app);
  const doorRef = doc(db, 'accueil', 'porte');
  const bookRef = doc(db, 'hote', 'carnet');
  const space = (key) => doc(db, 'espaces', key);
  const within = (key, name) => collection(db, 'espaces', key, name);
  const photo = (id) => doc(db, 'photos', id);

  // Sans réseau, Firestore garde une demande en attente sans jamais répondre : passé ce délai, on rend la main.
  const soon = (promise, ms = 20000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'unavailable' })), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (err) => { clearTimeout(timer); reject(err); });
  });
  const dataOf = (snapshot) => (snapshot.exists() ? snapshot.data() : null);
  const rows = (snapshot) => snapshot.docs.map((d) => ({ ...d.data(), id: d.id }));

  // Écrit ou efface beaucoup de fiches, par paquets : une opération groupée de Firestore en accepte 500 au plus.
  async function inBatches(list, size, each) {
    for (let i = 0; i < list.length; i += size) {
      const batch = writeBatch(db);
      list.slice(i, i + size).forEach((entry) => each(batch, entry));
      await soon(batch.commit(), 45000);
    }
  }

  // La connexion Google ne se charge que pour l'hôte : les invités n'en ont pas besoin.
  let authLoading = null;
  let authModule = null;
  let auth = null;
  let listening = false;
  let tell = null;

  function loadAuth() {
    if (!authLoading) {
      authLoading = import(AUTH_URL).then((module) => {
        authModule = module;
        auth = module.getAuth(app);
        return module;
      }, (err) => {
        authLoading = null;
        throw err;
      });
    }
    return authLoading;
  }

  function listen() {
    return loadAuth().then((module) => {
      if (listening) return;
      listening = true;
      module.onAuthStateChanged(auth, (user) => {
        if (tell) tell(user ? { email: user.email || '', name: user.displayName || '' } : null);
      });
    });
  }

  return {
    // Ce qui rend le calcul de la clé propre à ce site.
    salt: 'carte-maison|' + config.projectId,

    // ----- Ce que tout le monde peut faire -----
    door: () => soon(getDoc(doorRef)).then(dataOf),
    open: (key) => soon(getDoc(space(key))).then(dataOf),

    watchSpace(key, on) {
      const stops = [
        // Un « rien » venu de la mémoire du téléphone (réseau coupé) ne dit pas que la carte a disparu : on attend le serveur.
        onSnapshot(space(key), (s) => { if (s.exists()) on.card(s.data()); else if (!s.metadata.fromCache) on.card(null); }, on.error),
        onSnapshot(query(within(key, 'avis'), orderBy('at', 'desc'), limit(500)),
          (s) => { if (!(s.empty && s.metadata.fromCache)) on.reviews(rows(s).reverse()); }, on.error),
        onSnapshot(query(within(key, 'morceaux'), orderBy('at', 'desc'), limit(300)),
          (s) => { if (!(s.empty && s.metadata.fromCache)) on.songs(rows(s).reverse()); }, on.error)
      ];
      return () => stops.forEach((stop) => stop());
    },

    addReview: (key, id, data) => soon(setDoc(doc(db, 'espaces', key, 'avis', id), data)),
    addSong: (key, id, data) => soon(setDoc(doc(db, 'espaces', key, 'morceaux', id), data)),
    addPhoto: (key, id, data) => soon(setDoc(photo(id), { at: data.at, space: key, data: data.data }), 60000),
    getPhoto: (key, id) => soon(getDoc(photo(id))).then((s) => (s.exists() ? s.data().data : '')),

    // ----- L'hôte -----
    // eager : cet appareil a déjà servi à l'hôte, on retrouve sa session dès l'ouverture. Sinon la connexion attend qu'on la demande.
    onUser(callback, eager) {
      tell = callback;
      if (eager) listen().catch(() => callback(null));
      else callback(null);
    },
    prepareSignIn: () => listen(),
    // À appeler dans le geste même (un clic), une fois prepareSignIn terminé : sinon le navigateur bloque la fenêtre de Google.
    signIn() {
      if (!authModule) return Promise.reject(Object.assign(new Error('not-ready'), { code: 'auth/not-ready' }));
      const provider = new authModule.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      return authModule.signInWithPopup(auth, provider).then(() => undefined);
    },
    signOut: () => loadAuth().then((module) => module.signOut(auth)),

    // Lire le carnet est la preuve : les règles de la base ne le montrent qu'au compte Google de l'hôte.
    hostBook: () => soon(getDoc(bookRef)).then(dataOf),
    watchBook: (next, error) => onSnapshot(bookRef, (s) => { if (s.exists()) next(s.data()); else if (!s.metadata.fromCache) next(null); }, error),

    // La toute première ouverture : les avis et morceaux repris d'abord, puis la carte, le carnet et la porte d'un seul geste.
    async setup({ door, key, card, book, reviews, songs }) {
      await inBatches(reviews || [], 200, (batch, entry) => batch.set(doc(db, 'espaces', key, 'avis', entry.id), entry.doc));
      await inBatches(songs || [], 200, (batch, entry) => batch.set(doc(db, 'espaces', key, 'morceaux', entry.id), entry.doc));
      const batch = writeBatch(db);
      batch.set(space(key), card);
      batch.set(bookRef, book);
      batch.set(doorRef, door);
      await soon(batch.commit(), 45000);
    },

    // Publier : la carte des invités et le carnet de l'hôte changent ensemble, ou pas du tout.
    saveCard(key, card, book) {
      const batch = writeBatch(db);
      batch.set(space(key), card);
      batch.set(bookRef, book);
      return soon(batch.commit(), 45000);
    },

    saveDoor: (door) => soon(setDoc(doorRef, door)),

    // Changer la réponse : tout l'espace est recopié sous la nouvelle clé, puis la carte, le carnet et la porte basculent
    // d'un seul geste, et l'ancien espace est effacé. Les téléphones déjà entrés retombent alors sur la question.
    async moveSpace(oldKey, newKey, door, book) {
      const card = await soon(getDoc(space(oldKey)));
      if (!card.exists()) throw Object.assign(new Error('missing'), { code: 'not-found' });
      const names = ['avis', 'morceaux'];
      const found = {};
      for (const name of names) found[name] = (await soon(getDocs(within(oldKey, name)), 60000)).docs;
      for (const name of names) {
        await inBatches(found[name], 200, (batch, d) => batch.set(doc(db, 'espaces', newKey, name, d.id), d.data()));
      }
      const flip = writeBatch(db);
      flip.set(space(newKey), card.data());
      flip.set(bookRef, book);
      flip.set(doorRef, door);
      await soon(flip.commit(), 45000);
      await soon(deleteDoc(space(oldKey)));
      for (const name of names) {
        await inBatches(found[name], 200, (batch, d) => batch.delete(doc(db, 'espaces', oldKey, name, d.id)));
      }
    },

    // list : [{ id, photo }]. La photo d'un avis part avec lui.
    deleteReviews: (key, list) => inBatches(list, 200, (batch, entry) => {
      batch.delete(doc(db, 'espaces', key, 'avis', entry.id));
      if (entry.photo) batch.delete(photo(entry.photo));
    }),
    updateSong: (key, id, patch) => soon(updateDoc(doc(db, 'espaces', key, 'morceaux', id), patch)),
    deleteSongs: (key, ids) => inBatches(ids, 200, (batch, id) => batch.delete(doc(db, 'espaces', key, 'morceaux', id)))
  };
}
