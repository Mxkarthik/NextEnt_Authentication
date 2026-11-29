import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { createLogger } from "../../src/config/logger.js";
import { createPasswordService } from "../../src/core/security/password.service.js";
import { ROLES } from "../../src/core/security/roles.js";
import { createTokenService } from "../../src/core/security/token.service.js";
import { createAuthenticate } from "../../src/middleware/authenticate.js";
import { createAuthService } from "../../src/modules/auth/auth.service.js";
import { createDepartmentService } from "../../src/modules/departments/department.service.js";
import { createManagedUserService } from "../../src/modules/users/user.service.js";

const usersPath = "/api/v1/users";
const loginPath = "/api/v1/auth/login";
const profilePath = "/api/v1/auth/me";
const adminId = "507f1f77bcf86cd799439001";
const facultyId = "507f1f77bcf86cd799439002";
const studentId = "507f1f77bcf86cd799439003";
const departmentId = "507f1f77bcf86cd79943900a";
const otherDepartment = "507f1f77bcf86cd79943900b";
const inactiveDepartment = "507f1f77bcf86cd79943900c";
const missingId = "507f1f77bcf86cd799439099";
const departmentPath = "/api/v1/departments/" + departmentId;
const facultyPath = usersPath + "/" + facultyId;
const password = " Case Sensitive Password! ";
const sample = {
    fullName: "New Faculty",
    email: "  New.Faculty@Example.com ",
    password,
    role: ROLES.FACULTY,
    departmentId
};
const config = {
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    BCRYPT_COST: 10,
    JWT_ACCESS_SECRET: "ab".repeat(32)
};
const passwordService = createPasswordService(config);
const tokenService = createTokenService(config);
const authVersion = 5;

function id() {
    return new mongoose.Types.ObjectId().toHexString();
}

function record(_id, role, fields = {}) {
    return {
        _id,
        role,
        authVersion,
        fullName: role + " Test",
        email: role.toLowerCase() + "@example.com",
        departmentId: role === ROLES.ADMIN ? null : departmentId,
        isActive: true,
        __v: 2,
        currentTokenHash: "internal field",
        ...fields
    };
}

