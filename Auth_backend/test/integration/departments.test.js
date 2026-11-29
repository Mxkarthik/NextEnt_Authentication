import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { createLogger } from "../../src/config/logger.js";
import { ROLES } from "../../src/core/security/roles.js";
import { createTokenService } from "../../src/core/security/token.service.js";
import { createAuthenticate } from "../../src/middleware/authenticate.js";
import { createAuthService } from "../../src/modules/auth/auth.service.js";
import { createDepartmentService } from "../../src/modules/departments/department.service.js";

const path = "/api/v1/departments";
const departmentId = "507f1f77bcf86cd799439011";
const otherId = "507f1f77bcf86cd799439012";
const userId = "507f1f77bcf86cd799439021";
const sessionId = "507f1f77bcf86cd799439022";
const authVersion = 1;
const time = new Date("2026-01-15T12:00:00Z");
const departmentPath = path + "/" + departmentId;
const validBody = { name: "Computer Science", code: "CSM" };

const tokenService = createTokenService({ JWT_ACCESS_SECRET: "ab".repeat(32) });
const token = tokenService.signAccessToken({ userId, sessionId, authVersion });

function record(fields = {}) {
    return {
        _id: departmentId,
        ...validBody,
        description: "Computing",
        isActive: true,
        createdAt: time,
        updatedAt: time,
        __v: 0,
        internal: "private",
        ...fields
    };
}

async function setup(t, { role = ROLES.ADMIN, rows = [], hasMembers = false, overrides = {} } = {}) {
    const records = new Map(rows.map(department => [department._id, department]));
    const session = {};

    function checkCode(code, id) {
        if ([...records.values()].some(row => row._id !== id && row.code === code)) {
            throw Object.assign(new Error("private database duplicate-key details"), {
                code: 11000,
                keyPattern: { code: 1 }
            });
        }
    }

    const repository = {
        withTransaction: t.mock.fn(async operation => operation(session)),
        lockById: t.mock.fn(async (id, transaction) => {
            assert.equal(transaction, session);
            return records.get(id) ?? null;
        }),
        create: t.mock.fn(async fields => {
            checkCode(fields.code);
            const row = record({ description: undefined, ...fields });
            records.set(row._id, row);
            return row;
        }),
        list: t.mock.fn(async ({ page, limit, isActive }) => {
            const filtered = [...records.values()]
                .filter(row => isActive === undefined || row.isActive === isActive)
                .sort((left, right) => left._id.localeCompare(right._id));
            const start = (page - 1) * limit;
            return {
                departments: filtered.slice(start, start + limit),
                total: filtered.length
            };
        }),
        findById: t.mock.fn(async id => records.get(id) ?? null),
        updateById: t.mock.fn(async (id, fields) => {
            const existing = records.get(id);
            if (!existing) {
                return null;
            }
            checkCode(fields.code, id);
            const row = { ...existing, ...fields, updatedAt: new Date(time.getTime() + 1_000) };
            records.set(id, row);
            return row;
        }),
        hasActiveMembers: t.mock.fn(async () => hasMembers),
        ...overrides
    };

    const authService = await createAuthService({
        tokenService,
        userRepository: {
            findForAuthentication: async id => id === userId ? {
                _id: userId,
                role,
                departmentId: role === ROLES.ADMIN ? null : departmentId,
                isActive: true,
                authVersion
            } : null
        },
        sessionRepository: {
            findForAuthentication: async id => id === sessionId ? {
                userId,
                authVersion,
                revokedAt: null,
                expiresAt: new Date(Date.now() + 60_000)
            } : null
        },
        passwordService: { hashPassword: async () => "unused-dummy-hash" }
    });

    const config = { NODE_ENV: "test", LOG_LEVEL: "silent" };
    const app = createApp({
        config,
        logger: createLogger(config),
        database: { isReady: async () => true },
        authRuntime: {
            authService,
            authenticate: createAuthenticate(authService),
            rateLimitService: {},
            isReady: async () => true,
            departmentService: createDepartmentService(repository, {
                hasActiveForDepartment: async () => false
            })
        }
    });
    return {
        session,
        client: request(app),
        authorized: (method, url) => request(app)[method](url).auth(token, { type: "bearer" }),
        repository,
        records
    };
}

test("ADMIN creates a department with normalized fields and a safe response", async t => {
    const { authorized, repository } = await setup(t);
    const response = await authorized("post", path)
        .send({ name: " Computer Science ", code: " csm ", description: " Computing " })
        .expect(201);
    assert.deepEqual(repository.create.mock.calls[0].arguments, [{
        ...validBody, description: "Computing", isActive: true
    }]);
    assert.deepEqual(response.body, {
        success: true,
        data: {
            department: {
                id: departmentId,
                ...validBody,
                description: "Computing",
                isActive: true,
                createdAt: time.toISOString(),
                updatedAt: time.toISOString()
            }
        },
        requestId: response.headers["x-request-id"]
    });
});

