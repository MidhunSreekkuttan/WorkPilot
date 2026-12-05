import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key-for-unit-tests";
process.env.REALTIME_INTERNAL_SECRET =
  process.env.REALTIME_INTERNAL_SECRET || "test-realtime-internal-secret";

const { REALTIME_INTERNAL_SECRET } = await import("../src/config.js");
const { socketAuthMiddleware } = await import("../src/middleware/auth.js");
const { createRealtimeServer } = await import("../src/server.js");
const { createPresenceManager } = await import("../src/socket/presence.js");
const {
  createInternalEmitHandler,
  getUserRoom,
  registerNotificationHandlers,
} = await import("../src/socket/notifications.js");

function makeFakeIo() {
  const emitted = [];
  const roomEmitted = [];
  const makeTarget = (rooms) => ({
    to(room) {
      return makeTarget([...rooms, room]);
    },
    emit(event, payload) {
      roomEmitted.push({ rooms, event, payload });
    },
  });

  return {
    emitted,
    roomEmitted,
    emit(event, payload) {
      emitted.push({ event, payload });
    },
    to(room) {
      return makeTarget([room]);
    },
  };
}

function makeFakeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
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

test("internal emit handler enforces X-Internal-Secret auth and validates payloads", async () => {
  const io = makeFakeIo();
  const handler = createInternalEmitHandler(io, REALTIME_INTERNAL_SECRET);

  // Missing header -> 401
  const missingRes = makeFakeResponse();
  handler(
    { headers: {}, body: { userIds: ["u-1"], event: "notification:new", payload: {} } },
    missingRes
  );
  assert.equal(missingRes.statusCode, 401);
  assert.equal(io.roomEmitted.length, 0);

  // Wrong header -> 403
  const badRes = makeFakeResponse();
  handler(
    {
      headers: { "x-internal-secret": "wrong-secret" },
      body: { userIds: ["u-1"], event: "notification:new", payload: {} },
    },
    badRes
  );
  assert.equal(badRes.statusCode, 403);
  assert.equal(io.roomEmitted.length, 0);

  // Invalid body (no targets) -> 400
  const invalidRes = makeFakeResponse();
  handler(
    {
      headers: { "x-internal-secret": REALTIME_INTERNAL_SECRET },
      body: { event: "notification:new", payload: {} },
    },
    invalidRes
  );
  assert.equal(invalidRes.statusCode, 400);

  // Invalid body (non-array userIds) -> 400
  const nonArrayRes = makeFakeResponse();
  handler(
    {
      headers: { "x-internal-secret": REALTIME_INTERNAL_SECRET },
      body: { userIds: "u-1", event: "notification:new", payload: {} },
    },
    nonArrayRes
  );
  assert.equal(nonArrayRes.statusCode, 400);
});

test("internal emit handler delivers notification and friend events to user rooms", async () => {
  const io = makeFakeIo();
  const handler = createInternalEmitHandler(io, REALTIME_INTERNAL_SECRET);

  // Single event delivery for notification:new
  const notifRes = makeFakeResponse();
  handler(
    {
      headers: { "x-internal-secret": REALTIME_INTERNAL_SECRET },
      body: {
        userIds: ["user-42", "user-42"],
        event: "notification:new",
        payload: {
          notification: { id: 101, title: "New Task" },
          unread_count: 3,
        },
      },
    },
    notifRes
  );
  assert.equal(notifRes.statusCode, 200);
  assert.equal(notifRes.body.ok, true);
  assert.equal(notifRes.body.targets, 1);
  assert.deepEqual(io.roomEmitted[0], {
    rooms: ["user:user-42"],
    event: "notification:new",
    payload: {
      notification: { id: 101, title: "New Task" },
      unread_count: 3,
    },
  });

  // Batch event delivery for friend_request:accepted to both participants
  const batchRes = makeFakeResponse();
  handler(
    {
      headers: { "x-internal-secret": REALTIME_INTERNAL_SECRET },
      body: {
        events: [
          {
            userIds: ["alice-1"],
            event: "friend_request:accepted",
            payload: { request_id: "req-1", friend: { id: "bob-2" } },
          },
          {
            userIds: ["bob-2"],
            event: "friend_request:accepted",
            payload: { request_id: "req-1", friend: { id: "alice-1" } },
          },
        ],
      },
    },
    batchRes
  );
  assert.equal(batchRes.statusCode, 200);
  assert.equal(batchRes.body.emitted, 2);
  assert.deepEqual(io.roomEmitted[1], {
    rooms: ["user:alice-1"],
    event: "friend_request:accepted",
    payload: { request_id: "req-1", friend: { id: "bob-2" } },
  });
  assert.deepEqual(io.roomEmitted[2], {
    rooms: ["user:bob-2"],
    event: "friend_request:accepted",
    payload: { request_id: "req-1", friend: { id: "alice-1" } },
  });
});

test("registerNotificationHandlers reuses existing user room without duplicate join", () => {
  const joinedCalls = [];
  const fakeSocket = {
    userId: "u-99",
    rooms: new Set([getUserRoom("u-99")]),
    join(room) {
      joinedCalls.push(room);
      this.rooms.add(room);
    },
  };

  registerNotificationHandlers({}, fakeSocket);
  assert.equal(joinedCalls.length, 0);

  const freshSocket = {
    userId: "u-100",
    rooms: new Set(),
    join(room) {
      joinedCalls.push(room);
      this.rooms.add(room);
    },
  };
  registerNotificationHandlers({}, freshSocket);
  assert.deepEqual(joinedCalls, ["user:u-100"]);
});

