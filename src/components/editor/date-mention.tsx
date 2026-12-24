import { createReactInlineContentSpec } from "@blocknote/react"
import { BellIcon } from "lucide-react"
import { DateCell } from "@/components/database/date-cell"
import { DATE } from "@/lib/blocks"
import { formatRange } from "@/lib/calendar"
import { useToday } from "@/lib/clock"
import { friendlyDate } from "@/lib/text-dates"
import { useEditable } from "./use-editable"

/** Tanggal di tengah tulisan. Ditekan untuk mengubahnya. */
export const dateMention = createReactInlineContentSpec(
  {
    type: DATE,
    propSchema: {
      date: { default: "" },
      // Berapa hari sebelumnya diingatkan; kosong berarti tidak.
      remind: { default: "" },
    },
    content: "none",
  },
  {
    render: function DateMention({
      inlineContent,
      updateInlineContent,
      editor,
    }) {
      const { date, remind } = inlineContent.props
      const text = friendlyDate(date, useToday())
      const icon = remind && <BellIcon aria-label="Dengan pengingat" />
      if (!useEditable(editor)) {
        return (
          <span className="date-mention" title={formatRange(date)}>
            {icon}
            {text}
          </span>
        )
      }
      return (
        <DateCell
          name="Tanggal"
          text={text}
          value={date}
          remind={remind}
          icon={icon}
          className="date-mention"
          onChange={(value, next) => {
            if (typeof value !== "string") return
            updateInlineContent({
              type: DATE,
              props: { date: value, remind: next },
            })
          }}
        />
      )
    },
    toExternalHTML: ({ inlineContent }) => (
      <span>{formatRange(inlineContent.props.date)}</span>
    ),
  }
)
