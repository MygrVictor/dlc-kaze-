/**
 * Lancement autonome du simulateur Bodemer, pour le développer sans toute
 * l'application : node widget-bodemer/server.js
 * Démo : http://localhost:4200/widget-bodemer/demo/
 *
 * Variables (fichier widget-bodemer/.env, jamais commité) : ORS_API_KEY.
 */
const path = require("path");
const express = require("express");

try {
  require("dotenv").config({ path: path.join(__dirname, ".env") });
} catch {
  // dotenv absent : les variables viennent de l'environnement.
}

const app = express();
app.use(require("./routes"));

const PORT = process.env.WIDGET_BODEMER_PORT || 4200;
if (require.main === module) {
  app.listen(PORT, () =>
    console.log(`Simulateur Bodemer : http://localhost:${PORT}/widget-bodemer/demo/`),
  );
}

module.exports = app;
