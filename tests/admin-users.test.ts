import { test } from "node:test";
import assert from "node:assert/strict";
import { AuthGateway } from "../supabase/functions/_shared/admin-users/infra/AuthGateway.ts";
import { ListAdminUsersUseCase } from "../supabase/functions/_shared/admin-users/application/ListAdminUsersUseCase.ts";
import { InviteAdminUserUseCase } from "../supabase/functions/_shared/admin-users/application/InviteAdminUserUseCase.ts";
import { CancelInvitationUseCase } from "../supabase/functions/_shared/admin-users/application/CancelInvitationUseCase.ts";
import { AcceptInvitationUseCase } from "../supabase/functions/_shared/admin-users/application/AcceptInvitationUseCase.ts";
import { ChangeAdminUserUseCase } from "../supabase/functions/_shared/admin-users/application/ChangeAdminUserUseCase.ts";
import { SendPasswordLinkUseCase } from "../supabase/functions/_shared/admin-users/application/SendPasswordLinkUseCase.ts";
import {
  generatePassword,
  validNewPassword,
} from "../supabase/functions/_shared/password-policy.ts";

type Status = "PENDING" | "ACTIVE" | "DISABLED";
type Profile = {
  id: string;
  role: string;
  status: Status;
  invitedAt: Date | null;
  confirmedAt: Date | null;
  createdAt: Date;
};
type Db = ConstructorParameters<typeof ListAdminUsersUseCase>[0];

function fixture() {
  const calls: string[] = [];
  const accounts = new Map<string, { email: string; confirmed: boolean }>();
  const profiles = new Map<string, Profile>();
  const reserved = new Set<string>();
  const failure = { profile: false, mail: false, auth: false, cleanup: false };
  let next = 0;
  const client = {
    auth: {
      admin: {
        async inviteUserByEmail(email: string) {
          calls.push("invite");
          const existing = [...accounts].find(([, a]) => a.email === email);
          if (existing?.[1].confirmed)
            return { data: {}, error: { code: "email_exists" } };
          if (failure.auth || failure.mail)
            return { data: {}, error: { code: "unexpected_failure" } };
          const id = existing?.[0] ?? `user-${++next}`;
          accounts.set(id, { email, confirmed: false });
          return { data: { user: { id } }, error: null };
        },
        async getUserById(id: string) {
          const account = accounts.get(id);
          return account
            ? {
                data: {
                  user: {
                    email: account.email,
                    email_confirmed_at: account.confirmed ? "now" : null,
                  },
                },
                error: null,
              }
            : { data: {}, error: new Error("missing") };
        },
        async deleteUser(id: string) {
          calls.push("delete");
          if (failure.cleanup) return { error: new Error("failed") };
          accounts.delete(id);
          profiles.delete(id); // ON DELETE CASCADE
          return { error: null };
        },
      },
      async resetPasswordForEmail() {
        calls.push("mail");
        return { error: failure.mail ? new Error("mail failed") : null };
      },
    },
  };
  const matches = (p: Profile, where: Partial<Profile> = {}) =>
    Object.entries(where).every(([k, v]) => p[k as keyof Profile] === v);
  const db = {
    adminProfile: {
      async create({ data }: { data: Omit<Profile, "createdAt"> }) {
        calls.push("profile");
        if (failure.profile) throw new Error("database failed");
        if (profiles.has(data.id)) throw { code: "P2002" };
        const profile = {
          confirmedAt: null,
          invitedAt: null,
          ...data,
          createdAt: new Date(),
        };
        profiles.set(data.id, profile);
        return profile;
      },
      async findUnique({ where }: { where: { id: string } }) {
        return profiles.get(where.id) ?? null;
      },
      async findMany({
        where,
        skip,
        take,
      }: {
        where: Partial<Profile>;
        skip: number;
        take: number;
      }) {
        return [...profiles.values()]
          .filter((p) => matches(p, where))
          .slice(skip, skip + take);
      },
      async groupBy() {
        const counts = new Map<Status, number>();
        for (const p of profiles.values())
          counts.set(p.status, (counts.get(p.status) ?? 0) + 1);
        return [...counts].map(([status, n]) => ({
          status,
          _count: { _all: n },
        }));
      },
      async update({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<Profile>;
      }) {
        const profile = profiles.get(where.id)!;
        Object.assign(profile, data);
        return profile;
      },
      async updateMany({
        where,
        data,
      }: {
        where: Partial<Profile>;
        data: Partial<Profile>;
      }) {
        let count = 0;
        for (const p of profiles.values())
          if (matches(p, where)) {
            Object.assign(p, data);
            count++;
          }
        return { count };
      },
      async deleteMany({ where }: { where: { id: string } }) {
        return { count: profiles.delete(where.id) ? 1 : 0 };
      },
    },
    rateLimit: {
      async updateMany() {
        return { count: 0 };
      },
      async create({ data }: { data: { key: string } }) {
        if (reserved.has(data.key)) throw { code: "P2002" };
        reserved.add(data.key);
      },
    },
  } as unknown as Db;
  const gateway = new AuthGateway(
    client as unknown as ConstructorParameters<typeof AuthGateway>[0]
  );
  const admin = "admin-self";
  profiles.set(admin, {
    id: admin,
    role: "ADMIN",
    status: "ACTIVE",
    invitedAt: null,
    confirmedAt: new Date(),
    createdAt: new Date(0),
  });
  accounts.set(admin, { email: "admin@example.test", confirmed: true });
  return {
    admin,
    calls,
    failure,
    profiles,
    confirm: (id: string) => {
      accounts.get(id)!.confirmed = true;
    },
    expire: () => reserved.clear(),
    list: new ListAdminUsersUseCase(db, gateway),
    invite: new InviteAdminUserUseCase(db, gateway),
    cancel: new CancelInvitationUseCase(db, gateway),
    accept: new AcceptInvitationUseCase(db, gateway),
    change: new ChangeAdminUserUseCase(db),
    passwordLink: new SendPasswordLinkUseCase(db, gateway),
  };
}

