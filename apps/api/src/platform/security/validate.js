import { z } from 'zod';

/**
 * Express middleware to validate request data against Zod schemas.
 * Usage: router.post('/route', validate({ body: myZodSchema }), handler)
 */
export const validate = (schema) => {
    return (req, res, next) => {
        try {
            if (schema.body) {
                req.body = schema.body.parse(req.body);
            }
            if (schema.query) {
                req.query = schema.query.parse(req.query);
            }
            if (schema.params) {
                req.params = schema.params.parse(req.params);
            }
            next();
        } catch (err) {
            if (err instanceof z.ZodError) {
                // Log structured error for debugging without exposing stack traces
                return res.status(400).json({
                    error: 'Validation failed',
                    details: err.issues.map(e => ({ path: e.path.join('.'), message: e.message }))
                });
            }
            next(err);
        }
    };
};
