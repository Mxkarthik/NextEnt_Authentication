import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { ROLES } from "../../src/core/security/roles.js";
import { createDepartmentModel } from "../../src/models/department.model.js";
import { createDepartmentRepository } from "../../src/modules/departments/department.repository.js";

const id = "507f1f77bcf86cd799439011";
const projection = "_id name code description isActive createdAt updatedAt";

function mockQuery(t, result) {
    const query = {
        select: t.mock.fn(() => query),
        sort: t.mock.fn(() => query),
        skip: t.mock.fn(() => query),
        limit: t.mock.fn(() => query),
        session: t.mock.fn(() => query),
        lean: t.mock.fn(() => query),
        exec: t.mock.fn(async () => result)
    };
    return query;
}

test("lists safe fields with stable pagination and the same filter for the count", async t => {
    const rows = [{ _id: id }];
    const query = mockQuery(t, rows);
    const count = mockQuery(t, 3);
    const Department = {
        find: t.mock.fn(() => query),
        countDocuments: t.mock.fn(() => count)
    };
    const repository = createDepartmentRepository(Department);

    assert.deepEqual(await repository.list({ page: 2, limit: 2, isActive: false }), {
        departments: rows,
        total: 3
    });
    assert.deepEqual(Department.find.mock.calls[0].arguments, [{ isActive: false }]);
    assert.deepEqual(Department.countDocuments.mock.calls[0].arguments, [{ isActive: false }]);
    assert.deepEqual(query.select.mock.calls[0].arguments, [projection]);
    assert.deepEqual(query.sort.mock.calls[0].arguments, [{ _id: 1 }]);
    assert.deepEqual(query.skip.mock.calls[0].arguments, [2]);
    assert.deepEqual(query.limit.mock.calls[0].arguments, [2]);

    await repository.list({ page: 1, limit: 20 });
    assert.deepEqual(Department.find.mock.calls[1].arguments, [{}]);
});

test("reads one department safely and validates atomic updates", async t => {
    const department = { _id: id, name: "Computer Science" };
    const read = mockQuery(t, department);
    const write = mockQuery(t, department);
    const Department = {
        findById: t.mock.fn(() => read),
        findByIdAndUpdate: t.mock.fn(() => write)
    };
    const repository = createDepartmentRepository(Department);

    assert.equal(await repository.findById(id), department);
    assert.deepEqual(Department.findById.mock.calls[0].arguments, [id]);
    assert.equal(await repository.updateById(id, { isActive: false }), department);
    assert.deepEqual(Department.findByIdAndUpdate.mock.calls[0].arguments, [
        id,
        { $set: { isActive: false } },
        { returnDocument: "after", runValidators: true }
    ]);
    assert.deepEqual(read.select.mock.calls[0].arguments, [projection]);
    assert.deepEqual(write.select.mock.calls[0].arguments, [projection]);
});

test("checks only active faculty and students assigned to the department", async t => {
    const exists = mockQuery(t, { _id: id });
    const session = {};
    const User = { exists: t.mock.fn(() => exists) };
    const repository = createDepartmentRepository({}, User);

    assert.equal(await repository.hasActiveMembers(id, session), true);
    assert.deepEqual(exists.session.mock.calls[0].arguments, [session]);
    assert.deepEqual(User.exists.mock.calls[0].arguments, [{
        departmentId: id,
        isActive: true,
        role: { $in: [ROLES.FACULTY, ROLES.STUDENT] }
    }]);

    User.exists.mock.mockImplementation(() => mockQuery(t, null));
    assert.equal(await repository.hasActiveMembers(id), false);
});

test("the shared department guard issues an actual transactional write without touching timestamps", async t => {
    const connection = mongoose.createConnection();
    t.after(() => connection.destroy());
    const Department = createDepartmentModel(connection);
    const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017");
    const session = client.startSession();
    t.after(() => session.endSession());
    const row = { _id: id, isActive: true };
    const write = t.mock.method(Department.collection, "findOneAndUpdate", async () => row);
    const transaction = t.mock.method(connection, "transaction", async operation => operation(session));
    const repository = createDepartmentRepository(Department, {});

    assert.equal(await repository.withTransaction(tx => repository.lockById(id, tx)), row);
    const [, options] = transaction.mock.calls[0].arguments;
    assert.deepEqual(options, {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary"
    });
    const [filter, update, writeOptions] = write.mock.calls[0].arguments;
    assert.equal(filter._id.toString(), id);
    assert.deepEqual(update, { $inc: { __v: 1 } });
    assert.equal(writeOptions.session, session);
});

test("Mongoose runs validators and code normalization before an atomic update", async t => {
    const connection = mongoose.createConnection();
    t.after(() => connection.destroy());
    const Department = createDepartmentModel(connection);
    const row = { _id: id, code: "CS_M" };
    const write = t.mock.method(Department.collection, "findOneAndUpdate", async () => row);
    const repository = createDepartmentRepository(Department);

    await assert.rejects(repository.updateById(id, { name: "x" }), { name: "ValidationError" });
    assert.equal(write.mock.callCount(), 0);

    assert.deepEqual(await repository.updateById(id, { code: " cs_m " }), row);
    const [filter, update] = write.mock.calls[0].arguments;
    assert.equal(filter._id.toString(), id);
    assert.equal(update.$set.code, "CS_M");
    assert.ok(update.$set.updatedAt instanceof Date);
});
