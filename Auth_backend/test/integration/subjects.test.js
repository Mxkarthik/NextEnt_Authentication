import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { createLogger } from "../../src/config/logger.js";
import { ROLES } from "../../src/core/security/roles.js";
import { invalidAccessToken } from "../../src/core/security/token.service.js";
import { createAuthenticate } from "../../src/middleware/authenticate.js";
import { createDepartmentService } from "../../src/modules/departments/department.service.js";
import { createSubjectService } from "../../src/modules/subjects/subject.service.js";
import { createManagedUserService } from "../../src/modules/users/user.service.js";

const api = "/api/v1";
const path = api + "/subjects";
const id = number => number.toString(16).padStart(24, "0");
const [departmentId, otherDepartment, inactiveDepartment] = [1, 2, 3].map(id);
const [facultyId, alternateFaculty, wrongDepartment, disabledFaculty, studentId, adminId] =
    [11, 12, 13, 14, 15, 16].map(id);
const [subjectId, otherSubject, inactiveSubject] = [21, 22, 23].map(id);
const single = path + "/" + subjectId;
const missing = id(99);
const payload = { name: "Data Structures", code: " ds-a ", departmentId, facultyId };
const identities = new Map([
    ["admin.jwt.token", { role: ROLES.ADMIN, userId: adminId }],
    ["faculty.jwt.token", { role: ROLES.FACULTY, userId: facultyId, departmentId }],
    ["alternate.jwt.token", { role: ROLES.FACULTY, userId: alternateFaculty, departmentId }],
    ["student.jwt.token", { role: ROLES.STUDENT, userId: studentId, departmentId }]
]);

function subject(_id, overrides = {}) {
    return { _id, name: "Data Structures", code: "DS-A", departmentId, facultyId, isActive: true, __v: 1, ...overrides };
}

function setup(t, initial = []) {
    const records = new Map(initial.map(row => [row._id, row]));
    const transaction = {};
    const accounts = new Map([
        [facultyId, { role: ROLES.FACULTY, departmentId, isActive: true }],
        [alternateFaculty, { role: ROLES.FACULTY, departmentId, isActive: true }],
        [wrongDepartment, { role: ROLES.FACULTY, departmentId: otherDepartment, isActive: true }],
        [disabledFaculty, { role: ROLES.FACULTY, departmentId, isActive: false }],
        [studentId, { role: ROLES.STUDENT, departmentId, isActive: true }],
        [adminId, { role: ROLES.ADMIN, isActive: true }]
    ]);
    const departmentRows = new Map([
        [departmentId, { _id: departmentId, isActive: true }],
        [otherDepartment, { _id: otherDepartment, isActive: true }],
        [inactiveDepartment, { _id: inactiveDepartment, isActive: false }]
    ]);
    const scoped = (row, scope) => Object.entries(scope).every(([key, value]) => row[key] === value);
    const verifySession = session => assert.equal(session, transaction);
    function checkCode(code, except) {
        if ([...records.values()].some(row => row.code === code && row._id !== except)) {
            throw Object.assign(new Error("database details"), { code: 11000, keyPattern: { code: 1 } });
        }
    }
    const repository = {
        create: t.mock.fn(async (fields, session) => {
            verifySession(session);
            checkCode(fields.code);
            const row = subject(id(records.size + 31), fields);
            records.set(row._id, row);
            return row;
        }),
        list: t.mock.fn(async ({ page, limit, search, ...filters }) => {
            const rows = [...records.values()].filter(row => scoped(row, filters) &&
                (!search || [row.name, row.code].some(value => value.toLowerCase().includes(search.toLowerCase()))))
                .sort((a, b) => a._id.localeCompare(b._id));
            const start = (page - 1) * limit;
            return { subjects: rows.slice(start, start + limit), total: rows.length };
        }),
        findById: t.mock.fn(async (key, scope, session) => {
            if (session !== undefined) {
                verifySession(session);
            }
            const row = records.get(key);
            return row && scoped(row, scope) ? row : null;
        }),
        update: t.mock.fn(async (key, changes, session) => {
            verifySession(session);
            checkCode(changes.code, key);
            return Object.assign(records.get(key), changes);
        }),
        hasActiveForDepartment: t.mock.fn(async (key, session) => {
            verifySession(session);
            return [...records.values()].some(row => row.isActive && row.departmentId === key);
        }),
        hasActiveForFaculty: t.mock.fn(async (key, session) => {
            verifySession(session);
            return [...records.values()].some(row => row.isActive && row.facultyId === key);
        })
    };
    const departments = {
        withTransaction: t.mock.fn(async callback => callback(transaction)),
        lockById: t.mock.fn(async (key, session) => {
            verifySession(session);
            return departmentRows.get(key);
        }),
        hasActiveMembers: async () => false,
        updateById: async (key, changes, session) => {
            verifySession(session);
            return Object.assign(departmentRows.get(key), changes);
        }
    };
    const users = {
        lockById: t.mock.fn(async (key, session) => {
            verifySession(session);
            return accounts.get(key);
        }),
        findForUpdate: async (key, session) => {
            verifySession(session);
            const account = accounts.get(key);
            return account && { _id: key, authVersion: 0, ...account };
        },
        update: t.mock.fn(async (key, changes, invalidate, session) => {
            verifySession(session);
            return { _id: key, ...Object.assign(accounts.get(key), changes) };
        })
    };
    const config = { NODE_ENV: "test", LOG_LEVEL: "silent" };
    const authService = {
        authenticate: async token => {
            const identity = identities.get(token);
            if (!identity) {
                throw invalidAccessToken();
            }
            return { identity };
        }
    };
    const app = createApp({
        config,
        logger: createLogger(config),
        database: { isReady: async () => true },
        authRuntime: {
            authService,
            authenticate: createAuthenticate(authService),
            rateLimitService: {},
            isReady: async () => true,
            departmentService: createDepartmentService(departments, repository),
            userManagementService: createManagedUserService({
                repository: users, departments, subjects: repository,
                enrollments: { hasActiveForStudent: async () => false }
            }),
            subjectService: createSubjectService({
                repository, departments, users,
                enrollments: { hasActiveForSubject: async () => false }
            })
        }
    });
    const client = request(app);
    const call = (method, url, actor = "admin") => client[method](url).auth(actor + ".jwt.token", { type: "bearer" });
    return { client, call, records, accounts, departmentRows, repository, departments, users, transaction };
}

