
import { Router } from "express";

import {
    AppError
} from "../../core/errors/AppError.js";

export function createHealthRouter(database) {

    const router = Router();

    router.use((req, res, next) => {

        res.setHeader(
            "Cache-Control",
            "no-store"
        );

        next();
    });

    router.get("/live", (req, res) => {

        return res.status(200).json({

            success: true,

            data: {
                status: "UP"
            },

            requestId: req.id
        });
    });

    router.get("/ready", async (req, res, next) => {

        let ready = false;

        try {

            ready = await database.isReady();

        } catch {

            ready = false;
        }

        if (!ready) {

            return next(
                new AppError(
                    503,
                    "SERVICE_NOT_READY",
                    "Service is temporarily unavailable"
                )
            );
        }

        return res.status(200).json({

            success: true,

            data: {
                status: "READY"
            },

            requestId: req.id
        });
    });

    return router;
}