test("password generation and shared length policy", () => {
  const passwords = new Set(Array.from({ length: 100 }, generatePassword));
  assert.equal(passwords.size, 100);
  for (const password of passwords) {
    assert.equal(password.length, 24);
    for (const expression of [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/])
      assert.match(password, expression);
  }
  assert.equal(validNewPassword("a".repeat(11)), false);
  assert.equal(validNewPassword("a".repeat(12)), true);
  assert.equal(validNewPassword("a".repeat(128)), true);
  assert.equal(validNewPassword("a".repeat(129)), false);
});

for (const role of ["ADMIN", "OPERATOR"] as const) {
  test(`invites ${role} as PENDING without access or password`, async () => {
    const f = fixture();
    const result = await f.invite.invite("new@example.test", role);
    assert.equal(result.status, "PENDING");
    assert.equal("password" in result, false);
    assert.deepEqual(f.calls, ["invite", "profile"]);
    const profile = f.profiles.get(result.id)!;
    assert.equal(profile.role, role);
    assert.ok(profile.invitedAt);
    assert.equal(profile.confirmedAt ?? null, null);
    const list = await f.list.execute(1, "pending");
    assert.equal(list.users.length, 1);
    assert.equal(list.users[0].email, "new@example.test");
    assert.equal(list.users[0].invitationExpired, false);
    assert.deepEqual(list.counts, {
      all: 2,
      pending: 1,
      active: 1,
      disabled: 0,
    });
  });
}

test("confirmed email is a conflict and never touches the profile", async () => {
  const f = fixture();
  await assert.rejects(f.invite.invite("admin@example.test", "ADMIN"), {
    status: 409,
  });
  assert.deepEqual(f.calls, ["invite"]);
});

test("inviting a still-pending email again never deletes that account", async () => {
  const f = fixture();
  const first = await f.invite.invite("new@example.test", "OPERATOR");
  await assert.rejects(f.invite.invite("new@example.test", "ADMIN"), {
    status: 409,
  });
  assert.equal(f.calls.includes("delete"), false);
  assert.equal(f.profiles.get(first.id)?.role, "OPERATOR");
});

test("rolls back the invited Auth account when the profile fails", async () => {
  const f = fixture();
  f.failure.profile = true;
  await assert.rejects(f.invite.invite("new@example.test", "ADMIN"), {
    status: 503,
  });
  assert.deepEqual(f.calls, ["invite", "profile", "delete"]);
  f.failure.profile = false;
  assert.equal(
    (await f.invite.invite("new@example.test", "ADMIN")).status,
    "PENDING"
  );
});

test("Auth failure never creates a profile", async () => {
  const f = fixture();
  f.failure.auth = true;
  await assert.rejects(f.invite.invite("new@example.test", "ADMIN"), {
    status: 503,
  });
  assert.deepEqual(f.calls, ["invite"]);
});