async function expectCode(call, status, code) {
    const response = await call.expect(status);
    assert.equal(response.body.error.code, code);
}

test("ADMIN creates normalized subjects with faculty, omitted faculty and explicit null", async t => {
    const { call, repository, departments, users, transaction } = setup(t);
    const response = await call("post", path).send(payload).expect(201);
    const row = response.body.data.subject;
    assert.equal(row.code, "DS-A");
    assert.equal(row.facultyId, facultyId);
    assert.equal(row.departmentId, departmentId);
    assert.equal(row.isActive, true);
    assert.equal(row.__v, undefined);
    assert.equal(response.body.requestId, response.headers["x-request-id"]);
    assert.deepEqual(departments.lockById.mock.calls[0].arguments, [departmentId, transaction]);
    assert.deepEqual(users.lockById.mock.calls[0].arguments, [facultyId, transaction]);
    assert.equal(repository.create.mock.calls[0].arguments[1], transaction);
    for (const value of [undefined, null]) {
        const unassigned = await call("post", path).send({
            ...payload, facultyId: value, code: value === null ? "CS-03" : "CS-02"
        }).expect(201);
        assert.equal(unassigned.body.data.subject.facultyId, null);
    }
    assert.equal(users.lockById.mock.callCount(), 1);
});

test("create rejects unknown fields, invalid codes and missing or inactive departments", async t => {
    const { call, repository } = setup(t);
    for (const changes of [{ code: "aß" }, { name: "a" }, { facultyId: "invalid" }, { isActive: false }, { extra: true }]) {
        await expectCode(call("post", path).send({ ...payload, ...changes }), 400, "INVALID_SUBJECT_INPUT");
    }
    await expectCode(call("post", path).send({ ...payload, departmentId: missing }), 404, "DEPARTMENT_NOT_FOUND");
    await expectCode(call("post", path).send({ ...payload, departmentId: inactiveDepartment }), 409, "DEPARTMENT_INACTIVE");
    assert.equal(repository.create.mock.callCount(), 0);
});

test("inactive subject codes remain reserved on create and update", async t => {
    const { call } = setup(t, [
        subject(subjectId), subject(inactiveSubject, { isActive: false, code: "OLD" })
    ]);
    await expectCode(call("post", path).send({ ...payload, code: " old " }), 409, "SUBJECT_CODE_CONFLICT");
    await expectCode(call("patch", single).send({ code: " old " }), 409, "SUBJECT_CODE_CONFLICT");
});

