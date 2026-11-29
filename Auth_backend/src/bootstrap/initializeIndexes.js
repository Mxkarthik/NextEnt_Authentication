
export async function initializeIndexes(models, logger) {

    for (const model of models) {

        try {

            await model.createIndexes();

            logger.info({
                event: "DATABASE_INDEXES_INITIALIZED",
                model: model.modelName
            }, "Database indexes initialized");

        } catch {

            logger.error({
                event: "DATABASE_INDEX_INITIALIZATION_FAILED",
                model: model.modelName
            }, "Database index initialization failed");

            throw new Error(
                "Database index initialization failed"
            );
        }
    }
}
