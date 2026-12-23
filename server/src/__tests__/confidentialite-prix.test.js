/**
 * Cloisonnement des prix (lib/confidentialite.js).
 *
 *   prix convoyeur : le convoyeur concerné et l'admin, personne d'autre.
 *   prix client    : le client concerné et l'admin, jamais un convoyeur.
 */
const request = require("supertest");
const jwt = require("jsonwebtoken");

jest.mock("express-rate-limit", () =>
  jest.fn(() => (_req, _res, next) => next()),
);
jest.mock("../db", () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock("../services/kaze.service", () => ({
  getDriver: jest.fn(),
  getDriverByEmail: jest.fn(),
  getDriverByPhone: jest.fn(),
  getMissionsByDriver: jest.fn(),
  fetchRecentJobs: jest.fn(),
  fetchJob: jest.fn(),
  assignDriver: jest.fn(),
  kazeJobToLocal: jest.fn(),
  createMission: jest.fn(),
  cancelMission: jest.fn(),
}));
jest.mock("../services/sync.service", () => ({
  startSync: jest.fn(),
  ensureKazeMission: jest.fn(),
}));
jest.mock("../services/email.service", () => ({
  notifyMissionDisponible: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../services/devis.service", () => ({ generateDevisPDF: jest.fn() }));

const db = require("../db");
const kazeService = require("../services/kaze.service");
const push = require("../services/push.service");
const {
  pourClient,
  pourConvoyeur,
  remunerationConvoyeur,
} = require("../lib/confidentialite");
const app = require("./app.test-setup");

const PRIX_CLIENT = "450.00";
const PRIX_CONVOYEUR = "300.00";

const LIGNE = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  client_id: "11111111-1111-1111-1111-111111111111",
  status: "ASSIGNEE",
  price: PRIX_CLIENT,
  price_convoyeur: PRIX_CONVOYEUR,
  comments: "note du client",
  devis_note_client: "note commerciale",
  telegram_chat_id: "-100",
  departure_address: "Paris",
};

describe("pourClient", () => {
  it("retire le prix convoyeur et les données internes, garde le prix client", () => {
    const vue = pourClient(LIGNE);
    expect(vue).not.toHaveProperty("price_convoyeur");
    expect(vue).not.toHaveProperty("telegram_chat_id");
    expect(vue.price).toBe(PRIX_CLIENT);
    expect(JSON.stringify(vue)).not.toContain(PRIX_CONVOYEUR);
  });

  it("ne modifie pas l'objet d'origine", () => {
    pourClient(LIGNE);
    expect(LIGNE.price_convoyeur).toBe(PRIX_CONVOYEUR);
  });
});

describe("pourConvoyeur", () => {
  it("écarte le prix client : `price` devient sa rémunération", () => {
    const vue = pourConvoyeur(LIGNE);
    expect(vue.price).toBe(PRIX_CONVOYEUR);
    expect(vue).not.toHaveProperty("price_convoyeur");
    expect(vue).not.toHaveProperty("comments");
    expect(vue).not.toHaveProperty("devis_note_client");
    expect(JSON.stringify(vue)).not.toContain(PRIX_CLIENT);
  });

  it("sans prix convoyeur, `price` vaut null : jamais le prix client", () => {
    const vue = pourConvoyeur({ ...LIGNE, price_convoyeur: null });
    expect(vue.price).toBeNull();
    expect(JSON.stringify(vue)).not.toContain(PRIX_CLIENT);
  });

  it("laisse intacte une ligne déjà préparée (price_convoyeur AS price)", () => {
    const vue = pourConvoyeur({ id: "m", price: PRIX_CONVOYEUR });
    expect(vue).toEqual({ id: "m", price: PRIX_CONVOYEUR });
  });
});

describe("remunerationConvoyeur", () => {
  it.each([
    [{ price_convoyeur: "300.00" }, "300"],
    [{ price_convoyeur: 287.5 }, "287.50"],
    [{ price_convoyeur: null, price: 450 }, null],
    [{ price: 450 }, null],
    [{ price_convoyeur: 0, price: 450 }, null],
    [{ price_convoyeur: "abc", price: 450 }, null],
    [undefined, null],
  ])("%j → %p", (mission, attendu) => {
    expect(remunerationConvoyeur(mission)).toBe(attendu);
  });
});

describe("notification push aux convoyeurs", () => {
  it("annonce le prix convoyeur", () => {
    const n = push.composerNotification({ ...LIGNE, price_convoyeur: 180 });
    expect(n.body).toContain("180 €");
    expect(n.body).not.toContain("450");
  });

  it("n'annonce jamais le prix client si le prix convoyeur manque", () => {
    const n = push.composerNotification({ ...LIGNE, price_convoyeur: null });
    expect(JSON.stringify(n)).not.toContain("450");
    expect(n.body).not.toContain("€");
  });
});

describe("POST /api/convoyeur/missions/:id/prendre", () => {
  const CONVOYEUR = {
    id: "44444444-4444-4444-4444-444444444444",
    email: "convoyeur@test.com",
    full_name: "Convoyeur Test",
    phone: "0612345678",
    role: "convoyeur",
    is_validated: true,
    kaze_driver_id: "kaze-driver-1",
  };
  const REQUIS = ["permis", "carte_identite", "rc_circulation", "rc_pro", "domicile"];
  const token = jwt.sign({ userId: CONVOYEUR.id }, process.env.JWT_SECRET);
  let spies;

  beforeEach(() => {
    jest.clearAllMocks();
    kazeService.fetchJob.mockResolvedValue({ status: "waiting", performer: null });
    kazeService.assignDriver.mockResolvedValue(true);
    spies = [
      jest.spyOn(console, "log").mockImplementation(() => {}),
      jest.spyOn(console, "warn").mockImplementation(() => {}),
      jest.spyOn(console, "error").mockImplementation(() => {}),
    ];
    db.query.mockImplementation(async (sql) => {
      if (/FROM users WHERE id = \$1/i.test(sql) && /is_validated/i.test(sql)) {
        return { rows: [CONVOYEUR] };
      }
      if (/FROM convoyeur_documents/i.test(sql)) {
        return { rows: REQUIS.map((type) => ({ type, status: "valide" })) };
      }
      if (/SELECT \* FROM missions WHERE id/i.test(sql)) {
        return { rows: [{ ...LIGNE, status: "ACCEPTEE", convoyeur_id: null }] };
      }
      if (/UPDATE missions SET convoyeur_id/i.test(sql)) {
        return { rows: [{ ...LIGNE, status: "ASSIGNEE", convoyeur_id: CONVOYEUR.id }] };
      }
      return { rows: [] };
    });
  });
  afterEach(() => spies.forEach((s) => s.mockRestore()));

  it("ne renvoie pas au convoyeur le prix payé par le client", async () => {
    const res = await request(app)
      .post(`/api/convoyeur/missions/${LIGNE.id}/prendre`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.mission.price).toBe(PRIX_CONVOYEUR);
    expect(res.body.mission).not.toHaveProperty("price_convoyeur");
    expect(res.body.mission).not.toHaveProperty("comments");
    expect(JSON.stringify(res.body)).not.toContain(PRIX_CLIENT);
  });
});