test("ADMIN lists all subjects, filters and paginates, and can retrieve an inactive subject", async t => {
    const { call } = setup(t, [
        subject(otherSubject, { departmentId: otherDepartment, facultyId: null }),
        subject(subjectId),
        subject(inactiveSubject, { isActive: false, name: "Literal .* Example", code: "OLD" })
    ]);
    const all = await call("get", path).expect(200);
    assert.deepEqual(all.body.data.subjects.map(row => row.id), [subjectId, otherSubject, inactiveSubject]);
    assert.deepEqual(all.body.data.pagination, { page: 1, limit: 20, total: 3, totalPages: 1 });
    const filtered = await call("get", path).query({ departmentId, facultyId, page: 2, limit: 1 }).expect(200);
    assert.deepEqual(filtered.body.data.subjects.map(row => row.id), [inactiveSubject]);
    assert.deepEqual(filtered.body.data.pagination, { page: 2, limit: 1, total: 2, totalPages: 2 });
    const search = await call("get", path).query({ search: ".*", isActive: false }).expect(200);
    assert.deepEqual(search.body.data.subjects.map(row => row.id), [inactiveSubject]);
    const detail = await call("get", path + "/" + inactiveSubject).expect(200);
    assert.equal(detail.body.data.subject.isActive, false);
});

test("invalid queries, invalid IDs and missing subjects are distinguished", async t => {
    const { call } = setup(t);
    for (const query of ["page=0", "limit=101", "page=1&page=2", "facultyId=bad", "isActive=yes", "sort=code"]) {
        await expectCode(call("get", path + "?" + query), 400, "INVALID_SUBJECT_INPUT");
    }
    for (const value of ["bad", "%ZZ"]) {
        await expectCode(call("get", path + "/" + value), 400, "INVALID_SUBJECT_ID");
    }
    await expectCode(call("get", path + "/" + missing), 404, "SUBJECT_NOT_FOUND");
    await expectCode(call("delete", path + "/" + missing), 404, "SUBJECT_NOT_FOUND");
});

test("faculty can read only owned active subjects and cannot override scope", async t => {
    const { call, repository } = setup(t, [
        subject(subjectId), subject(otherSubject, { facultyId: alternateFaculty }),
        subject(inactiveSubject, { isActive: false }), subject(id(24), { facultyId: null })
    ]);
    const list = await call("get", path, "faculty").expect(200);
    assert.deepEqual(list.body.data.subjects.map(row => row.id), [subjectId]);
    assert.equal(list.body.data.pagination.total, 1);
    assert.deepEqual(repository.list.mock.calls[0].arguments, [{ page: 1, limit: 20, facultyId, isActive: true }]);
    const result = await call("get", single, "faculty").expect(200);
    assert.equal(result.headers["cache-control"], "no-store");
    assert.deepEqual(repository.findById.mock.calls[0].arguments, [subjectId, { facultyId, isActive: true }]);
    for (const key of [otherSubject, inactiveSubject, id(24), missing]) {
        await expectCode(call("get", path + "/" + key, "faculty"), 404, "SUBJECT_NOT_FOUND");
    }
    for (const query of [{ facultyId: alternateFaculty }, { isActive: false }, { departmentId: otherDepartment }]) {
        await expectCode(call("get", path, "faculty").query(query), 403, "SUBJECT_FILTER_FORBIDDEN");
    }
    await call("get", path, "faculty").query({ facultyId, isActive: true, departmentId }).expect(200);
});

test("mutation RBAC and authentication apply to every subject endpoint", async t => {
    const { call, client } = setup(t);
    for (const [method, url] of [
        ["post", path], ["get", path], ["get", single], ["patch", single],
        ["patch", single + "/faculty"], ["delete", single]
    ]) {
        await client[method](url).expect(401);
        await call(method, url, "invalid").expect(401);
        if (method !== "get") {
            await call(method, url, "student").set("X-Role", ROLES.ADMIN).expect(403);
            await call(method, url, "faculty").expect(403);
        }
    }
});

test("subject patch validates fields, and DELETE and PATCH share idempotent deactivation", async t => {
    const { call, repository } = setup(t, [subject(subjectId)]);
    for (const changes of [{}, { departmentId: otherDepartment }, { facultyId: null }, { isActive: "false" }]) {
        await expectCode(call("patch", single).send(changes), 400, "INVALID_SUBJECT_INPUT");
    }
    const modified = await call("patch", single).send({ name: " Networks ", code: " new-c " }).expect(200);
    assert.equal(modified.body.data.subject.name, "Networks");
    assert.equal(modified.body.data.subject.code, "NEW-C");
    const first = await call("delete", single).expect(200);
    const repeat = await call("patch", single).send({ isActive: false }).expect(200);
    assert.deepEqual(first.body.data.subject, repeat.body.data.subject);
    assert.equal(first.body.data.subject.departmentId, departmentId);
    assert.equal(first.body.data.subject.facultyId, facultyId);
    assert.equal(first.body.data.subject.isActive, false);
    assert.equal(repository.update.mock.callCount(), 2);
    await call("get", single, "faculty").expect(404);
    const restored = await call("patch", single).send({ isActive: true }).expect(200);
    assert.equal(restored.body.data.subject.isActive, true);
    await call("get", single, "faculty").expect(200);
});

