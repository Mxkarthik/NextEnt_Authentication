export function createSubjectController(service) {
    function respond(req, res, data, status = 200) {
        return res.status(status)
            .json({ success: true, data, requestId: req.id });
    }

    return Object.freeze({
        create: async (req, res) =>
            respond(req, res, { subject: await service.create(req.body) }, 201),
        list: async (req, res) =>
            respond(req, res, await service.list(req.query, req.auth)),
        get: async (req, res) =>
            respond(req, res, { subject: await service.get(req.params.id, req.auth) }),
        listStudents: async (req, res) =>
            respond(req, res, await service.listStudents(req.params.id, req.query, req.auth)),
        update: async (req, res) =>
            respond(req, res, { subject: await service.update(req.params.id, req.body) }),
        assignFaculty: async (req, res) =>
            respond(req, res, { subject: await service.assignFaculty(req.params.id, req.body) }),
        deactivate: async (req, res) =>
            respond(req, res, { subject: await service.deactivate(req.params.id) })
    });
}
