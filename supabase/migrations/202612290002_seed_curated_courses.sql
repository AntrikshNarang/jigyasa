-- Seed curated public default courses from src/content/curated-courses.json.
-- Version: 202612290002
-- Idempotent: uses ON CONFLICT (slug) DO NOTHING so re-running is always safe.

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'quadratic-equations-en',
  null,
  'curated',
  'Algebra',
  'Algebra: Solving quadratic equations step by step by factoring and the quadratic formula',
  'Solving quadratic equations step by step by factoring and the quadratic formula',
  'en',
  'en',
  9,
  $outline$[
  {
    "id": "section-1",
    "title": "Factoring quadratic trinomials",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "Applying the quadratic formula",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "Solving equations by completing the square",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  }
]$outline$::jsonb,
  $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "Factoring quadratic trinomials",
    "instruction": "To factor a quadratic trinomial of the form x^2 + bx + c, find two numbers that multiply to c and add to b. For the trinomial x^2 + 8x + 15, those numbers are 3 and 5 because 3 times 5 equals 15 and 3 plus 5 equals 8. This gives the factored form (x + 3)(x + 5).",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Factor the trinomial x^2 + 12x + 20 into two binomials.",
    "options": [
      {
        "id": "option-1",
        "label": "(x + 6)(x + 4)"
      },
      {
        "id": "option-2",
        "label": "(x + 12)(x + 1)"
      },
      {
        "id": "option-3",
        "label": "(x + 10)(x + 2)"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Look for two numbers that multiply to the constant term 20 and add to the coefficient of x, which is 12.",
      "Check whether the pair you choose multiplies to 20 and adds to 12."
    ],
    "explanation": "The two numbers must multiply to 20 and add to 12. The numbers 10 and 2 satisfy this because 10 times 2 equals 20 and 10 plus 2 equals 12. Therefore the factored form is (x + 10)(x + 2).",
    "equationSteps": [
      {
        "operationLabel": "Rewrite the trinomial",
        "expressionLatex": "x^2 + 5x + 6 = 0",
        "explanation": "We start with a standard quadratic trinomial set equal to zero."
      },
      {
        "operationLabel": "Find two numbers",
        "expressionLatex": "m = 2, n = 3",
        "explanation": "We need two integers whose product is 6 and whose sum is 5."
      },
      {
        "operationLabel": "Split the middle term and factor by grouping",
        "expressionLatex": "x^2 + 2x + 3x + 6 = (x + 3)(x + 2) = 0",
        "explanation": "We rewrite 5x as 2x + 3x and then factor out the common binomials to get the factored form."
      },
      {
        "operationLabel": "Solve for x",
        "expressionLatex": "x + 3 = 0, x + 2 = 0",
        "explanation": "We apply the zero product property to each factor and isolate x."
      },
      {
        "operationLabel": "State the solutions",
        "expressionLatex": "x = -3, x = -2",
        "explanation": "The two values that satisfy the original equation are negative 3 and negative 2."
      }
    ]
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "Applying the quadratic formula",
    "instruction": "To solve a quadratic equation using the quadratic formula, identify the coefficients a, b, and c from the standard form ax^2 + bx + c = 0, then substitute them into x = (-b ± sqrt(b^2 - 4ac)) / (2a) and simplify. For the equation 2x^2 + 3x - 4 = 0, a = 2, b = 3, and c = -4. Substituting gives x = (-3 ± sqrt(3^2 - 4(2)(-4))) / (4), which simplifies to x = (-3 ± sqrt(9 + 32)) / 4 = (-3 ± sqrt(41)) / 4. This yields two exact solutions.",
    "activityId": "concept-check",
    "equationSteps": [
      {
        "operationLabel": "Identify coefficients",
        "expressionLatex": "a=3, b=-2, c=1",
        "explanation": "The standard form of a quadratic equation is ax^2 + bx + c = 0, so we read off the values of a, b, and c directly from the example equation 3x^2 - 2x + 1 = 0."
      },
      {
        "operationLabel": "Substitute into the quadratic formula",
        "expressionLatex": "x = {-b +- sqrt(b^2 - 4ac)}/{2a} = {-(-2) +- sqrt((-2)^2 - 4(3)(1))}/{2(3)}",
        "explanation": "Insert the identified coefficients into the quadratic formula x = (-b +- sqrt(b^2 - 4ac))/(2a) and keep the signs exact."
      },
      {
        "operationLabel": "Simplify the discriminant and the expression",
        "expressionLatex": "x = {2 +- sqrt(4 - 12)}/6 = {2 +- sqrt(-8)}/6 = {2 +- 2i sqrt(2)}/6 = {1 +- i sqrt(2)}/3",
        "explanation": "Compute the discriminant 4 - 12 = -8, rewrite sqrt(-8) as 2i sqrt(2), and reduce the fraction by dividing the numerator and denominator by 2."
      },
      {
        "operationLabel": "State the final solutions",
        "expressionLatex": "x = (1 + i sqrt(2))/3  or  x = (1 - i sqrt(2))/3",
        "explanation": "The two complex conjugate solutions are obtained by separating the plus-minus into two distinct values."
      }
    ],
    "formatLabel": "Lesson, equation steps and question",
    "predictionQuestion": "Solve 5x^2 + 4x - 3 = 0 using the quadratic formula. What is the value of the discriminant?",
    "options": [
      {
        "id": "option-1",
        "label": "72"
      },
      {
        "id": "option-2",
        "label": "96"
      },
      {
        "id": "option-3",
        "label": "76"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Identify the values of a, b, and c from the standard form of the equation.",
      "Recall that the discriminant is b^2 - 4ac and substitute the coefficients carefully."
    ],
    "explanation": "The discriminant is the expression under the square root in the quadratic formula, calculated as b^2 - 4ac. For 5x^2 + 4x - 3 = 0, a = 5, b = 4, and c = -3. Compute b^2: 4^2 = 16. Compute 4ac: 4(5)(-3) = -60. The discriminant is 16 - (-60) = 76."
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Solving equations by completing the square",
    "instruction": "To solve x^2 + bx + c = 0 by completing the square, first move the constant term to the right side, then add (b/2)^2 to both sides to create a perfect square trinomial on the left. For x^2 + 4x + 3 = 0, subtract 3 from both sides to get x^2 + 4x = -3, then add (4/2)^2 = 4 to both sides so the left side becomes (x + 2)^2 = 1.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "A student solves x^2 + 6x + 5 = 0 by completing the square. What is the equation after adding the correct term to both sides?",
    "options": [
      {
        "id": "option-1",
        "label": "(x + 3)^2 = -5"
      },
      {
        "id": "option-2",
        "label": "(x + 3)^2 = 4"
      },
      {
        "id": "option-3",
        "label": "(x + 6)^2 = 5"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "What is half of the coefficient of x before you square it?",
      "After moving the constant, what number must be added to both sides to complete the square?"
    ],
    "explanation": "Start with x^2 + 6x + 5 = 0. Move the constant to the right: x^2 + 6x = -5. The coefficient of x is 6, so half of it is 3, and squaring gives 9. Adding 9 to both sides yields x^2 + 6x + 9 = -5 + 9, which simplifies to (x + 3)^2 = 4.",
    "equationSteps": [
      {
        "operationLabel": "Start with the standard form",
        "expressionLatex": "ax^2 + bx + c = 0",
        "explanation": "Write the quadratic equation in standard form with all terms on one side."
      },
      {
        "operationLabel": "Isolate the constant term",
        "expressionLatex": "ax^2 + bx = -c",
        "explanation": "Move the constant term to the right side so the left side contains only variable terms."
      },
      {
        "operationLabel": "Add the square completion term",
        "expressionLatex": "ax^2 + bx + (b/2a)^2 = -c + (b/2a)^2",
        "explanation": "Add the square of half the coefficient of x to both sides to create a perfect square trinomial on the left."
      },
      {
        "operationLabel": "Factor the perfect square trinomial",
        "expressionLatex": "(x + b/2a)^2 = -c + (b/2a)^2",
        "explanation": "Rewrite the left side as the square of a binomial to prepare for taking the square root."
      },
      {
        "operationLabel": "Solve for x",
        "expressionLatex": "x = -b/2a +- sqrt(-c + (b/2a)^2)",
        "explanation": "Take the square root of both sides and isolate x to obtain the solutions."
      }
    ]
  }
}$sections$::jsonb,
  false,
  now()
)
on conflict (slug) do nothing;

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'compound-interest-hi',
  null,
  'curated',
  'Personal Finance',
  'Personal Finance: चक्रवृद्धि ब्याज कैसे काम करता है और साधारण ब्याज से कैसे अलग है',
  'चक्रवृद्धि ब्याज कैसे काम करता है और साधारण ब्याज से कैसे अलग है',
  'hi',
  'hi',
  12,
  $outline$[
  {
    "id": "section-1",
    "title": "साधारण और चक्रवृद्धि ब्याज के बीच मुख्य अंतर समझना",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "चक्रवृद्धि ब्याज में मूलधन पर ब्याज की गणना कैसे होती है",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "साधारण ब्याज का सूत्र और उसकी सीमाएं",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "चक्रवृद्धि ब्याज का सूत्र और उसके घटक",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  }
]$outline$::jsonb,
  $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "hi",
    "title": "साधारण और चक्रवृद्धि ब्याज के बीच मुख्य अंतर समझना",
    "instruction": "साधारण ब्याज हर वर्ष मूल राशि पर ही गणना होता है। चक्रवृद्धि ब्याज में हर वर्ष की ब्याज राशि पिछले वर्ष के कुल शेष पर जुड़ती है। उदाहरण के लिए, ₹10,000 पर 10% की दर से साधारण ब्याज में हर वर्ष ₹1,000 जुड़ता है, जबकि चक्रवृद्धि में पहले वर्ष के बाद शेष ₹11,000 हो जाता है और दूसरे वर्ष की ब्याज ₹1,100 बनती है।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "growth",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "यदि ₹5,000 पर 5% की दर से साधारण ब्याज लगाया जाए, तो दूसरे वर्ष का ब्याज कितना होगा?",
    "options": [
      {
        "id": "option-1",
        "label": "₹250"
      },
      {
        "id": "option-2",
        "label": "₹275"
      },
      {
        "id": "option-3",
        "label": "₹300"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "साधारण ब्याज में हर वर्ष मूल राशि ही आधार रहती है।",
      "दूसरे वर्ष की गणना भी ₹5,000 पर 5% से ही होगी।"
    ],
    "explanation": "साधारण ब्याज की गणना हमेशा मूल राशि पर होती है। मूल राशि ₹5,000 है और दर 5% है। इसलिए दूसरे वर्ष का ब्याज भी ₹5,000 का 5% यानी ₹250 होगा।"
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "hi",
    "title": "चक्रवृद्धि ब्याज में मूलधन पर ब्याज की गणना कैसे होती है",
    "instruction": "चक्रवृद्धि ब्याज में हर वर्ष का ब्याज पिछले वर्ष के अंतिम शेष पर गणना होता है। साधारण ब्याज में हर वर्ष का ब्याज केवल मूल राशि पर ही गणना होता है। उदाहरण के लिए, ₹10,000 पर 10% वार्षिक दर से पहले वर्ष का ब्याज ₹1,000 है, शेष ₹11,000; दूसरे वर्ष का ब्याज 10% × ₹11,000 = ₹1,100 है, शेष ₹12,100; तीसरे वर्ष का शेष ₹13,310 हो जाता है।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "growth",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "यदि किसी खाते में ₹5,000 मूलधन है और 10% वार्षिक दर से चक्रवृद्धि ब्याज लागू है, तो दूसरे वर्ष के अंत में शेष राशि कितनी होगी?",
    "options": [
      {
        "id": "option-1",
        "label": "₹6,050"
      },
      {
        "id": "option-2",
        "label": "₹6,000"
      },
      {
        "id": "option-3",
        "label": "₹5,550"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "पहले वर्ष के अंत में शेष राशि कितनी है?",
      "दूसरे वर्ष का ब्याज मूलधन पर नहीं, बल्कि पहले वर्ष के शेष पर गणना करें।"
    ],
    "explanation": "पहले वर्ष का ब्याज 10% × ₹5,000 = ₹500 है, अतः पहले वर्ष के अंत में शेष ₹5,500 है। दूसरे वर्ष का ब्याज 10% × ₹5,500 = ₹550 है। अतः दूसरे वर्ष के end में शेष ₹5,500 + ₹550 = ₹6,050 है।"
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "hi",
    "title": "साधारण ब्याज का सूत्र और उसकी सीमाएं",
    "instruction": "साधारण ब्याज की गणना मूलधन पर एक निश्चित दर से होती है, इसलिए हर वर्ष का ब्याज मूलधन × दर के बराबर रहता है। मूलधन 5000 रुपये और दर 8% होने पर पहले वर्ष का ब्याज 5000 × 0.08 = 400 रुपये होगा। दूसरे वर्ष का ब्याज भी 400 रुपये ही रहेगा क्योंकि मूलधन नहीं बदला।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "growth",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "यदि मूलधन 3000 रुपये है और दर 6% है, तो तीसरे वर्ष का साधारण ब्याज कितना होगा?",
    "options": [
      {
        "id": "option-1",
        "label": "216 रुपये, क्योंकि 3000 × 0.072 को गलत दर से गुणा किया गया"
      },
      {
        "id": "option-2",
        "label": "120 रुपये, क्योंकि 3000 × 0.04 को गलत दर से गुणा किया गया"
      },
      {
        "id": "option-3",
        "label": "180 रुपये"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "साधारण ब्याज में मूलधन हर वर्ष एक समान रहता है।",
      "तीसरे वर्ष का ब्याज निकालने के लिए मूलधन और दर का ही उपयोग करें।"
    ],
    "explanation": "साधारण ब्याज में मूलधन स्थिर रहता है, इसलिए तीसरे वर्ष का ब्याज भी मूलधन 3000 रुपये और दर 6% पर 3000 × 0.06 = 180 रुपये होगा।"
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "hi",
    "title": "चक्रवृद्धि ब्याज का सूत्र और उसके घटक",
    "instruction": "चक्रवृद्धि ब्याज में हर वर्ष का ब्याज पिछले वर्ष की शेष राशि पर गणना की जाती है। साधारण ब्याज में हर वर्ष का ब्याज केवल मूलधन पर गणना की जाती है। उदाहरण के लिए, ₹10,000 पर 10% दर से पहले वर्ष का ब्याज ₹1,000 है, दूसरे वर्ष का ब्याज ₹1,100 है क्योंकि अब शेष राशि ₹11,000 हो गई है, और तीसरे वर्ष का ब्याज ₹1,210 है।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "growth",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "एक व्यक्ति ने ₹5,000 मूलधन पर 10% वार्षिक दर से 3 वर्ष के लिए निवेश किया। साधारण ब्याज के अनुसार कुल ब्याज कितना होगा?",
    "options": [
      {
        "id": "option-1",
        "label": "₹5,150"
      },
      {
        "id": "option-2",
        "label": "₹1,500"
      },
      {
        "id": "option-3",
        "label": "₹1,650"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "साधारण ब्याज हमेशा मूलधन पर आधारित होता है, न कि बढ़ती हुई शेष राशि पर।",
      "कुल समय 3 वर्ष है और दर 10% है, अतः मूलधन का 10% प्रति वर्ष निकालें।"
    ],
    "explanation": "साधारण ब्याज का सूत्र मूलधन × दर × समय है। यहाँ मूलधन ₹5,000, दर 10% और समय 3 वर्ष है। अतः कुल साधारण ब्याज 5000 × 0.10 × 3 = ₹1,500 होगा।"
  }
}$sections$::jsonb,
  false,
  now()
)
on conflict (slug) do nothing;