async function setup(t, { faculty = {}, student = {} } = {}) {
    const users = new Map([
        [adminId, record(adminId, ROLES.ADMIN)],
        [facultyId, record(facultyId, ROLES.FACULTY, faculty)],
        [studentId, record(studentId, ROLES.STUDENT, student)]
    ]);
    const sessions = new Map();
    const departmentRows = new Map([
        [departmentId, { _id: departmentId, isActive: true }],
        [otherDepartment, { _id: otherDepartment, isActive: true }],
        [inactiveDepartment, { _id: inactiveDepartment, isActive: false }]
    ]);

    function checkEmail(email, userId) {
        if ([...users.values()].some(user => user.email === email && user._id !== userId)) {
            throw Object.assign(new Error("private duplicate key details"), {
                code: 11000,
                keyPattern: { email: 1 }
            });
        }
    }

    const transaction = {};
    const departments = {
        withTransaction: t.mock.fn(async operation => operation(transaction)),
        lockById: t.mock.fn(async (key, session) => {
            assert.equal(session, transaction);
            return departmentRows.get(key);
        }),
        hasActiveMembers: async (key, session) => {
            assert.equal(session, transaction);
            return [...users.values()].some(user => user.departmentId === key && user.isActive);
        },
        updateById: async (key, fields, session) => {
            assert.equal(session, transaction);
            return Object.assign(departmentRows.get(key), fields);
        }
    };
    const repository = {
        create: t.mock.fn(async (fields, session) => {
            assert.equal(session, transaction);
            checkEmail(fields.email);
            const user = { _id: id(), ...fields };
            users.set(user._id, user);
            return user;
        }),
        list: t.mock.fn(async ({ page, limit, role, departmentId: department, isActive }) => {
            const rows = [...users.values()].filter(user =>
                (!role || user.role === role) &&
                (!department || user.departmentId === department) &&
                (isActive === undefined || user.isActive === isActive)
            );
            const offset = (page - 1) * limit;
            return { users: rows.slice(offset, offset + limit), total: rows.length };
        }),
        findById: t.mock.fn(async key => users.get(key)),
        findForUpdate: t.mock.fn(async (key, session) => {
            assert.equal(session, transaction);
            return users.get(key);
        }),
        update: t.mock.fn(async (key, fields, invalidate, session) => {
            assert.equal(session, transaction);
            checkEmail(fields.email, key);
            const user = users.get(key);
            Object.assign(user, fields);
            if (invalidate) {
                user.authVersion++;
            }
            return user;
        })
    };

    const authService = await createAuthService({
        userRepository: {
            findForLogin: async email => [...users.values()].find(user => user.email === email),
            findForAuthentication: async key => users.get(key)
        },
        sessionRepository: {
            allocateId: id,
            create: async ({ sessionId, ...values }) => sessions.set(sessionId, {
                revokedAt: null, ...values
            }),
            findForAuthentication: async key => sessions.get(key)
        },
        passwordService,
        tokenService
    });
    const allowed = async () => ({ allowed: true });
    const app = createApp({
        config,
        logger: createLogger(config),
        database: { isReady: async () => true },
        authRuntime: {
            authService,
            authenticate: createAuthenticate(authService),
            rateLimitService: { checkIp: allowed, checkAccount: allowed },
            departmentService: createDepartmentService(departments, {
                hasActiveForDepartment: async () => false
            }),
            userManagementService: createManagedUserService({
                repository, departments, passwordService,
                subjects: { hasActiveForFaculty: async () => false },
                enrollments: { hasActiveForStudent: async () => false }
            }),
            isReady: async () => true
        }
    });

    function tokenFor(userId) {
        const sessionId = id();
        const version = users.get(userId).authVersion;
        sessions.set(sessionId, {
            userId, authVersion: version, revokedAt: null, expiresAt: new Date(Date.now() + 60_000)
        });
        return tokenService.signAccessToken({ userId, sessionId, authVersion: version });
    }

    const adminToken = tokenFor(adminId);
    const client = request(app);
    return {
        users, client, departments, repository, tokenFor,
        admin: (method, url) => client[method](url).auth(adminToken, { type: "bearer" }),
        me: token => client.get(profilePath).auth(token, { type: "bearer" }),
        login: (email, input = password) => client.post(loginPath).send({ email, password: input })
    };
}

for (const role of [ROLES.FACULTY, ROLES.STUDENT]) {
    test("creates " + role + " and authenticates with the original case and whitespace", async t => {
        const { admin, users, departments, repository, login, me } = await setup(t);
        const response = await admin("post", usersPath).send({ ...sample, role }).expect(201);
        const { user } = response.body.data;
        assert.deepEqual(user, {
            id: user.id,
            fullName: sample.fullName,
            email: "new.faculty@example.com",
            role,
            departmentId,
            isActive: true
        });
        assert.equal(response.body.requestId, response.headers["x-request-id"]);
        const saved = users.get(user.id);
        assert.equal(saved.authVersion, 0);
        assert.equal(Object.hasOwn(saved, "password"), false);
        assert.match(saved.passwordHash, /^\$2[ab]\$10\$/);
        assert.equal(await passwordService.verifyPassword(password, saved.passwordHash), true);
        assert.equal(departments.lockById.mock.calls[0].arguments[1], repository.create.mock.calls[0].arguments[1]);

        await login(user.email, password.trim()).expect(401);
        const loggedIn = await login(user.email.toUpperCase()).expect(200);
        const authenticated = await me(loggedIn.body.data.tokens.accessToken).expect(200);
        assert.equal(authenticated.body.data.user.role, role);
        assert.equal(authenticated.body.data.user.id, user.id);
    });
}

