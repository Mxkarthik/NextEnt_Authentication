import mongoose from "mongoose";

const { Schema } = mongoose;

const departmentSchema = new Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 100
    },
    code: {
        type: String,
        required: true,
        trim: true,
        set: value => typeof value === "string"
            ? value.replace(/[a-z]/g, letter => letter.toUpperCase())
            : value,
        minlength: 2,
        maxlength: 20,
        match: /^[A-Z0-9_-]+$/
    },
    description: {
        type: String,
        trim: true,
        maxlength: 500
    },
    isActive: {
        type: Boolean,
        required: true,
        default: true
    }
}, {
    collection: "departments",
    timestamps: true,
    autoCreate: false,
    strict: "throw",
    bufferCommands: false,
    optimisticConcurrency: true,
    toJSON: {
        transform(doc, ret) {
            delete ret.__v;
            return ret;
        }
    }
});

departmentSchema.index(
    { code: 1 },
    { unique: true, name: "unique_department_code" }
);
departmentSchema.index(
    { isActive: 1, _id: 1 },
    { name: "departments_by_active_state" }
);

export function createDepartmentModel(connection) {
    return connection.models.Department ||
        connection.model("Department", departmentSchema);
}
