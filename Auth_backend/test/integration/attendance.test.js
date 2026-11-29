import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { createLogger } from "../../src/config/logger.js";
import { ROLES } from "../../src/core/security/roles.js";
import { invalidAccessToken } from "../../src/core/security/token.service.js";
import { createAuthenticate } from "../../src/middleware/authenticate.js";
import { createAttendanceService } from "../../src/modules/attendance/attendance.service.js";
import { createEnrollmentService } from "../../src/modules/enrollments/enrollment.service.js";
import { createSubjectService } from "../../src/modules/subjects/subject.service.js";

const id = n => n.toString(16).padStart(24, "0");
const [studentId, otherStudent, facultyId, otherFaculty, adminId] = [1, 2, 3, 4, 5].map(id);
const [subjectId, otherSubject, unassigned, inactiveSubject] = [11, 12, 13, 14].map(id);
const [departmentId, otherDepartment, enrollmentId] = [21, 22, 23].map(id);
const [recordId, otherRecord, foreignRecord, inactiveRecord] = [31, 32, 33, 34].map(id);
const missingId = id(99);
const path = "/api/v1/attendance";
const detail = path + "/" + recordId;
const payload = { studentId, subjectId, date: "2026-11-29", status: "PRESENT" };
const matches = (row, filters) => Object.entries(filters).every(([key, value]) => row[key] === value);

function record(_id, fields = {}) {
    return { _id, ...payload, markedBy: facultyId, updatedBy: facultyId, enrollmentId, __v: 1, ...fields };
}

function setup(t, initial = []) {
    const rows = new Map(initial.map(row => [row._id, row]));
    const subjects = new Map([
        [subjectId, { facultyId }], [otherSubject, { facultyId: otherFaculty }],
        [unassigned, { facultyId: null }], [inactiveSubject, { facultyId, isActive: false }]
    ].map(([key, fields]) => [key, { _id: key, departmentId, isActive: true, ...fields }]));
    const people = new Map([
        [studentId, ROLES.STUDENT], [otherStudent, ROLES.STUDENT], [facultyId, ROLES.FACULTY],
        [otherFaculty, ROLES.FACULTY], [adminId, ROLES.ADMIN]
    ].map(([key, role]) => [key, { role, departmentId, isActive: true, authVersion: 0 }]));
    const enrollment = { _id: enrollmentId, studentId, subjectId, isActive: true };
    const department = { isActive: true };
    const session = {};
    const checkSession = actual => assert.equal(actual, session);
    const locks = [];
    const departments = {
        withTransaction: t.mock.fn(async operation => operation(session)),
        lockById: async (key, actual) => {
            checkSession(actual);
            locks.push(["department", key]);
            return key === departmentId ? department : null;
        }
    };
    const subjectRepo = {
        findById: async (key, scope, actual) => {
            if (actual) checkSession(actual);
            const subject = subjects.get(key);
            return subject && matches(subject, scope) ? subject : null;
        },
        lockById: async (key, actual) => {
            checkSession(actual);
            locks.push(["subject", key]);
            return subjects.get(key);
        },
        update: async (key, changes, actual) => {
            checkSession(actual);
            return Object.assign(subjects.get(key), changes);
        }
    };
    const users = {
        lockById: async (key, actual) => {
            checkSession(actual);
            locks.push(["user", key]);
            return people.get(key);
        }
    };
    const enrollments = {
        lockByPair: async (student, subject, actual) => {
            checkSession(actual);
            locks.push(["enrollment", student, subject]);
            return matches(enrollment, { studentId: student, subjectId: subject }) ? enrollment : null;
        },
        findForUpdate: async (key, actual) => {
            checkSession(actual);
            return key === enrollmentId ? enrollment : null;
        },
        updateStatus: async (key, isActive, actual) => {
            checkSession(actual);
            assert.equal(key, enrollmentId);
            return Object.assign(enrollment, { isActive });
        },
        hasActiveForSubject: async (key, actual) => {
            checkSession(actual);
            return enrollment.isActive && enrollment.subjectId === key;
        }
    };
    function visible(row, auth) {
        if (auth.role === ROLES.ADMIN) return true;
        if (auth.role === ROLES.STUDENT) return row.studentId === auth.userId;
        const subject = subjects.get(row.subjectId);
        return subject?.isActive && subject.facultyId === auth.userId;
    }
    const repository = {
        create: t.mock.fn(async (fields, actual) => {
            checkSession(actual);
            const { studentId, subjectId, date } = fields;
            if ([...rows.values()].some(row => matches(row, { studentId, subjectId, date }))) {
                throw Object.assign(new Error("private duplicate-index data"), {
                    code: 11000, keyPattern: { subjectId: 1, studentId: 1, date: 1 }
                });
            }
            const row = record(id(51 + rows.size), fields);
            rows.set(row._id, row);
            return row;
        }),
        list: async ({ page, limit, fromDate, toDate, ...filters }, auth) => {
            const matching = [...rows.values()].filter(row => visible(row, auth) && matches(row, filters) &&
                (!fromDate || row.date >= fromDate) && (!toDate || row.date <= toDate))
                .sort((a, b) => b.date.localeCompare(a.date) || a._id.localeCompare(b._id));
            return { rows: matching.slice((page - 1) * limit, page * limit), total: matching.length };
        },
        findVisibleById: async (key, auth) => {
            const row = rows.get(key);
            return row && visible(row, auth) ? row : null;
        },
        findForUpdate: async (key, actual) => {
            checkSession(actual);
            return rows.get(key);
        },
        correct: t.mock.fn(async (key, status, updatedBy, actual) => {
            checkSession(actual);
            return Object.assign(rows.get(key), { status, updatedBy });
        })
    };
    const authService = {
        authenticate: async token => {
            const [key, , version] = token.split(".");
            const person = people.get(key);
            if (!person?.isActive) throw invalidAccessToken();
            return { identity: { role: person.role, userId: key, authVersion: Number(version) } };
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
            attendanceService: createAttendanceService({
                repository, departments, subjects: subjectRepo, users, enrollments,
                now: () => new Date("2026-11-28T18:30:00.000Z")
            }),
            subjectService: createSubjectService({ repository: subjectRepo, departments, users, enrollments }),
            enrollmentService: createEnrollmentService({ repository: enrollments, departments, subjects: subjectRepo, users })
        }
    }));
    return {
        client, rows, subjects, people, enrollment, department, departments, repository, session, locks,
        call: (method, url, who = facultyId, version = 0) =>
            client[method](url).auth(who + ".jwt." + version, { type: "bearer" })
    };
}

