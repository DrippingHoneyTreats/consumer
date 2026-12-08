/**
 * Accounts customers can pay staff-entered orders into. Staff pick one when
 * creating the order; it's printed on the invoice and sent with it on WhatsApp.
 * Add more here (the first one is the default).
 */
export type BankAccount = { id: string; bank: string; accountNumber: string; accountName: string };

export const BANK_ACCOUNTS: BankAccount[] = [
  { id: "moniepoint", bank: "Moniepoint MFB", accountNumber: "3010383586", accountName: "Dripping Honey Treats" },
];

export function findBankAccount(id: unknown): BankAccount | undefined {
  return BANK_ACCOUNTS.find((a) => a.id === id);
}
