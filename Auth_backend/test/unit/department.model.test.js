import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createDepartmentModel } from "../../src/models/department.model.js";

const connection = mongoose.createConnection();
const Department = createDepartmentModel(connection);

test("registers a connection-scoped Department model and normalizes a valid record", async () => {
    assert.equal(Department, createDepartmentModel(connection));
    assert.equal(Department.collection.name, "departments");
    assert.equal(Department.schema.options.timestamps, true);

    const department = new Department({
        name: "  Computer Science  ",
        code: "  cs_m-2  ",
        description: "  Test department  ",
        __v: 0
    });
    await department.validate();
    assert.ok(department._id instanceof mongoose.Types.ObjectId);
    assert.equal(department.name, "Computer Science");
    assert.equal(department.code, "CS_M-2");
    assert.equal(department.description, "Test department");
    assert.equal(department.isActive, true);
    assert.equal(Object.hasOwn(department.toJSON(), "__v"), false);
});

test("requires department name and code and rejects blank values", async () => {
    const missing = new Department({});
    await assert.rejects(missing.validate(), {
        name: "ValidationError"
    });
    const blank = new Department({ name: " ", code: " " });
    await assert.rejects(blank.validate(), error =>
        error.errors.name.kind === "required" && error.errors.code.kind === "required"
    );
});

test("rejects invalid field lengths, code characters and unknown fields", async () => {
    const invalid = new Department({
        name: "X",
        code: "X!".repeat(11),
        description: "x".repeat(501)
    });
    await assert.rejects(invalid.validate(), error =>
        Boolean(error.errors.name && error.errors.code && error.errors.description)
    );
    await assert.rejects(new Department({ name: "Test", code: "aß" }).validate(), {
        name: "ValidationError"
    });
    assert.throws(() => new Department({
        name: "Test",
        code: "CS",
        unexpected: true
    }), { name: "StrictModeError" });
});

test("declares global code uniqueness and a filtered listing index", () => {
    const indexes = Object.fromEntries(
        Department.schema.indexes().map(([keys, options]) => [options.name, { keys, options }])
    );
    const unique = indexes.unique_department_code;
    assert.deepEqual(unique.keys, { code: 1 });
    assert.equal(unique.options.unique, true);
    assert.equal(unique.options.sparse, undefined);
    assert.equal(unique.options.partialFilterExpression, undefined);
    assert.deepEqual(indexes.departments_by_active_state.keys, { isActive: 1, _id: 1 });
});
