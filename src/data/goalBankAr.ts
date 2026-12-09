import type { BankGoal } from './goalBank';

/** The goal bank in Arabic, keyed by the English name. The criterion keeps the "80% … 3" shape the app reads. */
const HIER = 'مساعدة جسدية كاملة ← مساعدة جسدية جزئية ← نمذجة ← إيماء ← مستقل';
type Words = Pick<BankGoal, 'name' | 'domain' | 'operationalDefinition' | 'masteryCriterion' | 'promptLevel'>;

export const GOAL_BANK_AR: Record<string, Words> = {
  'Answering WH questions (who, what, where)': { name: 'الإجابة عن أسئلة الاستفهام (من، ماذا، أين)', domain: 'اللغة الاستقبالية والتعبيرية', operationalDefinition: 'عند عرض مشهد مصوّر وطرح سؤال بـ«من» أو «ماذا» أو «أين»، يجيب الطفل بكلمة أو عبارة صحيحة خلال 5 ثوانٍ دون مساعدة.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: HIER },
  'Building 3-word sentences': { name: 'تكوين جمل من 3 كلمات', domain: 'اللغة التعبيرية', operationalDefinition: 'عند عرض صورة وبداية جملة، ينطق الطفل جملة سليمة نحوياً من 3 كلمات.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: 'نمذجة ← نمذجة جزئية ← مستقل' },
  'Requesting with AAC': { name: 'الطلب باستخدام التواصل المعزز (AAC)', domain: 'التواصل', operationalDefinition: 'يختار الطفل رمز AAC الصحيح ليطلب غرضاً مفضلاً دون مساعدة جسدية.', masteryCriterion: '90% عبر 3 جلسات', promptLevel: HIER },
  'Fastening buttons on a vest': { name: 'إغلاق أزرار السترة', domain: 'المهارات الدقيقة وارتداء الملابس', operationalDefinition: 'يُدخل الطفل 5 أزرار في فتحاتها على السترة باستقلالية، من الأعلى إلى الأسفل.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: 'يداً بيد ← إشارة لمس ← لفظي ← مستقل' },
  'Washing hands with a task analysis': { name: 'غسل اليدين بتحليل المهمة', domain: 'العناية الذاتية', operationalDefinition: 'يُكمل الطفل تسلسل غسل اليدين من 7 خطوات بمساعدة واحدة على الأكثر.', masteryCriterion: '90% عبر 3 جلسات', promptLevel: HIER },
  'Tripod pencil grasp for 5 minutes': { name: 'إمساك القلم بقبضة ثلاثية لمدة 5 دقائق', domain: 'المهارات الدقيقة', operationalDefinition: 'يمسك الطفل القلم بقبضة ثلاثية وظيفية أثناء الرسم لمدة 5 دقائق.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: 'جسدي ← إيماء ← مستقل' },
  'Requesting help instead of problem behavior': { name: 'طلب المساعدة بدلاً من السلوك المشكل', domain: 'التواصل الوظيفي', operationalDefinition: 'عندما تكون المهمة صعبة، يقول الطفل «ساعدني» أو يسلّم بطاقة المساعدة خلال 3 ثوانٍ بدلاً من البكاء أو الارتماء على الأرض.', masteryCriterion: '90% عبر 3 جلسات', promptLevel: HIER },
  'Waiting for a preferred item (30 seconds)': { name: 'انتظار غرض مفضل (30 ثانية)', domain: 'التنظيم الذاتي', operationalDefinition: 'ينتظر الطفل 30 ثانية بجسد هادئ عند قول «انتظر» دون خطف الغرض.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: 'مؤقت بصري ← لفظي ← مستقل' },
  'Counting objects 1 to 10': { name: 'عدّ الأشياء من 1 إلى 10', domain: 'الرياضيات المبكرة', operationalDefinition: 'يلمس الطفل كل شيء مرة واحدة ويقول العدد الأخير لمجموعات من 1 إلى 10.', masteryCriterion: '90% عبر 3 جلسات', promptLevel: 'نمذجة ← جزئي ← مستقل' },
  'Reading decodable text (words correct per minute)': { name: 'قراءة نص قابل للفك (كلمات صحيحة في الدقيقة)', domain: 'طلاقة القراءة', operationalDefinition: 'يقرأ الطفل نصاً قابلاً للفك بمستوى صفه بالمعدل المستهدف من الكلمات الصحيحة في الدقيقة وبأقل من 3 أخطاء.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: 'قراءة بالصدى ← قراءة مزدوجة ← مستقل' },
  'Answering a peer question in circle time': { name: 'الإجابة عن سؤال زميل في وقت الحلقة', domain: 'المشاركة الصفية', operationalDefinition: 'يجيب الطفل عن تحية أو سؤال زميل خلال 5 ثوانٍ بكلمات أو ببطاقة تواصل.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: 'مساعدة زميل ← إيماء ← مستقل' },
  'Following a 2-step classroom direction': { name: 'تنفيذ توجيه صفي من خطوتين', domain: 'اللغة الاستقبالية', operationalDefinition: 'ينفذ الطفل خطوتي التوجيه الصفي دون الحاجة إلى تكراره.', masteryCriterion: '80% عبر 3 جلسات', promptLevel: 'إيماء ← إشارة بصرية ← مستقل' },
};

/** The bank item in the language of the screen. */
export const bankGoalIn = (b: BankGoal, arabic: boolean): BankGoal => (arabic && GOAL_BANK_AR[b.name] ? { ...b, ...GOAL_BANK_AR[b.name] } : b);
