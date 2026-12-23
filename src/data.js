// Every option and every line of product text. Labels come straight from brief.md.
export const PALETTE = { ice: '#BFDDE3', milk: '#FFF8EE', cobalt: '#2546C8', gum: '#FF8FA3', ink: '#17233F' };

export const OPTIONS = {
  dough: [
    { id: 'classic', label: 'کلاسیک' },
    { id: 'thin', label: 'نازک' },
    { id: 'stuffed', label: 'لبه‌پنیری' },
  ],
  sauce: [
    { id: 'tomato', label: 'گوجه' },
    { id: 'alfredo', label: 'آلفردو' },
  ],
  cheese: [
    { id: 'mozzarella', label: 'موتزارلا' },
    { id: 'four', label: 'چهار پنیر' },
  ],
  toppings: [
    { id: 'pepperoni', label: 'پپرونی' },
    { id: 'mushroom', label: 'قارچ' },
    { id: 'olive', label: 'زیتون' },
    { id: 'pepper', label: 'فلفل دلمه‌ای' },
    { id: 'basil', label: 'ریحان' },
  ],
};

export const STEPS = [
  { id: 'dough', title: 'خمیرت رو انتخاب کن', cta: 'بریم سراغ سس', locked: 'اول یه خمیر بردار' },
  { id: 'sauce', title: 'چه سسی بریزیم؟', cta: 'نوبت پنیره', locked: 'اول یه سس بردار' },
  { id: 'cheese', title: 'پنیرش چی باشه؟', cta: 'حالا مخلفات', locked: 'اول یه پنیر بردار' },
  { id: 'toppings', title: 'روش چی بریزیم؟', cta: 'بفرست تو تنور' },
  { id: 'bake', title: 'یه کم صبر کن…', cta: 'رد کن' },
  { id: 'name', title: 'اسم شاهکارت چیه؟', cta: 'مُهرش کن' },
  { id: 'done', title: 'پیتزای تو، قانون تو.', cta: 'یکی دیگه بساز' },
];

export const NAME_DEFAULT = 'پیتزای جمعه';
export const NAME_MAX = 20;
export const PLAIN = 'ساده و اصیل';
