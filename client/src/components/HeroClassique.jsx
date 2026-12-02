import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import Compteur from "./Compteur";

/**
 * Hero de la page d'accueil : le diaporama de photos, tel qu'il est en
 * production. Le nouveau hero en scènes animées reste sur la branche
 * `staging/vitrine-motion` (composant ScenesHero) tant qu'il n'est pas validé.
 *
 * Il est rendu hors de l'enveloppe `.vitrine` : ses styles sont ceux, globaux,
 * de index.css, et les règles `.vitrine .hero` du nouveau hero ne s'y
 * appliquent pas.
 */
const HERO_IMGS = [
  "/images/hero/hero-1.webp",
  "/images/hero/hero-2.webp",
  "/images/hero/hero-3.webp",
  "/images/hero/hero-4.webp",
];

export default function HeroClassique() {
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const t = setInterval(
      () => setSlide((s) => (s + 1) % HERO_IMGS.length),
      4500,
    );
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <section
        className="hero"
        style={{ position: "relative", overflow: "hidden" }}
      >
        {/* Carousel slides in background */}
        {HERO_IMGS.map((src, i) => (
          <div
            key={src}
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `url(${src})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              opacity: i === slide ? 0.52 : 0,
              transition: "opacity 1.2s ease",
              zIndex: 0,
            }}
            aria-hidden="true"
          />
        ))}
        {/* Gradient overlay so text stays readable */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to bottom, rgba(18,20,28,0.52) 0%, rgba(18,20,28,0.35) 60%, rgba(18,20,28,0.62) 100%)",
            zIndex: 1,
          }}
          aria-hidden="true"
        />
        {/* Dots indicator */}
        <div
          style={{
            position: "absolute",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            gap: 8,
            zIndex: 10,
          }}
        >
          {HERO_IMGS.map((_, i) => (
            <button
              key={i}
              onClick={() => setSlide(i)}
              style={{
                width: i === slide ? 22 : 8,
                height: 8,
                borderRadius: 9999,
                background:
                  i === slide ? "var(--amber)" : "rgba(255,255,255,0.35)",
                border: "none",
                cursor: "pointer",
                transition: "all 0.3s ease",
                padding: 0,
              }}
              aria-label={`Slide ${i + 1}`}
            />
          ))}
        </div>
        {/* Content above carousel */}
        <div className="hero-inner" style={{ position: "relative", zIndex: 2 }}>
          <div className="eyebrow reveal">
            CONVOYAGE DE VÉHICULES · FRANCE &amp; EUROPE
          </div>
          <h1
            className="display reveal"
            style={{
              fontSize: "clamp(52px,8vw,96px)",
              textTransform: "uppercase",
              color: "white",
              marginBottom: 26,
            }}
          >
            Votre mobilité.
            <br />
            <span style={{ color: "var(--amber)" }}>Notre priorité.</span>
          </h1>
          <p className="hero-sub reveal">
            Drive Line Connect transfère vos véhicules partout en France et en
            Europe. Un interlocuteur unique, des conducteurs formés à nos
            procédures, une assurance et des délais garantis.
          </p>
          <div className="hero-ctas reveal">
            <a href="#solutions" className="btn-primary">
              Découvrez nos solutions
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
            <Link to="/etre-rappele" className="btn-outline">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.3 1.8.6 2.7a2 2 0 01-.4 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.5 2.7.6a2 2 0 011.9 2.2z" />
              </svg>
              Faites-vous rappeler
            </Link>
          </div>
          <p className="hero-note reveal">
            Rappel garanti sous 48 heures ouvrées par un expert convoyage.
          </p>
          <div className="stat-strip reveal">
            <div className="stat">
              <Compteur className="num" valeur={50} suffixe="+" />
              <div className="label">chauffeurs partenaires</div>
            </div>
            <div className="stat">
              <Compteur className="num" valeur={4000} suffixe="+" />
              <div className="label">Véhicules convoyés</div>
            </div>
            <div className="stat">
              <Compteur className="num" valeur={100} suffixe=" %" />
              <div className="label">Livrés dans les délais</div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
