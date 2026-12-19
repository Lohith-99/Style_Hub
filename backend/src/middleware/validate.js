const { BadRequestError } = require('../utils/errors');

function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const details = parsed.error.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message
      }));
      return next(new BadRequestError('Validation failed', details, 'VALIDATION_ERROR'));
    }
    req[source] = parsed.data;
    return next();
  };
}

module.exports = validate;
