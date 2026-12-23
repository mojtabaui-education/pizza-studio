// The few strings that brief.md does not give. Everything else comes from data.js.
export const fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

export const COPY = {
  back: 'برگرد',
  scene: 'پیتزای تو روی میز. با انگشت بچرخونش.',
  count: (n, of) => `${fa(n)} از ${fa(of)}`,
  step: (n, of) => `قدم ${fa(n)} از ${fa(of)}`,
  nameLabel: 'اسم پیتزا',
  letters: (n, of) => `${fa(n)} از ${fa(of)} حرف`,
  layers: { dough: 'خمیر', sauce: 'سس', cheese: 'پنیر', toppings: 'مخلفات' },
  noWebgl: 'مرورگرت نمی‌تونه صحنهٔ سه‌بعدی رو نشون بده. با یه مرورگر دیگه امتحان کن.',
};
