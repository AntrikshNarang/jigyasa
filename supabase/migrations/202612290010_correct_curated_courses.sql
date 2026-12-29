-- Correct wrong facts, contradictory questions and mis-ordered diagrams in the curated courses.
-- Matches src/content/curated-courses.json. tests/db.test.ts checks that the two stay the same.
-- `reviewed` becomes false until a named person has checked each course.
-- Applying this twice is safe.

alter table public.courses disable trigger trg_courses_publish_immutability;

update public.courses set
  sections_json = sections_json || $sections${
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "Factor quadratic expressions",
    "instruction": "A quadratic expression has the form ax^2 + bx + c where a, b, and c are constants. To factor it, find two numbers that multiply to a*c and add to b, then split the middle term and group. For x^2 + 5x + 6, the product a*c is 6 and the pair 2 and 3 works because 2*3 = 6 and 2+3 = 5, giving (x+2)(x+3).",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Factor x^2 + 7x + 12 into two binomials.",
    "options": [
      {
        "id": "option-1",
        "label": "(x+3)(x+4)"
      },
      {
        "id": "option-2",
        "label": "(x+2)(x+6)"
      },
      {
        "id": "option-3",
        "label": "(x+1)(x+12)"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Look for two numbers whose product equals the constant term and whose sum equals the middle coefficient.",
      "Check that the two numbers you choose multiply to the constant term and add to the middle term coefficient."
    ],
    "explanation": "Here a=1, b=7, c=12 so a*c = 12. The numbers 3 and 4 multiply to 12 and add to 7. Splitting gives x^2 + 3x + 4x + 12, grouping to x(x+3) + 4(x+3), and factoring out (x+3) yields (x+3)(x+4).",
    "equationSteps": [
      {
        "operationLabel": "Identify coefficients",
        "expressionLatex": "6x^2 + 11x + 5 = 0",
        "explanation": "Compare with ax^2 + bx + c = 0. Here a = 6, b = 11, and c = 5."
      },
      {
        "operationLabel": "Find factor pair",
        "expressionLatex": "ac = 6 \\cdot 5 = 30",
        "explanation": "Look for two numbers that multiply to 30 and add to 11. The pair is 6 and 5."
      },
      {
        "operationLabel": "Split the middle term",
        "expressionLatex": "6x^2 + 6x + 5x + 5 = 0",
        "explanation": "Rewrite 11x as 6x + 5x, then group the terms in pairs."
      },
      {
        "operationLabel": "Factor by grouping",
        "expressionLatex": "6x(x + 1) + 5(x + 1) = 0",
        "explanation": "Take the common factor out of each pair. Both pairs now share x + 1."
      },
      {
        "operationLabel": "Solve for roots",
        "expressionLatex": "(6x + 5)(x + 1) = 0",
        "explanation": "Set each factor equal to zero. The roots are x = -5/6 and x = -1."
      }
    ]
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Complete the square method",
    "instruction": "To complete the square for x^2 + bx + c = 0, first move c to the other side, then add (b/2)^2 to both sides to form a perfect square trinomial. For x^2 + 6x + 5 = 0, this gives (x + 3)^2 = 4, so x + 3 = ±2 and the solutions are x = -1 and x = -5.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Solve x^2 + 8x + 12 = 0 by completing the square. What are the two solutions?",
    "options": [
      {
        "id": "option-1",
        "label": "x = 2 or x = 4"
      },
      {
        "id": "option-2",
        "label": "x = -4 or x = 0"
      },
      {
        "id": "option-3",
        "label": "x = -2 or x = -6"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Add the square of half the coefficient of x to both sides before factoring.",
      "Remember to include both the positive and negative roots after taking the square root."
    ],
    "explanation": "Move 12 to the right: x^2 + 8x = -12. Add (8/2)^2 = 16 to both sides: x^2 + 8x + 16 = 4. Factor as (x + 4)^2 = 4. Take square root: x + 4 = ±2. Thus x = -2 or x = -6.",
    "equationSteps": [
      {
        "operationLabel": "Isolate the constant term",
        "expressionLatex": "x^2 + 6x = 7",
        "explanation": "Move the constant 7 to the right side so the left side contains only the variable terms."
      },
      {
        "operationLabel": "Complete the square",
        "expressionLatex": "x^2 + 6x + 9 = 7 + 9",
        "explanation": "Add the square of half the coefficient of x, which is 9, to both sides to form a perfect square trinomial on the left."
      },
      {
        "operationLabel": "Factor the perfect square trinomial",
        "expressionLatex": "(x + 3)^2 = 16",
        "explanation": "Rewrite the left side as the square of a binomial and simplify the right side to 16."
      },
      {
        "operationLabel": "Take the square root of both sides",
        "expressionLatex": "x + 3 = \\pm 4",
        "explanation": "Apply the square root to both sides and include the plus or minus sign to account for both possible roots."
      },
      {
        "operationLabel": "Solve for x",
        "expressionLatex": "x = -3 \\pm 4",
        "explanation": "Subtract 3 from both sides and write the two solutions as x = 1 and x = -7."
      }
    ]
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "Apply the quadratic formula",
    "instruction": "To apply the quadratic formula, first identify a, b, and c from ax^2 + bx + c = 0, then compute the discriminant b^2 - 4ac, and substitute these into x = (-b ± sqrt(b^2 - 4ac)) / (2a). For x^2 + 4x - 5 = 0, a = 1, b = 4, and c = -5, so the discriminant is 4^2 - 4(1)(-5) = 16 + 20 = 36, giving x = (-4 ± 6) / 2, which yields x = 1 and x = -5.",
    "activityId": "concept-check",
    "equationSteps": [
      {
        "operationLabel": "Step 1: Identify coefficients",
        "expressionLatex": "2x^2 + 5x - 3 = 0",
        "explanation": "The equation is 2x^2 + 5x - 3 = 0, so a = 2, b = 5, and c = -3."
      },
      {
        "operationLabel": "Step 2: Substitute into the quadratic formula",
        "expressionLatex": "x = \\frac{-5 \\pm \\sqrt{5^2 - 4(2)(-3)}}{2(2)}",
        "explanation": "Substitute a = 2, b = 5, and c = -3 into x = (-b ± sqrt(b^2 - 4ac)) / (2a)."
      },
      {
        "operationLabel": "Step 3: Simplify the discriminant",
        "expressionLatex": "x = (-5 \\pm \\sqrt{25 + 24}) / 4",
        "explanation": "Compute 5^2 - 4(2)(-3) = 25 + 24 = 49, so the expression becomes x = (-5 ± sqrt(49)) / 4."
      },
      {
        "operationLabel": "Step 4: Evaluate the square root",
        "expressionLatex": "x = (-5 \\pm 7) / 4",
        "explanation": "Since sqrt(49) = 7, the equation simplifies to x = (-5 ± 7) / 4."
      },
      {
        "operationLabel": "Step 5: Solve for both roots",
        "expressionLatex": "x = (-5 + 7) / 4  or  x = (-5 - 7) / 4",
        "explanation": "Separate the plus and minus cases to find x = 2/4 = 1/2 and x = -12/4 = -3."
      }
    ],
    "formatLabel": "Lesson, equation steps and question",
    "predictionQuestion": "A gardener wants to find where a parabola crosses the x-axis for the equation x^2 + 6x + 8 = 0. What are the two solutions?",
    "options": [
      {
        "id": "option-1",
        "label": "x = -2 and x = -4"
      },
      {
        "id": "option-2",
        "label": "x = -3 and x = -5"
      },
      {
        "id": "option-3",
        "label": "x = 2 and x = -8"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Identify a, b, and c from the equation before computing the discriminant.",
      "Compute the discriminant b^2 - 4ac first, then substitute into the formula."
    ],
    "explanation": "Here a = 1, b = 6, and c = 8. The discriminant is 6^2 - 4(1)(8) = 36 - 32 = 4. Then x = (-6 ± 2) / 2 gives x = -2 and x = -4."
  }
}$sections$::jsonb,
  reviewed = false,
  updated_at = now()
where slug = 'quadratic-equations-en' and visibility = 'curated';

update public.courses set
  sections_json = sections_json || $sections${
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Apply Newton's second law to calculate acceleration",
    "instruction": "Newton's second law links force, mass, and acceleration: F = ma, where F is the net force in newtons, m is the mass in kilograms, and a is the acceleration in m/s^2. Dividing by the mass gives a = F/m. A larger net force gives more acceleration, and a larger mass gives less for the same force. For example, a net force of 10 N on a 5 kg box gives a = 10/5 = 2 m/s^2.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "A 12 kg cart is pushed by a net force of 6 N. What is its acceleration?",
    "options": [
      {
        "id": "option-1",
        "label": "18 m/s^2"
      },
      {
        "id": "option-2",
        "label": "0.042 m/s^2"
      },
      {
        "id": "option-3",
        "label": "0.5 m/s^2"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Divide the net force by the mass to find acceleration.",
      "Use the relationship between force, mass, and acceleration."
    ],
    "explanation": "The net force of 6 N acts on the 12 kg mass. Using F = ma, acceleration equals force divided by mass, so 6 N / 12 kg = 0.5 m/s^2.",
    "equationSteps": [
      {
        "operationLabel": "State Newton's second law",
        "expressionLatex": "F = ma",
        "explanation": "Newton's second law states that the net force on an object equals its mass multiplied by its acceleration."
      },
      {
        "operationLabel": "Rearrange for acceleration",
        "expressionLatex": "a = F/m",
        "explanation": "To find acceleration, divide the net force by the mass of the object."
      },
      {
        "operationLabel": "Substitute numerical values",
        "expressionLatex": "a = 10 / 5",
        "explanation": "Insert a net force of 10 N and a mass of 5 kg into the rearranged formula."
      },
      {
        "operationLabel": "Compute the result",
        "expressionLatex": "a = 2",
        "explanation": "The acceleration is 2 m/s^2 when a 10 N force acts on a 5 kg mass."
      }
    ]
  }
}$sections$::jsonb,
  reviewed = false,
  updated_at = now()
where slug = 'newtons-laws-motion-en' and visibility = 'curated';

update public.courses set
  sections_json = sections_json || $sections${
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Exploring conditional probability",
    "instruction": "Conditional probability measures the chance of an event occurring given that another event has already happened. It is calculated by dividing the joint probability of both events by the probability of the given event. For example, if 12 out of 100 students study both math and science, and 40 out of 100 study math, the conditional probability that a student studies science given they study math is 12 divided by 40, which equals 0.3.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "In a library, 25 out of 200 books are mystery novels and also written by female authors. If 50 out of 200 books are written by female authors, what is the probability that a randomly selected book is a mystery novel given that it is written by a female author?",
    "options": [
      {
        "id": "option-1",
        "label": "0.125"
      },
      {
        "id": "option-2",
        "label": "0.5"
      },
      {
        "id": "option-3",
        "label": "0.25"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Use the fraction of books that are both mystery and by female authors relative to the total female-authored books.",
      "Divide the count of books that satisfy both conditions by the count of books that satisfy the given condition."
    ],
    "explanation": "The joint probability of being both a mystery novel and written by a female author is 25 out of 200. The probability of being written by a female author is 50 out of 200. Dividing 25 by 50 gives 0.5.",
    "equationSteps": [
      {
        "operationLabel": "Define the sample space and event",
        "expressionLatex": "S = {1, 2, 3, 4}",
        "explanation": "The sample space S contains 4 equally likely outcomes for one roll of a fair four-sided die."
      },
      {
        "operationLabel": "Calculate the probability of event A",
        "expressionLatex": "P(A) = 2/4",
        "explanation": "Event A consists of outcomes 1 and 2, so its probability is 2 out of 4 total outcomes."
      },
      {
        "operationLabel": "Calculate the probability of event B given A",
        "expressionLatex": "P(B|A) = 1/2",
        "explanation": "Given that outcome 1 or 2 occurred, event B is defined as the outcome being even, leaving 1 favorable case out of 2 remaining outcomes."
      }
    ]
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "Applying Bayes theorem to diagnostic tests",
    "instruction": "When a medical test is evaluated, prevalence is the base rate of the disease in the population, sensitivity is the true positive rate, and specificity is the true negative rate. Bayes theorem updates the prior probability using these rates to find the posterior probability that a person with a positive result actually has the disease. For a disease with prevalence 0.02, sensitivity 0.90, and specificity 0.95, the probability of having the disease given a positive test is 0.018 / (0.018 + 0.049), which is about 0.269.",
    "activityId": "concept-check",
    "equationSteps": [
      {
        "operationLabel": "Define prevalence and test characteristics",
        "expressionLatex": "P(D) = 0.10, P(T^+ | D) = 0.95, P(T^- | D^c) = 0.90",
        "explanation": "The disease prevalence is 10 percent, the test sensitivity is 95 percent, and the specificity is 90 percent."
      },
      {
        "operationLabel": "Compute the false positive rate",
        "expressionLatex": "P(T^+ | D^c) = 1 - 0.90 = 0.10",
        "explanation": "The false positive rate equals 1 minus the specificity, which gives 10 percent."
      },
      {
        "operationLabel": "Apply Bayes theorem",
        "expressionLatex": "P(D | T^+) = P(T^+ | D) P(D) / [P(T^+ | D) P(D) + P(T^+ | D^c) P(D^c)]",
        "explanation": "Bayes theorem combines the likelihood, prevalence, and false positive rate to update the probability of disease after a positive test."
      },
      {
        "operationLabel": "Substitute values and simplify",
        "expressionLatex": "P(D | T^+) = (0.95)(0.10) / [(0.95)(0.10) + (0.10)(0.90)]",
        "explanation": "Inserting the numerical values yields a numerator of 0.095 and a denominator of 0.185, so the posterior probability is 0.095 divided by 0.185."
      },
      {
        "operationLabel": "Calculate the posterior probability",
        "expressionLatex": "P(D | T^+) = 0.095 / 0.185 = 0.5135",
        "explanation": "The final posterior probability is approximately 0.514, meaning a positive test raises the disease probability from 10 percent to about 51.4 percent."
      }
    ],
    "formatLabel": "Lesson, equation steps and question",
    "predictionQuestion": "A rare condition affects 2% of a population. A test for it has 90% sensitivity and 90% specificity. What is the probability that a person with a positive test actually has the condition?",
    "options": [
      {
        "id": "option-1",
        "label": "0.155"
      },
      {
        "id": "option-2",
        "label": "0.9000"
      },
      {
        "id": "option-3",
        "label": "0.0200"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Compute the false positive rate from specificity and the proportion of healthy people before combining with true positives.",
      "Use the ratio of true positives to the total number of positive tests, weighting by the base rate of the condition."
    ],
    "explanation": "To find P(Condition|Positive), first compute the false positive rate as 1 - specificity = 0.10. The complement of prevalence is 1 - 0.02 = 0.98. Using Bayes theorem: (0.02 * 0.90) / [(0.02 * 0.90) + (0.98 * 0.10)] = 0.018 / (0.018 + 0.098) = 0.018 / 0.116 ≈ 0.155."
  }
}$sections$::jsonb,
  reviewed = false,
  updated_at = now()
where slug = 'probability-bayes-en' and visibility = 'curated';

update public.courses set
  sections_json = sections_json || $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "hi",
    "title": "द्रव्यमान संरक्षण के नियम का अर्थ",
    "instruction": "द्रव्यमान संरक्षण के नियम के अनुसार, रासायनिक अभिक्रिया में द्रव्यमान न तो उत्पन्न होता है और न ही नष्ट होता है, इसलिए संतुलित समीकरण के दोनों पक्षों में प्रत्येक तत्व के परमाणुओं की संख्या समान होनी चाहिए। समीकरण को संतुलित करने के लिए केवल गुणांकों को बदलें, सूत्र के अंदर के सबस्क्रिप्ट को नहीं। उदाहरण के लिए, 2 H2O में 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "balance",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "यदि 3 CO2 में 3 कार्बन और 6 ऑक्सीजन परमाणु हैं, तो 5 CO2 में कुल कितने ऑक्सीजन परमाणु होंगे?",
    "options": [
      {
        "id": "option-1",
        "label": "10"
      },
      {
        "id": "option-2",
        "label": "6"
      },
      {
        "id": "option-3",
        "label": "8"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "गुणांक को सूत्र के बाहर रखें और सबस्क्रिप्ट से गुणा करें।",
      "सूत्र के अंदर के संख्या को न बदलें, केवल बाहर के गुणांक से गुणा करें।"
    ],
    "explanation": "5 CO2 में 5 कार्बन और 10 ऑक्सीजन परमाणु हैं। 3 CO2 में 6 ऑक्सीजन परमाणु दिए गए हैं, जो 3 गुणांक के कारण 3 गुणा 2 के बराबर हैं। 5 गुणांक के लिए ऑक्सीजन परमाणु 5 गुणा 2 = 10 होंगे।"
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "hi",
    "title": "रासायनिक समीकरणों में असंतुलित परमाणुओं की पहचान",
    "instruction": "एक संतुलित समीकरण में दोनों पक्षों पर प्रत्येक तत्व के परमाणुओं की संख्या समान होती है। असंतुलित समीकरण में यह संख्या अलग-अलग होती है। उदाहरण के लिए, समीकरण H2 + O2 -> H2O में बाएँ पक्ष पर 2 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं, जबकि दाएँ पक्ष पर 2 हाइड्रोजन और 1 ऑक्सीजन परमाणु हैं, इसलिए ऑक्सीजन असंतुलित है।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "balance",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "समीकरण N2 + H2 -> 2NH3 में बाएँ पक्ष पर 2 नाइट्रोजन और 2 हाइड्रोजन परमाणु हैं, जबकि दाएँ पक्ष पर 2 नाइट्रोजन और 6 हाइड्रोजन परमाणु हैं। किस तत्व के परमाणु असंतुलित हैं?",
    "options": [
      {
        "id": "option-1",
        "label": "नाइट्रोजन"
      },
      {
        "id": "option-2",
        "label": "ऑक्सीजन"
      },
      {
        "id": "option-3",
        "label": "हाइड्रोजन"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "दोनों पक्षों पर हर तत्व के परमाणु अलग-अलग गिनें।",
      "जिस तत्व की संख्या दोनों पक्षों पर समान नहीं है, वही असंतुलित है।"
    ],
    "explanation": "बाएँ पक्ष पर 2 हाइड्रोजन परमाणु हैं और दाएँ पक्ष पर 6, जबकि नाइट्रोजन दोनों पक्षों पर 2-2 है। इसलिए हाइड्रोजन असंतुलित है। H2 के आगे 3 लगाने पर समीकरण N2 + 3H2 -> 2NH3 संतुलित हो जाता है।"
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "hi",
    "title": "गुणांक लगाकर समीकरण को संतुलित करना",
    "instruction": "जब किसी रासायनिक समीकरण में दोनों पक्षों पर परमाणुओं की संख्या असमान होती है, तो हम गुणांक लगाकर उसे संतुलित करते हैं। गुणांक रासायनिक सूत्र के आगे रखे जाते हैं और वे पूरे सूत्र के परमाणुओं को गुणा करते हैं। उदाहरण के लिए, 2H2O में 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं। इसी प्रकार, 1CO2 में 1 कार्बन और 2 ऑक्सीजन परमाणु हैं।",
    "activityId": "concept-check",
    "formatLabel": "पाठ और एक सवाल",
    "predictionQuestion": "3H2O और 2CO2 को मिलाकर हाइड्रोजन परमाणुओं की कुल संख्या कितनी है?",
    "options": [
      {
        "id": "option-1",
        "label": "4"
      },
      {
        "id": "option-2",
        "label": "6"
      },
      {
        "id": "option-3",
        "label": "2"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "गुणांक को सूत्र के अंदर के सभी परमाणुओं से गुणा करें।",
      "केवल उस सूत्र पर ध्यान दें जिसमें हाइड्रोजन है।"
    ],
    "explanation": "3H2O में 3 गुना 2 बराबर 6 हाइड्रोजन परमाणु हैं। 2CO2 में कोई हाइड्रोजन नहीं है। इसलिए कुल हाइड्रोजन परमाणु 6 हैं।"
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "hi",
    "title": "संतुलित समीकरणों की जाँच",
    "instruction": "संतुलित समीकरणों की जाँच के लिए दोनों पक्षों पर प्रत्येक तत्व के परमाणुओं की संख्या गिनें। संतुलित समीकरण में प्रत्येक तत्व के परमाणु दोनों तरफ समान होते हैं। उदाहरण के लिए, 2H2 + O2 -> 2H2O में बाईं ओर 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं, जबकि दाईं ओर 2H2O में 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं, इसलिए यह समीकरण संतुलित है।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "balance",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "समीकरण 3N2 + 6H2 -> 2NH3 की जाँच करें। बाईं ओर नाइट्रोजन के कितने परमाणु हैं?",
    "options": [
      {
        "id": "option-1",
        "label": "2"
      },
      {
        "id": "option-2",
        "label": "12"
      },
      {
        "id": "option-3",
        "label": "6"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "गुणांक और सूत्र में उपस्थित नाइट्रोजन के परमाणुओं को गुणा करके गिनें।",
      "बाईं ओर के गुणांक 3 को N2 में 2 नाइट्रोजन परमाणुओं से गुणा करें।"
    ],
    "explanation": "बाईं ओर 3N2 में 3 गुणा 2 बराबर 6 नाइट्रोजन परमाणु हैं। दाईं ओर 2NH3 में 2 नाइट्रोजन परमाणु हैं। चूँकि 6 और 2 बराबर नहीं हैं, यह समीकरण संतुलित नहीं है।"
  }
}$sections$::jsonb,
  reviewed = false,
  updated_at = now()
where slug = 'chemical-reactions-balancing-hi' and visibility = 'curated';

update public.courses set
  sections_json = sections_json || $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "Binary Search ka basic concept aur sorted array ki requirement",
    "instruction": "Binary search sirf sorted array par kaam karta hai kyunki hum har step mein half interval ko narrow karte hain based on comparison. Agar array sorted nahi hai toh midpoint ka left ya right half mein target hone ka guarantee nahi rehta. Isliye sorted order ek mandatory requirement hai. Iterative approach mein low aur high pointers ko update karke half interval shrink kiya jata hai. Example ke liye array [2, 5, 8, 12, 15] mein target 8 ko find karne par low=0 aur high=4 se midpoint 2 aata hai jahan 8 match ho jata hai.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Agar array [1, 3, 7, 10, 14] sorted hai aur target 10 hai toh midpoint index kya hoga starting low=0 aur high=4 se?",
    "options": [
      {
        "id": "option-1",
        "label": "3"
      },
      {
        "id": "option-2",
        "label": "4"
      },
      {
        "id": "option-3",
        "label": "2"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Starting low aur high values se midpoint nikalne ka formula yaad karo."
    ],
    "explanation": "Midpoint nikalne ke liye (low + high) / 2 formula use hota hai. Yahan (0 + 4) / 2 = 2 aata hai jo ki index 2 par value 7 hai. Lekin target 10 hai jo index 3 par hai isliye next step mein low 3 ho jayega. Starting midpoint index 2 hi hota hai.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "sorted array",
          "detail": "input mein data sorted hona zaroori hai"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "mid point calculate",
          "detail": "low aur high ke beech ka midpoint nikalna"
        },
        {
          "id": "a3",
          "kind": "decision",
          "label": "target compare",
          "detail": "target ko mid value se compare karna"
        },
        {
          "id": "a4",
          "kind": "process",
          "label": "narrow interval",
          "detail": "target ke hisaab se interval shrink karna"
        },
        {
          "id": "a5",
          "kind": "output",
          "label": "result found",
          "detail": "target mil gaya ya nahi batana"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "start search",
          "animated": true
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "mid value ready",
          "animated": true
        },
        {
          "from": "a3",
          "to": "a5",
          "label": "match found",
          "animated": true
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "target mismatch",
          "animated": true
        },
        {
          "from": "a4",
          "to": "a2",
          "label": "naya mid nikalo",
          "animated": true
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "interval khatam, nahi mila",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "sorted array ki requirement samajhna hai, kyunki binary search tabhi kaam karta hai jab data pehle se sorted ho"
        },
        {
          "activeNodeId": "a2",
          "caption": "ab mid point calculate karte hain low aur high index ke beech se"
        },
        {
          "activeNodeId": "a3",
          "caption": "phir target ko mid value se compare karte hain ki left ya right jana hai"
        },
        {
          "activeNodeId": "a4",
          "caption": "agar mismatch hai toh interval narrow karke half mein search karte hain"
        },
        {
          "activeNodeId": "a5",
          "caption": "ant mein result found ya not found ka output dete hain"
        }
      ]
    }
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "For loop se iterative binary search implement karna",
    "instruction": "Iterative binary search mein hum low aur high pointers se ek search window banate hain. Har iteration mein mid index calculate karke target ko mid element se compare karte hain. Agar target chhota hai toh high ko mid-1 par set karte hain, aur agar bada hai toh low ko mid+1 par set karte hain. Is tarah search window har step mein half ho jati hai. Example ke liye, array [10, 20, 30, 40, 50] mein 30 dhoondhne ke liye low=0 aur high=4 se shuru karte hain, mid=2 par 30 milta hai toh answer 2 aata hai.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Array [5, 15, 25, 35, 45] mein 15 dhoondhne ke liye low=0 aur high=4 se shuru karke pehli mid calculation ke baad low aur high kya honge?",
    "options": [
      {
        "id": "option-1",
        "label": "low=0, high=1"
      },
      {
        "id": "option-2",
        "label": "low=1, high=2"
      },
      {
        "id": "option-3",
        "label": "low=0, high=2"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Pehle mid index nikal ke target se compare karo aur dekho kaunsa half discard karna hai.",
      "Agar target mid element se bada hai toh low update hota hai, warna high update hota hai."
    ],
    "explanation": "Pehle mid = (0 + 4) / 2 = 2 hota hai, array[2] = 25 jo 15 se bada hai. Isliye target chhota hone par high = mid - 1 = 1 set hota hai. Low 0 hi rehta hai. Isliye final low=0 aur high=1.",
    "flow": {
      "nodes": [
        {
          "id": "start",
          "kind": "input",
          "label": "sorted array input",
          "detail": "array jo pehle se sorted ho aur target value ho"
        },
        {
          "id": "init",
          "kind": "process",
          "label": "low aur high init",
          "detail": "low ko 0 aur high ko n-1 set karte hai"
        },
        {
          "id": "mid",
          "kind": "process",
          "label": "mid calculate karna",
          "detail": "mid = low + (high - low)/2 se overflow avoid hota hai"
        },
        {
          "id": "comp",
          "kind": "decision",
          "label": "target compare",
          "detail": "target ko mid element se compare karke low ya high update karna"
        },
        {
          "id": "found",
          "kind": "output",
          "label": "result return",
          "detail": "target ka index return karna"
        },
        {
          "id": "end",
          "kind": "output",
          "label": "loop end",
          "detail": "low, high se bada hone par loop ruk jata hai aur target nahi milta"
        }
      ],
      "edges": [
        {
          "from": "start",
          "to": "init",
          "label": "array milta hai",
          "animated": true
        },
        {
          "from": "init",
          "to": "mid",
          "label": "init ke baad",
          "animated": false
        },
        {
          "from": "mid",
          "to": "comp",
          "label": "mid value ready",
          "animated": true
        },
        {
          "from": "comp",
          "to": "found",
          "label": "target match",
          "animated": false
        },
        {
          "from": "comp",
          "to": "mid",
          "label": "low ya high badla, phir se",
          "animated": true
        },
        {
          "from": "comp",
          "to": "end",
          "label": "window khatam",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "init",
          "caption": "low aur high ko initialize karte hai taaki search window define ho sake"
        },
        {
          "activeNodeId": "mid",
          "caption": "mid point calculate karke search window ka center find karte hai"
        },
        {
          "activeNodeId": "comp",
          "caption": "target ko mid element se compare karke decide karte hai ki left ya right side jana hai"
        },
        {
          "activeNodeId": "found",
          "caption": "agar target match ho gaya to uska index return karte hai"
        },
        {
          "activeNodeId": "end",
          "caption": "agar low, high se bada ho gaya to loop rukta hai aur target array mein nahi hai"
        }
      ]
    }
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Recursion base case aur half interval logic samajhna",
    "instruction": "Binary search recursion mein har call ek naya search window banata hai jisme low aur high pointers shrink hote hain, aur base case tab hota hai jab low high se bada ho jaye ya element mil jaye. Example: array [2, 4, 6, 8, 10] mein 4 dhoondhne ke liye pehla mid index 2 par 6 hai, toh high 1 ho jata hai, phir mid index 0 par 2 hai, toh low 1 ho jata hai, aur mid index 1 par 4 mil jata hai.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Array [1, 3, 5, 7, 9] mein 7 dhoondhne ke liye pehla mid 2 par 5 hai, toh low 0 se 3 ho jayega, phir agla mid kya index par hoga?",
    "options": [
      {
        "id": "option-1",
        "label": "Index 4"
      },
      {
        "id": "option-2",
        "label": "Index 3"
      },
      {
        "id": "option-3",
        "label": "Index 2"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Har recursive call ke baad low aur high ke beech ka naya mid nikalna hota hai.",
      "Window shrink hone ke baad naya mid low aur high ke average se nikalta hai."
    ],
    "explanation": "Pehle mid 2 par 5 mila, 7 bada hai toh low 0 se 3 ho jata hai. Ab window 3 se 4 hai, toh mid (3+4)//2 = 3 par 7 mil jata hai."
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "Time complexity O log n ka derivation",
    "instruction": "Binary search mein har step par search window lagbhag half ho jati hai, kyunki middle element ke ek taraf wala portion discard ho jata hai. Isliye n elements ki window ko 1 element tak laane mein lagbhag log base 2 of n baar half karna padta hai, jo O(log n) time complexity deta hai. Example ke liye 64 elements ko 6 baar half karne par window 1 element ki ho jati hai, aur 256 elements ko 8 baar. Us aakhri element ko check karne mein ek aur step lagta hai, lekin isse O(log n) nahi badalta.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Ek sorted array mein 128 elements hain aur har step par search window half ho rahi hai. Window ko 1 element tak laane ke liye use kitni baar half karna padega?",
    "options": [
      {
        "id": "option-1",
        "label": "7 baar"
      },
      {
        "id": "option-2",
        "label": "6 baar"
      },
      {
        "id": "option-3",
        "label": "8 baar"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "128 ko 2 se baar-baar divide karke dekho ki 1 kab aata hai.",
      "2 ki kaunsi power 128 ke barabar hai?"
    ],
    "explanation": "128, 64, 32, 16, 8, 4, 2, 1. Yahan 128 ko 7 baar half karne par 1 aata hai, kyunki 2 ki power 7 = 128. Isliye log base 2 of 128 = 7.",
    "flow": {
      "nodes": [
        {
          "id": "start",
          "kind": "input",
          "label": "search start",
          "detail": "sorted array mein binary search shuru hota hai"
        },
        {
          "id": "mid",
          "kind": "process",
          "label": "mid calculate",
          "detail": "low aur high ka mid point nikalta hai"
        },
        {
          "id": "recur",
          "kind": "process",
          "label": "recursive call",
          "detail": "half interval par naya recursive call hota hai"
        },
        {
          "id": "base",
          "kind": "decision",
          "label": "base case",
          "detail": "low > high tab base case hit hota hai"
        },
        {
          "id": "end",
          "kind": "output",
          "label": "result",
          "detail": "target mil gaya ya window khatam ho gayi"
        }
      ],
      "edges": [
        {
          "from": "start",
          "to": "base",
          "label": "pehli window",
          "animated": true
        },
        {
          "from": "base",
          "to": "end",
          "label": "low > high, nahi mila",
          "animated": false
        },
        {
          "from": "base",
          "to": "mid",
          "label": "window bachi hai",
          "animated": true
        },
        {
          "from": "mid",
          "to": "end",
          "label": "target mil gaya",
          "animated": false
        },
        {
          "from": "mid",
          "to": "recur",
          "label": "mismatch",
          "animated": true
        },
        {
          "from": "recur",
          "to": "base",
          "label": "chhoti window",
          "animated": true
        }
      ],
      "steps": [
        {
          "activeNodeId": "start",
          "caption": "sorted array mein binary search shuru hota hai, low=0 aur high=n-1 set hota hai"
        },
        {
          "activeNodeId": "base",
          "caption": "har call par base case check hota hai, jab low > high tab recursion ruk jata hai"
        },
        {
          "activeNodeId": "mid",
          "caption": "mid point calculate hota hai aur target se compare kiya jata hai"
        },
        {
          "activeNodeId": "recur",
          "caption": "half interval shrink hone par naya recursive call hota hai jisme window size aadha ho jata hai"
        }
      ]
    }
  }
}$sections$::jsonb,
  reviewed = false,
  updated_at = now()
where slug = 'binary-search-recursion-hinglish' and visibility = 'curated';

update public.courses set
  sections_json = sections_json || $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "Git commit graph basics",
    "instruction": "A Git commit graph is a directed acyclic graph where each commit object stores pointers to its parent commit objects. When a new branch is created from main, the branch tip points to the same commit as main, and subsequent commits on the branch extend a new chain of commits from that shared point. A fast-forward merge moves the target branch pointer forward to the feature branch tip when no other work has occurred on the target branch, while a three-way merge creates a new merge commit with two parents when the target branch has also moved forward. For example, main has commits A and B, then a feature branch is created at B and adds commits C and D, and main later adds commit E; merging feature into main produces a merge commit M with two parents, E and D. Git also compares both with their common ancestor B, but B is not a parent of M.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Main has commits X and Y. A feature branch is created at Y and adds commits Z and W. Main then adds commit V. If feature is merged into main, what kind of merge occurs?",
    "options": [
      {
        "id": "option-1",
        "label": "Three-way merge with a merge commit"
      },
      {
        "id": "option-2",
        "label": "Fast-forward merge"
      },
      {
        "id": "option-3",
        "label": "Two-way merge without a merge commit"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Consider whether main has moved since the branch point.",
      "Think about what happens when both branch tips have new commits after the shared ancestor."
    ],
    "explanation": "Main moved to V after the branch point Y, so the histories diverge. Because both tips have new commits since the common ancestor Y, Git must create a merge commit with two parents instead of fast-forwarding. The merge commit has parents W and V with common ancestor Y.",
    "flow": {
      "nodes": [
        {
          "id": "c1",
          "kind": "process",
          "label": "commit object",
          "detail": "stores snapshot, author, message, parent refs"
        },
        {
          "id": "c2",
          "kind": "process",
          "label": "parent pointer",
          "detail": "points to previous commit id for history chain"
        },
        {
          "id": "c3",
          "kind": "process",
          "label": "branch divergence",
          "detail": "feature branch splits from main at a commit"
        },
        {
          "id": "c4",
          "kind": "process",
          "label": "fast-forward merge",
          "detail": "moves branch pointer ahead without new merge commit"
        },
        {
          "id": "c5",
          "kind": "process",
          "label": "three-way merge",
          "detail": "combines changes from two branches and common ancestor"
        },
        {
          "id": "c6",
          "kind": "decision",
          "label": "merge strategy",
          "detail": "choose fast-forward or three-way based on history"
        }
      ],
      "edges": [
        {
          "from": "c1",
          "to": "c2",
          "label": "has parent link to",
          "animated": false
        },
        {
          "from": "c2",
          "to": "c3",
          "label": "enables branch split",
          "animated": false
        },
        {
          "from": "c3",
          "to": "c6",
          "label": "time to merge",
          "animated": false
        },
        {
          "from": "c6",
          "to": "c4",
          "label": "target has not moved",
          "animated": false
        },
        {
          "from": "c6",
          "to": "c5",
          "label": "both sides moved",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "c1",
          "caption": "Start at a commit object which stores the snapshot and parent reference."
        },
        {
          "activeNodeId": "c2",
          "caption": "Follow the parent pointer to trace the history chain backward."
        },
        {
          "activeNodeId": "c3",
          "caption": "Observe how a feature branch diverges from the main line at a commit."
        },
        {
          "activeNodeId": "c6",
          "caption": "Check whether the target branch has new commits since the split."
        },
        {
          "activeNodeId": "c4",
          "caption": "Compare fast-forward merge which simply advances the branch pointer."
        },
        {
          "activeNodeId": "c5",
          "caption": "Contrast with three-way merge that combines both branches and the common ancestor."
        }
      ]
    }
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "Feature branch divergence",
    "instruction": "A feature branch starts from an earlier commit and adds new commits, creating a divergent line of history that splits from the main branch. When the branch later merges back, Git can either fast-forward by moving the main pointer to the branch tip or perform a three-way merge that combines the two divergent tips with their common ancestor. Fast-forward only works when the main branch has no new commits since the branch point, otherwise Git creates a merge commit with two parents. For example, if main is at commit A and the feature branch adds commits B and C after A, a fast-forward moves main to C directly, but if main has moved to D after A, Git must combine C with D using the common ancestor A. A fast-forward never copies or replays commits. Replaying commits is a rebase.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Main is at commit 5. A feature branch is created from commit 5 and adds commits 6 and 7. Main gets no new commits. What does a normal git merge of the feature branch into main do?",
    "options": [
      {
        "id": "option-1",
        "label": "Creates a three-way merge commit from 5, 6, and 7"
      },
      {
        "id": "option-2",
        "label": "Creates a merge commit with parents 5 and 7"
      },
      {
        "id": "option-3",
        "label": "Fast-forwards main to commit 7"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Consider whether main has any new commits after the branch point.",
      "If main has not moved since the branch started, Git only needs to move main's pointer."
    ],
    "explanation": "Main has no new commits since the branch point at 5, so Git fast-forwards. It moves the main pointer from commit 5 to commit 7. Commits 6 and 7 stay exactly as they are."
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Parent commits on a feature branch",
    "instruction": "Every Git commit except the first stores a pointer to its parent, the commit it was built on. When you create a feature branch, its first new commit points to the commit where the branch started, and each later commit points to the one before it. For example, if main has commit A and you branch from A to add commits B and C, then B points to A and C points to B. If main later adds commit D, D also points to A, so the two lines diverge at A.",
    "activityId": "concept-check",
    "flow": {
      "nodes": [
        {
          "id": "n1",
          "kind": "input",
          "label": "local repo state",
          "detail": "working directory and staging area snapshot"
        },
        {
          "id": "n2",
          "kind": "process",
          "label": "commit graph dag",
          "detail": "directed acyclic graph of commits with parent pointers"
        },
        {
          "id": "n3",
          "kind": "process",
          "label": "feature branch creation",
          "detail": "branch points to a commit on main and adds new commits"
        },
        {
          "id": "n4",
          "kind": "output",
          "label": "diverged branch state",
          "detail": "feature branch has its own commit line separate from main"
        },
        {
          "id": "n5",
          "kind": "output",
          "label": "main branch state",
          "detail": "main remains unchanged until merge or rebase"
        },
        {
          "id": "n6",
          "kind": "decision",
          "label": "merge or rebase",
          "detail": "choose strategy to integrate changes back into main"
        }
      ],
      "edges": [
        {
          "from": "n1",
          "to": "n2",
          "label": "triggers analysis of commits",
          "animated": false
        },
        {
          "from": "n2",
          "to": "n3",
          "label": "shows branch point",
          "animated": false
        },
        {
          "from": "n3",
          "to": "n4",
          "label": "creates new commit line",
          "animated": false
        },
        {
          "from": "n3",
          "to": "n5",
          "label": "main unchanged",
          "animated": false
        },
        {
          "from": "n4",
          "to": "n6",
          "label": "branch diverges",
          "animated": false
        },
        {
          "from": "n5",
          "to": "n6",
          "label": "main stays where it was",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "n1",
          "caption": "Start with the local repository state including working directory and staging area."
        },
        {
          "activeNodeId": "n2",
          "caption": "Model the commit history as a directed acyclic graph where each commit points to its parents."
        },
        {
          "activeNodeId": "n3",
          "caption": "Create a feature branch from a commit on main and add new commits to form a separate line."
        },
        {
          "activeNodeId": "n6",
          "caption": "Decide whether to merge or rebase to integrate the diverged branch back into main."
        }
      ]
    },
    "formatLabel": "Lesson, interactive flow and question",
    "predictionQuestion": "Main is at commit X. A feature branch is created from X and receives 3 new commits: Y, then Z, then W. Main has no new commits. How many commits point directly to X as a parent?",
    "options": [
      {
        "id": "option-1",
        "label": "2"
      },
      {
        "id": "option-2",
        "label": "1"
      },
      {
        "id": "option-3",
        "label": "3"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Only the first commit on a new branch points directly to the branch base commit.",
      "Each subsequent commit on the branch points to the previous commit on that branch, not the original base."
    ],
    "explanation": "Commit Y is created from X, so Y points directly to X as its parent. Commits Z and W are created sequentially on the feature branch, so Z points to Y and W points to Z. Therefore only 1 commit points directly to X."
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "Fast-forward merge mechanics",
    "instruction": "A fast-forward merge is possible when the target branch has no commits that the source branch lacks, so Git simply moves the target branch pointer forward to the tip of the source branch. For example, if main points to commit A and feature adds commits B and C on top of A, then merging feature into main fast-forwards main to point at C. This keeps history linear because no new merge commit is created. The target branch pointer advances directly to the source branch tip without rewriting existing commits.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "If main points to commit X and a feature branch adds commits Y and Z on top of X, then merging feature into main with a fast-forward produces which result?",
    "options": [
      {
        "id": "option-1",
        "label": "main points to a new merge commit"
      },
      {
        "id": "option-2",
        "label": "main points to Y"
      },
      {
        "id": "option-3",
        "label": "main points to Z"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Consider whether main has any commits that feature does not have.",
      "Think about what happens to the main branch pointer when there is no divergent history."
    ],
    "explanation": "Feature starts at X and adds Y and Z, and main has nothing after X, so the histories have not diverged. Git advances the main pointer directly to Z, creating a linear chain X-Y-Z without a merge commit.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "main branch tip",
          "detail": "starting commit on main before merge"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "feature branch tip",
          "detail": "new commits added after the main tip"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "fast-forward merge",
          "detail": "linear history by moving main pointer"
        },
        {
          "id": "a4",
          "kind": "decision",
          "label": "has main moved?",
          "detail": "check for new commits on main since the split"
        },
        {
          "id": "a5",
          "kind": "output",
          "label": "merge commit graph",
          "detail": "non-linear history with merge commit"
        },
        {
          "id": "a6",
          "kind": "output",
          "label": "linear commit graph",
          "detail": "straight line history after fast-forward"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "feature adds commits",
          "animated": false
        },
        {
          "from": "a2",
          "to": "a4",
          "label": "check fast-forward possibility",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a3",
          "label": "no, fast-forward possible",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "yes, use three-way merge",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a6",
          "label": "move main pointer forward",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "Start at the main branch tip before any feature work begins."
        },
        {
          "activeNodeId": "a2",
          "caption": "Feature work adds new commits on top of the main tip."
        },
        {
          "activeNodeId": "a4",
          "caption": "Check whether main has gained commits of its own since the split."
        },
        {
          "activeNodeId": "a3",
          "caption": "If main has not moved, Git moves the main pointer to the feature tip."
        },
        {
          "activeNodeId": "a6",
          "caption": "History stays a straight line with no merge commit."
        },
        {
          "activeNodeId": "a5",
          "caption": "If main has moved, a merge commit joins the two histories instead."
        }
      ]
    }
  },
  "section-5": {
    "objectiveId": "section-5",
    "locale": "en",
    "title": ".git objects and refs",
    "instruction": "Git stores commits, trees, and file contents as objects under .git/objects. Refs are names, such as branches, stored under .git/refs or in .git/packed-refs. A branch ref points to a specific commit object, and when you create a branch, Git writes a new ref that points to the same commit as the current branch tip. If you then commit on the branch, Git creates a new commit object and updates that branch ref to point to the new object, leaving the original branch ref unchanged. For example, if main points to commit A and you create feature from main, then commit B on feature, the feature ref moves to B while main still points to A.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "If main points to commit 10 and you create feature from main, then commit 20 on feature, what does main point to after the new commit?",
    "options": [
      {
        "id": "option-1",
        "label": "main still points to commit 10"
      },
      {
        "id": "option-2",
        "label": "main points to commit 20"
      },
      {
        "id": "option-3",
        "label": "main points to commit 30"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Consider which branch ref was updated when the new commit was made.",
      "Think about whether the original branch ref was moved or left in place when a new branch was created and commits added on top of it."
    ],
    "explanation": "Main keeps its original ref unchanged because the new commit was made only on the feature branch. The feature ref advances to commit 20 while main still points to commit 10.",
    "flow": {
      "nodes": [
        {
          "id": "c1",
          "kind": "decision",
          "label": "branch point",
          "detail": "main and feature branches share this commit"
        },
        {
          "id": "c2",
          "kind": "entity",
          "label": "commit object",
          "detail": "stores parent pointers and tree hash"
        },
        {
          "id": "c3",
          "kind": "entity",
          "label": "branch ref",
          "detail": "pointer to the latest commit on a branch"
        },
        {
          "id": "c4",
          "kind": "decision",
          "label": "merge strategy",
          "detail": "choose fast-forward or three-way merge"
        },
        {
          "id": "c5",
          "kind": "entity",
          "label": "merge commit",
          "detail": "new commit with 2 parents for three-way merge"
        },
        {
          "id": "c6",
          "kind": "entity",
          "label": "fast-forward",
          "detail": "move target branch ref to the source tip"
        }
      ],
      "edges": [
        {
          "from": "c1",
          "to": "c2",
          "label": "contains",
          "animated": false
        },
        {
          "from": "c1",
          "to": "c3",
          "label": "points to",
          "animated": false
        },
        {
          "from": "c2",
          "to": "c4",
          "label": "leads to",
          "animated": false
        },
        {
          "from": "c3",
          "to": "c4",
          "label": "triggers",
          "animated": false
        },
        {
          "from": "c4",
          "to": "c6",
          "label": "selects",
          "animated": false
        },
        {
          "from": "c4",
          "to": "c5",
          "label": "selects",
          "animated": false
        },
        {
          "from": "c6",
          "to": "c3",
          "label": "updates",
          "animated": false
        },
        {
          "from": "c5",
          "to": "c3",
          "label": "updates",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "c1",
          "caption": "Start at the shared commit where main and feature branches split."
        },
        {
          "activeNodeId": "c2",
          "caption": "Inspect the commit object that records parent pointers and tree hash."
        },
        {
          "activeNodeId": "c3",
          "caption": "Follow the branch ref to see where each branch currently points."
        },
        {
          "activeNodeId": "c4",
          "caption": "Compare merge strategies when bringing branches back together."
        },
        {
          "activeNodeId": "c6",
          "caption": "Apply fast-forward by moving the branch ref directly to the source tip."
        }
      ]
    }
  }
}$sections$::jsonb,
  outline_json = $outline$[
  {
    "id": "section-1",
    "title": "Git commit graph basics",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "Feature branch divergence",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "Parent commits on a feature branch",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "Fast-forward merge mechanics",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-5",
    "title": ".git objects and refs",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  }
]$outline$::jsonb,
  reviewed = false,
  updated_at = now()
where slug = 'git-branches-merge-en' and visibility = 'curated';

update public.courses set
  sections_json = sections_json || $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "DNS resolution fundamentals",
    "instruction": "A browser first sends a DNS query to a resolver, which returns the IP address of the nearest CDN edge server. The browser then opens a TLS connection to that IP address, and the CDN edge server checks its cache before serving the response. If the object is cached, the edge server returns it immediately without contacting the origin server. For example, a DNS query for example.com returns 198.51.100.10, and the browser then connects to that IP to fetch a cached image in 45 ms.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "If a browser queries DNS for blog.example.com and receives 203.0.113.5, which server does the browser connect to first for the TLS handshake?",
    "options": [
      {
        "id": "option-1",
        "label": "The origin server directly"
      },
      {
        "id": "option-2",
        "label": "203.0.113.5"
      },
      {
        "id": "option-3",
        "label": "198.51.100.10"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "The browser must use the IP address returned by the DNS query to establish the TCP and TLS connection.",
      "Think about which address the browser receives before it attempts to fetch any content or check a cache."
    ],
    "explanation": "The browser uses the IP address returned by DNS as the destination for the TLS handshake, so it connects to 203.0.113.5 before any cache check occurs.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "browser query",
          "detail": "user types a URL into the browser"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "recursive resolver query",
          "detail": "local resolver asks root, TLD, and authoritative servers"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "name server response",
          "detail": "authoritative server returns the IP address"
        },
        {
          "id": "a4",
          "kind": "decision",
          "label": "tls needed?",
          "detail": "check if the site uses HTTPS or HTTP"
        },
        {
          "id": "a5",
          "kind": "process",
          "label": "tls handshake",
          "detail": "client and server exchange keys and certificates"
        },
        {
          "id": "a6",
          "kind": "output",
          "label": "cdn edge cache hit",
          "detail": "cached content served from nearest edge node"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "send query to resolver",
          "animated": true
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "query chain",
          "animated": true
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "get ip address",
          "animated": true
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "yes",
          "animated": true
        },
        {
          "from": "a4",
          "to": "a6",
          "label": "no",
          "animated": true
        },
        {
          "from": "a5",
          "to": "a6",
          "label": "complete",
          "animated": true
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "Start with the browser query."
        },
        {
          "activeNodeId": "a2",
          "caption": "Trace the recursive resolver query through root, TLD, and authoritative servers."
        },
        {
          "activeNodeId": "a3",
          "caption": "Receive the name server response with the IP address."
        },
        {
          "activeNodeId": "a4",
          "caption": "Check if TLS is needed for the site."
        },
        {
          "activeNodeId": "a5",
          "caption": "Perform the TLS handshake if required."
        },
        {
          "activeNodeId": "a6",
          "caption": "Fetch the content from the nearest edge node."
        }
      ]
    }
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "TLS handshake basics",
    "instruction": "A TLS handshake establishes an encrypted channel between the browser and the CDN edge server after DNS provides the IP address. During this exchange, the client and server negotiate cipher suites and verify certificates to ensure confidentiality and authenticity. Once the handshake completes, the browser can send the HTTP request for the object over the secured connection. For example, after DNS resolves cdn.example.com to 203.0.113.5, the TLS handshake takes 150 milliseconds, and then the browser requests /image.jpg over the encrypted channel.",
    "activityId": "concept-check",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "browser request",
          "detail": "initiates connection to target domain"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "dns lookup",
          "detail": "resolves domain to ip address"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "tls handshake",
          "detail": "negotiates encryption parameters"
        },
        {
          "id": "a4",
          "kind": "process",
          "label": "cdn fetch",
          "detail": "requests object from edge cache"
        },
        {
          "id": "a5",
          "kind": "output",
          "label": "content delivery",
          "detail": "serves encrypted response to browser"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "triggers",
          "animated": false
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "provides",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "enables",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "returns",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "The browser wants an object from a secure address."
        },
        {
          "activeNodeId": "a2",
          "caption": "A DNS lookup turns the domain name into an IP address."
        },
        {
          "activeNodeId": "a3",
          "caption": "The browser and edge server verify the certificate and agree on encryption keys."
        },
        {
          "activeNodeId": "a4",
          "caption": "The browser requests the object over the encrypted connection, and the edge checks its cache."
        },
        {
          "activeNodeId": "a5",
          "caption": "The edge returns the object to the browser, still encrypted."
        }
      ]
    },
    "formatLabel": "Lesson, interactive flow and question",
    "predictionQuestion": "A user requests https://cdn.example.com/video.mp4 and DNS returns 203.0.113.10. The TLS handshake takes 200 milliseconds. If the edge server has a cached copy with a remaining TTL of 300 seconds, what happens next?",
    "options": [
      {
        "id": "option-1",
        "label": "The edge server serves the cached video directly without contacting the origin."
      },
      {
        "id": "option-2",
        "label": "The edge server forwards the request to the origin because the TTL expired."
      },
      {
        "id": "option-3",
        "label": "The edge server returns a 404 error because the cached object is missing."
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Focus on whether the cached copy is still within its valid time window.",
      "Consider whether the edge server needs to reach the origin when the TTL has not run out."
    ],
    "explanation": "The edge server checks the cached object and sees the remaining TTL of 300 seconds is greater than 0, so the copy is fresh. Because the copy is fresh, the edge server serves it directly without contacting the origin server, and the TLS handshake time is irrelevant to the caching decision."
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "CDN edge caching basics",
    "instruction": "A CDN edge server stores a copy of a static asset close to the user so the origin does not have to send it again. When the browser requests that asset, DNS resolves to the edge server IP, and a TLS handshake then encrypts the request and response. For example, if the edge server already has the file and the browser sends a GET request, the edge server returns the file in 120 ms without contacting the origin. This means the round-trip time is limited to the browser-to-edge path only.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "A user in Mumbai requests a video file from a CDN edge server that already has the copy. The browser resolves to the edge IP and completes TLS in 150 ms. How long does the origin server involvement add to the total latency if the edge serves directly from cache?",
    "options": [
      {
        "id": "option-1",
        "label": "300 ms"
      },
      {
        "id": "option-2",
        "label": "0 ms"
      },
      {
        "id": "option-3",
        "label": "150 ms"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Think about whether the origin is contacted when the cache already holds the requested object.",
      "Consider what happens to the origin round-trip time when the edge server serves from its local copy."
    ],
    "explanation": "The edge server already holds the file, so it does not need to contact the origin. The user still waits for the 150 ms TLS handshake and for the edge to respond, but the origin adds 0 ms because the cached copy satisfies the request locally at the edge.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "client request",
          "detail": "browser asks for a file"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "dns lookup",
          "detail": "resolve hostname to edge ip"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "tls handshake",
          "detail": "establish encrypted tunnel to edge"
        },
        {
          "id": "a4",
          "kind": "output",
          "label": "cached response",
          "detail": "edge serves stored object"
        },
        {
          "id": "a5",
          "kind": "process",
          "label": "cache lookup",
          "detail": "check if object exists locally"
        },
        {
          "id": "a6",
          "kind": "decision",
          "label": "cache hit?",
          "detail": "yes leads to edge serve, no to origin fetch"
        },
        {
          "id": "a7",
          "kind": "process",
          "label": "origin fetch",
          "detail": "edge gets the file from the origin and stores a copy"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "triggers dns lookup",
          "animated": true
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "enables secure path",
          "animated": true
        },
        {
          "from": "a3",
          "to": "a5",
          "label": "prepares for lookup",
          "animated": false
        },
        {
          "from": "a5",
          "to": "a6",
          "label": "checks local store",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a4",
          "label": "hit returns data",
          "animated": true
        },
        {
          "from": "a6",
          "to": "a7",
          "label": "miss fetches origin",
          "animated": true
        },
        {
          "from": "a7",
          "to": "a4",
          "label": "copy stored, respond",
          "animated": true
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "The browser asks for a file."
        },
        {
          "activeNodeId": "a2",
          "caption": "DNS resolves the hostname to an edge server IP."
        },
        {
          "activeNodeId": "a3",
          "caption": "The TLS handshake creates an encrypted connection to the edge."
        },
        {
          "activeNodeId": "a5",
          "caption": "The edge looks for the file in its local cache."
        },
        {
          "activeNodeId": "a6",
          "caption": "A hit goes straight to the response. A miss needs the origin first."
        },
        {
          "activeNodeId": "a7",
          "caption": "On a miss, the edge fetches the file from the origin and keeps a copy."
        },
        {
          "activeNodeId": "a4",
          "caption": "The edge sends the file to the browser."
        }
      ]
    }
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "How DNS, TLS, and CDN interact",
    "instruction": "A browser loads https://example.com/page.html by first sending a DNS query to resolve the domain to the IP address of the nearest CDN edge server. Once the IP is returned, the browser opens a TCP connection to that edge server and performs a TLS handshake to encrypt the HTTP request. After the encrypted session is ready, the browser sends the request for page.html and the edge server checks its cache before forwarding to the origin if needed. This flow ensures low latency because the user connects to a geographically close edge rather than the origin.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "If a user in Mumbai requests https://shop.example.com/item.jpg and the DNS resolver returns the IP of a CDN edge server in Singapore, what is the most likely outcome after the TLS handshake completes?",
    "options": [
      {
        "id": "option-1",
        "label": "The origin server in Mumbai sends the file directly to the browser."
      },
      {
        "id": "option-2",
        "label": "The edge server in Singapore serves item.jpg from cache if available, without waiting for the origin."
      },
      {
        "id": "option-3",
        "label": "The browser skips TLS because the edge is close."
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Consider where the browser sends the HTTP request after DNS and TLS are complete.",
      "Think about whether the origin is contacted when the edge already has the file."
    ],
    "explanation": "The browser connects to the Singapore edge server, completes TLS, and requests item.jpg. If the file is cached, the edge serves it directly without contacting the origin. If not, the edge fetches it from the origin first.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "user types URL",
          "detail": "learner enters a URL like example.com"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "DNS query sent",
          "detail": "resolver asks authoritative nameservers"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "CDN edge IP returned",
          "detail": "A record points to nearest edge node"
        },
        {
          "id": "a4",
          "kind": "process",
          "label": "TCP and TLS to edge",
          "detail": "browser connects to the edge IP and sets up encryption"
        },
        {
          "id": "a5",
          "kind": "process",
          "label": "HTTPS request sent",
          "detail": "browser asks the edge for the page over the encrypted connection"
        },
        {
          "id": "a6",
          "kind": "decision",
          "label": "cache hit or miss",
          "detail": "edge checks if content is cached"
        },
        {
          "id": "a7",
          "kind": "process",
          "label": "origin fetch",
          "detail": "edge gets the page from the origin on a miss"
        },
        {
          "id": "a8",
          "kind": "output",
          "label": "page delivered",
          "detail": "edge sends the page to the browser"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "triggers",
          "animated": false
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "resolves to",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "connects to",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "secure connection ready",
          "animated": false
        },
        {
          "from": "a5",
          "to": "a6",
          "label": "edge checks cache",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a8",
          "label": "cache hit",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a7",
          "label": "cache miss",
          "animated": false
        },
        {
          "from": "a7",
          "to": "a8",
          "label": "copy stored, respond",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "The learner starts by typing a URL into the browser."
        },
        {
          "activeNodeId": "a2",
          "caption": "The browser sends a DNS query to find the server address."
        },
        {
          "activeNodeId": "a3",
          "caption": "The DNS response returns a CDN edge IP address."
        },
        {
          "activeNodeId": "a4",
          "caption": "The browser opens a TCP connection to the edge and completes the TLS handshake."
        },
        {
          "activeNodeId": "a5",
          "caption": "The browser sends its HTTPS request to the edge."
        },
        {
          "activeNodeId": "a6",
          "caption": "The edge checks its cache and contacts the origin only on a miss."
        },
        {
          "activeNodeId": "a8",
          "caption": "The edge sends the page to the browser."
        }
      ]
    }
  }
}$sections$::jsonb,
  reviewed = false,
  updated_at = now()
where slug = 'dns-tls-cdn-en' and visibility = 'curated';

alter table public.courses enable trigger trg_courses_publish_immutability;

-- Saved translations still contain the old text. They are created again when a learner asks for one.
delete from public.course_section_translations
where course_id in (select id from public.courses where visibility = 'curated');
delete from public.course_translations
where course_id in (select id from public.courses where visibility = 'curated');