test("creation reports normalized code conflicts including inactive departments", async t => {
    const { authorized, repository } = await setup(t, { rows: [record({ isActive: false })] });
    const response = await authorized("post", path).send({ ...validBody, code: " csm " }).expect(409);
    assert.equal(response.body.error.code, "DEPARTMENT_CODE_CONFLICT");
    assert.equal(repository.create.mock.callCount(), 1);
});

test("creation rejects missing or invalid values and unknown fields", async t => {
    const { authorized, repository } = await setup(t);
    for (const body of [
        {},
        { ...validBody, code: "C S" },
        { ...validBody, description: "x".repeat(501) },
        { ...validBody, description: null },
        { ...validBody, isActive: false },
        { ...validBody, role: "ADMIN" }
    ]) {
        const response = await authorized("post", path).send(body).expect(400);
        assert.equal(response.body.error.code, "INVALID_DEPARTMENT_INPUT");
    }
    assert.equal(repository.create.mock.callCount(), 0);
});

test("ADMIN lists both states by default and can paginate or filter by either state", async t => {
    const { authorized } = await setup(t, {
        rows: [record({ _id: otherId, code: "ECE", isActive: false }), record()]
    });
    const all = await authorized("get", path).expect(200);
    assert.deepEqual(all.body.data.departments.map(row => row.id), [departmentId, otherId]);
    assert.deepEqual(all.body.data.pagination, { page: 1, limit: 20, total: 2, totalPages: 1 });

    const page = await authorized("get", path).query({ page: 2, limit: 1 }).expect(200);
    assert.deepEqual(page.body.data.departments.map(row => row.id), [otherId]);
    assert.deepEqual(page.body.data.pagination, { page: 2, limit: 1, total: 2, totalPages: 2 });

    for (const [isActive, id] of [[true, departmentId], [false, otherId]]) {
        const filtered = await authorized("get", path).query({ isActive }).expect(200);
        assert.deepEqual(filtered.body.data.departments.map(row => row.id), [id]);
        assert.equal(filtered.body.data.pagination.total, 1);
    }
});

test("list rejects invalid pagination, invalid filters and unknown query keys", async t => {
    const { authorized, repository } = await setup(t);
    for (const query of [
        "page=0", "page=-1", "page=1.5", "page=1&page=2", "page=9007199254740992",
        "page=9007199254740991&limit=100", "limit=101", "isActive=1", "isActive=True", "role=ADMIN"
    ]) {
        const response = await authorized("get", path + "?" + query).expect(400);
        assert.equal(response.body.error.code, "INVALID_DEPARTMENT_QUERY");
    }
    assert.equal(repository.list.mock.callCount(), 0);
});

test("ADMIN retrieves an inactive department by ID", async t => {
    const { authorized } = await setup(t, { rows: [record({ isActive: false })] });
    const response = await authorized("get", departmentPath).expect(200);
    assert.equal(response.body.data.department.id, departmentId);
    assert.equal(response.body.data.department.isActive, false);
    assert.equal(response.body.data.department.internal, undefined);
});

test("ID routes distinguish a malformed ID from a nonexistent department", async t => {
    const { authorized } = await setup(t);
    for (const method of ["get", "patch", "delete"]) {
        for (const [id, status, code] of [
            ["invalid-id", 400, "INVALID_DEPARTMENT_ID"],
            ["%ZZ", 400, "INVALID_DEPARTMENT_ID"],
            [departmentId, 404, "DEPARTMENT_NOT_FOUND"]
        ]) {
            const call = authorized(method, path + "/" + id);
            if (method === "patch") {
                call.send({ name: "Updated Department" });
            }
            const response = await call.expect(status);
            assert.equal(response.body.error.code, code);
        }
    }
});

test("ADMIN partially updates a department and normalizes the new code", async t => {
    const { authorized, repository } = await setup(t, { rows: [record()] });
    const response = await authorized("patch", departmentPath).send({ code: " cs_m-2 " }).expect(200);
    assert.deepEqual(repository.updateById.mock.calls[0].arguments, [departmentId, { code: "CS_M-2" }]);
    assert.equal(response.body.data.department.name, validBody.name);
    assert.equal(response.body.data.department.code, "CS_M-2");
});

