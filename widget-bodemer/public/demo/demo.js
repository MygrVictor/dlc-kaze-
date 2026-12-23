/* Page de démonstration : remplit la liste des sites et relie le choix au bouton. */
(function () {
  "use strict";
  var select = document.getElementById("site");
  var bouton = document.getElementById("ouvrir");

  fetch("/api/widget-bodemer/config")
    .then(function (r) { return r.json(); })
    .then(function (c) {
      c.sites.forEach(function (s) {
        var o = document.createElement("option");
        o.value = s.code;
        o.textContent = s.nom + " — " + s.ville;
        select.appendChild(o);
      });
      bouton.setAttribute("data-site", select.value);
    });

  select.addEventListener("change", function () {
    bouton.setAttribute("data-site", select.value);
  });
})();
