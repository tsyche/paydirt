/// <reference path="../pb_data/types.d.ts" />

routerAdd("POST", "/api/paydirt/grit-transfers", (e) => {
  if (e.auth.getString("role") !== "child") throw new ForbiddenError("Only kids can send Grit.");
  const { recipient, amount, request_key } = e.requestInfo().body;
  if (typeof recipient !== "string" || !/^[a-z0-9]{15}$/.test(recipient) || recipient === e.auth.id) {
    throw new BadRequestError("Choose another kid in your household.");
  }
  const cents = typeof amount === "number" ? Math.round(amount * 100) : NaN;
  if (!Number.isSafeInteger(cents) || cents <= 0 || amount !== cents / 100) {
    throw new BadRequestError("Enter a positive Grit amount with up to two decimal places.");
  }
  if (typeof request_key !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(request_key)) {
    throw new BadRequestError("Invalid payment key.");
  }

  let id;
  e.app.runInTransaction((app) => {
    const sender = app.findRecordById("users", e.auth.id);
    const household = sender.getString("household");
    if (sender.getString("role") !== "child" || !household) throw new ForbiddenError("Only kids in a household can send Grit.");
    const prior = app.findRecordsByFilter("currency_transactions", "user = {:sender} && transfer_key = {:key}", "", 1, 0, { sender: sender.id, key: request_key })[0];
    if (prior) {
      if (prior.getString("transfer_recipient") !== recipient || prior.getFloat("amount") !== -amount) {
        throw new BadRequestError("That payment key was already used for another payment.");
      }
      id = prior.id;
      return;
    }
    const target = app.findRecordsByFilter("users", "id = {:id} && role = 'child' && household = {:household}", "", 1, 0, { id: recipient, household })[0];
    if (!target) throw new BadRequestError("Choose another kid in your household.");

    const { available } = require(__hooks + "/lib/gritBalance.js").availableGrit(app, sender);
    if (available + 1e-9 < amount) {
      throw new BadRequestError("You don't have enough available Grit after pending purchases.");
    }

    require(__hooks + "/lib/gritBankCap.js").requireCreditRoom(app, target, amount);
    const ledger = app.findCollectionByNameOrId("currency_transactions");
    const debit = new Record(ledger);
    debit.set("user", sender.id);
    debit.set("type", "transfer");
    debit.set("amount", -amount);
    debit.set("reason", "Sent to " + target.getString("display_name"));
    debit.set("transfer_key", request_key);
    debit.set("transfer_recipient", target.id);
    app.save(debit);
    const credit = new Record(ledger);
    credit.set("user", target.id);
    credit.set("type", "transfer");
    credit.set("amount", amount);
    credit.set("reason", "Received from " + sender.getString("display_name"));
    app.save(credit);
    id = debit.id;
  });
  return e.json(200, { id });
}, $apis.requireAuth());
