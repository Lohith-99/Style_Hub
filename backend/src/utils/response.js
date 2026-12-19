function sendSuccess(res, data = null, message = 'OK', statusCode = 200, meta = undefined) {
  const payload = {
    success: true,
    message,
    data
  };
  if (meta !== undefined) {
    payload.meta = meta;
  }
  return res.status(statusCode).json(payload);
}

function sendCreated(res, data = null, message = 'Created') {
  return sendSuccess(res, data, message, 201);
}

function sendPaginated(res, items, total, page, limit, message = 'OK') {
  return sendSuccess(res, items, message, 200, {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit))
  });
}

module.exports = {
  sendSuccess,
  sendCreated,
  sendPaginated
};