async function expectError(call, status, code) {
    const response = await call.expect(status);
    assert.equal(response.body.error.code, code);
}

test("marks present and absent under shared document guards and rejects duplicate index errors", async t => {
    const { call, locks, repository } = setup(t);
    const first = await call("post", path).send(payload).expect(201);
    const row = first.body.data.attendance;
    assert.deepEqual(row, { id: row.id, ...payload, enrollmentId, markedBy: facultyId, updatedBy: facultyId });
    assert.equal(first.body.requestId, first.headers["x-request-id"]);
    assert.deepEqual(locks, [
        ["department", departmentId], ["subject", subjectId], ["user", facultyId], ["user", studentId],
        ["enrollment", studentId, subjectId]
    ]);
    await expectError(call("post", path).send({ ...payload, status: "ABSENT" }), 409, "ATTENDANCE_ALREADY_MARKED");
    assert.equal(repository.create.mock.callCount(), 2);
    const second = await call("post", path).send({ ...payload, date: "2026-11-28", status: "ABSENT" }).expect(201);
    assert.equal(second.body.data.attendance.status, "ABSENT");
    assert.equal((await call("get", path + "/" + row.id).expect(200)).body.data.attendance.status, "PRESENT");
});

test("mark rejects invalid input, server-owned fields and dates ahead of the college date", async t => {
    const { call, departments } = setup(t);
    for (const changes of [
        { date: "2026-02-29" }, { date: "29-11-2026" }, { studentId: "invalid" }, { subjectId: "invalid" },
        { status: "LATE" }, { markedBy: otherFaculty }, { updatedBy: otherFaculty }, { enrollmentId }, { extra: true }
    ]) {
        await expectError(call("post", path).send({ ...payload, ...changes }), 400, "INVALID_ATTENDANCE_INPUT");
    }
    await expectError(call("post", path).send({ ...payload, date: "2026-11-30" }), 400, "ATTENDANCE_FUTURE_DATE");
    assert.equal(departments.withTransaction.mock.callCount(), 0);
});