test("reactivation checks current department and historical faculty eligibility", async t => {
    const { call, departmentRows, accounts } = setup(t, [subject(subjectId, { isActive: false })]);
    departmentRows.get(departmentId).isActive = false;
    await expectCode(call("patch", single).send({ isActive: true }), 409, "DEPARTMENT_INACTIVE");
    departmentRows.get(departmentId).isActive = true;
    accounts.get(facultyId).isActive = false;
    await expectCode(call("patch", single).send({ isActive: true }), 409, "FACULTY_INELIGIBLE");
    await expectCode(call("patch", single + "/faculty").send({ facultyId: alternateFaculty }), 409, "SUBJECT_INACTIVE");
    await call("patch", single + "/faculty").send({ facultyId: null }).expect(200);
    await call("patch", single).send({ isActive: true }).expect(200);
});

test("admin can assign, replace and unassign, immediately changing access for existing faculty identities", async t => {
    const { call, repository } = setup(t, [subject(subjectId, { facultyId: null })]);
    const url = single + "/faculty";
    await call("get", single, "faculty").expect(404);
    await call("patch", url).send({ facultyId }).expect(200);
    await call("patch", url).send({ facultyId }).expect(200);
    assert.equal(repository.update.mock.callCount(), 1);
    await call("get", single, "faculty").expect(200);
    await call("patch", url).send({ facultyId: alternateFaculty }).expect(200);
    await call("get", single, "faculty").expect(404);
    await call("get", single, "alternate").expect(200);
    const removed = await call("patch", url).send({ facultyId: null }).expect(200);
    assert.equal(removed.body.data.subject.facultyId, null);
    await call("get", single, "alternate").expect(404);
});

test("assignment rejects non-faculty, disabled, cross-department and missing accounts", async t => {
    const { call, repository } = setup(t, [subject(subjectId, { facultyId: null })]);
    for (const value of [adminId, studentId, disabledFaculty, wrongDepartment]) {
        await expectCode(call("patch", single + "/faculty").send({ facultyId: value }), 409, "FACULTY_INELIGIBLE");
    }
    await expectCode(call("patch", single + "/faculty").send({ facultyId: missing }), 404, "FACULTY_NOT_FOUND");
    await expectCode(call("patch", single + "/faculty").send({ facultyId: null, role: ROLES.FACULTY }), 400, "INVALID_SUBJECT_INPUT");
    assert.equal(repository.update.mock.callCount(), 0);
});

test("both department deactivation paths block active subjects using the department guard session", async t => {
    const { call, departmentRows, repository, transaction } = setup(t, [subject(subjectId, { facultyId: null })]);
    const url = api + "/departments/" + departmentId;
    await expectCode(call("delete", url), 409, "DEPARTMENT_IN_USE");
    await expectCode(call("patch", url).send({ isActive: false }), 409, "DEPARTMENT_IN_USE");
    assert.equal(departmentRows.get(departmentId).isActive, true);
    assert.deepEqual(repository.hasActiveForDepartment.mock.calls.map(row => row.arguments), [
        [departmentId, transaction], [departmentId, transaction]
    ]);
    await call("delete", single).expect(200);
    await call("delete", url).expect(200);
});

test("faculty status, role and department writes block active assignments and preserve inactive history", async t => {
    const { call, users, records, repository, transaction } = setup(t, [subject(subjectId)]);
    const url = api + "/users/" + facultyId;
    const mutations = [
        [url + "/status", { isActive: false }], [url + "/role", { role: ROLES.STUDENT }],
        [url, { departmentId: otherDepartment }]
    ];
    for (const [target, changes] of mutations) {
        await expectCode(call("patch", target).send(changes), 409, "FACULTY_HAS_ACTIVE_SUBJECTS");
    }
    assert.equal(users.update.mock.callCount(), 0);
    assert.equal(repository.hasActiveForFaculty.mock.callCount(), 3);
    assert.deepEqual(repository.hasActiveForFaculty.mock.calls[0].arguments, [facultyId, transaction]);
    await call("delete", single).expect(200);
    for (const [target, changes] of mutations.slice().reverse()) {
        await call("patch", target).send(changes).expect(200);
    }
    assert.equal(records.get(subjectId).facultyId, facultyId);
});

test("unexpected subject storage errors use the sanitized error envelope", async t => {
    const { call, repository } = setup(t);
    repository.list.mock.mockImplementation(async () => {
        throw new Error("private database details");
    });
    const response = await call("get", path).expect(500);
    assert.equal(response.body.error.code, "INTERNAL_SERVER_ERROR");
    assert.equal(response.body.error.message, "An unexpected error occurred");
});
