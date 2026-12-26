import type { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"

// Permintaan siap pakai yang dipilih pengguna sendiri. Isinya hanya tulisan;
// alat yang dipakai tetap yang ada di server.ts.

const OWN_WORDS =
  "Answer in the language the user writes in, or else the language of their pages. Keep it short, and leave out sections with nothing to say."
const READ_ONLY = "Only read. Change nothing unless the user asks afterwards."

type Prompt = {
  name: string
  title: string
  description: string
  args?: Record<string, { description: string }>
  text: (args: Record<string, string | undefined>) => string
}

export const PROMPTS: Prompt[] = [
  {
    name: "morning_brief",
    title: "Morning brief",
    description: "What needs attention today, from reminders and tables",
    text: () => `Give me my morning brief from WekanzSpace.

1. Call list_reminders for what is due now and in the next 3 days.
2. Call list_pages to find tables with tasks, bills, habits, or appointments. For each that fits, call read_table, then query_rows for what is overdue, due today, or still open today.
3. Use calculate for every total.

Start with the one or two things that matter most today, then the rest, grouped as overdue, today, and coming up. Name the page each comes from. ${OWN_WORDS} ${READ_ONLY}`,
  },
  {
    name: "weekly_review",
    title: "Weekly review",
    description: "What happened in the last 7 days, and what comes next",
    text: () => `Review my last 7 days in WekanzSpace.

1. Call list_pages with show: recent for what I worked on, and read the pages that matter.
2. In tables with dates, such as tasks, habits, spending, or payments, call read_table, then query_rows for the last 7 days. Use calculate to compare totals with the 7 days before that.
3. Call list_reminders with days: 7 for what is coming.

Tell me what got done, what is stuck or overdue, how the numbers changed, and what to do first next week. Say so when there is too little to compare. ${OWN_WORDS} ${READ_ONLY} At the end, offer to save the review as a page.`,
  },
  {
    name: "record",
    title: "Record something",
    description: "Put a note, expense, task, or reminder in the right place",
    args: {
      what: {
        description:
          "What to record, in your own words, such as “lunch 45,000”",
      },
    },
    text: ({ what }) => `Record this in my WekanzSpace:

${what}

1. Find where it belongs with list_pages and search. Prefer a table that already holds things like it, and call read_table for its columns and options.
2. If the table has a button that does this, use press_button. Otherwise use add_rows. If no table fits, add it to the page that suits it best with edit_page.
3. If two places fit equally well, or something needed is missing, ask me before saving.

Then tell me in one line what was saved and where. Answer in the language I used.`,
  },
  {
    name: "build_tracker",
    title: "Build a tracker",
    description: "A page with a table, views, and totals for a topic",
    args: {
      topic: { description: "What to keep track of, such as “motor service”" },
    },
    text: ({ topic }) => `Build me a page in WekanzSpace to keep track of this:

${topic}

1. Check with list_pages and search that I don’t have one already. If I do, tell me and ask before building another.
2. Make the table with create_table: only columns that will really be filled in, with the right kinds, and a formula or button where it saves work.
3. Add one or two views with set_view, such as what is coming up, or a chart per month.
4. Make the page with create_page, full width, with one or two totals as inline formulas at the top, side by side in columns, and the table under them. With several views, put them in tabs.

Don’t invent data. If you add sample rows, mark them as samples and tell me. Finish with a short explanation of how to use it. Answer in the language I used.`,
  },
  {
    name: "tidy_page",
    title: "Tidy a page",
    description: "Suggest a clearer layout for a page, then apply it",
    args: { page: { description: "The title or link of the page" } },
    text: ({ page }) => `Help me tidy this page in WekanzSpace: ${page}

1. Read it with read_page.
2. Suggest what to change: headings, order, lists, what fits side by side in columns or in tabs, repeated or outdated parts. Show me the suggestion and wait for my answer.
3. After I agree, apply it with edit_page in small steps. Keep my wording, dates, tables, and formulas, and remove nothing I didn’t agree to.

${OWN_WORDS}`,
  },
]

export function registerPrompts(server: McpServer) {
  for (const { name, title, description, args, text } of PROMPTS) {
    const about = { title, description }
    const answer = (given: Record<string, string | undefined>) => ({
      messages: [
        {
          role: "user" as const,
          content: { type: "text" as const, text: text(given) },
        },
      ],
    })
    if (!args) {
      server.registerPrompt(name, about, () => answer({}))
      continue
    }
    const shape = Object.fromEntries(
      Object.entries(args).map(([key, { description }]) => [
        key,
        z.string().min(1).describe(description),
      ])
    )
    server.registerPrompt(
      name,
      { ...about, argsSchema: z.object(shape) },
      (given) => answer(given as Record<string, string>)
    )
  }
}