test("resend respects the cooldown and refreshes invitedAt", async () => {
  const f = fixture();
  const { id } = await f.invite.invite("new@example.test", "OPERATOR");
  await assert.rejects(f.invite.resend(id), { status: 429 });
  const old = new Date(0);
  f.profiles.get(id)!.invitedAt = old;
  assert.equal(
    (await f.list.execute(1, "all")).users.find((u) => u.id === id)
      ?.invitationExpired,
    true
  );
  f.expire();
  await f.invite.resend(id);
  assert.notEqual(f.profiles.get(id)!.invitedAt, old);
  assert.equal(f.calls.filter((c) => c === "invite").length, 2);
  assert.equal(f.profiles.size, 2, "resend never duplicates the account");
  await assert.rejects(f.invite.resend(f.admin), { status: 409 });
});

test("resend activates an account that already confirmed", async () => {
  const f = fixture();
  const { id } = await f.invite.invite("new@example.test", "OPERATOR");
  f.confirm(id);
  const result = await f.invite.resend(id);
  assert.match(result.message, /quedó activa/);
  assert.equal(f.profiles.get(id)!.status, "ACTIVE");
});

test("cancel removes only pending invitations, never yourself", async () => {
  const f = fixture();
  const { id } = await f.invite.invite("new@example.test", "OPERATOR");
  await assert.rejects(f.cancel.execute(f.admin, f.admin), { status: 400 });
  await f.cancel.execute(f.admin, id);
  assert.equal(f.profiles.has(id), false);
  const other = await f.invite.invite("other@example.test", "OPERATOR");
  f.confirm(other.id);
  await f.accept.execute(other.id);
  await assert.rejects(f.cancel.execute(f.admin, other.id), { status: 409 });
});

test("accept requires a confirmed email and is idempotent", async () => {
  const f = fixture();
  const { id } = await f.invite.invite("new@example.test", "OPERATOR");
  await assert.rejects(f.accept.execute(id), { status: 403 });
  assert.equal(f.profiles.get(id)!.status, "PENDING");
  f.confirm(id);
  assert.equal((await f.accept.execute(id)).status, "ACTIVE");
  assert.ok(f.profiles.get(id)!.confirmedAt);
  assert.equal((await f.accept.execute(id)).status, "ACTIVE");
  await f.change.status(f.admin, id, "DISABLED");
  await assert.rejects(f.accept.execute(id), { status: 403 });
  assert.equal(f.profiles.get(id)!.status, "DISABLED");
});

test("status changes follow the policy; pending is never activated by hand", async () => {
  const f = fixture();
  const { id } = await f.invite.invite("new@example.test", "OPERATOR");
  await assert.rejects(f.change.status(f.admin, id, "ACTIVE"), {
    status: 409,
  });
  await assert.rejects(f.change.status(f.admin, f.admin, "DISABLED"), {
    status: 400,
  });
  f.confirm(id);
  await f.accept.execute(id);
  await f.change.status(f.admin, id, "DISABLED");
  assert.equal(f.profiles.get(id)!.status, "DISABLED");
  assert.equal((await f.list.execute(1, "disabled")).users.length, 1);
  await f.change.status(f.admin, id, "ACTIVE");
  assert.equal(f.profiles.get(id)!.status, "ACTIVE");
});

test("role changes apply to any status except your own account", async () => {
  const f = fixture();
  const { id } = await f.invite.invite("new@example.test", "OPERATOR");
  await f.change.role(f.admin, id, "ADMIN");
  assert.equal(f.profiles.get(id)!.role, "ADMIN");
  await assert.rejects(f.change.role(f.admin, f.admin, "OPERATOR"), {
    status: 400,
  });
  await assert.rejects(f.change.role(f.admin, "missing", "ADMIN"), {
    status: 404,
  });
});

test("password link only for active accounts, with a shared cooldown", async () => {
  const f = fixture();
  const { id } = await f.invite.invite("new@example.test", "OPERATOR");
  await assert.rejects(f.passwordLink.execute(id), { status: 400 });
  f.confirm(id);
  await f.accept.execute(id);
  const results = await Promise.allSettled([
    f.passwordLink.execute(id),
    f.passwordLink.execute(id),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(f.calls.filter((c) => c === "mail").length, 1);
  f.expire();
  f.failure.mail = true;
  await assert.rejects(f.passwordLink.execute(id), { status: 503 });
});
