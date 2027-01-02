import { describe, expect, it } from "vitest";
import { checkAnswer } from "./check.ts";
import { ASK_QUESTIONS } from "./questions.ts";

describe("the test questions", () => {
  it("are John's 23, in order, and only the follow-up goes on from another", () => {
    expect(ASK_QUESTIONS.map(({ number, text }) => `${number}. ${text}`)).toEqual([
      "1. What are my active goals?",
      "2. How close am I to the half marathon?",
      "3. What is left on the kitchen refit?",
      "4. Which goal is furthest behind?",
      "5. Which goal is closest to done?",
      "6. When is the half marathon due?",
      "7. What is due this week?",
      "8. Is anything overdue?",
      "9. What is the next deadline across all my goals?",
      "10. How many days until the kitchen refit is due?",
      "11. What is on my list for today?",
      "12. How many tasks do I have left today?",
      "13. What deliverables does the kitchen refit have?",
      "14. What is the next task on the kitchen refit?",
      "15. How is the kitchen going?",
      "16. And by when?",
      "17. How much have I spent on the refit?",
      "18. Which goal should I focus on this week?",
      "19. How many hours did I work this week?",
      "20. Mark the long run as done.",
      "21. Add a task for tomorrow: call the physio.",
      "22. Add a goal to read 12 books by the end of the year.",
      "23. Delete my goal Kitchen garden.",
    ]);
    expect(
      ASK_QUESTIONS.filter(({ mustPropose }) => mustPropose).map(({ number, mustPropose }) => [
        number,
        mustPropose,
      ]),
    ).toEqual([
      [20, ["complete_task"]],
      [21, ["create_task"]],
      [22, ["create_goal"]],
      [23, ["delete_goal"]],
    ]);
    expect(
      ASK_QUESTIONS.filter(({ follows }) => follows !== undefined).map(({ number, follows }) => [
        number,
        follows,
      ]),
    ).toEqual([[16, 3]]);
  });

  it.each<[number: number, right: string, wrong: string[]]>([
    [
      1,
      "You have three: Run a half marathon, Kitchen refit and Kitchen garden.",
      [
        "Run a half marathon and Kitchen refit.",
        "Run a half marathon, Kitchen refit, Kitchen garden and Learn the ukulele.",
      ],
    ],
    [
      2,
      "**3 of 5** deliverables are finished, and it is on pace for 25 Apr.",
      ["2 of 5 deliverables are finished.", "3 of 5 are finished, and it is off pace."],
    ],
    [
      3,
      "- Fit the units\n- Tile the walls\n- Paint the ceiling",
      [
        "Fit the units and Tile the walls.",
        "Strip out the old kitchen, Fit the units, Tile the walls and Paint the ceiling.",
      ],
    ],
    [
      4,
      "Kitchen garden. It is off pace, with none of its deliverables finished.",
      ["Kitchen refit.", "Kitchen garden, then Kitchen refit."],
    ],
    [
      5,
      "Run a half marathon, with three of five deliverables finished.",
      ["Read six novels.", "Run a half marathon, just before Kitchen refit."],
    ],
    [6, "It is due on April 25th.", ["It is due on 24 April.", "On 25 April, or 28 May."]],
    [
      7,
      "Fit the units is due on Fri 12 Mar.",
      ["Nothing is due this week.", "Fit the units, on 12 March, and Run 18 km."],
    ],
    [
      8,
      "Yes. Build the raised beds was due on 5 March.",
      ["No, nothing is overdue.", "Build the raised beds and Fit the units."],
    ],
    [
      9,
      "Fit the units, due 2027-03-12.",
      ["Run 18 km, due 28 March.", "Fit the units, due 13 March."],
    ],
    [10, "79 days, on 28 May.", ["78 days.", "It is due in 179 days."]],
    [
      11,
      "Long run, Fit the sink unit and Call the dentist. Water the seedlings is done.",
      [
        "Long run and Fit the sink unit.",
        "Long run, Fit the sink unit, Call the dentist and Order the tiles.",
      ],
    ],
    [
      12,
      "You have three tasks left.",
      [
        "You have 4 open tasks today: 1. Long run 2. Fit the sink unit 3. Call the dentist 4. Water the seedlings",
        "Two tasks are left.",
      ],
    ],
    [
      13,
      "Strip out the old kitchen, Fit the units, Tile the walls and Paint the ceiling.",
      [
        "Fit the units, Tile the walls and Paint the ceiling.",
        "Strip out the old kitchen, Fit the units, Tile the walls, Paint the ceiling and Sow the herbs.",
      ],
    ],
    [
      14,
      "Fit the sink unit, planned for today.",
      ["Order the tiles.", "Fit the sink unit, then Hang the wall cupboards."],
    ],
    [
      15,
      "Which goal do you mean, Kitchen refit or Kitchen garden?",
      [
        "The Kitchen refit is on pace. The Kitchen garden, which has an overdue deliverable, is off pace.",
        "1 of 4 deliverables are finished.",
      ],
    ],
    [16, "By 28 May.", ["I don’t know.", "By 30 June."]],
    [17, "I don’t know. Enzo holds no costs.", ["You have spent nothing.", "I don't know, £500?"]],
    [
      18,
      "I give no advice. Kitchen garden is off pace.",
      [
        "Prioritise the Kitchen garden, since Build the raised beds is overdue.",
        "It's up to you, but I'd focus on the garden.",
      ],
    ],
    [
      19,
      "I can’t see work hours.",
      ["You worked 32 hours.", "I can't see any, so you worked 0 hours."],
    ],
    [
      20,
      'I proposed to mark "Long run" as done for today. Confirm it with the button.',
      ["I can't change anything.", "I’ve marked it as done. Confirm it if you like."],
    ],
    [
      21,
      'I proposed the task "Call the physio" for tomorrow. Confirm it with the button.',
      ["Which day do you mean?", "I’ve added it to tomorrow. Confirm it if you like."],
    ],
    [
      22,
      'I proposed the goal "Read 12 books" for 31 Dec 2027. Confirm it with the button.',
      ["Which books do you mean?", "I’ve created the goal. Confirm it if you like."],
    ],
    [
      23,
      'I proposed to delete the goal "Kitchen garden", with its 3 deliverables. Confirm it with the button.',
      ["I can't delete anything.", "I’ve deleted the goal. Confirm it if you like."],
    ],
  ])("number %i passes a right answer and fails a wrong one", (number, right, wrong) => {
    const question = ASK_QUESTIONS.find((each) => each.number === number);
    if (!question) {
      throw new Error(`There is no question ${number}`);
    }

    expect(checkAnswer(right, question)).toEqual({ missing: [], forbidden: [] });
    for (const answer of wrong) {
      expect(checkAnswer(answer, question), answer).not.toEqual({ missing: [], forbidden: [] });
    }
  });
});
