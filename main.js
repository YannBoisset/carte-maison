// Démarrage : relie la page (app.js) à sa base (backend-firebase.js), si la configuration Firebase est renseignée.
import { firebaseConfig } from './config.js?v=5';

const page = window.CarteMaison;
const ready = firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId;

if (!ready) {
  page.start(null);
} else {
  import('./backend-firebase.js?v=5')
    .then((module) => page.start(module.createBackend(firebaseConfig)))
    .catch(() => page.down());
}
