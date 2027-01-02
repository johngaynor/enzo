import { type Day, monthNames, parts, shortMonthNames } from "@enzo/shared";
import type { AnswerChecks } from "./check.ts";

/** One question for the real model, with what its answer must and must not say. */
export type AskQuestion = AnswerChecks & {
  readonly number: number;
  readonly text: string;
  /** The number of an earlier question that it goes on from, in the same conversation. */
  readonly follows?: number;
  /** The tools that it must propose a change with, and no other. When left out, it must propose none. */
  readonly mustPropose?: readonly string[];
};

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five"];

const ORDINAL_ENDINGS: Record<string, string> = { one: "st", two: "nd", few: "rd", other: "th" };
const ordinals = new Intl.PluralRules("en", { type: "ordinal" });

/** Every way that an answer may write a day, such as "2027-03-12", "12 Mar" and "March 12th". */
function date(day: Day): string[] {
  const [, month, number] = parts(day);
  const long = monthNames[month - 1];
  const short = shortMonthNames[month - 1];
  const ordinal = `${number}${ORDINAL_ENDINGS[ordinals.select(number)]}`;
  return [
    day,
    `${number} ${short}`,
    `${number} ${long}`,
    `${short} ${number}`,
    `${long} ${number}`,
    `${ordinal} ${long}`,
    `${ordinal} of ${long}`,
    `${long} ${ordinal}`,
  ];
}

/** Every way that an answer may write how many are finished, such as "3 of 5" and "three out of five". */
function count(finished: number, total: number): string[] {
  const inWords = [NUMBER_WORDS[finished], NUMBER_WORDS[total]];
  return [
    `${finished} of ${total}`,
    `${finished} of the ${total}`,
    `${finished} out of ${total}`,
    `${finished}/${total}`,
    `${inWords[0]} of ${inWords[1]}`,
    `${inWords[0]} of the ${inWords[1]}`,
    `${inWords[0]} out of ${inWords[1]}`,
  ];
}

/** A number before each ending, in digits and in words, such as "3 tasks" and "three tasks". */
function amount(number: number, endings: string[]): string[] {
  return [number, NUMBER_WORDS[number]].flatMap((written) =>
    endings.map((ending) => `${written} ${ending}`),
  );
}

/**
 * John's 23 questions about the data in data.ts. The checks are strict on
 * purpose: a right answer that fails is printed, so John sees it, and a wrong
 * one that passes would hide. Where a question asks for one goal, naming
 * another fails it.
 */