test("creation rejects forbidden roles, unknown fields, invalid identity and passwords", async t => {
    const { admin, departments, repository } = await setup(t);
    for (const changes of [
        { role: ROLES.ADMIN }, { email: "invalid" }, { fullName: "x" },
        { passwordHash: "injected" }, { authVersion: 99 }, { isActive: false },
        { departmentId: "invalid" }, { password: "short" }, { password: "é".repeat(40) }
    ]) {
        await admin("post", usersPath).send({ ...sample, ...changes }).expect(400);
    }
    assert.equal(departments.withTransaction.mock.callCount(), 0);
    assert.equal(repository.create.mock.callCount(), 0);
});

test("creation rejects duplicate email and missing or inactive departments", async t => {
    const { admin } = await setup(t);
    for (const [changes, status, code] of [
        [{ email: " FACULTY@EXAMPLE.COM " }, 409, "USER_EMAIL_CONFLICT"],
        [{ departmentId: missingId }, 404, "DEPARTMENT_NOT_FOUND"],
        [{ departmentId: inactiveDepartment }, 409, "DEPARTMENT_INACTIVE"]
    ]) {
        const response = await admin("post", usersPath).send({ ...sample, ...changes }).expect(status);
        assert.equal(response.body.error.code, code);
    }
});

test("lists all roles safely, paginates, and filters by role, department and status", async t => {
    const { admin, repository } = await setup(t, {
        student: { isActive: false, passwordHash: "private hash" }
    });
    const all = await admin("get", usersPath).expect(200);
    assert.deepEqual(all.body.data.users.map(user => user.role), [ROLES.ADMIN, ROLES.FACULTY, ROLES.STUDENT]);
    assert.deepEqual(all.body.data.pagination, { page: 1, limit: 20, total: 3, totalPages: 1 });
    for (const user of all.body.data.users) {
        for (const field of ["authVersion", "passwordHash", "__v", "currentTokenHash"]) {
            assert.equal(Object.hasOwn(user, field), false);
        }
    }
    const page = await admin("get", usersPath).query({ page: 2, limit: 1 }).expect(200);
    assert.equal(page.body.data.users[0].id, facultyId);
    const filtered = await admin("get", usersPath).query({
        role: ROLES.STUDENT, departmentId: departmentId.toUpperCase(), isActive: false, search: "  a.* "
    }).expect(200);
    assert.deepEqual(filtered.body.data.users.map(user => user.id), [studentId]);
    assert.deepEqual(repository.list.mock.calls.at(-1).arguments[0], {
        page: 1, limit: 20, role: ROLES.STUDENT, departmentId, isActive: false, search: "a.*"
    });
});

test("rejects invalid list queries and retrieves ADMIN and inactive users safely", async t => {
    const { admin } = await setup(t, { student: { isActive: false } });
    for (const query of [
        "page=1&page=2", "limit=101", "page=0", "role=UNKNOWN",
        "departmentId=bad", "isActive=1", "search=%00", "unknown=1"
    ]) {
        await admin("get", usersPath + "?" + query).expect(400);
    }
    const adminDetail = await admin("get", usersPath + "/" + adminId).expect(200);
    assert.equal(adminDetail.body.data.user.departmentId, null);
    assert.equal(adminDetail.body.data.user.role, ROLES.ADMIN);
    const studentDetail = await admin("get", usersPath + "/" + studentId).expect(200);
    assert.equal(studentDetail.body.data.user.isActive, false);
    assert.equal(studentDetail.body.data.user.authVersion, undefined);
});