test("mark rejects unowned subjects and missing or ineligible dependency records", async t => {
    const { call, people, enrollment, department, repository } = setup(t);
    for (const key of [missingId, unassigned, otherSubject]) {
        await expectError(call("post", path).send({ ...payload, subjectId: key }), 404, "SUBJECT_NOT_FOUND");
    }
    await expectError(call("post", path).send({ ...payload, subjectId: inactiveSubject }), 409, "SUBJECT_INACTIVE");
    await expectError(call("post", path).send({ ...payload, studentId: missingId }), 404, "STUDENT_NOT_FOUND");
    await expectError(call("post", path).send({ ...payload, studentId: otherFaculty }), 409, "STUDENT_INELIGIBLE");
    await expectError(call("post", path).send({ ...payload, studentId: otherStudent }), 409, "ENROLLMENT_REQUIRED");
    people.get(studentId).isActive = false;
    await expectError(call("post", path).send(payload), 409, "STUDENT_INELIGIBLE");
    Object.assign(people.get(studentId), { isActive: true, departmentId: otherDepartment });
    await expectError(call("post", path).send(payload), 409, "STUDENT_INELIGIBLE");
    people.get(studentId).departmentId = departmentId;
    enrollment.isActive = false;
    await expectError(call("post", path).send(payload), 409, "ENROLLMENT_REQUIRED");
    department.isActive = false;
    await expectError(call("post", path).send(payload), 409, "DEPARTMENT_INACTIVE");
    assert.equal(repository.create.mock.callCount(), 0);
});

test("current persisted faculty authentication version is required for writes", async t => {
    const { call, people, repository } = setup(t, [record(recordId)]);
    people.get(facultyId).authVersion = 1;
    await expectError(call("post", path).send(payload), 401, "INVALID_ACCESS_TOKEN");
    await expectError(call("patch", detail).send({ status: "ABSENT" }), 401, "INVALID_ACCESS_TOKEN");
    assert.equal(repository.correct.mock.callCount(), 0);
    await call("patch", detail, facultyId, 1).send({ status: "ABSENT" }).expect(200);
});

test("pagination, date filters, and admin, faculty and student ownership are enforced", async t => {
    const { call } = setup(t, [
        record(recordId), record(otherRecord, { studentId: otherStudent, date: "2026-11-28", status: "ABSENT" }),
        record(foreignRecord, { subjectId: otherSubject }), record(inactiveRecord, { subjectId: inactiveSubject })
    ]);
    const admin = await call("get", path, adminId).expect(200);
    assert.equal(admin.body.data.pagination.total, 4);
    const page = await call("get", path, adminId).query({ subjectId, page: 2, limit: 1 }).expect(200);
    assert.deepEqual(page.body.data.pagination, { page: 2, limit: 1, total: 2, totalPages: 2 });
    assert.equal(page.body.data.attendance[0].id, otherRecord);
    const range = await call("get", path, adminId).query({
        studentId: otherStudent, fromDate: "2026-11-27", toDate: "2026-11-28", status: "ABSENT"
    }).expect(200);
    assert.deepEqual(range.body.data.attendance.map(row => row.id), [otherRecord]);
    const faculty = await call("get", path).expect(200);
    assert.deepEqual(faculty.body.data.attendance.map(row => row.id), [recordId, otherRecord]);
    const student = await call("get", path, studentId).query({ date: "2026-11-29" }).expect(200);
    assert.deepEqual(student.body.data.attendance.map(row => row.id), [recordId, foreignRecord, inactiveRecord]);
    await expectError(call("get", path).query({ subjectId: otherSubject }), 403, "ATTENDANCE_FILTER_FORBIDDEN");
    await expectError(call("get", path, studentId).query({ studentId: otherStudent }), 403, "ATTENDANCE_FILTER_FORBIDDEN");
    await expectError(call("get", path + "/" + foreignRecord), 404, "ATTENDANCE_NOT_FOUND");
    await expectError(call("get", path + "/" + otherRecord, studentId), 404, "ATTENDANCE_NOT_FOUND");
    await call("get", path + "/" + inactiveRecord, studentId).expect(200);
    await call("get", path + "/" + inactiveRecord, adminId).expect(200);
});

