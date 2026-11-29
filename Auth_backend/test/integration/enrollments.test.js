import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { createLogger } from "../../src/config/logger.js";
import { ROLES } from "../../src/core/security/roles.js";
import { invalidAccessToken } from "../../src/core/security/token.service.js";
import { createAuthenticate } from "../../src/middleware/authenticate.js";
import { createManagedUserService } from "../../src/modules/users/user.service.js";
import { createSubjectService } from "../../src/modules/subjects/subject.service.js";
import { createEnrollmentService } from "../../src/modules/enrollments/enrollment.service.js";

const id = number => number.toString(16).padStart(24, "0");
const [studentId, otherStudent, disabledStudent, facultyId, otherFaculty, adminId] = [1, 2, 3, 4, 5, 6].map(id);
const [subjectId, otherSubject, inactiveSubject, unassignedSubject] = [11, 12, 13, 14].map(id);
const [departmentId, otherDepartment, inactiveDepartment] = [21, 22, 23].map(id);
const [enrollmentId, otherEnrollment, inactiveEnrollment] = [31, 32, 33].map(id);
const missing = id(99);
const base = "/api/v1";
const path = base + "/enrollments";
const subjectsPath = base + "/subjects";
const detail = path + "/" + enrollmentId;
const subjectPath = subjectsPath + "/" + subjectId;
const payload = { studentId, subjectId };
const filterMatches = (row, filters) => Object.entries(filters).every(([key, value]) => row[key] === value);

function enrollment(_id, changes = {}) {
    return { _id, ...payload, isActive: true, __v: 1, ...changes };
}

