-- Product descriptions in Arabic and English (Kurdish stays in `description`); the app shows the one for the chosen language.
-- New products: the admin form fills them by machine translation (edge function `translate`), editable before saving.
alter table public.products add column if not exists description_ar text check (description_ar is null or length(description_ar) <= 4000),
  add column if not exists description_en text check (description_en is null or length(description_en) <= 4000);

-- existing descriptions, translated once (matched by the Kurdish text)
update public.products set description_ar = 'SMOOTH – دهان عالي الجودة
دهان الرياض لسطح ناعم ومتجانس.

المميزات الرئيسية
تغطية عالية، ثبات اللون، سهولة الغسل، مقاومة للماء والمواد الدهنية، ورائحة منخفضة جداً.

الاستخدام وتحضير السطح
للجدران الداخلية والخارجية بعد تحضير السطح.', description_en = 'SMOOTH – Premium paint
Riyadh Paints for a smooth, even finish.

Key features
High coverage, colour retention, easy to wash, resistant to water and grease, and very low odour.

Use & surface preparation
For interior and exterior walls after preparing the surface.' where md5(description) = '451b718acc0607d83dc917b7b87dd38f';
update public.products set description_ar = 'المميزات الرئيسية
تغطية عالية، رائحة منخفضة، طبقة نهائية تدوم طويلاً وحماية للسطح.', description_en = 'Key features
High coverage, low odour, a long-lasting finish and surface protection.' where md5(description) = 'b7f6b80ccfb7e20d255ed475f9b50897';
update public.products set description_ar = 'دهان أملشن داخلي عالي الجودة

يوفّر دهان أملشن عدن الداخلي عالي الجودة سطحاً مطفياً ناعماً ونظيفاً ويدوم طويلاً للجدران والأسقف الداخلية. قوة التغطية العالية تساعدك على الحصول على سطح جميل ومتجانس بعدد طبقات أقل.', description_en = 'Premium interior emulsion paint

Adan''s premium interior emulsion gives interior walls and ceilings a smooth, clean, long-lasting matt finish. Its high hiding power helps you get a beautiful, even finish with fewer coats.' where md5(description) = 'd776c5c393cca98334a38df716cf73f4';
update public.products set description_ar = 'أساس Astar من عدن، برايمر مطفي مائي الأساس للأسطح الداخلية والخارجية. يُستخدم قبل الدهان النهائي لتحسين الالتصاق وتجهيز قاعدة متجانسة.', description_en = 'Adan Astar base coat – a water-based matt primer for interior and exterior surfaces. Apply before the top coat to improve adhesion and prepare an even base.' where md5(description) = '45b402d2f48e18c2f689b07d58a91ed6';
update public.products set description_ar = 'DURABLE – دهان أكريليك عالي الجودة
أملشن أكريليك مائي من دهانات الرياض بتغطية عالية وحماية طويلة الأمد.

المميزات الرئيسية
قابل للغسل، يحافظ على اللون، مقاوم للماء والمواد الدهنية، لا يصفرّ ورائحته منخفضة جداً.

الاستخدام وتحضير السطح
للداخل والخارج، على الخرسانة والجبس والخشب المُجهّز.', description_en = 'DURABLE – Premium acrylic paint
Riyadh Paints water-based acrylic emulsion with high coverage and long-lasting protection.

Key features
Washable, keeps its colour, resistant to water and grease, non-yellowing and very low odour.

Use & surface preparation
For interior and exterior use on prepared concrete, plaster and wood.' where md5(description) = '90839a8f28b85648c03ddc45cd8002e3';
update public.products set description_ar = 'لاتكس SBR من عدن – 1 لتر
أملشن بوليمر SBR لتحسين الالتصاق والمرونة ومتانة الخرسانة والمواد الإسمنتية.

المميزات الرئيسية
يحسّن التصاق الخرسانة القديمة بالجديدة، ويقلل نفاذية الماء والتشققات والانكماش، ويزيد مقاومة الرطوبة والتآكل والمواد الكيميائية.', description_en = 'Adan SBR Latex – 1 litre
SBR polymer emulsion that improves the adhesion, flexibility and durability of concrete and cement-based materials.

Key features
Improves bonding between old and new concrete, reduces water penetration, cracking and shrinkage, and increases resistance to damp, abrasion and chemicals.' where md5(description) = '552c075118d5849cc65272a161f513a4';
update public.products set description_ar = 'لاتكس SBR من عدن – 1 لتر
أملشن بوليمر SBR لتحسين الالتصاق والمرونة ومتانة الخرسانة والمواد الإسمنتية.

المميزات الرئيسية
يحسّن التصاق الخرسانة القديمة بالجديدة، ويقلل نفاذية الماء والتشققات والانكماش، ويزيد مقاومة الرطوبة والتآكل والمواد الكيميائية.', description_en = 'Adan SBR Latex – 1 litre
SBR polymer emulsion that improves the adhesion, flexibility and durability of concrete and cement-based materials.

Key features
Improves bonding between old and new concrete, reduces water penetration, cracking and shrinkage, and increases resistance to damp, abrasion and chemicals.' where md5(description) = '7db398964a00d783256832043a28bf72';
update public.products set description_ar = 'علبة 12 قطعة', description_en = 'Pack of 12' where md5(description) = 'f36f3b6af0c822463b276be475f443b4';
update public.products set description_ar = 'فليكوت عدن
طلاء واقٍ مقاوم للماء

فليكوت عدن طلاء واقٍ عالي الأداء لحماية الأسطح من الماء والمطر وأشعة الشمس والظروف الجوية القاسية. يكوّن طبقة حماية قوية ودائمة بالتصاق عالٍ، ومناسب للأسطح الخارجية.', description_en = 'Adan Flexcoat
Waterproof protective coating

Adan Flexcoat is a high-performance protective coating that shields surfaces from water, rain, sunlight and harsh weather. It forms a strong, lasting protective layer with excellent adhesion and is suitable for exterior surfaces.' where md5(description) = '7a9ce7dae701c09f55b0203bc11e86af';
update public.products set description_ar = 'برايمر عدن الخشن (بيتون كونتاكت) للسيراميك والخرسانة – 5 كغ
برايمر أكريليكي يحتوي على السيليكا ورمل الكوارتز. يكوّن سطحاً خشناً ومتيناً يحسّن الالتصاق على الأسطح الملساء وغير المسامية.

المميزات الرئيسية
التصاق قوي بين السطح والطبقات الجديدة. جاهز للاستخدام. زمن الجفاف حوالي 12–24 ساعة عند درجة حرارة حوالي 25°C.', description_en = 'Adan rough concrete primer (Beton Contact) for ceramic and concrete – 5 kg
An acrylic primer containing silica and quartz sand. It creates a rough, strong surface that improves adhesion on smooth, non-porous surfaces.

Key features
Strong bond between the surface and new layers. Ready to use. Drying time about 12–24 hours at around 25°C.' where md5(description) = '564c3a58956228bf62b4fa716ef05e90';
update public.products set description_ar = 'دهانات الرياض
مجموعة من الدهانات والطلاءات لتجميل الأسطح وتشطيبها وحمايتها.

المميزات الرئيسية
خيارات متعددة حسب السطح والتركيبة.

الاستخدام وتحضير السطح
للديكور والتشطيب والبناء والتجديد.', description_en = 'Riyadh Paints
A range of paints and coatings to decorate, finish and protect surfaces.

Key features
Different options for each surface and composition.

Use & surface preparation
For decoration, finishing, construction and renovation.' where md5(description) = 'afe1d8b6f7f8a00df9022868eaab1b7b';
