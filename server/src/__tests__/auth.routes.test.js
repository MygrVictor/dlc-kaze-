/**
 * Tests d'intégration — Routes d'authentification
 * POST /api/auth/login
 * POST /api/auth/demande
 * GET  /api/auth/me
 */
const request = require("supertest");

// Mock du rate limiter pour ne pas bloquer les tests
jest.mock("express-rate-limit", () =>
  jest.fn(() => (_req, _res, next) => next()),
);

// Mock DB pour ne pas toucher la vraie base en CI
jest.mock("../db", () => ({
  query: jest.fn(),
  transaction: jest.fn(),
}));

// Mock email pour éviter les envois réels
jest.mock("../services/email.service", () => ({
  notifyAccountCreated: jest.fn().mockResolvedValue(undefined),
  notifyNewRegistration: jest.fn().mockResolvedValue(undefined),
  notifyRegistrationReceived: jest.fn().mockResolvedValue(undefined),
  notifyNouvelleDemande: jest.fn().mockResolvedValue(undefined),
  notifyDemandeRecue: jest.fn().mockResolvedValue(undefined),
}));

// Mock kaze service
jest.mock("../services/kaze.service", () => ({
  getDriverByEmail: jest.fn().mockResolvedValue(null),
}));

// Mock sync service (ne pas démarrer le polling)
jest.mock("../services/sync.service", () => ({
  startSync: jest.fn(),
}));

const db = require("../db");
const bcrypt = require("bcryptjs");
const app = require("./app.test-setup");

// ──────────────────────────────────────────────────────────────
//  GET /api/health
// ──────────────────────────────────────────────────────────────
describe("GET /api/health", () => {
  it("retourne status ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });
});

// ──────────────────────────────────────────────────────────────
//  POST /api/auth/login
// ──────────────────────────────────────────────────────────────
describe("POST /api/auth/login", () => {
  // Régression : des alertes « email.toLowerCase is not a function » et
  // « Illegal arguments: object, string » (bcrypt) arrivaient de la prod.
  // Un email ou un mot de passe qui n'est pas du texte doit être refusé
  // en 400, sans toucher la base ni lever d'exception.
  it.each([
    ["email objet", { email: { $ne: null }, password: "Test#1234" }],
    ["email tableau", { email: ["a@b.fr"], password: "Test#1234" }],
    ["email nombre", { email: 12, password: "Test#1234" }],
    ["mot de passe objet", { email: "a@b.fr", password: { $ne: null } }],
    ["mot de passe tableau", { email: "a@b.fr", password: ["x"] }],
  ])("refuse en 400 sans interroger la base : %s", async (_nom, corps) => {
    db.query.mockClear();
    const res = await request(app).post("/api/auth/login").send(corps);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalide/i);
    expect(db.query).not.toHaveBeenCalled();
  });

  it("refuse si champs manquants", async () => {
    const res = await request(app).post("/api/auth/login").send({});
    expect(res.status).toBe(400);
  });

  it("refuse si utilisateur introuvable", async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "inconnu@test.com", password: "Test#1234" });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/incorrects/i);
  });

  it("refuse si mot de passe incorrect", async () => {
    const hash = await bcrypt.hash("GoodPass#1", 4);
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: "uuid-1",
          email: "user@test.com",
          password_hash: hash,
          role: "client",
          full_name: "Test User",
          is_validated: true,
        },
      ],
    });
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "user@test.com", password: "WrongPass#1" });
    expect(res.status).toBe(401);
  });

  it("connecte avec les bons identifiants", async () => {
    const hash = await bcrypt.hash("GoodPass#1", 4);
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: "uuid-1",
          email: "user@test.com",
          password_hash: hash,
          role: "client",
          full_name: "Test User",
          is_validated: true,
        },
      ],
    });
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "user@test.com", password: "GoodPass#1" });
    expect(res.status).toBe(200);
    // Le jeton ne doit plus apparaître dans le corps : il n'est posé que
    // dans le cookie httpOnly.
    expect(res.body).not.toHaveProperty("token");
    const cookies = res.headers["set-cookie"] || [];
    expect(cookies.some((c) => c.startsWith("dlc_token="))).toBe(true);
    expect(res.body.user.email).toBe("user@test.com");
  });
});