function setup(t, initial = []) {
    const records = new Map(initial.map(row => [row._id, row]));
    const subjects = new Map([
        [subjectId, { facultyId }], [otherSubject, { facultyId: otherFaculty }],
        [inactiveSubject, { facultyId, isActive: false }], [unassignedSubject, { facultyId: null }]
    ].map(([key, fields]) => [key, {
        _id: key, name: "Test subject", code: "TEST", departmentId, isActive: true, ...fields
    }]));
    const people = new Map([
        [studentId, ROLES.STUDENT], [otherStudent, ROLES.STUDENT], [disabledStudent, ROLES.STUDENT],
        [facultyId, ROLES.FACULTY], [otherFaculty, ROLES.FACULTY], [adminId, ROLES.ADMIN]
    ].map(([key, role]) => [key, {
        _id: key, role, departmentId, isActive: key !== disabledStudent, authVersion: 0,
        fullName: "Test User", email: "person@example.com", passwordHash: "internal"
    }]));
    const departmentRows = new Map([
        [departmentId, { isActive: true }], [otherDepartment, { isActive: true }],
        [inactiveDepartment, { isActive: false }]
    ]);
    const session = {};
    const sessionRequired = actual => assert.equal(actual, session);
    const locks = [];
    const departments = {
        withTransaction: t.mock.fn(async operation => operation(session)),
        lockById: async (key, actual) => {
            sessionRequired(actual);
            locks.push(["department", key]);
            return departmentRows.get(key);
        }
    };
    const subjectRepo = {
        findById: async (key, scope, actual) => {
            if (actual) {
                sessionRequired(actual);
            }
            const row = subjects.get(key);
            return row && filterMatches(row, scope) ? row : null;
        },
        lockById: async (key, actual) => {
            sessionRequired(actual);
            locks.push(["subject", key]);
            return subjects.get(key);
        },
        update: async (key, changes, actual) => {
            sessionRequired(actual);
            return Object.assign(subjects.get(key), changes);
        }
    };
    const users = {
        lockById: async (key, actual) => {
            sessionRequired(actual);
            locks.push(["user", key]);
            return people.get(key);
        },
        findForUpdate: async (key, actual) => {
            sessionRequired(actual);
            return people.get(key);
        },
        update: async (key, changes, invalidate, actual) => {
            sessionRequired(actual);
            return Object.assign(people.get(key), changes);
        }
    };
    function visible(row, auth) {
        if (auth.role === ROLES.ADMIN) {
            return true;
        }
        const subject = subjects.get(row.subjectId);
        return row.isActive && subject?.isActive &&
            (auth.role === ROLES.FACULTY ? subject.facultyId === auth.userId : row.studentId === auth.userId);
    }
    function pageOf(rows, page, limit) {
        const start = (page - 1) * limit;
        return { rows: rows.slice(start, start + limit), total: rows.length };
    }
    const repository = {
        hasPair: t.mock.fn(async (fields, actual) => {
            sessionRequired(actual);
            return [...records.values()].some(row => filterMatches(row, fields));
        }),
        create: t.mock.fn(async (fields, actual) => {
            sessionRequired(actual);
            if ([...records.values()].some(row => row.studentId === fields.studentId && row.subjectId === fields.subjectId)) {
                throw Object.assign(new Error("private database details"), {
                    code: 11000, keyPattern: { studentId: 1, subjectId: 1 }
                });
            }
            const row = enrollment(id(41 + records.size), fields);
            records.set(row._id, row);
            return row;
        }),
        list: async ({ page, limit, ...filters }, auth) =>
            pageOf([...records.values()].filter(row => visible(row, auth) && filterMatches(row, filters)), page, limit),
        findVisibleById: async (key, auth) => {
            const row = records.get(key);
            return row && visible(row, auth) ? row : null;
        },
        findForUpdate: async (key, actual) => {
            sessionRequired(actual);
            return records.get(key);
        },
        updateStatus: t.mock.fn(async (key, isActive, actual) => {
            sessionRequired(actual);
            return Object.assign(records.get(key), { isActive });
        }),
        hasActiveForStudent: async (key, actual) => {
            sessionRequired(actual);
            return [...records.values()].some(row => row.studentId === key && row.isActive);
        },
        hasActiveForSubject: async (key, actual) => {
            sessionRequired(actual);
            return [...records.values()].some(row => row.subjectId === key && row.isActive);
        },
        listStudentSubjects: async (key, { page, limit }) => {
            const rows = [...records.values()].filter(row => visible(row, { role: ROLES.STUDENT, userId: key }))
                .map(row => subjects.get(row.subjectId));
            const result = pageOf(rows, page, limit);
            return { subjects: result.rows, total: result.total };
        },
        findStudentSubject: async (student, key) =>
            [...records.values()].some(row => row.subjectId === key &&
                visible(row, { role: ROLES.STUDENT, userId: student })) ? subjects.get(key) : null,
        listRoster: async (key, scope, { page, limit }) => {
            const row = subjects.get(key);
            if (!row || !filterMatches(row, scope)) {
                return null;
            }
            const students = [...records.values()].filter(row => row.subjectId === key && row.isActive)
                .map(row => people.get(row.studentId))
                .filter(person => person?.isActive && person.role === ROLES.STUDENT);
            return pageOf(students, page, limit);
        }
    };
    const authService = {
        authenticate: async token => {
            const person = people.get(token.split(".")[0]);
            if (!person?.isActive) {
                throw invalidAccessToken();
            }
            return { identity: { role: person.role, userId: person._id, departmentId: person.departmentId } };
        }
    };
    const config = { NODE_ENV: "test", LOG_LEVEL: "silent" };
    const client = request(createApp({
        config,
        logger: createLogger(config),
        database: { isReady: async () => true },
        authRuntime: {
            authService,
            authenticate: createAuthenticate(authService),
            rateLimitService: {},
            isReady: async () => true,
            enrollmentService: createEnrollmentService({ repository, departments, subjects: subjectRepo, users }),
            subjectService: createSubjectService({ repository: subjectRepo, departments, users, enrollments: repository }),
            userManagementService: createManagedUserService({ repository: users, departments, enrollments: repository })
        }
    }));
    return {
        client, subjects, people, records, repository, locks, departments, session,
        call: (method, target, who = adminId) => client[method](target).auth(who + ".jwt.token", { type: "bearer" })
    };
}