test("strict query and ID validation rejects ambiguous ranges, invalid dates and malformed IDs", async t => {
    const { call } = setup(t);
    for (const search of [
        "fromDate=2026-11-29&toDate=2026-11-28", "date=2026-11-28&toDate=2026-11-29", "date=2026-11-31",
        "limit=101", "page=1&page=2", "studentId=bad", "status=LATE", "extra=true"
    ]) {
        await expectError(call("get", path + "?" + search, adminId), 400, "INVALID_ATTENDANCE_INPUT");
    }
    await expectError(call("get", path + "/%ZZ"), 400, "INVALID_ATTENDANCE_ID");
    await expectError(call("get", path + "/" + missingId), 404, "ATTENDANCE_NOT_FOUND");
});

test("correction preserves original marker and uses current owner with idempotent repeats", async t => {
    const { call, repository } = setup(t, [record(recordId)]);
    await call("patch", "/api/v1/subjects/" + subjectId + "/faculty", adminId).send({ facultyId: otherFaculty }).expect(200);
    await expectError(call("patch", detail).send({ status: "ABSENT" }), 404, "ATTENDANCE_NOT_FOUND");
    await expectError(call("get", detail), 404, "ATTENDANCE_NOT_FOUND");
    for (const body of [{ status: "ABSENT", markedBy: otherFaculty }, { status: "ABSENT", date: "2026-11-01" }, { status: "LATE" }]) {
        await expectError(call("patch", detail, otherFaculty).send(body), 400, "INVALID_ATTENDANCE_INPUT");
    }
    for (let attempt = 0; attempt < 2; attempt++) {
        const changed = await call("patch", detail, otherFaculty).send({ status: "ABSENT" }).expect(200);
        assert.deepEqual(changed.body.data.attendance, {
            id: recordId, ...payload, status: "ABSENT", updatedBy: otherFaculty, markedBy: facultyId, enrollmentId
        });
    }
    assert.equal(repository.correct.mock.callCount(), 1);
});

test("history survives enrollment and subject deactivation while correction becomes unavailable", async t => {
    const { call, rows } = setup(t, [record(recordId)]);
    await call("delete", "/api/v1/enrollments/" + enrollmentId, adminId).expect(200);
    await call("get", detail, studentId).expect(200);
    await call("get", detail).expect(200);
    await expectError(call("patch", detail).send({ status: "ABSENT" }), 409, "ENROLLMENT_REQUIRED");
    await call("delete", "/api/v1/subjects/" + subjectId, adminId).expect(200);
    await call("get", detail, studentId).expect(200);
    await call("get", detail, adminId).expect(200);
    await call("get", detail).expect(404);
    assert.equal(rows.get(recordId).enrollmentId, enrollmentId);
    await call("delete", detail, adminId).expect(404);
});

test("RBAC blocks administrator and student writes and requires authentication for every route", async t => {
    const { call, client } = setup(t, [record(recordId)]);
    for (const who of [adminId, studentId]) {
        await expectError(call("post", path, who).send(payload), 403, "FORBIDDEN");
        await expectError(call("patch", detail, who).send({ status: "ABSENT" }), 403, "FORBIDDEN");
    }
    for (const [method, url] of [["get", path], ["get", detail], ["post", path], ["patch", detail]]) {
        await expectError(client[method](url), 401, "INVALID_ACCESS_TOKEN");
    }
});

test("a retried write rechecks enrollment state and unexpected database failures are sanitized", async t => {
    const { call, repository, departments, enrollment, session } = setup(t);
    const conflict = new Error("simulated MongoDB transaction conflict");
    repository.create.mock.mockImplementation(async () => { throw conflict; });
    departments.withTransaction.mock.mockImplementation(async callback => {
        await assert.rejects(callback(session), error => error === conflict);
        enrollment.isActive = false;
        return callback(session);
    });
    await expectError(call("post", path).send(payload), 409, "ENROLLMENT_REQUIRED");
    assert.equal(repository.create.mock.callCount(), 1);
    enrollment.isActive = true;
    departments.withTransaction.mock.mockImplementation(async () => { throw new Error("database secret"); });
    const response = await call("post", path).send(payload).expect(500);
    assert.deepEqual(response.body.error, {
        code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred"
    });
});
