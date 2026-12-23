/* Intégration du simulateur de livraison sur une fiche véhicule.
 *
 * Sur la page :
 *   <script src="https://<domaine DLC>/widget-bodemer/embed.js" defer></script>
 *   <button data-bodemer-livraison data-site="renault-saint-gregoire"
 *           data-vehicle-label="Renault Clio — 12 345 km">
 *     Estimer ma livraison à domicile
 *   </button>
 *
 * Le clic ouvre le simulateur dans une fenêtre modale (iframe). La hauteur
 * suit le contenu ; seuls les messages venant de l'iframe et de l'origine du
 * simulateur sont pris en compte.
 */
(function () {
  "use strict";

  var script = document.currentScript;
  var base;
  try {
    base = new URL(script.src);
  } catch (e) {
    return;
  }
  var ORIGINE = base.origin;
  var CHEMIN = base.pathname.replace(/embed\.js$/, "");

  var modale = null;
  var precedent = null;

  function style(el, regles) { Object.keys(regles).forEach(function (k) { el.style[k] = regles[k]; }); }

  function fermer() {
    if (!modale) return;
    document.removeEventListener("keydown", surTouche);
    window.removeEventListener("message", surMessage);
    modale.parentNode.removeChild(modale);
    modale = null;
    if (precedent && precedent.focus) precedent.focus();
  }
  function surTouche(e) { if (e.key === "Escape") fermer(); }

  function ouvrir(declencheur) {
    if (modale) return;
    precedent = declencheur;

    var url = new URL(CHEMIN, ORIGINE);
    url.searchParams.set("site", declencheur.getAttribute("data-site") || "");
    var vehicule = declencheur.getAttribute("data-vehicle-label");
    if (vehicule) url.searchParams.set("vehicleLabel", vehicule);
    url.searchParams.set("parentOrigin", window.location.origin);

    modale = document.createElement("div");
    modale.setAttribute("role", "dialog");
    modale.setAttribute("aria-modal", "true");
    modale.setAttribute("aria-label", "Estimer ma livraison à domicile");
    style(modale, {
      position: "fixed", inset: "0", zIndex: "2147483000", display: "flex",
      alignItems: "flex-start", justifyContent: "center", overflowY: "auto",
      background: "rgba(17,48,107,.55)", padding: "4vh 12px"
    });
    modale.addEventListener("click", function (e) { if (e.target === modale) fermer(); });

    var cadre = document.createElement("iframe");
    cadre.src = url.toString();
    cadre.title = "Simulateur de livraison à domicile";
    cadre.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    style(cadre, {
      width: "100%", maxWidth: "560px", height: "560px", border: "0",
      borderRadius: "10px", background: "#fff", boxShadow: "0 20px 60px rgba(0,0,0,.35)"
    });
    modale.appendChild(cadre);
    document.body.appendChild(modale);
    cadre.focus();

    document.addEventListener("keydown", surTouche);
    window.addEventListener("message", surMessage);
  }

  function surMessage(e) {
    var cadre = modale && modale.querySelector("iframe");
    // Origine exacte ET fenêtre exacte : rien d'autre n'est écouté.
    if (!cadre || e.origin !== ORIGINE || e.source !== cadre.contentWindow) return;
    var m = e.data;
    if (!m || typeof m.type !== "string") return;
    if (m.type === "bodemer:resize" && Number.isFinite(m.height)) {
      cadre.style.height = Math.min(Math.max(m.height, 320), 2000) + "px";
    } else if (m.type === "bodemer:close") {
      fermer();
    }
  }

  document.addEventListener("click", function (e) {
    var cible = e.target.closest && e.target.closest("[data-bodemer-livraison]");
    if (!cible) return;
    e.preventDefault();
    ouvrir(cible);
  });
})();