async function expectError(request, status, code) {
    const response = await request.expect(status);
    assert.equal(response.body.error.code, code);
}

test("ADMIN enrolls an eligible student in an unassigned subject under all shared guards", async t => {
    const { call, locks } = setup(t);
    const response = await call("post", path).send({ studentId, subjectId: unassignedSubject }).expect(201);
    const created = response.body.data.enrollment;
    assert.deepEqual(created, { id: created.id, studentId, subjectId: unassignedSubject, isActive: true });
    assert.equal(response.headers["x-request-id"], response.body.requestId);
    assert.deepEqual(locks, [["department", departmentId], ["subject", unassignedSubject], ["user", studentId]]);
});

test("creation rejects inactive or active duplicates, invalid input and ineligible dependencies", async t => {
    const { call, subjects, people, records } = setup(t, [enrollment(enrollmentId)]);
    for (const active of [true, false]) {
        records.get(enrollmentId).isActive = active;
        await expectError(call("post", path).send(payload), 409, "ENROLLMENT_CONFLICT");
    }
    subjects.get(subjectId).isActive = false;
    await expectError(call("post", path).send(payload), 409, "ENROLLMENT_CONFLICT");
    subjects.get(subjectId).isActive = true;
    for (const changes of [{ extra: true }, { studentId: "bad" }, { isActive: true }]) {
        await expectError(call("post", path).send({ ...payload, ...changes }), 400, "INVALID_ENROLLMENT_INPUT");
    }
    await expectError(call("post", path).send({ ...payload, studentId: missing }), 404, "STUDENT_NOT_FOUND");
    await expectError(call("post", path).send({ ...payload, subjectId: missing }), 404, "SUBJECT_NOT_FOUND");
    await expectError(call("post", path).send({ ...payload, subjectId: inactiveSubject }), 409, "SUBJECT_INACTIVE");
    people.get(otherStudent).departmentId = otherDepartment;
    for (const key of [adminId, facultyId, disabledStudent, otherStudent]) {
        await expectError(call("post", path).send({ ...payload, studentId: key }), 409, "STUDENT_INELIGIBLE");
    }
    subjects.get(unassignedSubject).departmentId = inactiveDepartment;
    await expectError(call("post", path).send({ ...payload, subjectId: unassignedSubject }), 409, "DEPARTMENT_INACTIVE");
});

test("database compound unique-index conflicts are sanitized even after a clear precheck", async t => {
    const { call, repository } = setup(t, [enrollment(enrollmentId)]);
    repository.hasPair.mock.mockImplementation(async () => false);
    await expectError(call("post", path).send(payload), 409, "ENROLLMENT_CONFLICT");
    assert.equal(repository.create.mock.callCount(), 1);
});

