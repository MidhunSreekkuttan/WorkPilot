import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key-for-unit-tests";

const { socketAuthMiddleware } = await import("../src/middleware/auth.js");
const { createPresenceManager } = await import("../src/socket/presence.js");

function makeFakeIo() {
  const emitted = [];
  return {
    emitted,
    emit(event, payload) {
      emitted.push({ event, payload });
    },
  };
}

function makeFakeSocket(id, overrides = {}) {
  const joinedRooms = new Set();
  const emitted = [];
  const broadcasts = [];
  const handlers = {};
  return {
    id,
    joinedRooms,
    emitted,
    broadcasts,
    handlers,
    handshake: {
      auth: {},
      headers: {},
      ...(overrides.handshake || {}),
    },
    join(room) {
      joinedRooms.add(room);
    },
    emit(event, payload) {
      emitted.push({ event, payload });
    },
    broadcast: {
      emit(event, payload) {
        broadcasts.push({ event, payload });
      },
    },
    on(event, fn) {
      handlers[event] = fn;
    },
  };
}

test("socketAuthMiddleware accepts auth token, bearer header, and cookie", async () => {
  const secret = process.env.JWT_SECRET;
  const token = jwt.sign({ user_id: "user-123" }, secret, { algorithm: "HS256" });

  // 1. handshake.auth.token
  const s1 = makeFakeSocket("s1", { handshake: { auth: { token } } });
  let err1 = null;
  socketAuthMiddleware(s1, (err) => {
    err1 = err || null;
  });
  assert.equal(err1, null);
  assert.equal(s1.userId, "user-123");

  // 2. Authorization Bearer header
  const s2 = makeFakeSocket("s2", {
    handshake: { headers: { authorization: `Bearer ${token}` } },
  });
  let err2 = null;
  socketAuthMiddleware(s2, (err) => {
    err2 = err || null;
  });
  assert.equal(err2, null);
  assert.equal(s2.userId, "user-123");

  // 3. HttpOnly access_token cookie
  const s3 = makeFakeSocket("s3", {
    handshake: { headers: { cookie: `other=1; access_token=${encodeURIComponent(token)}` } },
  });
  let err3 = null;
  socketAuthMiddleware(s3, (err) => {
    err3 = err || null;
  });
  assert.equal(err3, null);
  assert.equal(s3.userId, "user-123");

  // 4. Rejects missing or invalid tokens
  const badSocket = makeFakeSocket("s4");
  let badErr = null;
  socketAuthMiddleware(badSocket, (err) => {
    badErr = err || null;
  });
  assert.ok(badErr instanceof Error);

  const wrongSig = jwt.sign({ user_id: "user-123" }, "wrong-secret", {
    algorithm: "HS256",
  });
  const wrongSocket = makeFakeSocket("s5", { handshake: { auth: { token: wrongSig } } });
  let wrongErr = null;
  socketAuthMiddleware(wrongSocket, (err) => {
    wrongErr = err || null;
  });
  assert.ok(wrongErr instanceof Error);
});

test("presence manager supports multi-tab connections and disconnect grace period", async () => {
  const io = makeFakeIo();
  const presence = createPresenceManager(io, 60);

  const tab1 = makeFakeSocket("tab-1");
  tab1.userId = "u-1";
  const tab2 = makeFakeSocket("tab-2");
  tab2.userId = "u-1";

  presence.handleConnection(tab1);
  assert.equal(presence.isUserOnline("u-1"), true);
  assert.ok(tab1.joinedRooms.has("user:u-1"));
  assert.deepEqual(tab1.emitted[0], {
    event: "presence:list",
    payload: { onlineUserIds: ["u-1"] },
  });
  assert.deepEqual(tab1.broadcasts[0], {
    event: "presence:update",
    payload: { userId: "u-1", status: "online" },
  });

  // Opening a second tab does not broadcast another "online" event
  presence.handleConnection(tab2);
  assert.equal(tab2.broadcasts.length, 0);

  // Closing tab 1 keeps u-1 online because tab 2 is still active
  presence.handleDisconnect(tab1);
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(presence.isUserOnline("u-1"), true);
  assert.equal(io.emitted.length, 0);

  // Closing last tab triggers grace period; reconnecting before expiry cancels offline transition
  presence.handleDisconnect(tab2);
  await new Promise((r) => setTimeout(r, 20));
  const tab3 = makeFakeSocket("tab-3");
  tab3.userId = "u-1";
  presence.handleConnection(tab3);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(presence.isUserOnline("u-1"), true);
  assert.equal(io.emitted.length, 0);
  assert.equal(tab3.broadcasts.length, 0);

  // Disconnecting last tab and letting grace period elapse marks user offline
  presence.handleDisconnect(tab3);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(presence.isUserOnline("u-1"), false);
  assert.deepEqual(io.emitted[0], {
    event: "presence:update",
    payload: { userId: "u-1", status: "offline" },
  });
});

