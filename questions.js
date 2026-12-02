/*
 * REDEFINE Live Quiz - the questions.
 * HOW TO EDIT: change the text between the quotes. Keep the commas and brackets.
 *   q       = question (English)
 *   zh      = short Chinese subtitle line
 *   options = exactly 4 answers, in order Star, Diamond, Circle, Triangle
 *   answer  = which option is correct: 0 = 1st (Star), 1 = 2nd (Diamond), 2 = 3rd (Circle), 3 = 4th (Triangle)
 *   time    = seconds for this question
 *   explain = one line shown after the answer is revealed
 */
(function (root) {
  var QUESTIONS = [
    {
      q: "What is the main idea of the book Die With Zero?",
      zh: "《Die With Zero》的核心想法是？",
      options: [
        "Save as much as possible so you leave the biggest inheritance",
        "Use your money and time to get the most life experiences, planned well, instead of dying with lots unspent",
        "Never save anything",
        "Spend everything you earn every month"
      ],
      answer: 1, time: 20,
      explain: "It's about maximising life experiences with good planning — not reckless spending."
    },
    {
      q: "What is a 'memory dividend'?",
      zh: "什么是「记忆红利」？",
      options: [
        "Interest from a fixed deposit",
        "The joy an experience keeps giving every time you remember or retell it",
        "A bonus from your employer",
        "A discount for repeat customers"
      ],
      answer: 1, time: 20,
      explain: "Experiences keep paying you back — that's why doing them earlier means more 'dividends'."
    },
    {
      q: "Why does Die With Zero say not to delay ALL fun until retirement?",
      zh: "为什么不要把所有享受都留到退休？",
      options: [
        "Because money is useless after 60",
        "Because health and energy change — some experiences have a time window",
        "Because retirement is boring",
        "Because travel gets cheaper later"
      ],
      answer: 1, time: 20,
      explain: "'Time buckets': backpacking at 22 ≠ backpacking at 72."
    },
    {
      q: "In today's game, Option A = spend 3T, get 2M (safe). Option B = do a public challenge, spend 2T, get 6M if the group votes PASS, 0M if FAIL. Why is Option B an asymmetric bet?",
      zh: "今天游戏里的 Option B 为什么是「不对称」的机会？",
      options: [
        "Because it's guaranteed money",
        "Because the worst case is a few seconds of embarrassment, but the upside is 3x the money for less time",
        "Because embarrassment costs real money",
        "Because Option A is always better"
      ],
      answer: 1, time: 20,
      explain: "The 'cost' was mostly face — and nobody remembers it tomorrow. 丢脸的成本，往往比你想象的小。"
    },
    {
      q: "Which one is an ASYMMETRIC bet (small downside, big upside)?",
      zh: "哪一个是「不对称」的机会？",
      options: [
        "Putting all your savings on one coin flip",
        "Messaging a company you admire to ask for an internship",
        "Borrowing money to buy a luxury bag",
        "Skipping exams to queue for a sale"
      ],
      answer: 1, time: 20,
      explain: "Worst case: a 'no' or an awkward moment. Best case: a door opens."
    },
    {
      q: "What is the main job of insurance?",
      zh: "保险最主要的作用是？",
      options: [
        "To make you rich quickly",
        "To swap a small, known cost for protection from a big loss you can't afford",
        "To replace saving",
        "To pay for things you want"
      ],
      answer: 1, time: 20,
      explain: "That's asymmetric too: small known cost, protects against a big unknown."
    },
    {
      q: "At 6% a year, roughly how long does money take to double? (Rule of 72)",
      zh: "年回报6%，钱大约几年翻倍？",
      options: ["6 years", "12 years", "20 years", "72 years"],
      answer: 1, time: 20,
      explain: "72 ÷ 6 = 12. A quick mental shortcut, not a guarantee."
    },
    {
      q: "Amy starts investing RM200/month at 22. Ben starts at 32. Same return. Who likely has more at 60?",
      zh: "谁在60岁时可能比较多？",
      options: [
        "Ben, he's older and wiser",
        "Amy — 10 extra years of compounding",
        "Exactly the same",
        "Impossible to say anything"
      ],
      answer: 1, time: 20,
      explain: "Cost of delay: time in the market is the strongest lever you have at 22."
    },
    {
      q: "Inflation is 3% a year. Your savings account pays 2%. What happens to your buying power?",
      zh: "通胀3%，存款利息2%，购买力会？",
      options: ["It grows", "It shrinks slowly", "It stays the same", "It doubles"],
      answer: 1, time: 20,
      explain: "Real return ≈ 2% − 3% = −1% a year."
    },
    {
      q: "Generally, when is it easiest to get medical insurance at standard terms?",
      zh: "一般来说，什么时候最容易以标准条件买到医疗保险？",
      options: [
        "After you get sick",
        "When you're young and healthy",
        "Only after 40",
        "There's no difference"
      ],
      answer: 1, time: 20,
      explain: "Insurers look at your health when you apply. It's education, not advice — every case is different."
    }
  ];

  if (typeof module === 'object' && module.exports) module.exports = QUESTIONS;
  else root.QUIZ_QUESTIONS = QUESTIONS;
})(typeof self !== 'undefined' ? self : this);
