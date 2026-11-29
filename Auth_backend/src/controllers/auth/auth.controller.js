
export function createAuthController(authService) {

    async function login(req, res, next) {

        try {

            const result =
                await authService.login(req.body);

            return res.status(200).json({

                success: true,

                data: result,

                requestId: req.id
            });

        } catch (error) {

            next(error);
        }
    }


    return Object.freeze({

        login
    });
}
