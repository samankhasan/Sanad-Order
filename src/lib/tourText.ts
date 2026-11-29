// First-run guided tour: the steps for each role, in Kurdish, Arabic and English.
// `target` is a [data-tour="…"] element on the page; a step without one (or whose element is not on screen)
// is shown as a centred card.
import type { Lang } from './i18n'

export type TourRole = 'customer' | 'driver' | 'operator' | 'admin'
export interface TourStep { target?: string; emoji: string; title: string; body: string }

type T = Record<Lang, { title: string; body: string }>
const s = (emoji: string, target: string | undefined, t: T) => ({ emoji, target, t })

/** where each role's tour runs */
export const TOUR_START: Record<TourRole, string> = { customer: '/', driver: '/delivery', operator: '/admin/orders', admin: '/admin' }

const STEPS: Record<TourRole, ReturnType<typeof s>[]> = {
  customer: [
    s('👋', undefined, {
      ku: { title: 'بەخێربێیت بۆ Sanad Order', body: 'بە چەند هەنگاوێکی کورت پیشانت دەدەین چۆن بە ئاسانی بۆیە و کەرەستە داوا بکەیت.' },
      ar: { title: 'أهلاً بك في Sanad Order', body: 'سنريك في خطوات قصيرة كيف تطلب الدهانات والمواد بسهولة.' },
      en: { title: 'Welcome to Sanad Order', body: 'A few quick steps to show you how to order paints and materials easily.' }
    }),
    s('🔎', 'search', {
      ku: { title: 'گەڕان', body: 'ناوی بەرهەم، قەبارە یان براند بنووسە و ڕاستەوخۆ بیدۆزەرەوە.' },
      ar: { title: 'البحث', body: 'اكتب اسم المنتج أو الحجم أو الماركة لتجده فوراً.' },
      en: { title: 'Search', body: 'Type a product name, size or brand to find it right away.' }
    }),
    s('🎨', 'brands', {
      ku: { title: 'براندەکان', body: 'براندێک هەڵبژێرە بۆ بینینی هەموو بەرهەمەکانی. لەسەر بەرهەمێک دابگرە بۆ وردەکاری، وەسف و هەڵسەنگاندن.' },
      ar: { title: 'الماركات', body: 'اختر ماركة لرؤية كل منتجاتها. اضغط على منتج لرؤية التفاصيل والوصف والتقييمات.' },
      en: { title: 'Brands', body: 'Pick a brand to see all its products. Tap a product for details, description and ratings.' }
    }),
    s('⚡', 'quick', {
      ku: { title: 'کورتکراوەکان', body: 'داواکارییەکانت، دووبارە داواکردنەوەی دوایین داواکاری و ئاگادارکردنەوەکان بە یەک دەستلێدان.' },
      ar: { title: 'اختصارات', body: 'طلباتك، وإعادة آخر طلب، والإشعارات بلمسة واحدة.' },
      en: { title: 'Shortcuts', body: 'Your orders, reorder your last order, and notifications in one tap.' }
    }),
    s('🛒', 'nav-cart', {
      ku: { title: 'سەبەتە', body: 'بەرهەمەکان لێرە کۆ دەبنەوە. شوێنی گەیاندن و شێوازی پارەدان هەڵبژێرە و داواکاری بنێرە.' },
      ar: { title: 'السلة', body: 'تُجمع المنتجات هنا. اختر عنوان التوصيل وطريقة الدفع وأرسل الطلب.' },
      en: { title: 'Cart', body: 'Your products collect here. Choose the delivery address and payment, then send the order.' }
    }),
    s('🔔', 'bell', {
      ku: { title: 'ئاگادارکردنەوە', body: 'هەر گۆڕانکارییەک لە داواکارییەکەت ڕاستەوخۆ دەگاتە لات: پەسەندکرا، ئامادەیە، لە ڕێگادایە، گەیەندرا.' },
      ar: { title: 'الإشعارات', body: 'يصلك كل تغيير في طلبك فوراً: تم التأكيد، جاهز، في الطريق، تم التوصيل.' },
      en: { title: 'Notifications', body: 'Every change to your order reaches you instantly: confirmed, ready, on the way, delivered.' }
    }),
    s('👤', 'nav-account', {
      ku: { title: 'هەژمار', body: 'زانیاری خۆت، ناونیشانەکانت، داواکارییەکانت، خەڵات و چالێنجەکان، و زمان و ڕووکار لێرەن.' },
      ar: { title: 'حسابي', body: 'بياناتك وعناوينك وطلباتك والمكافآت والتحديات واللغة والمظهر هنا.' },
      en: { title: 'Account', body: 'Your details, addresses, orders, rewards and challenges, language and appearance are here.' }
    }),
    s('🚚', undefined, {
      ku: { title: 'بەدواداچوونی گەیاندن', body: 'کاتێک داواکارییەکەت دەکەوێتە ڕێگا، شۆفێرەکە و شوێنی ڕاستەوخۆی لەسەر نەخشە دەبینیت. دوای گەیاندن هەڵسەنگاندنی بکە ⭐' },
      ar: { title: 'تتبّع التوصيل', body: 'عندما يخرج طلبك للتوصيل ترى المندوب وموقعه المباشر على الخريطة. بعد الاستلام قيّم التوصيل ⭐' },
      en: { title: 'Track your delivery', body: 'When your order is on its way you see the driver and their live location on a map. Rate the delivery afterwards ⭐' }
    })
  ],
  driver: [
    s('🛵', undefined, {
      ku: { title: 'بەخێربێیت، گەیەنەر', body: 'ئەم شاشەیە هەموو کارەکانی تۆیە. با پیشانت بدەین چۆن کار دەکات.' },
      ar: { title: 'أهلاً بك يا مندوب', body: 'هذه الشاشة فيها كل عملك. سنريك كيف تعمل.' },
      en: { title: 'Welcome, driver', body: 'This screen is all your work. Let us show you how it works.' }
    }),
    s('🟢', 'duty', {
      ku: { title: 'لە کاردام / لە کار نیم', body: 'کاتێک ئامادەی کاری، چالاکی بکە. تەنها گەیەنەرانی «لە کاردا» ئاگادارکردنەوەی داواکاری نوێ وەردەگرن.' },
      ar: { title: 'في العمل / خارج العمل', body: 'فعّله عندما تكون جاهزاً. فقط المندوبون «في العمل» يتلقون تنبيهات الطلبات الجديدة.' },
      en: { title: 'On / off duty', body: 'Turn it on when you are ready. Only drivers on duty get new-order alerts.' }
    }),
    s('🔊', 'alerts', {
      ku: { title: 'دەنگ و ئاگادارکردنەوە', body: 'هەردوو دوگمە چالاک بکە بۆ ئەوەی دەنگی «توت توت» ببیستیت کاتێک داواکاری دێت، تەنانەت کاتێک ئەپ داخراوە.' },
      ar: { title: 'الصوت والإشعارات', body: 'فعّل الزرين لتسمع صوت «توت توت» عند وصول طلب، حتى والتطبيق مغلق.' },
      en: { title: 'Sound & notifications', body: 'Turn both on so you hear the “toot-toot” when an order comes, even with the app closed.' }
    }),
    s('💵', 'cash', {
      ku: { title: 'ئەمڕۆ و پارەی لاتە', body: 'ژمارەی گەیاندنەکانی ئەمڕۆ و ئەو پارەیەی وەرتگرتووە. کاتێک دەیگەڕێنیتەوە بۆ کۆمپانیا، سفر دەبێتەوە.' },
      ar: { title: 'اليوم والنقد معك', body: 'عدد توصيلات اليوم والمبلغ الذي استلمته. يعود إلى صفر عندما تسلّمه للشركة.' },
      en: { title: 'Today & cash on hand', body: "Today's deliveries and the cash you collected. It goes back to zero when you hand it to the company." }
    }),
    s('📋', 'dlv-tabs', {
      ku: { title: 'چاوەڕوان · کارەکانم · تەواوبوو', body: 'چاوەڕوان: داواکاری نوێ. کارەکانم: ئەوەی وەرتگرتووە. تەواوبوو: مێژوو و هەڵسەنگاندنەکانت.' },
      ar: { title: 'بانتظار · مهامي · تم', body: 'بانتظار: طلبات جديدة. مهامي: ما استلمته. تم: السجل وتقييماتك.' },
      en: { title: 'Waiting · Mine · Done', body: 'Waiting: new orders. Mine: what you took. Done: your history and ratings.' }
    }),
    s('🏬', undefined, {
      ku: { title: 'چۆن داواکارییەک دەگەیەنیت', body: '١. کە دەنگی توت توت هات، «بڕۆ بۆ کۆگا».\n٢. لە کۆگا «لە کۆگام — وەرگرتن» دابگرە.\n٣. نەخشە ڕێگای کڕیارت پیشان دەدات و کڕیاریش تۆ دەبینێت.\n٤. پارە وەربگرە، بڕەکە بنووسە و «گەیەندرا».' },
      ar: { title: 'كيف توصل طلباً', body: '1. عند سماع «توت توت» اضغط «التوجه للمستودع».\n2. في المستودع اضغط «في المستودع — قبول».\n3. الخريطة تريك طريق الزبون والزبون يراك.\n4. استلم المبلغ، اكتبه، ثم «تم التوصيل».' },
      en: { title: 'How to deliver an order', body: '1. When the toot-toot sounds, tap “Go to warehouse”.\n2. At the warehouse tap “At the warehouse — accept”.\n3. The map guides you to the customer, who sees you live.\n4. Collect the cash, enter the amount, then “Delivered”.' }
    })
  ],
  operator: [
    s('👋', undefined, {
      ku: { title: 'بەخێربێیت، ئۆپەرێتەر', body: 'تۆ داواکارییەکان وەردەگریت، وەڵامی نامەکان دەدەیتەوە و بەرهەم و ئەندام زیاد دەکەیت.' },
      ar: { title: 'أهلاً بك أيها المشغّل', body: 'تستقبل الطلبات وترد على الرسائل وتضيف المنتجات والأعضاء.' },
      en: { title: 'Welcome, operator', body: 'You receive orders, answer messages, and add products and members.' }
    }),
    s('🗂️', 'admin-tabs', {
      ku: { title: 'بەشەکانت', body: 'داواکارییەکان، بەرهەمەکان، بەشداربووان و نامەکان. لەسەر هەر یەکێک دابگرە بۆ چوونە ناوی.' },
      ar: { title: 'أقسامك', body: 'الطلبات والمنتجات والأعضاء والرسائل. اضغط على أي منها للدخول.' },
      en: { title: 'Your sections', body: 'Orders, products, members and messages. Tap one to open it.' }
    }),
    s('🧾', 'order-filters', {
      ku: { title: 'داواکارییەکان بەپێی دۆخ', body: 'داواکارییەکان فلتەر بکە: نوێ، پەسەندکراو، ئامادەکردن، لە ڕێگادا… لەسەر داواکارییەک دابگرە بۆ گۆڕینی دۆخەکەی.' },
      ar: { title: 'الطلبات حسب الحالة', body: 'صفِّ الطلبات: جديد، مؤكد، قيد التجهيز، في الطريق… اضغط على طلب لتغيير حالته.' },
      en: { title: 'Orders by status', body: 'Filter orders: new, confirmed, preparing, on the way… Tap an order to change its status.' }
    }),
    s('🛵', undefined, {
      ku: { title: 'نێردنی داواکاری بۆ دلیڤەری', body: 'کاتێک دۆخی داواکارییەک دەکەیت بە «ئامادەکردن»، هەموو دلیڤەرییەکانی لە کاردا دەنگی ئاگادارکردنەوە دەبیستن و دێن بۆ کۆگا.' },
      ar: { title: 'إرسال الطلب للمندوب', body: 'عند جعل حالة الطلب «قيد التجهيز» يسمع كل المندوبين في العمل التنبيه ويأتون إلى المستودع.' },
      en: { title: 'Sending an order to drivers', body: 'When you set an order to “Preparing”, every driver on duty hears the alert and comes to the warehouse.' }
    })
  ],
  admin: [
    s('👑', undefined, {
      ku: { title: 'بەخێربێیت بۆ بەڕێوەبەرایەتی', body: 'هەموو ئەپەکە لێرە بەڕێوە دەبەیت. با بە خێرایی پیشانت بدەین.' },
      ar: { title: 'أهلاً بك في الإدارة', body: 'من هنا تدير التطبيق كله. لنرِك بسرعة.' },
      en: { title: 'Welcome to the admin', body: 'You run the whole app from here. Here is a quick look.' }
    }),
    s('🧭', 'admin-groups', {
      ku: { title: 'چوار بەشی سەرەکی', body: 'فرۆشتن · بەرهەمەکان · کڕیاران · سیستەم. بەشێک هەڵبژێرە، پەڕەکانی ئەو بەشە لە خوارەوە دەردەکەون.' },
      ar: { title: 'أربعة أقسام رئيسية', body: 'المبيعات · المنتجات · العملاء · النظام. اختر قسماً لتظهر صفحاته في الأسفل.' },
      en: { title: 'Four main sections', body: 'Sales · Products · Customers · System. Pick one and its pages appear below.' }
    }),
    s('📑', 'admin-tabs', {
      ku: { title: 'پەڕەکانی بەشەکە', body: 'بۆ نموونە لە فرۆشتن: داشبۆرد، داواکارییەکان، ڕاپۆرتەکان و پارەدان.' },
      ar: { title: 'صفحات القسم', body: 'مثلاً في المبيعات: لوحة التحكم، الطلبات، التقارير، والدفع.' },
      en: { title: 'Section pages', body: 'For example in Sales: dashboard, orders, reports and payments.' }
    }),
    s('🛵', undefined, {
      ku: { title: 'دلیڤەری و پارە', body: 'لە کڕیاران ← دلیڤەرییەکان دەبینیت هەر دلیڤەرییەک چەند پارەی لایە و چۆن کار دەکات. کاتێک پارەکە دەگەڕێنێتەوە «وەرگرتنی پارە» دابگرە.' },
      ar: { title: 'المندوبون والنقد', body: 'في العملاء ← المندوبون ترى ما بحوزة كل مندوب وأداءه. عند تسليم النقد اضغط «استلام النقد».' },
      en: { title: 'Drivers & cash', body: 'In Customers → Drivers you see how much cash each driver holds and how they work. Tap “Receive cash” when they hand it in.' }
    }),
    s('🛡️', undefined, {
      ku: { title: 'سیستەم و پاراستن', body: 'تۆماری چالاکییەکان، هەڵەکان و باکئەپی ڕۆژانە لە بەشی سیستەمن. ئەکاونتی خاوەن (CEO) لەلایەن ئەدمینەکانی ترەوە ناگۆڕدرێت.' },
      ar: { title: 'النظام والحماية', body: 'سجل النشاط والأخطاء والنسخ الاحتياطي اليومي في قسم النظام. حساب المالك (CEO) لا يغيّره المدراء الآخرون.' },
      en: { title: 'System & protection', body: 'Activity log, errors and the daily backup are under System. The owner (CEO) account cannot be changed by other admins.' }
    })
  ]
}

export function tourSteps(role: TourRole, lang: Lang): TourStep[] {
  return STEPS[role].map(x => ({ target: x.target, emoji: x.emoji, ...x.t[lang] }))
}

export const TOUR_UI: Record<Lang, { next: string; back: string; skip: string; done: string; replay: string }> = {
  ku: { next: 'دواتر', back: 'گەڕانەوە', skip: 'تێپەڕاندن', done: 'تێگەیشتم', replay: 'ڕێنمایی ئەپ' },
  ar: { next: 'التالي', back: 'رجوع', skip: 'تخطي', done: 'فهمت', replay: 'دليل التطبيق' },
  en: { next: 'Next', back: 'Back', skip: 'Skip', done: 'Got it', replay: 'App guide' }
}