test("PATCH rejects empty, invalid and unknown updates", async t => {
    const { authorized, repository } = await setup(t, { rows: [record()] });
    for (const body of [
        {}, { name: "x" }, { isActive: "false" }, { _id: otherId }, { $set: { isActive: false } }
    ]) {
        const response = await authorized("patch", departmentPath).send(body).expect(400);
        assert.equal(response.body.error.code, "INVALID_DEPARTMENT_INPUT");
    }
    assert.equal(repository.updateById.mock.callCount(), 0);
});

test("PATCH reports duplicate-code conflicts without leaking database details", async t => {
    const { authorized, records } = await setup(t, {
        rows: [record(), record({ _id: otherId, code: "ECE", isActive: false })]
    });
    const response = await authorized("patch", departmentPath).send({ code: " ece " }).expect(409);
    assert.deepEqual(response.body.error, {
        code: "DEPARTMENT_CODE_CONFLICT",
        message: "Department code already exists"
    });
    assert.equal(records.get(departmentId).code, validBody.code);
});

test("ADMIN can deactivate by DELETE, retry it, and reactivate by PATCH", async t => {
    const { authorized, repository, records, session } = await setup(t, { rows: [record()] });
    const first = await authorized("delete", departmentPath).expect(200);
    const repeated = await authorized("delete", departmentPath).expect(200);
    assert.equal(first.body.data.department.isActive, false);
    assert.deepEqual(first.body.data, repeated.body.data);
    assert.equal(records.has(departmentId), true);
    assert.equal(repository.updateById.mock.callCount(), 1);
    assert.deepEqual(repository.hasActiveMembers.mock.calls[0].arguments, [departmentId, session]);
    assert.deepEqual(repository.updateById.mock.calls[0].arguments, [departmentId, { isActive: false }, session]);

    const reactivated = await authorized("patch", departmentPath).send({ isActive: true }).expect(200);
    assert.equal(reactivated.body.data.department.isActive, true);
});

test("ADMIN can deactivate by PATCH when there are no active members", async t => {
    const { authorized, repository } = await setup(t, { rows: [record()] });
    const response = await authorized("patch", departmentPath)
        .send({ name: "Archived Computing", isActive: false })
        .expect(200);
    assert.equal(response.body.data.department.name, "Archived Computing");
    assert.equal(response.body.data.department.isActive, false);
    assert.equal(repository.hasActiveMembers.mock.callCount(), 1);
});

test("active accounts block both DELETE and PATCH deactivation without any write", async t => {
    const { authorized, repository, records } = await setup(t, {
        rows: [record()], hasMembers: true
    });
    const deleted = await authorized("delete", departmentPath).expect(409);
    const patched = await authorized("patch", departmentPath)
        .send({ isActive: false, name: "Attempted name change" })
        .expect(409);
    assert.equal(deleted.body.error.code, "DEPARTMENT_IN_USE");
    assert.equal(patched.body.error.code, "DEPARTMENT_IN_USE");
    assert.equal(repository.hasActiveMembers.mock.callCount(), 2);
    assert.equal(repository.updateById.mock.callCount(), 0);
    assert.equal(records.get(departmentId).isActive, true);
});

const operations = [
    ["post", path],
    ["get", path],
    ["get", departmentPath],
    ["patch", departmentPath],
    ["delete", departmentPath]
];

test("every department route requires a valid access token", async t => {
    const { client, repository } = await setup(t);
    for (const [method, url] of operations) {
        for (const value of [undefined, "Bearer invalid.jwt.signature"]) {
            const call = client[method](url);
            if (value) {
                call.set("Authorization", value);
            }
            const response = await call.expect(401);
            assert.equal(response.body.error.code, "INVALID_ACCESS_TOKEN");
        }
    }
    assert.ok(Object.values(repository).every(method => method.mock.callCount() === 0));
});

for (const role of [ROLES.FACULTY, ROLES.STUDENT]) {
    test("all department routes forbid " + role, async t => {
        const { authorized, repository } = await setup(t, { role });
        for (const [method, url] of operations) {
            const response = await authorized(method, url).set("X-Role", ROLES.ADMIN).expect(403);
            assert.equal(response.body.error.code, "FORBIDDEN");
        }
        assert.ok(Object.values(repository).every(method => method.mock.callCount() === 0));
    });
}

test("unexpected database failures reach the centralized handler and are sanitized", async t => {
    const { authorized } = await setup(t, {
        overrides: {
            list: async () => {
                throw new Error("private MongoDB connection details");
            }
        }
    });
    const response = await authorized("get", path).expect(500);
    assert.deepEqual(response.body, {
        success: false,
        error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred"
        },
        requestId: response.headers["x-request-id"]
    });
});
