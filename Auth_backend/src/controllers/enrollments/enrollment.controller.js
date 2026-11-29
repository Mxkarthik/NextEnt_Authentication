export function createEnrollmentController(service) {
    function respond(req, res, data, status = 200) {
        return res.status(status)
            .json({ success: true, data, requestId: req.id });
    }

    return Object.freeze({
        create: async (req, res) =>
            respond(req, res, { enrollment: await service.create(req.body) }, 201),
        list: async (req, res) => respond(req, res, await service.list(req.query, req.auth)),
        get: async (req, res) =>
            respond(req, res, { enrollment: await service.get(req.params.id, req.auth) }),
        changeStatus: async (req, res) =>
            respond(req, res, { enrollment: await service.changeStatus(req.params.id, req.body) }),
        deactivate: async (req, res) =>
            respond(req, res, { enrollment: await service.deactivate(req.params.id) })
    });
}