test("retried transactions re-read eligibility and fail if a subject became inactive", async t => {
    const { call, departments, subjects, repository, session } = setup(t);
    const conflict = new Error("simulated transient write conflict");
    repository.create.mock.mockImplementation(async () => {
        throw conflict;
    });
    departments.withTransaction.mock.mockImplementation(async callback => {
        await assert.rejects(callback(session), error => error === conflict);
        subjects.get(subjectId).isActive = false;
        return callback(session);
    });
    await expectError(call("post", path).send(payload), 409, "SUBJECT_INACTIVE");
    assert.equal(repository.hasPair.mock.callCount(), 2);
    assert.equal(repository.create.mock.callCount(), 1);
});
test("ADMIN can paginate and retrieve inactive enrollments by filters or ID", async t => {
    const { call } = setup(t, [
        enrollment(enrollmentId), enrollment(otherEnrollment, { studentId: otherStudent }),
        enrollment(inactiveEnrollment, { subjectId: otherSubject, isActive: false })
    ]);
    const all = await call("get", path).expect(200);
    assert.equal(all.body.data.pagination.total, 3);
    const filtered = await call("get", path).query({ studentId, page: 2, limit: 1 }).expect(200);
    assert.deepEqual(filtered.body.data.enrollments.map(row => row.id), [inactiveEnrollment]);
    assert.deepEqual(filtered.body.data.pagination, { page: 2, limit: 1, total: 2, totalPages: 2 });
    const inactive = await call("get", path).query({ subjectId: otherSubject, isActive: false }).expect(200);
    assert.equal(inactive.body.data.enrollments[0].id, inactiveEnrollment);
    await call("get", path + "/" + inactiveEnrollment).expect(200);
    await expectError(call("get", path + "/" + missing), 404, "ENROLLMENT_NOT_FOUND");
    await expectError(call("get", path + "/%ZZ"), 400, "INVALID_ENROLLMENT_ID");
    for (const query of ["page=0", "limit=101", "studentId=bad", "isActive=1", "isActive=true&isActive=false", "extra=true"]) {
        await expectError(call("get", path + "?" + query), 400, "INVALID_ENROLLMENT_INPUT");
    }
});

test("faculty and student reads are scoped and reject conflicting filters", async t => {
    const { call } = setup(t, [
        enrollment(enrollmentId), enrollment(otherEnrollment, { studentId: otherStudent, subjectId: otherSubject }),
        enrollment(inactiveEnrollment, { subjectId: inactiveSubject })
    ]);
    for (const actor of [facultyId, studentId]) {
        const response = await call("get", path, actor).expect(200);
        assert.deepEqual(response.body.data.enrollments.map(row => row.id), [enrollmentId]);
        await call("get", detail, actor).expect(200);
        await expectError(call("get", path + "/" + otherEnrollment, actor), 404, "ENROLLMENT_NOT_FOUND");
        await expectError(call("get", path, actor).query({ isActive: false }), 403, "ENROLLMENT_FILTER_FORBIDDEN");
    }
    await expectError(call("get", path, facultyId).query({ subjectId: otherSubject }), 403, "ENROLLMENT_FILTER_FORBIDDEN");
    await expectError(call("get", path, studentId).query({ studentId: otherStudent }), 403, "ENROLLMENT_FILTER_FORBIDDEN");
    await call("get", path, facultyId).query({ subjectId }).expect(200);
});

test("student subject ownership is removed by deactivation and restored by valid reactivation", async t => {
    const { call, repository, locks } = setup(t, [
        enrollment(enrollmentId), enrollment(otherEnrollment, { studentId: otherStudent, subjectId: otherSubject })
    ]);
    const list = await call("get", subjectsPath, studentId).expect(200);
    assert.deepEqual(list.body.data.subjects.map(row => row.id), [subjectId]);
    await call("get", subjectPath, studentId).expect(200);
    await expectError(call("get", subjectsPath + "/" + otherSubject, studentId), 404, "SUBJECT_NOT_FOUND");
    await expectError(call("get", subjectsPath, studentId).query({ isActive: false }), 403, "SUBJECT_FILTER_FORBIDDEN");
    await expectError(call("get", subjectsPath, studentId).query({ departmentId: otherDepartment }), 403, "SUBJECT_FILTER_FORBIDDEN");
    for (const [method, url] of [["delete", detail], ["patch", detail + "/status"]]) {
        const response = await call(method, url).send({ isActive: false }).expect(200);
        assert.equal(response.body.data.enrollment.isActive, false);
    }
    assert.equal(repository.updateStatus.mock.callCount(), 1);
    await call("get", subjectPath, studentId).expect("Cache-Control", "no-store").expect(404);
    await call("get", detail, studentId).expect(404);
    await call("patch", detail + "/status").send({ isActive: true }).expect(200);
    assert.deepEqual(locks, [["department", departmentId], ["subject", subjectId], ["user", studentId]]);
    await call("get", subjectPath, studentId).expect(200);
});

