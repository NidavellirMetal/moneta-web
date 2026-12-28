/** A card statement as the engine sends it. */
export const STATEMENT = {
  id: "s1",
  account_id: "card-1",
  account_name: "Cartão Teste",
  batch_id: "b1",
  period_start: "2099-03-05",
  period_end: "2099-04-04",
  statement_date: "2099-04-04",
  due_date: "2099-04-20",
  previous_balance_minor: 1000,
  purchases_minor: -5000,
  payments_minor: 1000,
  new_balance_minor: 5000,
  amount_debited_minor: 5000,
  cashback_reported_minor: 50,
  settlement_txn_id: "t9",
  status: "reconciled",
  debit_difference_minor: 0,
  lines_minor: -5000,
  lines_difference_minor: 0,
  line_count: 1,
  pending_count: 0,
  pending_minor: 0,
};

export const STATEMENT_DETAIL = {
  ...STATEMENT,
  lines: [{ txn_id: "t1", booking_date: "2099-03-10", value_date: "2099-03-10", description: "LOJA FIXTURE", merchant_key: "loja fixture", amount_minor: -5000, cashback_minor: 50 }],
  debit: { txn_id: "t9", account_id: "bank-1", account_name: "Conta Teste", value_date: "2099-04-20", merchant_key: "cartao teste", amount_minor: -5000 },
};
