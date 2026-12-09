import type { TemplateKind } from '../types';

/** Ready-made drafts a supervisor can load, edit and send for senior approval. */
export const STARTER_TEMPLATES: { kind: TemplateKind; title: string; body: string; steps: string[] }[] = [
  { kind: 'soap', title: 'SOAP note (Subjective, Objective, Assessment, Plan)', body: 'S: How the child arrived and what the family reported.\nO: Trials, prompt levels, accuracy, latency, observations.\nA: Progress against the goal and criterion.\nP: What changes next session.', steps: [] },
  { kind: 'dtt', title: 'Discrete-trial data sheet', body: 'Score each trial independent (+), prompted (P) or incorrect (−). Note the prompt level.', steps: ['Present the instruction', 'Wait 3 seconds', 'Prompt if needed', 'Score the trial', 'Reinforce'] },
  { kind: 'bip', title: 'Behavior intervention plan', body: 'Target behavior and operational definition.\nFunction (attention, escape, tangible, sensory).\nReplacement behavior and teaching strategy.\nReinforcement and crisis plan.\nData method (frequency, duration, permanent product) and review date.', steps: [] },
  { kind: 'task_analysis', title: 'Buttoning a shirt', body: 'Backward-chained task analysis.', steps: ['Hold the shirt flat', 'Pinch the button', 'Find the hole', 'Push the button through', 'Pull it through', 'Repeat for each button'] },
  { kind: 'task_analysis', title: 'Hand-washing', body: 'Seven-step task analysis for the sink.', steps: ['Turn on the water', 'Wet hands', 'Pump soap', 'Scrub for 20 seconds', 'Rinse', 'Turn off the water', 'Dry hands'] },
];

/** The same five starters in Arabic, in the same order. Loaded when the supervisor works in Arabic. */
export const STARTER_TEMPLATES_AR: typeof STARTER_TEMPLATES = [
  { kind: 'soap', title: 'ملاحظة SOAP (ذاتي، موضوعي، تقييم، خطة)', body: 'S (ذاتي): كيف وصل الطفل وما أبلغت به الأسرة.\nO (موضوعي): المحاولات، مستويات المساعدة، الدقة، زمن الاستجابة، الملاحظات.\nA (التقييم): التقدم نحو الهدف والمعيار.\nP (الخطة): ما الذي سيتغير في الجلسة القادمة.', steps: [] },
  { kind: 'dtt', title: 'ورقة بيانات المحاولات المنفصلة', body: 'سجّل كل محاولة: مستقلة (+) أو بمساعدة (P) أو خاطئة (−). دوّن مستوى المساعدة.', steps: ['تقديم التعليمة', 'الانتظار 3 ثوانٍ', 'تقديم المساعدة عند الحاجة', 'تسجيل المحاولة', 'التعزيز'] },
  { kind: 'bip', title: 'خطة التدخل السلوكي', body: 'السلوك المستهدف وتعريفه الإجرائي.\nالوظيفة (انتباه، هروب، الحصول على شيء، حسي).\nالسلوك البديل واستراتيجية التعليم.\nالتعزيز وخطة الأزمات.\nطريقة جمع البيانات (التكرار، المدة، الناتج الدائم) وتاريخ المراجعة.', steps: [] },
  { kind: 'task_analysis', title: 'إغلاق أزرار القميص', body: 'تحليل مهمة بالتسلسل العكسي.', steps: ['إمساك القميص بشكل مسطح', 'قرص الزر', 'إيجاد الفتحة', 'دفع الزر داخل الفتحة', 'سحبه إلى الجهة الأخرى', 'تكرار الخطوات لكل زر'] },
  { kind: 'task_analysis', title: 'غسل اليدين', body: 'تحليل مهمة من سبع خطوات عند المغسلة.', steps: ['فتح الماء', 'بلّ اليدين', 'وضع الصابون', 'الفرك لمدة 20 ثانية', 'الشطف', 'إغلاق الماء', 'تجفيف اليدين'] },
];
