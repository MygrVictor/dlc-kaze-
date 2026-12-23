/**
 * Un client ne doit jamais recevoir ce que DLC verse au convoyeur
 * (`price_convoyeur`), ni les données internes de la mission.
 *
 * Toutes les routes client qui renvoient une ligne de `missions` passent
 * par `missionPourUtilisateur` : on vérifie chacune, et on vérifie que
 * l'administrateur, lui, continue de tout voir.
 */
const request = require("supertest");
const jwt = require("jsonwebtoken");

jest.mock("express-rate-limit", () =>
  jest.fn(() => (_req, _res, next) => next()),
);
jest.mock("../db", () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock("../services/kaze.service", () => ({
  createMission: jest.fn(),
  cancelMission: jest.fn(),
  assignDriver: jest.fn(),
  getDriverByEmail: jest.fn().mockResolvedValue(null),
}));
jest.mock("../services/email.service", () => ({
  notifyMissionDisponible: jest.fn().mockResolvedValue(undefined),
  notifyAccountCreated: jest.fn().mockResolvedValue(undefined),
  notifyNewRegistration: jest.fn().mockResolvedValue(undefined),
  notifyRegistrationReceived: jest.fn().mockResolvedValue(undefined),
  notifyDevisRefuse: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../services/sync.service", () => ({ startSync: jest.fn() }));
jest.mock("../services/telegram.service", () => ({
  actif: true,
  annoncerMissionDisponible: jest.fn().mockResolvedValue({ publie: true }),
}));
jest.mock("../services/devis.service", () => ({
  generateDevisPDF: jest.fn(),
  generateDevisGroupePDF: jest.fn(),
}));
jest.mock("../services/geocoding.service", () => ({
  geocodeBatch: jest.fn().mockResolvedValue(new Map()),
}));

const db = require("../db");
const app = require("./app.test-setup");

const CLIENT = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "client@test.com",
  full_name: "Client Test",
  role: "client",
  is_validated: true,
  kaze_driver_id: null,
};
const ADMIN = {
  id: "33333333-3333-3333-3333-333333333333",
  email: "admin@test.com",
  full_name: "Admin Test",
  role: "admin",
  is_validated: true,
  kaze_driver_id: null,
};
const MISSION_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const INTERNES = [
  "price_convoyeur",
  "telegram_chat_id",
  "telegram_message_id",
  "unread_by_admin",
  "purchase_order_number",
  "convoyeur_comments",
  "comments",
];

const ligneMission = (statut = "DEVIS_PROPOSE") => ({
  id: MISSION_ID,
  client_id: CLIENT.id,
  status: statut,
  price: "450.00",
  price_convoyeur: "300.00",
  telegram_chat_id: "-100123",
  telegram_message_id: 42,
  unread_by_admin: true,
  purchase_order_number: "BC-1",
  convoyeur_comments: "note interne",
  comments: "note admin",
  departure_address: "12 rue de la Paix, Paris",
});

const tokenFor = (user) => jwt.sign({ userId: user.id }, process.env.JWT_SECRET);

function mockDb(user, ligne) {
  db.query.mockImplementation(async (sql) => {
    if (/FROM users WHERE id = \$1/i.test(sql) && /is_validated/i.test(sql)) {
      return { rows: [user] };
    }
    if (/COUNT/i.test(sql)) return { rows: [{ count: "1" }] };
    if (/parent_id = \$1/i.test(sql)) return { rows: [] };
    if (/UPDATE missions/i.test(sql)) {
      return { rows: [{ ...ligne, status: "DEVIS_REFUSE" }] };
    }
    if (/FROM missions/i.test(sql)) return { rows: [ligne] };
    return { rows: [] };
  });
}

let spies;
beforeEach(() => {
  jest.clearAllMocks();
  spies = [
    jest.spyOn(console, "log").mockImplementation(() => {}),
    jest.spyOn(console, "warn").mockImplementation(() => {}),
    jest.spyOn(console, "error").mockImplementation(() => {}),
  ];
});
afterEach(() => spies.forEach((s) => s.mockRestore()));

const sansInterne = (objet) => {
  for (const champ of INTERNES) expect(objet).not.toHaveProperty(champ);
};

describe("un client ne reçoit pas le prix convoyeur", () => {
  it("GET /api/missions/mes-missions", async () => {
    mockDb(CLIENT, ligneMission());
    const res = await request(app)
      .get("/api/missions/mes-missions")
      .set("Authorization", `Bearer ${tokenFor(CLIENT)}`);

    expect(res.status).toBe(200);
    expect(res.body.missions).toHaveLength(1);
    sansInterne(res.body.missions[0]);
    expect(res.body.missions[0].price).toBe("450.00");
    expect(JSON.stringify(res.body)).not.toContain("300.00");
  });

  it("GET /api/missions/:id", async () => {
    mockDb(CLIENT, ligneMission());
    const res = await request(app)
      .get(`/api/missions/${MISSION_ID}`)
      .set("Authorization", `Bearer ${tokenFor(CLIENT)}`);

    expect(res.status).toBe(200);
    sansInterne(res.body.mission);
    expect(res.body.mission.price).toBe("450.00");
    expect(JSON.stringify(res.body)).not.toContain("300.00");
  });

  it("POST /api/missions/:id/refuser", async () => {
    mockDb(CLIENT, ligneMission());
    const res = await request(app)
      .post(`/api/missions/${MISSION_ID}/refuser`)
      .set("Authorization", `Bearer ${tokenFor(CLIENT)}`)
      .send({ motif: "Prix trop élevé pour nous" });

    expect(res.status).toBe(200);
    sansInterne(res.body.mission);
    expect(JSON.stringify(res.body)).not.toContain("300.00");
  });
});

describe("l'administrateur voit toujours tout", () => {
  it("GET /api/missions/:id", async () => {
    mockDb(ADMIN, ligneMission());
    const res = await request(app)
      .get(`/api/missions/${MISSION_ID}`)
      .set("Authorization", `Bearer ${tokenFor(ADMIN)}`);

    expect(res.status).toBe(200);
    expect(res.body.mission.price_convoyeur).toBe("300.00");
    expect(res.body.mission.telegram_chat_id).toBe("-100123");
    expect(res.body.mission.comments).toBe("note admin");
  });
});
