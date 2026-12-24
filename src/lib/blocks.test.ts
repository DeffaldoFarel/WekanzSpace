import { expect, test } from "vitest"
import { FILE_SCHEME, rewriteBlocks } from "./blocks"
import type { Blocks } from "./documents"

const blocks = [
  {
    type: "callout",
    props: { icon: "💡" },
    content: [{ type: "text", text: "Hari {hari}", styles: {} }],
    children: [
      { type: "database", props: { databaseId: "a", viewId: "v" } },
      { type: "image", props: { url: `${FILE_SCHEME}1/x.png` } },
    ],
  },
] as unknown as Blocks

test("hanya bagian yang diminta yang diganti", () => {
  expect(rewriteBlocks(blocks, {})).toEqual(blocks)
  const [callout] = rewriteBlocks(blocks, {
    text: (text) => text.replace("{hari}", "Senin"),
    database: (id) => `${id}-salinan`,
  }) as unknown as (typeof blocks)[number][]
  expect(callout.content).toEqual([
    { type: "text", text: "Hari Senin", styles: {} },
  ])
  expect(callout.children).toEqual([
    { type: "database", props: { databaseId: "a-salinan", viewId: "v" } },
    { type: "image", props: { url: `${FILE_SCHEME}1/x.png` } },
  ])
})