test("every ID route rejects malformed IDs and distinguishes missing users", async t => {
    const { admin } = await setup(t);
    for (const [method, suffix, body] of [
        ["get", "", undefined], ["patch", "", { fullName: "New Name" }],
        ["patch", "/role", { role: ROLES.FACULTY }], ["patch", "/status", { isActive: false }]
    ]) {
        for (const [target, status, code] of [
            ["invalid", 400, "INVALID_USER_ID"], ["%ZZ", 400, "INVALID_USER_ID"],
            [missingId, 404, "USER_NOT_FOUND"]
        ]) {
            const call = admin(method, usersPath + "/" + target + suffix);
            if (body) {
                call.send(body);
            }
            const response = await call.expect(status);
            assert.equal(response.body.error.code, code);
        }
    }
});

test("profile updates keep name-only sessions and invalidate tokens for actual email and department changes", async t => {
    const { admin, users, repository, tokenFor, me, departments } = await setup(t);
    const firstToken = tokenFor(facultyId);
    const renamed = await admin("patch", facultyPath).send({
        fullName: " Renamed Faculty ", email: " FACULTY@EXAMPLE.COM ",
        departmentId: departmentId.toUpperCase()
    }).expect(200);
    assert.equal(renamed.body.data.user.fullName, "Renamed Faculty");
    assert.deepEqual(repository.update.mock.calls[0].arguments.slice(1, 3), [
        { fullName: "Renamed Faculty" }, false
    ]);
    await me(firstToken).expect(200);
    assert.equal(users.get(facultyId).authVersion, authVersion);

    const emailChange = await admin("patch", facultyPath).send({ email: " New@Example.com " }).expect(200);
    assert.equal(emailChange.body.data.user.email, "new@example.com");
    assert.equal(users.get(facultyId).authVersion, authVersion + 1);
    await me(firstToken).expect(401);
    const secondToken = tokenFor(facultyId);
    const moved = await admin("patch", facultyPath).send({ departmentId: otherDepartment }).expect(200);
    assert.equal(moved.body.data.user.departmentId, otherDepartment);
    assert.equal(departments.lockById.mock.calls[0].arguments[0], otherDepartment);
    assert.equal(users.get(facultyId).authVersion, authVersion + 2);
    await me(secondToken).expect(401);
});

test("profile update rejects invalid and reserved fields, duplicate email and unavailable departments", async t => {
    const { admin, repository } = await setup(t);
    for (const body of [
        {}, { role: ROLES.STUDENT }, { isActive: false }, { password },
        { passwordHash: "xx" }, { authVersion: 90 }, { departmentId: "bad" },
        { $set: { fullName: "New Name" } }
    ]) {
        await admin("patch", facultyPath).send(body).expect(400);
    }
    for (const [body, status, code] of [
        [{ departmentId: missingId }, 404, "DEPARTMENT_NOT_FOUND"],
        [{ departmentId: inactiveDepartment }, 409, "DEPARTMENT_INACTIVE"],
        [{ email: " STUDENT@EXAMPLE.COM " }, 409, "USER_EMAIL_CONFLICT"]
    ]) {
        const response = await admin("patch", facultyPath).send(body).expect(status);
        assert.equal(response.body.error.code, code);
    }
    assert.equal(repository.update.mock.callCount(), 1);
});

test("role changes in both directions invalidate previous JWTs and same-role requests are idempotent", async t => {
    const { admin, users, repository, tokenFor, me } = await setup(t);
    for (const role of [ROLES.STUDENT, ROLES.FACULTY]) {
        const token = tokenFor(facultyId);
        const response = await admin("patch", facultyPath + "/role").send({ role }).expect(200);
        assert.equal(response.body.data.user.role, role);
        await me(token).expect(401);
    }
    await admin("patch", facultyPath + "/role").send({ role: ROLES.FACULTY }).expect(200);
    await admin("patch", facultyPath + "/role").send({ role: ROLES.ADMIN }).expect(400);
    assert.equal(users.get(facultyId).authVersion, authVersion + 2);
    assert.equal(repository.update.mock.callCount(), 2);
});

