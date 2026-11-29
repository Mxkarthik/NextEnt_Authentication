
import { createHash } from "node:crypto";
import { AppError } from "../errors/AppError.js";


const IP_LIMIT = 60;

const IP_WINDOW_MS = 60 * 1000;

const ACCOUNT_LIMIT = 10;

const ACCOUNT_WINDOW_MS = 15 * 60 * 1000;


const CONSUME_SCRIPT = `
    local count = redis.call("INCR", KEYS[1])

    if count == 1
        or redis.call("PTTL", KEYS[1]) < 0 then

        redis.call("PEXPIRE", KEYS[1], ARGV[1])
    end

    return {
        count,
        redis.call("PTTL", KEYS[1])
    }
`;


function hashIdentifier(value) {

    return createHash("sha256")

        .update(value, "utf8")

        .digest("hex");
}


function securityUnavailable() {

    return new AppError(

        503,

        "SECURITY_SERVICE_UNAVAILABLE",

        "Authentication temporarily unavailable"
    );
}


export function createRateLimitService(redis) {

    async function consume(
        dimension,
        identifier,
        limit,
        windowMs
    ) {

        const digest = hashIdentifier(identifier);

        const key =
            `nextent:login:v1:${dimension}:${digest}`;

        try {

            const result = await redis.evalScript(

                CONSUME_SCRIPT,

                {

                    keys: [key],

                    arguments: [
                        String(windowMs)
                    ]
                }
            );

            if (
                !Array.isArray(result) ||
                result.length !== 2
            ) {

                throw new Error("Invalid Redis response");
            }

            const [count, ttl] = result;

            if (

                !Number.isSafeInteger(count) ||

                count < 1 ||

                !Number.isSafeInteger(ttl) ||

                ttl < 0

            ) {

                throw new Error("Invalid rate limit state");
            }

            return {

                allowed: count <= limit,

                retryAfter: Math.max(

                    1,

                    Math.ceil(ttl / 1000)
                )
            };

        } catch {

            throw securityUnavailable();
        }
    }


    async function checkIp(ip) {

        if (
            typeof ip !== "string" ||
            ip.length === 0
        ) {

            throw securityUnavailable();
        }

        return consume(

            "ip",

            ip,

            IP_LIMIT,

            IP_WINDOW_MS
        );
    }


    async function checkAccount(email) {

        if (
            typeof email !== "string" ||
            email.trim().length === 0
        ) {

            throw securityUnavailable();
        }

        return consume(

            "account",

            email.trim().toLowerCase(),

            ACCOUNT_LIMIT,

            ACCOUNT_WINDOW_MS
        );
    }


    return Object.freeze({

        checkIp,

        checkAccount
    });
}
