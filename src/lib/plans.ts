/** Prices and limits in one place. The price ids must match what Stripe charges. */
export const PRICES = {
  monthly: { amount: 7.9, priceId: "price_1TXyw6H7gfnEgeld5CKh7qaq" },
  yearly: { amount: 69.99, priceId: "price_1TXywmH7gfnEgeldS7AL13om" },
} as const;

export const FREE_TEXTS_PER_DAY = 5;
export const FREE_WORD_FILES_PER_DAY = 1;

export const formatPrice = (amount: number, language: "bg" | "en") =>
  new Intl.NumberFormat(language === "bg" ? "bg-BG" : "en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
