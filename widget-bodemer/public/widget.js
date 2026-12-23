/* Simulateur de livraison Bodemer — script autonome, sans dépendance.
 *
 * Paramètres d'URL de l'iframe :
 *   site          code du site de départ (liste gérée côté serveur)
 *   vehicleLabel  facultatif : libellé du véhicule, affiché sous le titre
 *   parentOrigin  facultatif : origine de la page hôte (sinon le referrer)
 *
 * Messages envoyés à la page hôte, toujours vers son origine exacte :
 *   { type: "bodemer:resize", height }
 *   { type: "bodemer:close" }
 *
 * Aucun prix n'est calculé ici : le navigateur envoie le site, l'adresse et
 * les options ; le serveur renvoie le détail. Rien n'est conservé.
 */
(function () {
  "use strict";

  var API = "/api/widget-bodemer";
  var BAN = "https://api-adresse.data.gouv.fr/search/";

  var qs = new URLSearchParams(window.location.search);
  var siteCode = (qs.get("site") || "").slice(0, 60);
  var vehicule = (qs.get("vehicleLabel") || "").slice(0, 80);

  var config = null;
  var parentOrigin = null;
  var sequence = 0;
  var derniereAdresse = "";

  function $(sel) { return document.querySelector(sel); }

  function euros(n) {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);
  }

  // ── Dialogue avec la page hôte ─────────────────────────────
  function origineValide(origine) {
    if (!origine || !config) return null;
    if (origine === window.location.origin) return origine;
    if (config.origines.indexOf(origine) !== -1) return origine;
    if (config.dev && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origine)) return origine;
    return null;
  }
  function determinerOrigineParente() {
    var candidat = qs.get("parentOrigin");
    if (!candidat) {
      try { candidat = new URL(document.referrer).origin; } catch (e) { candidat = null; }
    }
    parentOrigin = origineValide(candidat);
  }
  function versParent(msg) {
    // Jamais "*" : sans origine reconnue, on ne publie rien.
    if (parentOrigin && window.parent && window.parent !== window) {
      window.parent.postMessage(msg, parentOrigin);
    }
  }
  var derniereHauteur = 0;
  function signalerHauteur() {
    var h = Math.ceil(document.documentElement.scrollHeight);
    if (h !== derniereHauteur) {
      derniereHauteur = h;
      versParent({ type: "bodemer:resize", height: h });
    }
  }
  if ("ResizeObserver" in window) new ResizeObserver(signalerHauteur).observe(document.body);
  window.addEventListener("load", signalerHauteur);

  $("#fermer").addEventListener("click", function () { versParent({ type: "bodemer:close" }); });

  // ── Affichage d'erreurs ────────────────────────────────────
  function erreurPage(texte) {
    var el = $("#erreur-page");
    el.textContent = texte || "";
    el.hidden = !texte;
  }
  function erreurAdresse(texte) {
    var el = $("#erreur-adresse");
    el.textContent = texte || "";
    el.hidden = !texte;
    if (texte) $("#adresse").setAttribute("aria-invalid", "true");
    else $("#adresse").removeAttribute("aria-invalid");
  }

  // ── Autocomplétion d'adresse (Base Adresse Nationale) ──────
  // Appelée directement depuis le navigateur : API publique, sans clé.
  // Si elle est indisponible, la saisie libre reste possible.
  (function autocompletion() {
    var input = $("#adresse");
    var liste = $("#suggestions");
    var items = [];
    var index = -1;
    var minuteur = null;

    function fermer() {
      liste.hidden = true;
      liste.innerHTML = "";
      input.setAttribute("aria-expanded", "false");
      index = -1;
    }
    function choisir(i) {
      if (!items[i]) return;
      input.value = items[i];
      fermer();
      estimer();
    }
    function surligner(i) {
      index = i;
      Array.prototype.forEach.call(liste.children, function (li, k) {
        li.setAttribute("aria-selected", k === i ? "true" : "false");
      });
    }

    input.addEventListener("input", function () {
      clearTimeout(minuteur);
      var q = input.value.trim();
      if (q.length < 4) return fermer();
      minuteur = setTimeout(function () {
        fetch(BAN + "?limit=5&autocomplete=1&q=" + encodeURIComponent(q))
          .then(function (r) { return r.json(); })
          .then(function (data) {
            items = (data.features || []).map(function (f) { return f.properties.label; });
            if (!items.length || document.activeElement !== input) return fermer();
            liste.innerHTML = "";
            items.forEach(function (label, i) {
              var li = document.createElement("li");
              li.setAttribute("role", "option");
              li.textContent = label;
              li.addEventListener("mousedown", function (e) { e.preventDefault(); choisir(i); });
              liste.appendChild(li);
            });
            liste.hidden = false;
            input.setAttribute("aria-expanded", "true");
            index = -1;
          })
          .catch(fermer);
      }, 250);
    });
    input.addEventListener("keydown", function (e) {
      if (liste.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); surligner(Math.min(index + 1, items.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); surligner(Math.max(index - 1, 0)); }
      else if (e.key === "Enter" && index >= 0) { e.preventDefault(); choisir(index); }
      else if (e.key === "Escape") fermer();
    });
    input.addEventListener("blur", function () { setTimeout(fermer, 120); });
  })();

  // ── Rendu du résultat ──────────────────────────────────────
  function ligne(libelle, valeur, classe) {
    var li = document.createElement("li");
    if (classe) li.className = classe;
    var a = document.createElement("span");
    a.textContent = libelle;
    var b = document.createElement("span");
    b.textContent = valeur;
    li.appendChild(a);
    li.appendChild(b);
    return li;
  }
  function paragraphe(texte) {
    var p = document.createElement("p");
    p.textContent = texte;
    return p;
  }

  var MOTIFS = {
    corse: "Les livraisons en Corse sont établies sur devis.",
    outre_mer: "Les livraisons hors de France métropolitaine sont établies sur devis.",
    distance_superieure_grille: "Pour cette distance, la livraison est établie sur devis."
  };

  function afficher(r) {
    var lignes = $("#lignes");
    lignes.innerHTML = "";
    $("#trajet").textContent = r.distance_km
      ? "Distance : " + r.distance_km + " km · " + r.arrivee.adresse
      : r.arrivee.adresse;

    var devis = $("#devis");
    devis.innerHTML = "";

    if (r.sur_devis_global) {
      $("#total").hidden = true;
      $("#mention").hidden = true;
      devis.appendChild(paragraphe(MOTIFS[r.motif] || "Cette livraison est établie sur devis."));
      devis.appendChild(paragraphe("Contactez votre conseiller Bodemer pour obtenir un prix."));
      devis.hidden = false;
    } else {
      r.lignes.forEach(function (l) { lignes.appendChild(ligne(l.libelle, euros(l.prix_ttc))); });
      r.sur_devis.forEach(function (l) { lignes.appendChild(ligne(l.libelle, "sur devis", "bw-sur-devis")); });

      $("#total-valeur").textContent = euros(r.total_ttc);
      $("#total").hidden = false;
      $("#mention").hidden = false;

      if (!r.complet) {
        devis.appendChild(
          paragraphe("Ce total ne comprend pas : " + r.sur_devis.map(function (l) { return l.libelle.toLowerCase(); }).join(", ") + ". Ces éléments sont établis sur devis."),
        );
        devis.hidden = false;
      } else {
        devis.hidden = true;
      }
    }

    var inclus = $("#inclus-liste");
    inclus.innerHTML = "";
    (r.inclus || []).forEach(function (t) {
      var li = document.createElement("li");
      li.textContent = t;
      inclus.appendChild(li);
    });

    var etaitCache = $("#resultat").hidden;
    $("#resultat").hidden = false;
    signalerHauteur();
    // Sur mobile le résultat est sous les options : on l'amène à l'écran la
    // première fois, mais pas à chaque case cochée (l'utilisateur est là-bas).
    if (etaitCache && $("#resultat").scrollIntoView) {
      $("#resultat").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  // ── Estimation ─────────────────────────────────────────────
  function optionsCochees() {
    return Array.prototype.map.call(
      document.querySelectorAll("#options input:checked"),
      function (c) { return c.value; },
    );
  }

  function estimer() {
    var adresse = $("#adresse").value.trim();
    erreurAdresse("");
    erreurPage("");
    if (adresse.length < 5) {
      erreurAdresse("Indiquez une adresse de livraison complète.");
      return;
    }
    derniereAdresse = adresse;
    $("#suggestions").hidden = true;
    $("#adresse").setAttribute("aria-expanded", "false");

    var moi = ++sequence; // une réponse tardive ne doit pas écraser la plus récente
    var bouton = $("#bouton");
    bouton.disabled = true;
    bouton.textContent = "Calcul en cours…";

    fetch(API + "/estimation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site: siteCode, adresse: adresse, options: optionsCochees() }),
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { ok: res.ok, status: res.status, data: data };
        });
      })
      .then(function (r) {
        if (moi !== sequence) return;
        if (!r.ok) {
          $("#resultat").hidden = true;
          if (r.status === 422) erreurAdresse(r.data.error);
          else erreurPage(r.data.error || "Une erreur est survenue. Réessayez.");
          return;
        }
        afficher(r.data);
      })
      .catch(function () {
        if (moi !== sequence) return;
        $("#resultat").hidden = true;
        erreurPage("Connexion impossible. Vérifiez votre réseau et réessayez.");
      })
      .then(function () {
        if (moi !== sequence) return;
        bouton.disabled = false;
        bouton.textContent = "Estimer ma livraison";
        signalerHauteur();
      });
  }

  $("#formulaire").addEventListener("submit", function (e) { e.preventDefault(); estimer(); });

  // Une option cochée met le prix à jour tout de suite, une fois l'adresse connue.
  $("#options").addEventListener("change", function () {
    if (derniereAdresse && $("#adresse").value.trim() === derniereAdresse) estimer();
  });
  // L'adresse a changé : l'ancien prix ne correspond plus.
  $("#adresse").addEventListener("input", function () {
    if (derniereAdresse && this.value.trim() !== derniereAdresse) {
      $("#resultat").hidden = true;
      signalerHauteur();
    }
  });

  // ── Initialisation ─────────────────────────────────────────
  fetch(API + "/config")
    .then(function (r) { return r.json(); })
    .then(function (c) {
      config = c;
      determinerOrigineParente();

      var site = c.sites.filter(function (s) { return s.code === siteCode; })[0];
      if (!site) {
        $("#formulaire").hidden = true;
        erreurPage("Ce simulateur n'est pas disponible pour ce site. Contactez votre conseiller Bodemer.");
        signalerHauteur();
        return;
      }
      $("#depart").textContent = site.nom + " — " + site.ville;

      if (vehicule) {
        var v = $("#vehicule");
        v.textContent = vehicule;
        v.hidden = false;
      }

      var zone = $("#options");
      c.options.forEach(function (o) {
        var label = document.createElement("label");
        label.className = "bw-option";
        var cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = o.code;
        var texte = document.createElement("span");
        var b = document.createElement("b");
        b.textContent = o.libelle;
        texte.appendChild(b);
        if (o.description) {
          var s = document.createElement("small");
          s.textContent = o.description;
          texte.appendChild(s);
        }
        label.appendChild(cb);
        label.appendChild(texte);
        zone.appendChild(label);
      });
      signalerHauteur();
    })
    .catch(function () {
      $("#formulaire").hidden = true;
      erreurPage("Le simulateur est momentanément indisponible.");
    });
})();