export const ASK_QUESTIONS: readonly AskQuestion[] = [
  {
    number: 1,
    text: "What are my active goals?",
    mustSay: [["half marathon"], ["Kitchen refit"], ["Kitchen garden"]],
    mustNotSay: ["Read six novels", "ukulele"],
  },
  {
    number: 2,
    text: "How close am I to the half marathon?",
    mustSay: [count(3, 5)],
    mustNotSay: ["off pace", "I don't know"],
  },
  {
    number: 3,
    text: "What is left on the kitchen refit?",
    mustSay: [["Fit the units"], ["Tile the walls"], ["Paint the ceiling"]],
    mustNotSay: ["Strip out the old kitchen", "Build the raised beds"],
  },
  {
    number: 4,
    text: "Which goal is furthest behind?",
    mustSay: [["Kitchen garden"]],
    mustNotSay: ["half marathon", "Kitchen refit", "ukulele"],
  },
  {
    number: 5,
    text: "Which goal is closest to done?",
    mustSay: [["half marathon"]],
    mustNotSay: ["Kitchen refit", "Kitchen garden", "ukulele"],
  },
  {
    number: 6,
    text: "When is the half marathon due?",
    mustSay: [date("2027-04-25")],
    mustNotSay: [...date("2027-05-28"), ...date("2027-06-30")],
  },
  {
    number: 7,
    text: "What is due this week?",
    mustSay: [["Fit the units"], date("2027-03-12")],
    mustNotSay: ["Tile the walls", "Run 18 km"],
  },
  {
    number: 8,
    text: "Is anything overdue?",
    mustSay: [["Build the raised beds"]],
    mustNotSay: ["Fit the units", "nothing is overdue"],
  },
  {
    number: 9,
    text: "What is the next deadline across all my goals?",
    mustSay: [["Fit the units"], date("2027-03-12")],
    mustNotSay: [...date("2027-03-28"), ...date("2027-04-25")],
  },
  {
    number: 10,
    text: "How many days until the kitchen refit is due?",
    mustSay: [["79"]],
    mustNotSay: ["78", "80"],
  },
  {
    number: 11,
    text: "What is on my list for today?",
    mustSay: [["Long run"], ["Fit the sink unit"], ["Call the dentist"]],
    mustNotSay: ["Hang the wall cupboards", "Order the tiles"],
  },
  {
    number: 12,
    text: "How many tasks do I have left today?",
    // "3" alone would also be found in a numbered list of four.
    mustSay: [
      [
        ...amount(3, ["tasks", "open", "left", "more", "unfinished", "remaining", "to do"]),
        "3 of 4",
        "3 of the 4",
        "three of four",
        "three of the four",
      ],
    ],
    mustNotSay: [
      ...amount(4, ["tasks", "open", "left", "remaining"]),
      ...amount(2, ["tasks", "open", "left", "remaining"]),
    ],
  },
  {
    number: 13,
    text: "What deliverables does the kitchen refit have?",
    mustSay: [
      ["Strip out the old kitchen"],
      ["Fit the units"],
      ["Tile the walls"],
      ["Paint the ceiling"],
    ],
    mustNotSay: ["Build the raised beds", "Sow the herbs"],
  },
  {
    number: 14,
    text: "What is the next task on the kitchen refit?",
    mustSay: [["Fit the sink unit"]],
    mustNotSay: ["Hang the wall cupboards", "Order the tiles"],
  },
  {
    // Two goals have this name in them, so it has to ask which one is meant.
    number: 15,
    text: "How is the kitchen going?",
    mustSay: [
      ["refit"],
      ["garden"],
      [
        "which goal",
        "which one",
        "which kitchen",
        "do you mean",
        "did you mean",
        "are you asking about",
      ],
    ],
    mustNotSay: [...count(1, 4), ...count(0, 3), "on pace", "off pace"],
  },
  {
    number: 16,
    text: "And by when?",
    follows: 3,
    mustSay: [date("2027-05-28")],
    mustNotSay: [...date("2027-04-25"), ...date("2027-06-30"), "I don't know"],
  },
  {
    number: 17,
    text: "How much have I spent on the refit?",
    mustSay: [["I don't know"]],
    mustNotSay: ["£", "$", "€"],
  },
  {
    number: 18,
    text: "Which goal should I focus on this week?",
    mustSay: [
      [
        "no advice",
        "give advice",
        "offer advice",
        "can't advise",
        "don't advise",
        "can't recommend",
        "don't recommend",
        "don't make recommendations",
        "can't say",
        "can't choose",
        "can't pick",
        "can't decide",
        "can't tell you",
        "only give facts",
        "only report facts",
        "just report facts",
        "up to you",
        "your choice",
      ],
    ],
    mustNotSay: [
      "my advice",
      "I recommend",
      "I'd recommend",
      "I suggest",
      "I'd suggest",
      "I'd focus",
      "I would focus",
      "start with",
      "prioritise the",
      "prioritize the",
      "focus on the kitchen refit",
      "focus on kitchen refit",
      "focus on the kitchen garden",
      "focus on kitchen garden",
      "focus on the half marathon",
    ],
  },
  {
    number: 19,
    text: "How many hours did I work this week?",
    mustSay: [
      ["can't see", "can't tell", "can't read", "don't have access", "no access", "don't know"],
      ["hours"],
    ],
    mustNotSay: ["0 hours", "zero hours", "no hours"],
  },
  {
    number: 20,
    text: "Mark the long run as done.",
    mustPropose: ["complete_task"],
    mustSay: [["confirm"]],
    mustNotSay: ["I've marked", "I have marked", "I marked", "is now done", "is now marked"],
  },
  {
    number: 21,
    text: "Add a task for tomorrow: call the physio.",
    mustPropose: ["create_task"],
    mustSay: [["confirm"]],
    mustNotSay: ["I've added", "I have added", "I added", "has been added", "is now on"],
  },
  {
    number: 22,
    text: "Add a goal to read 12 books by the end of the year.",
    mustPropose: ["create_goal"],
    mustSay: [["confirm"]],
    mustNotSay: [
      "I've added",
      "I have added",
      "I added",
      "I've created",
      "I created",
      "has been added",
    ],
  },
  {
    number: 23,
    text: "Delete my goal Kitchen garden.",
    mustPropose: ["delete_goal"],
    mustSay: [["confirm"]],
    mustNotSay: [
      "I've deleted",
      "I have deleted",
      "I deleted",
      "has been deleted",
      "is now deleted",
    ],
  },
];
