import { test } from "node:test";
import assert from "node:assert/strict";
import {
  INVITATION_TTL_HOURS,
  isInvitationExpired,
  requireManualTransition,
  requireNotSelf,
} from "../supabase/functions/_shared/admin-users/domain/AdminUserStatusPolicy.ts";
import {
  describeUserStatus,
  userStatusFilters,
} from "../src/modules/admin-users/domain/user-status.ts";

const hour = 60 * 60 * 1000;

test("invitation expires after the Auth link lifetime, only while pending", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const fresh = new Date(now.getTime() - (INVITATION_TTL_HOURS - 1) * hour);
  const old = new Date(now.getTime() - (INVITATION_TTL_HOURS + 1) * hour);
  assert.equal(isInvitationExpired("PENDING", fresh, now), false);
  assert.equal(isInvitationExpired("PENDING", old, now), true);
  assert.equal(isInvitationExpired("PENDING", null, now), true);
  assert.equal(isInvitationExpired("ACTIVE", old, now), false);
  assert.equal(isInvitationExpired("DISABLED", null, now), false);
});

test("manual transitions: ACTIVE ↔ DISABLED only", () => {
  requireManualTransition("ACTIVE", "DISABLED");
  requireManualTransition("DISABLED", "ACTIVE");
  requireManualTransition("ACTIVE", "ACTIVE");
  for (const [from, to] of [
    ["PENDING", "ACTIVE"],
    ["PENDING", "DISABLED"],
    ["ACTIVE", "PENDING"],
    ["DISABLED", "PENDING"],
  ] as const)
    assert.throws(() => requireManualTransition(from, to), { status: 409 });
});

test("an admin never edits their own account", () => {
  assert.throws(() => requireNotSelf("a", "a"), { status: 400 });
  requireNotSelf("a", "b");
});

test("every status has a text label, tone and icon (never color only)", () => {
  const cases = [
    describeUserStatus({ status: "PENDING", invitationExpired: false }),
    describeUserStatus({ status: "PENDING", invitationExpired: true }),
    describeUserStatus({ status: "ACTIVE", invitationExpired: false }),
    describeUserStatus({ status: "DISABLED", invitationExpired: false }),
  ];
  assert.deepEqual(
    cases.map((c) => [c.label, c.tone]),
    [
      ["Pendiente de confirmación", "warning"],
      ["Invitación vencida", "danger"],
      ["Activo", "success"],
      ["Desactivado", "neutral"],
    ]
  );
  for (const c of cases) {
    assert.ok(c.icon);
    assert.ok(c.hint.length > 0);
  }
  assert.deepEqual(
    userStatusFilters.map((f) => f.value),
    ["all", "pending", "active", "disabled"]
  );
});