test("reactivation validates dependencies, and status payloads cannot change references", async t => {
    const { call, people, subjects, repository } = setup(t, [enrollment(enrollmentId, { isActive: false })]);
    const url = detail + "/status";
    for (const body of [{}, { isActive: "true" }, { isActive: false, subjectId }, { isActive: true, studentId }]) {
        await expectError(call("patch", url).send(body), 400, "INVALID_ENROLLMENT_INPUT");
    }
    people.get(studentId).isActive = false;
    await expectError(call("patch", url).send({ isActive: true }), 409, "STUDENT_INELIGIBLE");
    people.get(studentId).isActive = true;
    subjects.get(subjectId).isActive = false;
    await expectError(call("patch", url).send({ isActive: true }), 409, "SUBJECT_INACTIVE");
    assert.equal(repository.updateStatus.mock.callCount(), 0);
});

test("faculty roster pages contain only active enrolled students and follow reassignment", async t => {
    const { call } = setup(t, [
        enrollment(enrollmentId), enrollment(otherEnrollment, { studentId: disabledStudent }),
        enrollment(inactiveEnrollment, { studentId: otherStudent, isActive: false })
    ]);
    const url = subjectPath + "/students";
    for (const actor of [adminId, facultyId]) {
        const response = await call("get", url, actor).query({ page: 1, limit: 1 }).expect(200);
        assert.deepEqual(response.body.data, {
            students: [{ id: studentId, fullName: "Test User", email: "person@example.com", role: ROLES.STUDENT, departmentId }],
            pagination: { page: 1, limit: 1, total: 1, totalPages: 1 }
        });
    }
    await call("get", url, studentId).expect(403);
    await expectError(call("get", url, otherFaculty), 404, "SUBJECT_NOT_FOUND");
    await expectError(call("get", subjectsPath + "/" + unassignedSubject + "/students", facultyId), 404, "SUBJECT_NOT_FOUND");
    await call("patch", subjectPath + "/faculty").send({ facultyId: otherFaculty }).expect(200);
    await call("get", url, facultyId).expect(404);
    await call("get", detail, facultyId).expect(404);
    await call("get", url, otherFaculty).expect(200);
    await call("get", detail, otherFaculty).expect(200);
});

test("role-level RBAC protects enrollment mutations and every endpoint requires authentication", async t => {
    const { client, call } = setup(t);
    for (const [method, url] of [
        ["get", path], ["get", detail], ["get", subjectPath + "/students"],
        ["post", path], ["patch", detail + "/status"], ["delete", detail]
    ]) {
        await client[method](url).expect(401);
        if (method !== "get") {
            for (const actor of [facultyId, studentId]) {
                await call(method, url, actor).set("X-Role", ROLES.ADMIN).expect(403);
            }
        }
    }
});

test("active enrollments block both subject deactivation paths and all conflicting student edits", async t => {
    const { call, records } = setup(t, [enrollment(enrollmentId)]);
    await expectError(call("delete", subjectPath), 409, "SUBJECT_HAS_ACTIVE_ENROLLMENTS");
    await expectError(call("patch", subjectPath).send({ isActive: false }), 409, "SUBJECT_HAS_ACTIVE_ENROLLMENTS");
    const user = base + "/users/" + studentId;
    for (const [suffix, changes] of [
        ["/role", { role: ROLES.FACULTY }], ["/status", { isActive: false }], ["", { departmentId: otherDepartment }]
    ]) {
        await expectError(call("patch", user + suffix).send(changes), 409, "STUDENT_HAS_ACTIVE_ENROLLMENTS");
    }
    await call("patch", subjectPath + "/faculty").send({ facultyId: null }).expect(200);
    await call("delete", detail).expect(200);
    await call("delete", subjectPath).expect(200);
    await call("patch", user + "/status").send({ isActive: false }).expect(200);
    assert.equal(records.get(enrollmentId).studentId, studentId);
    assert.equal(records.get(enrollmentId).subjectId, subjectId);
});
