import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adminPermission,
  hasPermission,
} from "../supabase/functions/_shared/admin-access.ts";

const routes = [
  ["GET", "/me", true],
  ["GET", "/health", false],
  ["GET", "/products", true],
  ["GET", "/products/id", true],
  ["POST", "/products", false],
  ["POST", "/products/draft", false],
  ["PUT", "/products/id", false],
  ["PATCH", "/products/id", false],
  ["POST", "/variants", false],
  ["PATCH", "/variants/id", false],
  ["PATCH", "/stock", true],
  ["GET", "/orders", true],
  ["GET", "/orders/id/history", true],
  ["PATCH", "/orders/id", true],
  ["GET", "/restock", false],
  ["POST", "/restock/retry", false],
  ["GET", "/finances", false],
  ["PUT", "/finances", false],
  ["GET", "/users", false],
  ["POST", "/users", false],
  ["POST", "/users/id/password-link", false],
  ["POST", "/users/id/invitation", false],
  ["DELETE", "/users/id", false],
  ["PUT", "/users/id/role", false],
  ["PUT", "/users/id/status", false],
  ["POST", "/images", false],
  ["DELETE", "/images/id", false],
] as const;
test("all administrative operations have explicit role permissions", () => {
  for (const [method, path, operator] of routes) {
    const permission = adminPermission("/v1/admin" + path, method);
    assert.ok(permission, path);
    assert.equal(hasPermission("ADMIN", permission), true, path);
    assert.equal(hasPermission("OPERATOR", permission), operator, path);
    for (const role of ["STAFF", "authenticated", "", "admin"])
      assert.equal(hasPermission(role, permission), false);
  }
});
test("unknown methods, routes and nested paths fail closed", () => {
  for (const path of [
    "/finances/extra",
    "/images/id",
    "/new-feature",
    "/products/id/extra",
    "/orders/id",
  ])
    assert.equal(adminPermission("/v1/admin" + path, "GET"), null);
  assert.equal(adminPermission("/v1/admin/stock", "POST"), null);
  // ADM-06 replaced /roles with per-user routes.
  assert.equal(adminPermission("/v1/admin/roles", "PUT"), null);
  assert.equal(adminPermission("/v1/admin/users/id", "GET"), null);
  assert.equal(adminPermission("/v1/admin/products", "DELETE"), null);
});
test("invitation acceptance is never granted by a role", () => {
  const permission = adminPermission("/v1/admin/invitation/accept", "POST");
  assert.equal(permission, "invitation");
  for (const role of ["ADMIN", "OPERATOR"])
    assert.equal(hasPermission(role, "invitation"), false);
});
