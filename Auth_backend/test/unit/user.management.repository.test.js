import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { ROLES } from "../../src/core/security/roles.js";
import { createUserModel } from "../../src/models/user.model.js";
import { createManagedUserRepository } from "../../src/modules/users/user.repository.js";
import { createManagedUserService } from "../../src/modules/users/user.service.js";

const id = "507f1f77bcf86cd799439011";
const departmentId = "507f1f77bcf86cd799439012";
const fields = "_id fullName email role departmentId isActive createdAt updatedAt".split(" ");

test("list builds safe MongoDB filters and searches literal text with deterministic pagination", async t => {
    const connection = mongoose.createConnection();
    t.after(() => connection.destroy());
    const User = createUserModel(connection);
    const find = t.mock.method(User.collection, "find", () => ({
        toArray: async () => []
    }));
    const count = t.mock.method(User.collection, "countDocuments", async () => 7);
    const repository = createManagedUserRepository(User);
    assert.deepEqual(await repository.list({
        page: 3, limit: 2, role: ROLES.FACULTY, departmentId, isActive: false, search: "[a].*"
    }), { users: [], total: 7 });

    const [filter, options] = find.mock.calls[0].arguments;
    assert.deepEqual(count.mock.calls[0].arguments[0], filter);
    assert.equal(filter.role, ROLES.FACULTY);
    assert.equal(filter.departmentId.toString(), departmentId);
    assert.equal(filter.isActive, false);
    assert.equal(filter.$or[0].fullName.test("Intro [A].* Course"), true);
    assert.equal(filter.$or[1].email.test("another@example.com"), false);
    assert.deepEqual(options.sort, { _id: 1 });
    assert.equal(options.skip, 4);
    assert.equal(options.limit, 2);
    assert.deepEqual(Object.keys(options.projection), fields);
});

test("Mongoose update validates and sends a single atomic version increment on the supplied session", async t => {
    const connection = mongoose.createConnection();
    t.after(() => connection.destroy());
    const User = createUserModel(connection);
    const row = { _id: id, email: "new@example.com" };
    const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017");
    const session = client.startSession();
    t.after(() => session.endSession());
    const write = t.mock.method(User.collection, "findOneAndUpdate", async () => row);
    const repository = createManagedUserRepository(User);

    await assert.rejects(repository.update(id, { fullName: "x" }, false, session), { name: "ValidationError" });
    assert.equal(write.mock.callCount(), 0);
    assert.equal(await repository.update(id, { email: row.email }, true, session), row);
    const [filter, update, options] = write.mock.calls[0].arguments;
    assert.deepEqual(filter.role, { $in: [ROLES.FACULTY, ROLES.STUDENT] });
    assert.equal(filter._id.toString(), id);
    assert.deepEqual(update.$inc, { authVersion: 1 });
    assert.equal(update.$set.email, row.email);
    assert.equal(options.session, session);
    assert.equal(options.returnDocument, "after");
    assert.deepEqual(Object.keys(options.projection), fields);

    await repository.update(id, { fullName: "Updated Name" }, false, session);
    assert.equal(write.mock.calls[1].arguments[1].$inc, undefined);
});

test("a retried mutation re-reads persisted version and becomes a no-op if the requested change already won", async t => {
    const current = { _id: id, role: ROLES.FACULTY, departmentId, authVersion: 3 };
    const firstSession = {};
    const retrySession = {};
    const conflict = new Error("simulated transient write conflict");
    const repository = {
        findForUpdate: t.mock.fn(async () => ({ ...current })),
        update: t.mock.fn(async () => {
            throw conflict;
        })
    };
    const departments = {
        lockById: t.mock.fn(async () => ({ isActive: true })),
        async withTransaction(operation) {
            await assert.rejects(operation(firstSession), error => error === conflict);
            current.role = ROLES.STUDENT;
            current.authVersion++;
            return operation(retrySession);
        }
    };

    const service = createManagedUserService({
        repository, departments, subjects: { hasActiveForFaculty: async () => false }
    });
    const response = await service.changeRole(id, { role: ROLES.STUDENT });
    assert.equal(response.role, ROLES.STUDENT);
    assert.deepEqual(repository.findForUpdate.mock.calls.map(call => call.arguments), [
        [id, firstSession], [id, retrySession]
    ]);
    assert.deepEqual(departments.lockById.mock.calls[0].arguments, [departmentId, firstSession]);
    assert.equal(repository.update.mock.callCount(), 1);
    assert.equal(current.authVersion, 4);
    assert.equal(Object.hasOwn(response, "authVersion"), false);
});