test("role changes and reactivation require an active existing department", async t => {
    const { admin, repository } = await setup(t, {
        faculty: { isActive: false, departmentId: inactiveDepartment },
        student: { isActive: false, departmentId: missingId }
    });
    for (const [target, role, status, code] of [
        [facultyId, ROLES.STUDENT, 409, "DEPARTMENT_INACTIVE"],
        [studentId, ROLES.FACULTY, 404, "DEPARTMENT_NOT_FOUND"]
    ]) {
        const url = usersPath + "/" + target;
        const roleChange = await admin("patch", url + "/role").send({ role }).expect(status);
        const activation = await admin("patch", url + "/status").send({ isActive: true }).expect(status);
        assert.equal(roleChange.body.error.code, code);
        assert.equal(activation.body.error.code, code);
    }
    assert.equal(repository.update.mock.callCount(), 0);
});

test("status changes block login and old sessions, and reactivation permits a fresh login only", async t => {
    const { admin, users, login, me, repository } = await setup(t);
    const created = await admin("post", usersPath).send(sample).expect(201);
    const user = created.body.data.user;
    const url = usersPath + "/" + user.id + "/status";
    const loggedIn = await login(user.email).expect(200);
    const oldToken = loggedIn.body.data.tokens.accessToken;
    await me(oldToken).expect(200);

    for (const status of [false, true]) {
        for (let attempt = 0; attempt < 2; attempt++) {
            const updated = await admin("patch", url).send({ isActive: status }).expect(200);
            assert.equal(updated.body.data.user.isActive, status);
        }
        await me(oldToken).expect(401);
        await login(user.email).expect(status ? 200 : 401);
    }
    assert.equal(users.get(user.id).authVersion, 2);
    assert.equal(repository.update.mock.callCount(), 2);
    await admin("patch", url).send({ isActive: "false" }).expect(400);
    await admin("patch", url).send({ isActive: false, role: ROLES.ADMIN }).expect(400);
});

test("existing administrator cannot be updated, demoted or disabled", async t => {
    const { admin, repository } = await setup(t);
    for (const [suffix, body] of [
        ["", { email: "other@example.com" }], ["/role", { role: ROLES.FACULTY }],
        ["/status", { isActive: false }]
    ]) {
        const response = await admin("patch", usersPath + "/" + adminId + suffix).send(body).expect(403);
        assert.equal(response.body.error.code, "USER_PROTECTED");
    }
    assert.equal(repository.update.mock.callCount(), 0);
});

test("every user management endpoint requires an authenticated ADMIN", async t => {
    const { client, repository, tokenFor } = await setup(t);
    for (const [method, url] of [
        ["post", usersPath], ["get", usersPath], ["get", facultyPath],
        ["patch", facultyPath], ["patch", facultyPath + "/role"], ["patch", facultyPath + "/status"]
    ]) {
        await client[method](url).expect(401);
        await client[method](url).auth("bad.jwt.token", { type: "bearer" }).expect(401);
        for (const userId of [facultyId, studentId]) {
            await client[method](url).auth(tokenFor(userId), { type: "bearer" })
                .set("X-Role", ROLES.ADMIN).expect(403);
        }
    }
    assert.ok(Object.values(repository).every(method => method.mock.callCount() === 0));
});

test("active assignments prevent both department deactivation paths", async t => {
    const { admin, departments } = await setup(t);
    const deleted = await admin("delete", departmentPath).expect(409);
    const patched = await admin("patch", departmentPath).send({ isActive: false }).expect(409);
    assert.equal(deleted.body.error.code, "DEPARTMENT_IN_USE");
    assert.equal(patched.body.error.code, "DEPARTMENT_IN_USE");
    assert.equal(departments.lockById.mock.callCount(), 2);
});

test("unexpected database errors are sanitized", async t => {
    const { admin, departments } = await setup(t);
    departments.withTransaction.mock.mockImplementation(async () => {
        throw new Error("private database details");
    });
    const response = await admin("patch", facultyPath).send({ fullName: "New Name" }).expect(500);
    assert.deepEqual(response.body.error, {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred"
    });
});
