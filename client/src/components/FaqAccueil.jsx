import faq from "../../../shared/faq-accueil.json";

/**
 * Questions fréquentes de la page d'accueil.
 *
 * Même source que les données structurées envoyées aux moteurs de
 * recherche (`shared/faq-accueil.json`, lue côté serveur par `seo.js`) :
 * Google n'accepte les questions d'un balisage FAQPage que si elles sont
 * visibles par les visiteurs, et les moteurs de réponse à base d'IA
 * reprennent volontiers ces formulations courtes et factuelles.
 *
 * Les réponses utilisent `<details>` : accessible au clavier et sans
 * JavaScript, et le contenu reste dans la page même replié.
 */
export default function FaqAccueil() {
  return (
    <section id="faq" className="faq" aria-labelledby="faq-titre">
      <div className="faq__contenu">
        <h2 id="faq-titre" className="display titre-geant titre-geant--moyen reveal">
          Questions fréquentes
        </h2>
        <div className="faq__liste reveal">
          {faq.map(({ q, r }) => (
            <details key={q} className="faq__item">
              <summary>{q}</summary>
              <p>{r}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
