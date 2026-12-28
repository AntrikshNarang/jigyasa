-- Seed human-approved Phase 3 curated public courses from src/content/curated-courses.json.
-- Version: 202612290004
-- Idempotent: uses ON CONFLICT (slug) DO UPDATE so approved catalog upgrades cleanly.

alter table public.courses disable trigger trg_courses_publish_immutability;

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'quadratic-equations-en',
  null,
  'curated',
  'Algebra',
  'Algebra: Solving quadratic equations step by step',
  'Solving quadratic equations step by step using factoring, completing the square, and the quadratic formula',
  'en',
  'en',
  12,
  $outline$[
  {
    "id": "section-1",
    "title": "Identify quadratic equation forms",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "Factor quadratic expressions",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "Complete the square method",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "Apply the quadratic formula",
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
    "title": "Identify quadratic equation forms",
    "instruction": "Lesson: Identify quadratic equation forms. A quadratic equation has the highest power of the variable equal to 2, and it is written in standard form as ax^2 + bx + c = 0. The coefficient a must not be zero, while b and c can be any real numbers. For example, in 3x^2 + 5x - 12 = 0, a is 3, b is 5, and c is -12. This form lets you choose the best solving method later.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Consider the equation 4x^2 - 8x + 6 = 0. What are the values of a, b, and c?",
    "options": [
      {
        "id": "option-1",
        "label": "a = 3, b = -8, c = 6"
      },
      {
        "id": "option-2",
        "label": "a = 4, b = -8, c = 6"
      },
      {
        "id": "option-3",
        "label": "a = 4, b = -8, c = -6"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Look at the coefficient of the x^2 term to find a.",
      "Check the sign of the constant term to find c."
    ],
    "explanation": "The equation is already in standard form ax^2 + bx + c = 0. The term multiplying x^2 is 4, so a = 4. The term multiplying x is -8, so b = -8. The constant term is 6, so c = 6.",
    "equationSteps": [
      {
        "operationLabel": "Recognize linear vs quadratic",
        "expressionLatex": "y = mx + b",
        "explanation": "A linear equation has the variable raised to the first power only."
      },
      {
        "operationLabel": "Identify standard form",
        "expressionLatex": "ax^2 + bx + c = 0",
        "explanation": "The standard quadratic form shows the squared term, the linear term, and the constant term."
      },
      {
        "operationLabel": "Define coefficients",
        "expressionLatex": "a = 3, b = -2, c = 5",
        "explanation": "In this example, a is 3, b is -2, and c is 5."
      },
      {
        "operationLabel": "Rearrange to standard form",
        "expressionLatex": "3x^2 - 2x + 5 = 0",
        "explanation": "Moving all terms to one side gives the equation in standard form."
      },
      {
        "operationLabel": "Verify the degree",
        "expressionLatex": "2",
        "explanation": "The highest exponent on the variable is 2, confirming it is quadratic."
      }
    ]
  },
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
        "expressionLatex": "ax^2 + bx + c = 0",
        "explanation": "Recognize the standard form of a quadratic equation where a is the coefficient of x squared, b is the coefficient of x, and c is the constant term."
      },
      {
        "operationLabel": "Find factor pair",
        "expressionLatex": "ac = 20",
        "explanation": "Multiply the leading coefficient a by the constant term c to obtain the product ac, which in this example equals 20."
      },
      {
        "operationLabel": "Split the middle term",
        "expressionLatex": "6x^2 + 5x + 4x + 5 = 0",
        "explanation": "Rewrite the middle term bx as the sum of two terms whose coefficients multiply to ac and add to b, then group the terms for factoring."
      },
      {
        "operationLabel": "Factor by grouping",
        "expressionLatex": "x(6x + 5) + 1(6x + 5) = 0",
        "explanation": "Factor out the common binomial from each group to produce a common factor, then factor out the shared binomial completely."
      },
      {
        "operationLabel": "Solve for roots",
        "expressionLatex": "(6x + 5)(x + 1) = 0",
        "explanation": "Set each factor equal to zero and solve for x to obtain the two real roots of the quadratic equation."
      }
    ]
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Complete the square method",
    "instruction": "To complete the square for x^2 + bx + c = 0, first move c to the other side, then add (b/2)^2 to both sides to form a perfect square trinomial. For x^2 + 6x + 5 = 0, this gives (x + 3)^2 = 4, so x + 3 = ±2 and the solutions are x = 1 and x = -5.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Solve x^2 + 8x + 12 = 0 by completing the square. What is the value of x after taking the square root?",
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
    "explanation": "The coefficients are a = 1, b = 4, and c = -5 in the previous example, but here a = 1, b = 6, and c = 8. The discriminant is 6^2 - 4(1)(8) = 36 - 32 = 4. Then x = (-6 ± 2) / 2 gives x = -2 and x = -4."
  }
}$sections$::jsonb,
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'newtons-laws-motion-en',
  null,
  'curated',
  'Physics',
  'Physics: Speed, acceleration, and Newton’s laws of motion',
  'Understanding uniform speed, inertia, force equals mass times acceleration, and action-reaction pairs',
  'en',
  'en',
  12,
  $outline$[
  {
    "id": "section-1",
    "title": "Define uniform speed and its graphical representation",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "Explain inertia and resistance to motion change",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "Apply Newton's second law to calculate acceleration",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "Identify action reaction pairs in physical systems",
    "estimatedMinutes": 3,
    "exerciseType": "prediction_mcq",
    "skippable": false,
    "skipped": false,
    "expanded": false
  }
]$outline$::jsonb,
  $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "Define uniform speed and its graphical representation",
    "instruction": "At uniform speed, an object covers the same distance in every equal time interval. The distance-time graph for uniform speed is a straight line with a constant slope, and that slope equals the speed. For example, a car moving at 50 km/h covers 150 km in 3 hours because 50 multiplied by 3 equals 150.",
    "activityId": "concept-check",
    "visual": {
      "skillId": "motion",
      "input": {}
    },
    "formatLabel": "Lesson, interactive and one question",
    "predictionQuestion": "A train moves at a constant speed of 60 km/h. How far does it travel in 2 hours?",
    "options": [
      {
        "id": "option-1",
        "label": "180 km"
      },
      {
        "id": "option-2",
        "label": "120 km"
      },
      {
        "id": "option-3",
        "label": "50 km"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Use the relationship between speed, time, and distance.",
      "Multiply the speed by the time to find the distance."
    ],
    "explanation": "At uniform speed, distance equals speed multiplied by time. 60 multiplied by 2 equals 120 km."
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "Explain inertia and resistance to motion change",
    "instruction": "At uniform speed, an object covers the same distance in every equal time interval. Inertia is the property of matter that makes an object resist any change in its motion, whether that change is a change in speed or a change in direction. For example, a passenger in a bus moving at 60 km/h will tend to keep moving forward at 60 km/h when the bus suddenly brakes, because the passenger's inertia resists the decrease in speed.",
    "activityId": "concept-check",
    "visual": {
      "skillId": "motion",
      "input": {}
    },
    "formatLabel": "Lesson, interactive and one question",
    "predictionQuestion": "A cyclist is moving at 15 km/h and a car is moving at 15 km/h. If the car suddenly brakes to a stop, what will the cyclist tend to do due to inertia?",
    "options": [
      {
        "id": "option-1",
        "label": "The cyclist tends to keep moving at 15 km/h."
      },
      {
        "id": "option-2",
        "label": "The cyclist tends to slow down immediately with the car."
      },
      {
        "id": "option-3",
        "label": "The cyclist tends to speed up to 30 km/h to match the car's previous speed."
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Think about what happens to an object's motion when no external force acts on it.",
      "Consider what property causes an object to resist a change in its speed."
    ],
    "explanation": "The cyclist tends to keep moving at 15 km/h because inertia resists the change in speed. The car stops, but the cyclist's body wants to maintain its current motion."
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Apply Newton's second law to calculate acceleration",
    "instruction": "At uniform speed, an object covers the same distance in every equal time interval.",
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
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "Identify action reaction pairs in physical systems",
    "instruction": "When two objects interact, each exerts a force on the other that is equal in magnitude and opposite in direction, and these two forces act on different bodies. For example, if a 50 kg person pushes a 100 kg box with a force of 200 N, the box pushes back on the person with a force of 200 N in the opposite direction, even though the box may accelerate less due to its larger mass.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "A 60 kg cyclist pushes backward on a 75 kg bicycle with a force of 150 N. What is the magnitude of the force the bicycle exerts on the cyclist?",
    "options": [
      {
        "id": "option-1",
        "label": "7.5 N"
      },
      {
        "id": "option-2",
        "label": "225 N"
      },
      {
        "id": "option-3",
        "label": "150 N"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Focus on the two bodies interacting and the fact that the pair of forces act on different objects.",
      "Remember that action and reaction forces have the same magnitude regardless of the masses involved."
    ],
    "explanation": "The interaction is between the cyclist and the bicycle, so the forces form an action-reaction pair. By Newton's third law, the magnitudes are equal and opposite, so the bicycle exerts 150 N on the cyclist."
  }
}$sections$::jsonb,
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'probability-bayes-en',
  null,
  'curated',
  'Maths & Probability',
  'Maths: Conditional probability and Bayes’ theorem intuition',
  'Understanding independent events, conditional probability, base rates, and applying Bayes theorem to diagnostic tests',
  'en',
  'en',
  12,
  $outline$[
  {
    "id": "section-1",
    "title": "Introduction to basic probability concepts",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "Understanding independent events",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "Exploring conditional probability",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "Applying Bayes theorem to diagnostic tests",
    "estimatedMinutes": 3,
    "exerciseType": "prediction_mcq",
    "skippable": false,
    "skipped": false,
    "expanded": false
  }
]$outline$::jsonb,
  $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "Introduction to basic probability concepts",
    "instruction": "A probability measures the chance of an event happening, written as a fraction between 0 and 1. For example, if a bag holds 4 red marbles and 6 blue marbles, the probability of drawing a red marble is 4/10, which equals 0.4 or 40%.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "A jar contains 3 green marbles and 7 yellow marbles. What is the probability of drawing a yellow marble?",
    "options": [
      {
        "id": "option-1",
        "label": "7/10 or 0.7 or 70%"
      },
      {
        "id": "option-2",
        "label": "3/10 or 0.3 or 30%"
      },
      {
        "id": "option-3",
        "label": "4/10 or 0.4 or 40%"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Add the green and yellow marbles to find the total.",
      "Use the count of yellow marbles as the numerator over that total."
    ],
    "explanation": "The total number of marbles is 3 + 7 = 10. The favorable outcomes are the 7 yellow marbles, so the probability is 7/10, which equals 0.7 or 70%.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "fraction and percentage intuition",
          "detail": "relate familiar ratios to chance events"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "define sample space and events",
          "detail": "list outcomes and identify event subsets"
        },
        {
          "id": "a3",
          "kind": "decision",
          "label": "is event independent?",
          "detail": "check if one outcome affects another"
        },
        {
          "id": "a4",
          "kind": "process",
          "label": "compute conditional probability",
          "detail": "update beliefs given new information"
        },
        {
          "id": "a5",
          "kind": "process",
          "label": "apply Bayes theorem",
          "detail": "revise prior with test evidence in medicine"
        },
        {
          "id": "a6",
          "kind": "output",
          "label": "probability summary",
          "detail": "consolidate concepts into a coherent framework"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "formalize ratios into sets and events",
          "animated": false
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "check independence of outcomes",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "use conditional path when dependent",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a5",
          "label": "proceed to Bayes if needed",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "feed updated belief into Bayes",
          "animated": false
        },
        {
          "from": "a5",
          "to": "a6",
          "label": "summarize final probability framework",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a1",
          "label": "review foundational intuition",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "Start by connecting fractions and percentages to chance events."
        },
        {
          "activeNodeId": "a2",
          "caption": "Define the sample space and identify events within it."
        },
        {
          "activeNodeId": "a3",
          "caption": "Determine whether an event is independent or dependent."
        },
        {
          "activeNodeId": "a4",
          "caption": "Compute conditional probability when outcomes are dependent."
        },
        {
          "activeNodeId": "a5",
          "caption": "Apply Bayes theorem to revise medical test beliefs."
        }
      ]
    }
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "Understanding independent events",
    "instruction": "A single fair coin has 2 sides. When you flip it, the outcome of one flip does not change the outcome of the next flip. These two flips are independent events. If the probability of heads on a single flip is 1/2, then the probability of getting heads on both flips in a row is 1/2 times 1/2, which equals 1/4.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "If a fair coin is flipped 3 times, what is the probability of getting heads on all 3 flips?",
    "options": [
      {
        "id": "option-1",
        "label": "3/8"
      },
      {
        "id": "option-2",
        "label": "1/8"
      },
      {
        "id": "option-3",
        "label": "1/6"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Use the same multiplication rule for each flip.",
      "Consider the probability of one flip and extend it across all 3 flips."
    ],
    "explanation": "The probability of heads on each flip is 1/2, and the flips are independent. Multiply 1/2 by 1/2 by 1/2 to get 1/8.",
    "equationSteps": [
      {
        "operationLabel": "Define independent events",
        "expressionLatex": "P(A ∩ B) = P(A) P(B)",
        "explanation": "Two events are independent when the probability of both happening equals the product of their individual probabilities."
      },
      {
        "operationLabel": "Apply to a concrete example",
        "expressionLatex": "P(A ∩ B) = 0.3 · 0.4 = 0.12",
        "explanation": "For example, if the probability of event A is 0.3 and event B is 0.4, the probability that both occur is 0.12."
      },
      {
        "operationLabel": "Introduce conditional probability",
        "expressionLatex": "P(A|B) = P(A ∩ B) / P(B) = 0.12 / 0.4 = 0.3",
        "explanation": "The conditional probability of A given B is found by dividing the joint probability by the probability of B, which returns 0.3 and confirms independence."
      },
      {
        "operationLabel": "Apply Bayes theorem",
        "expressionLatex": "P(Disease|Positive) = P(Positive|Disease) P(Disease) / P(Positive)",
        "explanation": "Bayes theorem updates the probability of having a disease after a positive test by combining the test sensitivity, the base rate, and the overall positive rate."
      }
    ]
  },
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
        "explanation": "The sample space S contains 4 equally likely outcomes for a single fair die roll."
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
    "instruction": "When a medical test is evaluated, prevalence is the base rate of the disease in the population, sensitivity is the true positive rate, and specificity is the true negative rate. Bayes theorem updates the prior probability using these rates to find the posterior probability that a person with a positive result actually has the disease. For a disease with prevalence 0.02, sensitivity 0.90, and specificity 0.95, the probability of having the disease given a positive test is 0.272.",
    "activityId": "concept-check",
    "equationSteps": [
      {
        "operationLabel": "Define prevalence and test characteristics",
        "expressionLatex": "P(D) = 0.10, P(T^+ | D) = 0.95, P(T^- | D^c) = 0.90",
        "explanation": "The disease prevalence is 10 percent, the test sensitivity is 95 percent, and the false negative rate is 10 percent."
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
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'chemical-reactions-balancing-hi',
  null,
  'curated',
  'Chemistry',
  'रसायन विज्ञान: रासायनिक समीकरण संतुलित करना',
  'द्रव्यमान संरक्षण का नियम और रासायनिक समीकरणों को सही गुणांकों से संतुलित करना',
  'hi',
  'hi',
  12,
  $outline$[
  {
    "id": "section-1",
    "title": "द्रव्यमान संरक्षण के नियम का अर्थ",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "रासायनिक समीकरणों में असंतुलित परमाणुओं की पहचान",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "गुणांक लगाकर समीकरण को संतुलित करना",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "संतुलित समीकरणों की जाँच",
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
    "title": "द्रव्यमान संरक्षण के नियम का अर्थ",
    "instruction": "द्रव्यमान संरक्षण के नियम के अनुसार, रासायनिक प्रतिक्रिया में द्रव्यमान न तो उत्पन्न होता है और न ही नष्ट होता है, इसलिए संतुलित समीकरण के दोनों पक्षों में प्रत्येक तत्व के परमाणुओं की संख्या समान होनी चाहिए। समीकरण को संतुलित करने के लिए केवल गुणांकों को बदलें, सूत्र के अंदर के सबस्क्रिप्ट को नहीं। उदाहरण के लिए, 2 H2O में 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं।",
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
    "predictionQuestion": "समीकरण N2 + H2 -> NH3 में बाएँ पक्ष पर 2 नाइट्रोजन और 6 हाइड्रोजन परमाणु हैं, जबकि दाएँ पक्ष पर 2 नाइट्रोजन और 3 हाइड्रोजन परमाणु हैं। किस तत्व के परमाणु असंतुलित हैं?",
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
      "बाएँ और दाएँ पक्षों पर प्रत्येक तत्व के परमाणुओं की संख्या अलग-अलग है।",
      "जिस तत्व की संख्या दोनों पक्षों पर समान नहीं है, वही असंतुलित है।"
    ],
    "explanation": "बाएँ पक्ष पर 6 हाइड्रोजन परमाणु हैं और दाएँ पक्ष पर 3 हाइड्रोजन परमाणु हैं, जबकि नाइट्रोजन दोनों पक्षों पर 2-2 है। इसलिए हाइड्रोजन असंतुक है।"
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "hi",
    "title": "गुणांक लगाकर समीकरण को संतुलित करना",
    "instruction": "जब किसी रासायनिक समीकरण में दोनों पक्षों पर परमाणुओं की संख्या असमान होती है, तो हम गुणांक लगाकर उसे संतुलित करते हैं। गुणांक समीकरण के आगे रखे जाते हैं और वे पूरे सूत्र के परमाणुओं को गुणा करते हैं। उदाहरण के लिए, 2H2O में 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं। इसी प्रकार, 1CO2 में 1 कार्बन और 2 ऑक्सीजन परमाणु हैं।",
    "activityId": "concept-check",
    "formatLabel": "पाठ और एक सवाल",
    "predictionQuestion": "यदि 3H2O और 2CO2 का समीकरण संतुलित करना हो, तो हाइड्रोजन परमाणुओं की कुल संख्या कितनी होगी?",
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
      "समीकरण के केवल हाइड्रोजन वाले हिस्से पर ध्यान दें।"
    ],
    "explanation": "3H2O में 3 गुना 2 बराबर 6 हाइड्रोजन परमाणु हैं। 2CO2 में कोई हाइड्रोजन नहीं है। इसलिए कुल हाइड्रोजन परमाणु 6 हैं।"
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "hi",
    "title": "संतुलित समीकरणों की जाँच",
    "instruction": "संतुलित समीकरणों की जाँच के लिए दोनों पक्षों पर प्रत्येक तत्व के परमाणुओं की संख्या गिनें। संतुलित समीकरण में प्रत्येक तत्व के परमाणु दोनों तरफ समान होते हैं। उदाहरण के लिए, 2H2 + O2 = 2H2O में बाईं ओर 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं, जबकि दाईं ओर 2H2O में 4 हाइड्रोजन और 2 ऑक्सीजन परमाणु हैं, इसलिए यह समीकरण संतुलित है।",
    "activityId": "concept-check",
    "visual": {
      "skillId": "balance",
      "input": {}
    },
    "formatLabel": "पाठ, इंटरैक्टिव और एक सवाल",
    "predictionQuestion": "यदि 3N2 + 6H2 = 2NH3 समीकरण में बाईं ओर नाइट्रोजन के कितने परमाणु हैं?",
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
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'binary-search-recursion-hinglish',
  null,
  'curated',
  'Algorithms',
  'Algorithms (Hinglish): Binary Search aur Recursion kaise kaam karte hain',
  'Sorted array mein Binary Search ka half-interval logic, time complexity O(log n), aur recursion base case samajhna',
  'en',
  'hinglish',
  12,
  $outline$[
  {
    "id": "section-1",
    "title": "Binary Search ka basic concept aur sorted array ki requirement",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "For loop se iterative binary search implement karna",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "Recursion base case aur half interval logic samajhna",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "Time complexity O log n ka derivation",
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
          "to": "a4",
          "label": "target mismatch",
          "animated": true
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "match found",
          "animated": true
        },
        {
          "from": "a5",
          "to": "a1",
          "label": "restart search",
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
      "Agar element mid se bada hai toh low update hota hai, warna high update hota hai."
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
          "detail": "target ko mid element se compare karke direction decide karna"
        },
        {
          "id": "found",
          "kind": "output",
          "label": "result return",
          "detail": "index return ya not found message dena"
        },
        {
          "id": "end",
          "kind": "output",
          "label": "loop end",
          "detail": "for loop condition fail hone par termination"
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
          "to": "init",
          "label": "target bada hai",
          "animated": true
        },
        {
          "from": "found",
          "to": "end",
          "label": "result output",
          "animated": false
        },
        {
          "from": "end",
          "to": "init",
          "label": "next iteration",
          "animated": true
        },
        {
          "from": "init",
          "to": "end",
          "label": "loop condition fail",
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
          "caption": "agar target match ho gaya to index return karte hai ya not found message dete hai"
        }
      ]
    }
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "Recursion base case aur half interval logic samajhna",
    "instruction": "Binary search recursion mein har call ek naya search window banata hai jisme low aur high pointers shrink hote hain, aur base case tab hota hai jab low high se bada ho jaye ya element mil jaye. Example: array [2, 4, 6, 8, 10] mein 6 dhoondhne ke liye pehla mid 3 index par 8 hai, toh high 2 ho jata hai, phir mid 1 par 4 hai, toh low 2 ho jata hai, aur mid 2 par 6 mil jata hai.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Array [1, 3, 5, 7, 9] mein 7 dhoondhne ke liye pehla mid 2 par 5 hai, toh low 2 se 3 ho jayega, phir agla mid kya index par hoga?",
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
    "explanation": "Pehle mid 2 par 5 mila, 7 bada hai toh low 2 se 3 ho jata hai. Ab window 3 se 4 hai, toh mid (3+4)//2 = 3 par 7 mil jata hai."
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "Time complexity O log n ka derivation",
    "instruction": "Binary search recursion mein har call par search window ka size half ho jata hai kyunki middle index ke baad wala portion discard ho jata hai. Isliye n elements ke liye maximum recursive calls ki sankhya log base 2 of n hoti hai, jo O log n time complexity deti hai. Example ke liye agar array mein 64 elements hain toh 64 ko 2 se repeatedly divide karne par 6 steps mein search window 1 element tak aa jayegi, matlab 6 recursive calls mein base case hit hoga. Isi tarah 256 elements ke liye 8 steps lagenge kyunki 256 ko 2 se 8 baar divide karne par 1 aata hai.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "Agar ek sorted array mein 128 elements hain aur har recursive call par search window half ho rahi hai, toh base case tak pahunchne ke liye maximum kitne recursive calls lagenge?",
    "options": [
      {
        "id": "option-1",
        "label": "7 recursive calls"
      },
      {
        "id": "option-2",
        "label": "6 recursive calls"
      },
      {
        "id": "option-3",
        "label": "8 recursive calls"
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Har step par search window ka size aadha ho raha hai, so total steps n ko 2 se kitni baar divide karne par 1 aata hai.",
      "Base case tab hit hota hai jab search window 1 element tak shrink ho jati hai, jo n ko 2 se repeatedly divide karke 1 banane mein lagta hai."
    ],
    "explanation": "Har call par window half hoti hai, isliye 128 ko 2 se repeatedly divide karna padega jab tak 1 na aa jaye. 128 ko 2 se 7 baar divide karne par 1 aata hai, isliye base case 7 recursive calls ke baad hit hoga.",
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
          "label": "result found",
          "detail": "target mil gaya ya nahi batata hai"
        }
      ],
      "edges": [
        {
          "from": "start",
          "to": "mid",
          "label": "call mid",
          "animated": true
        },
        {
          "from": "mid",
          "to": "recur",
          "label": "compare",
          "animated": true
        },
        {
          "from": "recur",
          "to": "base",
          "label": "check base",
          "animated": true
        },
        {
          "from": "base",
          "to": "end",
          "label": "exit",
          "animated": false
        },
        {
          "from": "base",
          "to": "recur",
          "label": "shrink",
          "animated": true
        }
      ],
      "steps": [
        {
          "activeNodeId": "start",
          "caption": "sorted array mein binary search shuru hota hai, low=0 aur high=n-1 set hota hai"
        },
        {
          "activeNodeId": "mid",
          "caption": "mid point calculate hota hai aur target se compare kiya jata hai"
        },
        {
          "activeNodeId": "recur",
          "caption": "half interval shrink hone par naya recursive call hota hai jisme window size aadha ho jata hai"
        },
        {
          "activeNodeId": "base",
          "caption": "har call par base case check hota hai, jab low > high tab recursion ruk jata hai"
        }
      ]
    }
  }
}$sections$::jsonb,
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'git-branches-merge-en',
  null,
  'curated',
  'Software Engineering',
  'Software Engineering: Git commits, branches, merges, and conflicts',
  'How Git commits form a graph, how feature branches diverge, and how fast-forward vs three-way merges work',
  'en',
  'en',
  15,
  $outline$[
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
    "title": ".git directory structure",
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
  $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "Git commit graph basics",
    "instruction": "A Git commit graph is a directed acyclic graph where each commit object stores pointers to its parent commit objects. When a new branch is created from main, the branch tip points to the same commit as main, and subsequent commits on the branch extend a new chain of commits from that shared point. A fast-forward merge moves the branch pointer forward to the branch tip when no other work has occurred on the target branch, while a three-way merge creates a new merge commit with two parents when the target branch has also moved forward. For example, main has commits A and B, then a feature branch is created at B and adds commits C and D, and main later adds commit E; merging feature into main produces a three-way merge commit M with parents D, E, and A.",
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
          "to": "c4",
          "label": "can use",
          "animated": false
        },
        {
          "from": "c3",
          "to": "c5",
          "label": "can use",
          "animated": false
        },
        {
          "from": "c4",
          "to": "c6",
          "label": "leads to",
          "animated": false
        },
        {
          "from": "c5",
          "to": "c6",
          "label": "leads to",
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
    "instruction": "A feature branch starts from an earlier commit and adds new commits, creating a divergent line of history that splits from the main branch. When the branch later merges back, Git can either fast-forward by replaying the branch commits onto the main tip or perform a three-way merge that combines the two divergent tips with their common ancestor. Fast-forward only works when the main branch has no new commits since the branch point, otherwise Git creates a merge commit with two parents. For example, if main is at commit A and the feature branch adds commits B and C after A, a fast-forward moves main to C directly, but if main has moved to D after A, Git must merge B and C with D using the common ancestor A.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "A feature branch is created from commit 5 and adds commits 6 and 7. Main is currently at commit 4, which is before 5. When merging the branch back, what is the result?",
    "options": [
      {
        "id": "option-1",
        "label": "Three-way merge commit combining 4, 6, and 7"
      },
      {
        "id": "option-2",
        "label": "Merge commit with parents 5 and 7"
      },
      {
        "id": "option-3",
        "label": "Fast-forward to commit 7"
      }
    ],
    "correctOptionId": "option-3",
    "hints": [
      "Consider whether main has any new commits after the branch point.",
      "If main has not moved since the branch started, Git replays the branch commits directly onto main tip."
    ],
    "explanation": "Since main has no new commits since the branch point at 5, Git can fast-forward main directly to commit 7 by replaying commits 6 and 7 onto main."
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": ".git directory structure",
    "instruction": "A Git commit graph is a directed acyclic graph where each commit object stores parent pointers. When you create a feature branch from an earlier commit, the new commits point back to the branch tip instead of the main tip, creating a divergent line. For example, if main has commit A and you branch from A to add commits B and C, then B points to A and C points to B, while main continues forward from A. This structure means only the first commit on the new branch has X as its direct parent.",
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
          "label": "main still points ahead",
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
    "predictionQuestion": "A repository has main with commit X containing 5 files. A feature branch is created from X and receives 3 new commits Y, Z, and W. How many commits in total point directly to X as a parent?",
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
    "instruction": "A fast-forward merge occurs when the branch being merged has no commits that the target branch does not already contain, so Git simply moves the target branch pointer forward to the tip of the source branch. For example, if main points to commit A and feature adds commits B and C on top of A, then merging feature into main fast-forwards main to point at C. This keeps history linear because no new merge commit is created. The target branch pointer advances directly to the source branch tip without rewriting existing commits.",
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
      "Consider whether main already contains every commit that feature has.",
      "Think about what happens to the main branch pointer when there is no divergent history."
    ],
    "explanation": "Since main already contains X and feature only adds Y and Z after X with no extra commits, main has no divergent history. Git advances the main pointer directly to Z, creating a linear chain X-Y-Z without a merge commit.",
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
          "detail": "divergent commit after feature work"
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
          "label": "three-way merge needed",
          "detail": "divergence prevents fast-forward"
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
          "label": "feature diverges from main tip",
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
          "label": "no divergence, fast-forward possible",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "divergence found, use three-way",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a6",
          "label": "move main pointer forward",
          "animated": false
        },
        {
          "from": "a5",
          "to": "a6",
          "label": "linearize after three-way merge",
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
          "caption": "Feature work creates a new commit that diverges from main."
        },
        {
          "activeNodeId": "a4",
          "caption": "When divergence exists, Git must use a three-way merge strategy."
        },
        {
          "activeNodeId": "a3",
          "caption": "Git checks for fast-forward and moves main to the feature tip."
        },
        {
          "activeNodeId": "a5",
          "caption": "A merge commit is created to join the histories into a non-linear graph."
        }
      ]
    }
  },
  "section-5": {
    "objectiveId": "section-5",
    "locale": "en",
    "title": ".git objects and refs",
    "instruction": ".git objects and refs are stored as loose files under .git/objects and tracked by symbolic names called refs. A ref points to a specific commit object, and when you create a branch, Git writes a new ref that points to the same commit as the current branch tip. If you then commit on the branch, Git creates a new commit object and updates that branch ref to point to the new object, leaving the original branch ref unchanged. For example, if main points to commit A and you create feature from main, then commit B on feature, the feature ref moves to B while main still points to A.",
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
          "detail": "move branch ref to target tip directly"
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
          "caption": "Apply fast-forward by moving the branch ref directly to the target tip."
        }
      ]
    }
  }
}$sections$::jsonb,
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();

alter table public.courses enable trigger trg_courses_publish_immutability;
