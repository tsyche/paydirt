// Keep the dollar cap in sync with packages/shared/src/currency.ts.
function creditRoom(app, user) {
  if (user.getString("role") !== "child" || !user.getString("household")) return Infinity;
  const household = app.findRecordById("households", user.getString("household"));
  const override = user.getFloat("goods_rate");
  const rate = override > 0 ? override : household.getFloat("goods_rate");
  return rate > 0 ? Math.max(0, 100 * rate - user.getFloat("balance")) : Infinity;
}

function requireCreditRoom(app, user, amount) {
  if (amount - creditRoom(app, user) > 1e-9) {
    throw new BadRequestError("That amount would put the kid over their $100 bank limit. Spend or cash out some of the balance first.");
  }
}

module.exports = { creditRoom, requireCreditRoom };
