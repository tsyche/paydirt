// Pending purchases reserve their cost until a parent settles them.
function availableGrit(app, child) {
  const pending = app.findRecordsByFilter("spend_requests", "child = {:child} && status = 'pending'", "", 0, 0, { child: child.id });
  const reserved = pending.reduce((total, request) => total + request.getFloat("amount"), 0);
  return { available: child.getFloat("balance") - reserved, reserved };
}

module.exports = { availableGrit };