test("HTTP /internal/events/emit delivers realtime events to authenticated Socket.IO user room", async () => {
  const { httpServer, io } = createRealtimeServer({ graceMs: 50 });

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Open Engine.IO v4 polling session and connect Socket.IO namespace with JWT
    const handshakeResp = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`);
    assert.equal(handshakeResp.status, 200);
    const handshakeText = await handshakeResp.text();
    assert.ok(handshakeText.startsWith("0"));
    const { sid } = JSON.parse(handshakeText.slice(1));
    assert.ok(sid);

    const token = jwt.sign({ user_id: "e2e-user-7" }, process.env.JWT_SECRET, {
      algorithm: "HS256",
    });
    const connectResp = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`,
      {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: `40${JSON.stringify({ token })}`,
      }
    );
    assert.equal(connectResp.status, 200);

    // Drain initial connect + presence:list packets
    const initialPoll = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`
    );
    assert.equal(initialPoll.status, 200);
    await initialPoll.text();

    // 2. Unauthorized /internal/events/emit rejected
    const unauthEmit = await fetch(`${baseUrl}/internal/events/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userIds: ["e2e-user-7"],
        event: "notification:new",
        payload: { unread_count: 1 },
      }),
    });
    assert.equal(unauthEmit.status, 401);

    // 3. Authorized /internal/events/emit delivers to user room
    const emitResp = await fetch(`${baseUrl}/internal/events/emit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": REALTIME_INTERNAL_SECRET,
      },
      body: JSON.stringify({
        userIds: ["e2e-user-7"],
        event: "friend_request:received",
        payload: { id: "req-99", sender: { id: "u-1", full_name: "Alice" } },
      }),
    });
    assert.equal(emitResp.status, 200);
    const emitJson = await emitResp.json();
    assert.equal(emitJson.ok, true);

    const eventPoll = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`
    );
    assert.equal(eventPoll.status, 200);
    const eventText = await eventPoll.text();
    assert.ok(eventText.includes("friend_request:received"), eventText);
    assert.ok(eventText.includes("req-99"), eventText);
  } finally {
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) {
      await new Promise((resolve) => httpServer.close(() => resolve()));
    }
  }
});

test("HTTP /internal/events/emit delivers workspace invitation acceptance to inviter and invited rooms only", async () => {
  const { httpServer, io } = createRealtimeServer({ graceMs: 50 });

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const connectPollingUser = async (userId) => {
    const handshakeResp = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`);
    const handshakeText = await handshakeResp.text();
    const { sid } = JSON.parse(handshakeText.slice(1));
    const token = jwt.sign({ user_id: userId }, process.env.JWT_SECRET, {
      algorithm: "HS256",
    });
    const connectResp = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`,
      {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: `40${JSON.stringify({ token })}`,
      }
    );
    assert.equal(connectResp.status, 200);
    const initialPoll = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`
    );
    assert.equal(initialPoll.status, 200);
    await initialPoll.text();
    return sid;
  };

  try {
    const inviterSid = await connectPollingUser("ws-inviter-1");
    const invitedSid = await connectPollingUser("ws-friend-2");

    const emitResp = await fetch(`${baseUrl}/internal/events/emit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": REALTIME_INTERNAL_SECRET,
      },
      body: JSON.stringify({
        events: [
          {
            userIds: ["ws-inviter-1"],
            event: "workspace:invitation_accepted",
            payload: {
              workspace_id: "ws-exam-1",
              invitation_id: "inv-exam-1",
              invited_user_id: "ws-friend-2",
              workspace: { id: "ws-exam-1", name: "exam" },
            },
          },
          {
            userIds: ["ws-friend-2"],
            event: "workspace:member_joined",
            payload: {
              workspace_id: "ws-exam-1",
              user_id: "ws-friend-2",
              workspace: { id: "ws-exam-1", name: "exam", role: "member" },
            },
          },
        ],
      }),
    });
    assert.equal(emitResp.status, 200);
    const emitJson = await emitResp.json();
    assert.equal(emitJson.ok, true);
    assert.equal(emitJson.emitted, 2);
    assert.equal(emitJson.targets, 2);

    const inviterPoll = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(inviterSid)}`
    );
    const inviterText = await inviterPoll.text();
    assert.ok(inviterText.includes("workspace:invitation_accepted"), inviterText);
    assert.ok(inviterText.includes("inv-exam-1"), inviterText);
    assert.ok(!inviterText.includes("workspace:member_joined"), inviterText);

    const invitedPoll = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(invitedSid)}`
    );
    const invitedText = await invitedPoll.text();
    assert.ok(invitedText.includes("workspace:member_joined"), invitedText);
    assert.ok(invitedText.includes("ws-exam-1"), invitedText);
    assert.ok(!invitedText.includes("workspace:invitation_accepted"), invitedText);
  } finally {
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) {
      await new Promise((resolve) => httpServer.close(() => resolve()));
    }
  }
});