
import { z } from "zod";

const envSchema = z.object({

    NODE_ENV: z.enum([
        "development",
        "test",
        "production"
    ]).default("development"),

    PORT: z.coerce.number()
        .int()
        .min(1)
        .max(65535)
        .default(3000),

    MONGODB_URI: z.string()
        .trim()
        .regex(
            /^mongodb(?:\+srv)?:\/\/\S+$/
        ),

    LOG_LEVEL: z.enum([
        "fatal",
        "error",
        "warn",
        "info",
        "debug",
        "trace",
        "silent"
    ]).default("info"),

    BCRYPT_COST: z.coerce.number()
    .int()
    .min(10)
    .max(14)
    .default(12),

    JWT_ACCESS_SECRET: z.string()
    .length(64)
    .regex(/^[a-fA-F0-9]{64}$/),

    REDIS_URL: z.string()
    .refine(value => {
        try {
            const url = new URL(value);

            return (
                ["redis:", "rediss:"].includes(url.protocol) &&
                Boolean(url.hostname)
            );
        } catch {
            return false;
        }
    }, "Invalid Redis connection URL"),

});

export function parseEnv(source) {

    const result = envSchema.safeParse(source);

    if (!result.success) {

        const invalidFields = [
            ...new Set(
                result.error.issues.map(
                    (issue) => issue.path.join(".")
                    || "configuration"
                )
            )
        ];

        throw new Error(
            `Invalid environment configuration: ${
                invalidFields.join(", ")
            }`
        );
    }

    return Object.freeze(result.data);
}