// ──────────────────────────────────────────────────────────────
//  POST /api/auth/demande
// ──────────────────────────────────────────────────────────────
describe("POST /api/auth/demande", () => {
  // La demande et ses éventuelles pièces s'écrivent d'un seul tenant. Le
  // client transactionnel délègue à db.query pour que les assertions
  // portant sur le SQL émis restent lisibles.
  const enregistree = () => {
    db.transaction.mockImplementation((callback) =>
      callback({ query: (...args) => db.query(...args) }),
    );
    db.query.mockResolvedValueOnce({
      rows: [{ id: "dem-1", type: "client", created_at: new Date() }],
    });
  };

  it("refuse un type inconnu", async () => {
    const res = await request(app)
      .post("/api/auth/demande")
      .send({ type: "partenaire", company: "ACME", email: "a@b.fr" });
    expect(res.status).toBe(400);
  });

  it("refuse un email invalide", async () => {
    const res = await request(app)
      .post("/api/auth/demande")
      .send({ type: "client", company: "ACME", email: "pas-un-email" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/email/i);
  });

  it("refuse un client sans structure", async () => {
    const res = await request(app)
      .post("/api/auth/demande")
      .send({ type: "client", email: "a@b.fr" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/structure/i);
  });

  it("refuse un client sans email ni téléphone", async () => {
    const res = await request(app)
      .post("/api/auth/demande")
      .send({ type: "client", company: "ACME" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/email ou un num/i);
  });

  it("accepte un client joignable par téléphone seul", async () => {
    enregistree();
    const res = await request(app)
      .post("/api/auth/demande")
      .send({ type: "client", company: "ACME", phone: "0145678901" });
    expect(res.status).toBe(201);
  });

  it("refuse un convoyeur sans nom ni prénom", async () => {
    const res = await request(app).post("/api/auth/demande").send({
      type: "convoyeur",
      email: "driver@test.com",
      phone: "0612345678",
    });
    expect(res.status).toBe(400);
  });

  it("refuse un convoyeur avec un numéro fixe", async () => {
    const res = await request(app).post("/api/auth/demande").send({
      type: "convoyeur",
      firstName: "Marc",
      lastName: "Driver",
      email: "driver@test.com",
      phone: "0145678901",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/mobile/i);
  });

  it("enregistre une candidature de convoyeur complète", async () => {
    // Les anciennes questions déclaratives — SIRET, assurances — ont cédé
    // la place aux pièces qui les prouvent : c'est le dossier joint qui
    // qualifie le candidat, non une case cochée.
    enregistree();
    const requete = request(app)
      .post("/api/auth/demande")
      .field("type", "convoyeur")
      .field("firstName", "Marc")
      .field("lastName", "Driver")
      .field("email", "driver@test.com")
      .field("phone", "0612345678")
      .field("typeIdentite", "cni")
      .field("assureurRc", "tetris");
    for (const piece of [
      "carte_identite",
      "carte_identite_verso",
      "permis",
      "permis_verso",
      "kbis",
      "rc_circulation",
      "rc_pro",
      "domicile",
    ]) {
      requete.attach(piece, Buffer.from("%PDF-1.4"), {
        filename: `${piece}.pdf`,
        contentType: "application/pdf",
      });
    }
    const res = await requete;
    expect(res.status).toBe(201);
  });

  it("n'écrit jamais dans la table users", async () => {
    enregistree();
    await request(app)
      .post("/api/auth/demande")
      .send({ type: "client", company: "ACME", email: "a@b.fr" });

    const ecritures = db.query.mock.calls.filter(([sql]) =>
      /INSERT INTO users/i.test(sql),
    );
    expect(ecritures).toHaveLength(0);
  });
});

// ──────────────────────────────────────────────────────────────
//  GET /api/auth/me — route protégée
// ──────────────────────────────────────────────────────────────
describe("GET /api/auth/me", () => {
  it("retourne 401 sans token", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("retourne 401 avec un token invalide", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer fake.token.here");
    expect(res.status).toBe(401);
  });

  it("retourne l'utilisateur avec un token valide", async () => {
    const jwt = require("jsonwebtoken");
    const token = jwt.sign(
      { userId: "uuid-1", role: "client" },
      process.env.JWT_SECRET,
      { expiresIn: "1h" },
    );
    db.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "uuid-1",
            email: "user@test.com",
            full_name: "Test User",
            role: "client",
            is_validated: true,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ count: "0" }] });
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("user@test.com");
  });

  it("ne révèle jamais à une entité qu'elle est rattachée à un siège", async () => {
    const jwt = require("jsonwebtoken");
    const token = jwt.sign(
      { userId: "filiale-1", role: "client" },
      process.env.JWT_SECRET,
      { expiresIn: "1h" },
    );
    db.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "filiale-1",
            email: "nord@equans.fr",
            full_name: "Equans Nord",
            role: "client",
            is_validated: true,
            password_hash: "secret",
            parent_id: "siege-equans",
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ count: "0" }] });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    // Le rattachement est une information interne : une filiale n'a pas
    // à découvrir que sa maison mère consulte son activité.
    expect(res.body.user.parent_id).toBeUndefined();
    // Et la réponse reste une liste blanche : rien ne fuite par ajout
    // ultérieur d'une colonne au SELECT du middleware.
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it("annonce au siège le nombre d'entités qu'il supervise", async () => {
    const jwt = require("jsonwebtoken");
    const token = jwt.sign(
      { userId: "siege-equans", role: "client" },
      process.env.JWT_SECRET,
      { expiresIn: "1h" },
    );
    db.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "siege-equans",
            email: "siege@equans.fr",
            full_name: "Equans",
            role: "client",
            is_validated: true,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ count: "3" }] });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.body.user.rattachements).toBe(3);
  });
});
